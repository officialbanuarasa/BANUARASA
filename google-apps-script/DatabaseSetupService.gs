/**
 * ============================================================================
 * DatabaseSetupService.gs
 * Orchestrator for Automatic Google Spreadsheet & Google Drive Initialization
 * Supports Dry-Run Preview, Idempotent Setup, Sync, Status, and Safe Error Recovery
 * ============================================================================
 */

/**
 * Validasi akses Google Spreadsheet menggunakan ID yang diberikan.
 */
function validateSpreadsheetAccess(spreadsheetId) {
  var cleanId = String(spreadsheetId || "").trim();
  if (!cleanId) {
    try {
      var active = SpreadsheetApp.getActiveSpreadsheet();
      if (active) cleanId = active.getId();
    } catch (e) {
      cleanId = "";
    }
  }

  if (!cleanId) {
    return {
      accessible: false,
      connected: false,
      spreadsheetId: "",
      spreadsheetName: "",
      error: "Spreadsheet ID belum diisi."
    };
  }

  try {
    var ss = SpreadsheetApp.openById(cleanId);
    return {
      accessible: true,
      connected: true,
      spreadsheetId: ss.getId(),
      spreadsheetName: ss.getName()
    };
  } catch (err) {
    return {
      accessible: false,
      connected: false,
      spreadsheetId: cleanId,
      spreadsheetName: "",
      error: "Google Spreadsheet tidak dapat diakses (" + err.message + "). Periksa Spreadsheet ID dan pastikan izin Editor tersedia."
    };
  }
}

/**
 * Membaca status lengkap integrasi Spreadsheet & Google Drive tanpa mengubah data.
 */
function getInitializationStatus(params) {
  params = params || {};
  var saved = getSavedSystemConfiguration();
  var targetSpreadsheetId = String(params.spreadsheetId || saved.SPREADSHEET_ID || "").trim();
  var targetDriveFolderId = String(params.driveParentFolderId || saved.DRIVE_PARENT_FOLDER_ID || "").trim();

  var ssAccess = validateSpreadsheetAccess(targetSpreadsheetId);
  var ssInspection = null;
  if (ssAccess.accessible) {
    var ss = SpreadsheetApp.openById(ssAccess.spreadsheetId);
    ssInspection = validateSheetSchema(ss);
  } else {
    var canonicalNames = getCanonicalSheetNames();
    ssInspection = {
      totalExpectedSheets: canonicalNames.length,
      availableSheetsCount: 0,
      missingSheetsCount: canonicalNames.length,
      compliantHeadersCount: 0,
      needsMigrationCount: 0,
      sheets: canonicalNames.map(function(name) {
        var def = getSchemaDefinition(name);
        return {
          sheetName: name,
          domain: def.domain,
          exists: false,
          rowCount: 0,
          expectedHeaders: def.headers,
          actualHeaders: [],
          missingHeaders: def.headers,
          extraHeaders: [],
          headerStatus: "MISSING_SHEET",
          hasExistingData: false
        };
      })
    };
  }

  var driveInspection = inspectDriveFolderStructure(targetDriveFolderId);

  return {
    executionMode: "GAS_LIVE",
    gasConfigured: true,
    spreadsheet: {
      spreadsheetId: ssAccess.spreadsheetId || targetSpreadsheetId,
      spreadsheetName: ssAccess.spreadsheetName || "",
      connected: ssAccess.connected,
      accessible: ssAccess.accessible,
      error: ssAccess.error || undefined,
      totalExpectedSheets: ssInspection.totalExpectedSheets,
      availableSheetsCount: ssInspection.availableSheetsCount,
      missingSheetsCount: ssInspection.missingSheetsCount,
      compliantHeadersCount: ssInspection.compliantHeadersCount,
      needsMigrationCount: ssInspection.needsMigrationCount,
      sheets: ssInspection.sheets
    },
    drive: driveInspection,
    configRelations: {
      SPREADSHEET_ID: targetSpreadsheetId || saved.SPREADSHEET_ID || "",
      DRIVE_PARENT_FOLDER_ID: targetDriveFolderId || saved.DRIVE_PARENT_FOLDER_ID || "",
      MEMBER_DOCUMENTS_FOLDER_ID: saved.MEMBER_DOCUMENTS_FOLDER_ID || "",
      SAVINGS_PROOFS_FOLDER_ID: saved.SAVINGS_PROOFS_FOLDER_ID || "",
      BANUARASA_PAYMENTS_FOLDER_ID: saved.BANUARASA_PAYMENTS_FOLDER_ID || "",
      SALES_DOCUMENTS_FOLDER_ID: saved.SALES_DOCUMENTS_FOLDER_ID || "",
      DOCUMENTATION_FOLDER_ID: saved.DOCUMENTATION_FOLDER_ID || "",
      WEBSITE_ASSETS_FOLDER_ID: saved.WEBSITE_ASSETS_FOLDER_ID || "",
      SYSTEM_BACKUPS_FOLDER_ID: saved.SYSTEM_BACKUPS_FOLDER_ID || ""
    },
    lastSyncedAt: saved.LAST_SYNCED_AT || null,
    lastInitializedAt: saved.LAST_INITIALIZED_AT || null,
    lastBackupLogId: saved.LAST_BACKUP_LOG_ID || null
  };
}

/**
 * Inisialisasi otomatis (atau Preview/Dry-Run) seluruh 41 Sheet & struktur 7 folder Drive.
 * Bersifat idempotent, non-destruktif, dilindungi LockService, dan tidak mengklaim sukses penuh bila ada error.
 */
function initializeDatabaseAndDrive(params) {
  params = params || {};
  var saved = getSavedSystemConfiguration();
  var spreadsheetId = String(params.spreadsheetId || saved.SPREADSHEET_ID || "").trim();
  var driveParentFolderId = String(params.driveParentFolderId || saved.DRIVE_PARENT_FOLDER_ID || "").trim();
  var dryRun = params.dryRun === true;
  var allowColumnAppend = params.approveMigration === true;
  var actorId = params.actorId || "SUPER_ADMIN";
  var nowIso = new Date().toISOString();

  var errors = [];
  var recoveryInstructions = [];

  var ssAccess = validateSpreadsheetAccess(spreadsheetId);
  if (!ssAccess.accessible) {
    errors.push(ssAccess.error);
    recoveryInstructions.push("Verifikasi Spreadsheet ID atau URL Google Spreadsheet yang valid dan pastikan akun GAS memiliki akses Editor.");
  }

  var driveAccess = validateDriveAccess(driveParentFolderId);
  if (!driveAccess.accessible) {
    errors.push(driveAccess.error);
    recoveryInstructions.push("Verifikasi Folder ID Google Drive induk dan pastikan folder dibagikan dengan izin Editor ke akun pemilik Apps Script.");
  }

  // Jangan lanjutkan jika salah satu target belum bisa diakses (kecuali untuk laporan partial saat dryRun)
  if (!ssAccess.accessible && !driveAccess.accessible) {
    return {
      success: false,
      partialSuccess: false,
      dryRun: dryRun,
      executionMode: "GAS_LIVE",
      timestamp: nowIso,
      executedBy: actorId,
      spreadsheetId: spreadsheetId,
      driveParentFolderId: driveParentFolderId,
      migrationWarnings: [],
      spreadsheetSummary: {
        existingSheetsFound: [],
        sheetsCreated: [],
        headersCreatedOrRepaired: [],
        sheetsNeedingMigration: []
      },
      driveSummary: {
        parentFolderVerified: false,
        rootContainerCreated: false,
        rootContainerId: null,
        foldersCreated: [],
        foldersExisting: [],
        accessPermissions: driveAccess.error || "Tidak dapat diverifikasi"
      },
      errors: errors,
      recoveryInstructions: recoveryInstructions
    };
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var existingSheetsFound = [];
    var sheetsCreated = [];
    var headersCreatedOrRepaired = [];
    var sheetsNeedingMigration = [];
    var migrationWarnings = [];
    var ss = null;

    if (ssAccess.accessible) {
      ss = SpreadsheetApp.openById(ssAccess.spreadsheetId);
      var missingRes = createMissingSheets(ss, dryRun);
      existingSheetsFound = missingRes.existingSheets || [];
      sheetsCreated = missingRes.createdSheets || [];
      if (missingRes.errors && missingRes.errors.length > 0) {
        errors = errors.concat(missingRes.errors);
      }

      var headerRes = ensureSheetHeaders(ss, dryRun, allowColumnAppend);
      headersCreatedOrRepaired = headerRes.headersCreatedOrRepaired || [];
      migrationWarnings = headerRes.migrationWarnings || [];
      sheetsNeedingMigration = migrationWarnings.map(function(w) { return w.sheetName; });
      if (headerRes.errors && headerRes.errors.length > 0) {
        errors = errors.concat(headerRes.errors);
      }

      var migrationAnalysis = analyzeDatabaseMigration(ss);
      if (migrationAnalysis.warnings && migrationAnalysis.warnings.length > 0) {
        // Gabungkan peringatan sheet legacy agar Super Admin mendapat laporan lengkap
        for (var mw = 0; mw < migrationAnalysis.warnings.length; mw++) {
          var w = migrationAnalysis.warnings[mw];
          if (w.issue === "LEGACY_SHEET_DETECTED") {
            migrationWarnings.push(w);
          }
        }
      }
    }

    var driveRes = {
      success: false,
      parentFolderVerified: false,
      rootContainerCreated: false,
      rootContainerId: null,
      foldersCreated: [],
      foldersExisting: [],
      folderIdsMap: {},
      accessPermissions: driveAccess.error || "Folder tidak dapat diakses",
      errors: []
    };

    if (driveAccess.accessible) {
      driveRes = createDriveFolderStructure(driveAccess.folderId, dryRun);
      if (driveRes.errors && driveRes.errors.length > 0) {
        errors = errors.concat(driveRes.errors);
      }
    }

    var backupLogId = null;
    if (!dryRun && ss && errors.length === 0) {
      backupLogId = recordBackupAndAuditLog(ss, {
        action: "AUTOMATIC_WORKSPACE_INITIALIZATION",
        spreadsheetId: ssAccess.spreadsheetId,
        driveFolderId: driveAccess.accessible ? driveAccess.folderId : "",
        rootContainerId: driveRes.rootContainerId || "",
        actorId: actorId,
        actorRole: "SUPER_ADMIN",
        summary: "Inisialisasi selesai: " + sheetsCreated.length + " sheet dibuat, " + driveRes.foldersCreated.length + " folder dibuat.",
        status: "SUCCESS"
      });
    }

    if (!dryRun && (ssAccess.accessible || driveAccess.accessible)) {
      saveWorkspaceConfiguration({
        SPREADSHEET_ID: ssAccess.accessible ? ssAccess.spreadsheetId : undefined,
        DRIVE_PARENT_FOLDER_ID: driveAccess.accessible ? driveAccess.folderId : undefined,
        folderIdsMap: driveRes.folderIdsMap || {},
        isInitialization: errors.length === 0,
        lastBackupLogId: backupLogId
      }, actorId, ss);
    }

    var anyProgress = (sheetsCreated.length > 0 || existingSheetsFound.length > 0 || driveRes.foldersCreated.length > 0 || driveRes.foldersExisting.length > 0);
    if (errors.length > 0) {
      recoveryInstructions.push("Perbaiki masalah akses/izin yang tercatat pada daftar error lalu jalankan ulang Inisialisasi (aman & idempotent).");
    }
    if (sheetsNeedingMigration.length > 0) {
      recoveryInstructions.push("Terdapat sheet dengan kolom belum lengkap. Tinjau perbedaan header dan setujui Migrasi Non-Destruktif di panel Wizard.");
    }

    return {
      success: errors.length === 0,
      partialSuccess: anyProgress && errors.length > 0,
      dryRun: dryRun,
      executionMode: "GAS_LIVE",
      timestamp: nowIso,
      executedBy: actorId,
      spreadsheetId: ssAccess.spreadsheetId || spreadsheetId,
      driveParentFolderId: driveAccess.accessible ? driveAccess.folderId : driveParentFolderId,
      requiresMigrationApproval: sheetsNeedingMigration.length > 0 && !allowColumnAppend,
      migrationWarnings: migrationWarnings,
      spreadsheetSummary: {
        existingSheetsFound: existingSheetsFound,
        sheetsCreated: sheetsCreated,
        headersCreatedOrRepaired: headersCreatedOrRepaired,
        sheetsNeedingMigration: sheetsNeedingMigration
      },
      driveSummary: {
        parentFolderVerified: driveRes.parentFolderVerified,
        rootContainerCreated: driveRes.rootContainerCreated,
        rootContainerId: driveRes.rootContainerId,
        foldersCreated: driveRes.foldersCreated,
        foldersExisting: driveRes.foldersExisting,
        accessPermissions: driveRes.accessPermissions
      },
      errors: errors,
      recoveryInstructions: recoveryInstructions,
      statusSnapshot: getInitializationStatus({
        spreadsheetId: ssAccess.spreadsheetId || spreadsheetId,
        driveParentFolderId: driveAccess.accessible ? driveAccess.folderId : driveParentFolderId
      })
    };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Sinkronisasi struktur database secara non-destruktif tanpa mengubah atau menghapus data lama.
 */
function syncDatabaseStructure(params) {
  params = params || {};
  var saved = getSavedSystemConfiguration();
  var spreadsheetId = String(params.spreadsheetId || saved.SPREADSHEET_ID || "").trim();
  var actorId = params.actorId || "SUPER_ADMIN";
  var approveMigration = params.approveMigration === true;

  var ssAccess = validateSpreadsheetAccess(spreadsheetId);
  if (!ssAccess.accessible) {
    return {
      success: false,
      partialSuccess: false,
      error: ssAccess.error,
      recoveryInstructions: ["Pastikan Spreadsheet ID valid dan dapat diakses."]
    };
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var ss = SpreadsheetApp.openById(ssAccess.spreadsheetId);
    var missingRes = createMissingSheets(ss, false);
    var headerRes = ensureSheetHeaders(ss, false, approveMigration);
    var errors = [].concat(missingRes.errors || [], headerRes.errors || []);

    saveWorkspaceConfiguration({
      SPREADSHEET_ID: ssAccess.spreadsheetId
    }, actorId, ss);

    recordBackupAndAuditLog(ss, {
      action: "SYNC_DATABASE_STRUCTURE",
      spreadsheetId: ssAccess.spreadsheetId,
      actorId: actorId,
      actorRole: "SUPER_ADMIN",
      summary: "Sinkronisasi struktur database: +" + missingRes.createdSheets.length + " sheet baru.",
      status: errors.length === 0 ? "SUCCESS" : "PARTIAL_FAILED"
    });

    return {
      success: errors.length === 0,
      partialSuccess: missingRes.createdSheets.length > 0 && errors.length > 0,
      existingSheetsFound: missingRes.existingSheets,
      sheetsCreated: missingRes.createdSheets,
      headersRepaired: headerRes.headersCreatedOrRepaired,
      migrationWarnings: headerRes.migrationWarnings,
      requiresMigrationApproval: (headerRes.migrationWarnings || []).length > 0 && !approveMigration,
      errors: errors,
      statusSnapshot: getInitializationStatus({ spreadsheetId: ssAccess.spreadsheetId })
    };
  } finally {
    lock.releaseLock();
  }
}
