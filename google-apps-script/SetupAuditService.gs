/**
 * ============================================================================
 * SetupAuditService.gs
 * Writes non-destructive setup, sync & migration records to AUDIT_LOGS & BACKUP_LOGS
 * ============================================================================
 */

function recordBackupAndAuditLog(ss, info) {
  if (!ss) return null;
  var nowIso = new Date().toISOString();
  var backupId = "BKP-" + Date.now();
  var auditId = "AUD-" + Date.now();

  try {
    var backupSheet = ss.getSheetByName("BACKUP_LOGS");
    if (backupSheet) {
      backupSheet.appendRow([
        backupId,
        info.action || "WORKSPACE_SETUP",
        info.spreadsheetId || ss.getId(),
        info.driveFolderId || "",
        info.rootContainerId || "",
        info.summary || "",
        info.actorId || "SUPER_ADMIN",
        info.status || "SUCCESS",
        nowIso,
        nowIso
      ]);
    }
  } catch (bErr) {
    Logger.log("[SetupAuditService] Gagal menulis BACKUP_LOGS: " + bErr.message);
  }

  try {
    var auditSheet = ss.getSheetByName("AUDIT_LOGS");
    if (auditSheet) {
      auditSheet.appendRow([
        auditId,
        nowIso,
        info.actorId || "SUPER_ADMIN",
        info.actorRole || "SUPER_ADMIN",
        info.action || "WORKSPACE_SETUP",
        "SYSTEM_SETUP",
        info.spreadsheetId || ss.getId(),
        info.summary || "",
        "GAS_BACKEND",
        "GoogleAppsScript",
        info.status === "SUCCESS" ? "SUCCESS" : "FAILED",
        info.status || "SUCCESS",
        nowIso,
        nowIso
      ]);
    }
  } catch (aErr) {
    Logger.log("[SetupAuditService] Gagal menulis AUDIT_LOGS: " + aErr.message);
  }

  return backupId;
}
