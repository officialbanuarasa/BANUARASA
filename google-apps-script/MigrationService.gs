/**
 * ============================================================================
 * MigrationService.gs
 * Non-Destructive Schema Diffing & Approval-Gated Database Migration
 * ============================================================================
 */

/**
 * Menganalisis perbedaan struktur lama vs struktur standar 41 sheet tanpa mengubah data.
 */
function analyzeDatabaseMigration(ss) {
  var inspection = validateSheetSchema(ss);
  var warnings = [];
  var requiresApproval = false;

  for (var i = 0; i < inspection.sheets.length; i++) {
    var item = inspection.sheets[i];
    if (item.legacyAliasFound && !item.exists) {
      warnings.push({
        sheetName: item.sheetName,
        issue: "LEGACY_SHEET_DETECTED",
        missingHeaders: item.expectedHeaders,
        hasExistingData: true,
        recommendedAction: "Sheet lama '" + item.legacyAliasFound + "' ditemukan. Data lama tetap dipertahankan; sheet baru '" + item.sheetName + "' akan dibuat berdampingan tanpa menghapus atau menimpa data lama."
      });
    } else if (item.exists && item.headerStatus !== "MATCH") {
      requiresApproval = true;
      warnings.push({
        sheetName: item.sheetName,
        issue: item.headerStatus,
        missingHeaders: item.missingHeaders,
        hasExistingData: item.hasExistingData,
        recommendedAction:
          item.headerStatus === "EMPTY_HEADER" && !item.hasExistingData
            ? "Baris header kosong; tulis header standar pada baris 1."
            : "Tambahkan kolom yang belum ada (" + item.missingHeaders.join(", ") + ") di sebelah kanan kolom existing tanpa menghapus data lama."
      });
    }
  }

  return {
    requiresApproval: requiresApproval,
    warnings: warnings,
    inspection: inspection
  };
}

/**
 * Menjalankan migrasi non-destruktif setelah persetujuan eksplisit SUPER_ADMIN (approved === true).
 * JANGAN PERNAH menghapus sheet lama, menghapus kolom berisi data, atau mengganti ID record lama.
 */
function runDatabaseMigration(params) {
  params = params || {};
  var spreadsheetId = String(params.spreadsheetId || "").trim();
  var approved = params.approved === true;
  var actorId = params.actorId || "SUPER_ADMIN";

  var access = validateSpreadsheetAccess(spreadsheetId);
  if (!access.accessible) {
    return {
      success: false,
      partialSuccess: false,
      error: access.error,
      recoveryInstructions: [
        "Periksa kembali Spreadsheet ID yang dimasukkan.",
        "Pastikan akun Google Apps Script memiliki akses Editor pada Spreadsheet tersebut."
      ]
    };
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var ss = SpreadsheetApp.openById(access.spreadsheetId);
    var analysis = analyzeDatabaseMigration(ss);

    if (analysis.requiresApproval && !approved) {
      return {
        success: false,
        partialSuccess: false,
        requiresMigrationApproval: true,
        migrationWarnings: analysis.warnings,
        message: "Ditemukan perbedaan struktur header pada sheet existing. Diperlukan persetujuan Super Admin sebelum menambahkan kolom baru secara non-destruktif.",
        recoveryInstructions: [
          "Tinjau daftar perbedaan header pada laporan migrasi.",
          "Centang persetujuan migrasi non-destruktif oleh Super Admin lalu jalankan ulang migrasi."
        ]
      };
    }

    var missingSheetRes = createMissingSheets(ss, false);
    var headerRes = ensureSheetHeaders(ss, false, true);
    var errors = [].concat(missingSheetRes.errors || [], headerRes.errors || []);

    var backupLogId = recordBackupAndAuditLog(ss, {
      action: "DATABASE_MIGRATION",
      spreadsheetId: access.spreadsheetId,
      driveFolderId: getSavedSystemConfiguration().DRIVE_PARENT_FOLDER_ID || "",
      actorId: actorId,
      actorRole: "SUPER_ADMIN",
      summary: "Migrasi non-destruktif: " + missingSheetRes.createdSheets.length + " sheet baru, " + headerRes.headersCreatedOrRepaired.length + " header diperbarui.",
      status: errors.length === 0 ? "SUCCESS" : "PARTIAL_FAILED"
    });

    return {
      success: errors.length === 0,
      partialSuccess: (missingSheetRes.createdSheets.length + headerRes.headersCreatedOrRepaired.length) > 0 && errors.length > 0,
      sheetsCreated: missingSheetRes.createdSheets,
      headersRepaired: headerRes.headersCreatedOrRepaired,
      migrationWarnings: analysis.warnings,
      backupLogId: backupLogId,
      errors: errors,
      recoveryInstructions: errors.length > 0 ? ["Periksa log error per sheet dan jalankan ulang Sinkronisasi Struktur."] : []
    };
  } finally {
    lock.releaseLock();
  }
}
