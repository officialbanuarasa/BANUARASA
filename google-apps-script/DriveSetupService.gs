/**
 * ============================================================================
 * DriveSetupService.gs
 * Idempotent & Private-by-Default Google Drive Hierarchy Provisioning
 * BERAU_MELANGKAH_BERSAMA/ + 7 Subfolders
 * ============================================================================
 */

var DRIVE_ROOT_CONTAINER_NAME = "BERAU_MELANGKAH_BERSAMA";

var DRIVE_SUBFOLDERS_DEF = [
  { key: "01_MEMBER_DOCUMENTS", configKey: "MEMBER_DOCUMENTS_FOLDER_ID", sensitive: true },
  { key: "02_SAVINGS_PROOFS", configKey: "SAVINGS_PROOFS_FOLDER_ID", sensitive: true },
  { key: "03_BANUARASA_PAYMENTS", configKey: "BANUARASA_PAYMENTS_FOLDER_ID", sensitive: true },
  { key: "04_SALES_DOCUMENTS", configKey: "SALES_DOCUMENTS_FOLDER_ID", sensitive: true },
  { key: "05_DOCUMENTATION", configKey: "DOCUMENTATION_FOLDER_ID", sensitive: false },
  { key: "06_WEBSITE_ASSETS", configKey: "WEBSITE_ASSETS_FOLDER_ID", sensitive: false },
  { key: "07_SYSTEM_BACKUPS", configKey: "SYSTEM_BACKUPS_FOLDER_ID", sensitive: true }
];

/**
 * Validasi akses folder induk Google Drive tanpa mengubah izin akses folder.
 */
function validateDriveAccess(parentFolderId) {
  var cleanId = String(parentFolderId || "").trim();
  if (!cleanId) {
    return {
      accessible: false,
      permissionVerified: false,
      error: "Google Drive Folder ID induk belum ditentukan."
    };
  }

  try {
    var folder = DriveApp.getFolderById(cleanId);
    var folderName = folder.getName();
    var accessLevel = "RESTRICTED";
    var permissionSummary = "Akses Terbatas (Privat - Sesuai Kebijakan Keamanan)";

    try {
      var sharingAccess = folder.getSharingAccess();
      if (sharingAccess === DriveApp.Access.ANYONE || sharingAccess === DriveApp.Access.ANYONE_WITH_LINK) {
        accessLevel = "PUBLIC_WARNING";
        permissionSummary = "PERINGATAN: Folder induk saat ini terbuka via link publik. Sistem tidak mengubah izin folder secara otomatis; pastikan dokumen anggota tetap terlindungi.";
      }
    } catch (permCheckErr) {
      accessLevel = "UNKNOWN";
      permissionSummary = "Akses folder terverifikasi baca/tulis oleh akun Apps Script.";
    }

    return {
      accessible: true,
      permissionVerified: true,
      folderId: folder.getId(),
      folderName: folderName,
      accessLevel: accessLevel,
      permissionSummary: permissionSummary
    };
  } catch (err) {
    return {
      accessible: false,
      permissionVerified: false,
      folderId: cleanId,
      error: "Folder Google Drive tidak dapat diakses (" + err.message + "). Pastikan Folder ID benar dan akun Apps Script memiliki izin Editor."
    };
  }
}

/**
 * Membantu mencari folder anak berdasarkan nama tanpa membuat duplikat.
 */
function findChildFolderByName_(parentFolder, name) {
  var folders = parentFolder.getFoldersByName(name);
  if (folders.hasNext()) {
    return folders.next();
  }
  return null;
}

/**
 * Inspeksi struktur folder yang ada saat ini (read-only).
 */
function inspectDriveFolderStructure(parentFolderId) {
  var access = validateDriveAccess(parentFolderId);
  if (!access.accessible) {
    return {
      accessible: false,
      permissionVerified: false,
      permissionSummary: access.error,
      error: access.error,
      parentFolderId: parentFolderId,
      parentFolderName: "",
      rootContainerId: null,
      rootContainerName: DRIVE_ROOT_CONTAINER_NAME,
      totalExpectedFolders: DRIVE_SUBFOLDERS_DEF.length,
      availableFoldersCount: 0,
      missingFoldersCount: DRIVE_SUBFOLDERS_DEF.length,
      folders: DRIVE_SUBFOLDERS_DEF.map(function(f) {
        return {
          key: f.key,
          configKey: f.configKey,
          folderName: f.key,
          exists: false,
          folderId: null,
          sensitive: f.sensitive,
          accessLevel: "UNKNOWN",
          status: "ERROR"
        };
      })
    };
  }

  var parentFolder = DriveApp.getFolderById(access.folderId);
  var container = findChildFolderByName_(parentFolder, DRIVE_ROOT_CONTAINER_NAME);

  var foldersStatus = [];
  var availableCount = 0;
  var missingCount = 0;

  for (var i = 0; i < DRIVE_SUBFOLDERS_DEF.length; i++) {
    var def = DRIVE_SUBFOLDERS_DEF[i];
    var sub = container ? findChildFolderByName_(container, def.key) : null;
    if (sub) {
      availableCount++;
      var subAccessLevel = "RESTRICTED";
      try {
        var sa = sub.getSharingAccess();
        if (sa === DriveApp.Access.ANYONE || sa === DriveApp.Access.ANYONE_WITH_LINK) {
          subAccessLevel = "PUBLIC_WARNING";
        }
      } catch (e) {
        subAccessLevel = "RESTRICTED";
      }
      foldersStatus.push({
        key: def.key,
        configKey: def.configKey,
        folderName: def.key,
        exists: true,
        folderId: sub.getId(),
        sensitive: def.sensitive,
        accessLevel: subAccessLevel,
        status: "AVAILABLE"
      });
    } else {
      missingCount++;
      foldersStatus.push({
        key: def.key,
        configKey: def.configKey,
        folderName: def.key,
        exists: false,
        folderId: null,
        sensitive: def.sensitive,
        accessLevel: "RESTRICTED",
        status: "MISSING"
      });
    }
  }

  return {
    accessible: true,
    permissionVerified: access.permissionVerified,
    permissionSummary: access.permissionSummary,
    parentFolderId: access.folderId,
    parentFolderName: access.folderName,
    rootContainerId: container ? container.getId() : null,
    rootContainerName: DRIVE_ROOT_CONTAINER_NAME,
    totalExpectedFolders: DRIVE_SUBFOLDERS_DEF.length,
    availableFoldersCount: availableCount,
    missingFoldersCount: missingCount,
    folders: foldersStatus
  };
}

/**
 * Membuat struktur folder BERAU_MELANGKAH_BERSAMA/ dan 7 subfolder secara idempotent.
 * TIDAK PERNAH mengubah izin folder menjadi publik (ANYONE_WITH_LINK).
 */
function createDriveFolderStructure(parentFolderId, dryRun) {
  var access = validateDriveAccess(parentFolderId);
  if (!access.accessible) {
    return {
      success: false,
      parentFolderVerified: false,
      rootContainerCreated: false,
      rootContainerId: null,
      foldersCreated: [],
      foldersExisting: [],
      folderIdsMap: {},
      accessPermissions: access.error,
      errors: [access.error]
    };
  }

  var parentFolder = DriveApp.getFolderById(access.folderId);
  var container = findChildFolderByName_(parentFolder, DRIVE_ROOT_CONTAINER_NAME);
  var rootContainerCreated = false;
  var foldersCreated = [];
  var foldersExisting = [];
  var folderIdsMap = {};
  var errors = [];

  try {
    if (!container) {
      rootContainerCreated = true;
      if (!dryRun) {
        container = parentFolder.createFolder(DRIVE_ROOT_CONTAINER_NAME);
      }
    }

    for (var i = 0; i < DRIVE_SUBFOLDERS_DEF.length; i++) {
      var def = DRIVE_SUBFOLDERS_DEF[i];
      try {
        var existingSub = container ? findChildFolderByName_(container, def.key) : null;
        if (existingSub) {
          var exId = existingSub.getId();
          foldersExisting.push({ folderName: def.key, folderId: exId });
          folderIdsMap[def.configKey] = exId;
        } else {
          if (!dryRun && container) {
            var createdSub = container.createFolder(def.key);
            var newId = createdSub.getId();
            foldersCreated.push({ folderName: def.key, folderId: newId });
            folderIdsMap[def.configKey] = newId;
          } else {
            foldersCreated.push({ folderName: def.key, folderId: "(PREVIEW_NEW_FOLDER)" });
          }
        }
      } catch (subErr) {
        errors.push("Gagal membuat subfolder '" + def.key + "': " + subErr.message);
      }
    }
  } catch (err) {
    errors.push("Gagal memproses folder utama '" + DRIVE_ROOT_CONTAINER_NAME + "': " + err.message);
  }

  return {
    success: errors.length === 0,
    parentFolderVerified: true,
    rootContainerCreated: rootContainerCreated,
    rootContainerId: container ? container.getId() : null,
    foldersCreated: foldersCreated,
    foldersExisting: foldersExisting,
    folderIdsMap: folderIdsMap,
    accessPermissions: access.permissionSummary,
    errors: errors
  };
}

/**
 * Mengambil peta Folder ID yang tersimpan di konfigurasi atau langsung dari Drive.
 */
function getDriveFolderIds(parentFolderId) {
  var saved = getSavedSystemConfiguration();
  var result = {};
  for (var i = 0; i < DRIVE_SUBFOLDERS_DEF.length; i++) {
    var key = DRIVE_SUBFOLDERS_DEF[i].configKey;
    if (saved[key]) {
      result[key] = saved[key];
    }
  }

  if (parentFolderId) {
    var inspection = inspectDriveFolderStructure(parentFolderId);
    if (inspection.accessible) {
      for (var j = 0; j < inspection.folders.length; j++) {
        var item = inspection.folders[j];
        if (item.folderId) {
          result[item.configKey] = item.folderId;
        }
      }
    }
  }

  return result;
}

/**
 * Sinkronisasi struktur folder Drive (membuat yang hilang tanpa menduplikasi folder existing).
 */
function syncDriveStructure(parentFolderId) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var result = createDriveFolderStructure(parentFolderId, false);
    if (result.success) {
      saveWorkspaceConfiguration({
        DRIVE_PARENT_FOLDER_ID: parentFolderId,
        folderIdsMap: result.folderIdsMap
      }, "SUPER_ADMIN");
    }
    return result;
  } finally {
    lock.releaseLock();
  }
}
