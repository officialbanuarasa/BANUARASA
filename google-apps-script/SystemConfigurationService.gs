/**
 * ============================================================================
 * SystemConfigurationService.gs
 * Stores sensitive keys/IDs in PropertiesService (Script Properties)
 * and non-sensitive relation metadata in SYSTEM_SETTINGS sheet.
 * ============================================================================
 */

var CONFIG_KEYS = [
  "SPREADSHEET_ID",
  "DRIVE_PARENT_FOLDER_ID",
  "MEMBER_DOCUMENTS_FOLDER_ID",
  "SAVINGS_PROOFS_FOLDER_ID",
  "BANUARASA_PAYMENTS_FOLDER_ID",
  "SALES_DOCUMENTS_FOLDER_ID",
  "DOCUMENTATION_FOLDER_ID",
  "WEBSITE_ASSETS_FOLDER_ID",
  "SYSTEM_BACKUPS_FOLDER_ID"
];

function getSavedSystemConfiguration() {
  var props = PropertiesService.getScriptProperties();
  var out = {};
  for (var i = 0; i < CONFIG_KEYS.length; i++) {
    var k = CONFIG_KEYS[i];
    out[k] = props.getProperty(k) || "";
  }
  out.LAST_SYNCED_AT = props.getProperty("LAST_SYNCED_AT") || "";
  out.LAST_INITIALIZED_AT = props.getProperty("LAST_INITIALIZED_AT") || "";
  out.LAST_BACKUP_LOG_ID = props.getProperty("LAST_BACKUP_LOG_ID") || "";
  return out;
}

/**
 * Menyimpan konfigurasi integrasi secara aman ke Script Properties & SYSTEM_SETTINGS.
 * Tidak menyimpan kredensial rahasia ke sheet publik dan tidak menimpa data lama.
 */
function saveWorkspaceConfiguration(configPayload, actorId, targetSpreadsheet) {
  var props = PropertiesService.getScriptProperties();
  var nowIso = new Date().toISOString();
  var updates = {};

  if (configPayload.SPREADSHEET_ID) {
    updates.SPREADSHEET_ID = String(configPayload.SPREADSHEET_ID).trim();
  }
  if (configPayload.DRIVE_PARENT_FOLDER_ID) {
    updates.DRIVE_PARENT_FOLDER_ID = String(configPayload.DRIVE_PARENT_FOLDER_ID).trim();
  }
  if (configPayload.folderIdsMap) {
    for (var key in configPayload.folderIdsMap) {
      if (CONFIG_KEYS.indexOf(key) !== -1 && configPayload.folderIdsMap[key]) {
        updates[key] = String(configPayload.folderIdsMap[key]).trim();
      }
    }
  }
  updates.LAST_SYNCED_AT = nowIso;
  if (configPayload.isInitialization) {
    updates.LAST_INITIALIZED_AT = nowIso;
  }
  if (configPayload.lastBackupLogId) {
    updates.LAST_BACKUP_LOG_ID = String(configPayload.lastBackupLogId);
  }

  props.setProperties(updates, false);

  // Catat relasi non-sensitif ke sheet SYSTEM_SETTINGS jika tersedia
  try {
    var ss = targetSpreadsheet;
    if (!ss && updates.SPREADSHEET_ID) {
      ss = SpreadsheetApp.openById(updates.SPREADSHEET_ID);
    }
    if (ss) {
      var settingsSheet = ss.getSheetByName("SYSTEM_SETTINGS");
      if (settingsSheet) {
        var existingRows = settingsSheet.getDataRange().getValues();
        var keyRowMap = {};
        for (var r = 1; r < existingRows.length; r++) {
          var existingKey = String(existingRows[r][0] || "").trim();
          if (existingKey) {
            keyRowMap[existingKey] = r + 1;
          }
        }

        for (var k in updates) {
          if (CONFIG_KEYS.indexOf(k) === -1 && k !== "LAST_SYNCED_AT" && k !== "LAST_INITIALIZED_AT") {
            continue;
          }
          var rowValues = [
            k,
            updates[k],
            "WORKSPACE_INTEGRATION",
            "Relasi konfigurasi otomatis Google Spreadsheet / Google Drive",
            false,
            "ACTIVE",
            nowIso,
            nowIso,
            actorId || "SUPER_ADMIN"
          ];
          if (keyRowMap[k]) {
            // Pertahankan created_at asli
            rowValues[6] = existingRows[keyRowMap[k] - 1][6] || nowIso;
            settingsSheet.getRange(keyRowMap[k], 1, 1, 9).setValues([rowValues]);
          } else {
            settingsSheet.appendRow(rowValues);
          }
        }
      }
    }
  } catch (err) {
    Logger.log("[SystemConfigurationService] Non-fatal sync to SYSTEM_SETTINGS: " + err.message);
  }

  return getSavedSystemConfiguration();
}

/**
 * Memeriksa apakah pemanggil memiliki hak akses SUPER_ADMIN dan setupSecret valid (jika disetel).
 */
function assertSuperAdminGasRequest_(body) {
  var role = String((body && (body.actorRole || body.role)) || "").trim().toUpperCase();
  if (role !== "SUPER_ADMIN") {
    throw new Error("Akses ditolak (403): Hanya SUPER_ADMIN yang diizinkan menjalankan inisialisasi atau migrasi database.");
  }
  var configuredSecret = PropertiesService.getScriptProperties().getProperty("SETUP_ADMIN_SECRET");
  if (configuredSecret && String(configuredSecret).trim() !== "") {
    var providedSecret = String((body && body.setupSecret) || "").trim();
    if (providedSecret !== String(configuredSecret).trim()) {
      throw new Error("Akses ditolak (401): Token keamanan SETUP_ADMIN_SECRET tidak valid.");
    }
  }
}
