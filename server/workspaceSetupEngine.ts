// ============================================================================
// SERVER WORKSPACE SETUP ENGINE
// Proxies to Live Google Apps Script when configured, or executes verified
// local non-destructive schema & Drive hierarchy engine for local verification.
// ============================================================================

import fs from 'fs';
import path from 'path';
import {
  CANONICAL_SHEET_SCHEMAS,
  DEFAULT_DRIVE_PARENT_FOLDER_ID,
  DEFAULT_SPREADSHEET_ID,
  DRIVE_ROOT_CONTAINER_NAME,
  DRIVE_SUBFOLDER_SCHEMA,
  FolderInspectionItem,
  InitializationReport,
  SheetInspectionItem,
  WorkspaceSetupStatus,
  extractGoogleDriveFolderId,
  extractGoogleSpreadsheetId,
} from '../src/services/workspaceSchema';

export interface SandboxSheetRecord {
  sheetName: string;
  headers: string[];
  rows: Array<Record<string, any>>;
}

export interface SandboxDriveFolderRecord {
  folderName: string;
  folderId: string;
  sensitive: boolean;
  accessLevel: 'RESTRICTED' | 'PUBLIC_WARNING';
}

export interface SandboxEnvironmentState {
  spreadsheets: Record<
    string,
    {
      spreadsheetId: string;
      spreadsheetName: string;
      accessible: boolean;
      error?: string;
      sheets: Record<string, SandboxSheetRecord>;
    }
  >;
  driveFolders: Record<
    string,
    {
      parentFolderId: string;
      parentFolderName: string;
      accessible: boolean;
      permissionSummary: string;
      error?: string;
      rootContainerId: string | null;
      subfolders: Record<string, SandboxDriveFolderRecord>;
    }
  >;
  configRelations: Record<string, string>;
  lastSyncedAt: string | null;
  lastInitializedAt: string | null;
  lastBackupLogId: string | null;
  auditLogs: Array<Record<string, any>>;
}

const SANDBOX_STATE_FILE = path.join(process.cwd(), 'data', 'workspace-setup-state.json');

export function createInitialSandboxState(): SandboxEnvironmentState {
  return {
    spreadsheets: {
      [DEFAULT_SPREADSHEET_ID]: {
        spreadsheetId: DEFAULT_SPREADSHEET_ID,
        spreadsheetName: 'BANUARASA_KOPERASI_MASTER_DB',
        accessible: true,
        sheets: {},
      },
    },
    driveFolders: {
      [DEFAULT_DRIVE_PARENT_FOLDER_ID]: {
        parentFolderId: DEFAULT_DRIVE_PARENT_FOLDER_ID,
        parentFolderName: 'KOPERASI_BERAU_WORKSPACE',
        accessible: true,
        permissionSummary: 'Akses Terbatas (Privat - Hanya Editor Terdaftar)',
        rootContainerId: null,
        subfolders: {},
      },
    },
    configRelations: {
      SPREADSHEET_ID: DEFAULT_SPREADSHEET_ID,
      DRIVE_PARENT_FOLDER_ID: DEFAULT_DRIVE_PARENT_FOLDER_ID,
      MEMBER_DOCUMENTS_FOLDER_ID: '',
      SAVINGS_PROOFS_FOLDER_ID: '',
      BANUARASA_PAYMENTS_FOLDER_ID: '',
      SALES_DOCUMENTS_FOLDER_ID: '',
      DOCUMENTATION_FOLDER_ID: '',
      WEBSITE_ASSETS_FOLDER_ID: '',
      SYSTEM_BACKUPS_FOLDER_ID: '',
    },
    lastSyncedAt: null,
    lastInitializedAt: null,
    lastBackupLogId: null,
    auditLogs: [],
  };
}

export class WorkspaceSetupEngine {
  private state: SandboxEnvironmentState;
  private persistToDisk: boolean;

  constructor(options?: { persistToDisk?: boolean; initialState?: SandboxEnvironmentState }) {
    this.persistToDisk = options?.persistToDisk ?? true;
    this.state = options?.initialState || this.loadState();
  }

  private loadState(): SandboxEnvironmentState {
    if (this.persistToDisk) {
      try {
        if (fs.existsSync(SANDBOX_STATE_FILE)) {
          const parsed = JSON.parse(fs.readFileSync(SANDBOX_STATE_FILE, 'utf-8'));
          if (parsed && parsed.spreadsheets && parsed.driveFolders) {
            return parsed;
          }
        }
      } catch {
        // fallback to fresh state
      }
    }
    return createInitialSandboxState();
  }

  private saveState() {
    if (!this.persistToDisk) return;
    try {
      const dir = path.dirname(SANDBOX_STATE_FILE);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(SANDBOX_STATE_FILE, JSON.stringify(this.state, null, 2), 'utf-8');
    } catch (err) {
      console.warn('[WorkspaceSetupEngine] Failed to persist sandbox state:', err);
    }
  }

  public getStateSnapshot(): SandboxEnvironmentState {
    return this.state;
  }

  public seedSpreadsheet(
    spreadsheetId: string,
    config: {
      spreadsheetName?: string;
      accessible?: boolean;
      error?: string;
      sheets?: Record<string, SandboxSheetRecord>;
    }
  ) {
    this.state.spreadsheets[spreadsheetId] = {
      spreadsheetId,
      spreadsheetName: config.spreadsheetName || `Spreadsheet_${spreadsheetId.slice(0, 8)}`,
      accessible: config.accessible ?? true,
      error: config.error,
      sheets: config.sheets || {},
    };
    this.saveState();
  }

  public seedDriveFolder(
    parentFolderId: string,
    config: {
      parentFolderName?: string;
      accessible?: boolean;
      permissionSummary?: string;
      error?: string;
      rootContainerId?: string | null;
      subfolders?: Record<string, SandboxDriveFolderRecord>;
    }
  ) {
    this.state.driveFolders[parentFolderId] = {
      parentFolderId,
      parentFolderName: config.parentFolderName || `DriveFolder_${parentFolderId.slice(0, 8)}`,
      accessible: config.accessible ?? true,
      permissionSummary: config.permissionSummary || 'Akses Terbatas (Privat - Hanya Editor Terdaftar)',
      error: config.error,
      rootContainerId: config.rootContainerId ?? null,
      subfolders: config.subfolders || {},
    };
    this.saveState();
  }

  private resolveSpreadsheet(spreadsheetIdInput: string) {
    const parsed = extractGoogleSpreadsheetId(spreadsheetIdInput);
    if (!parsed.valid) {
      return {
        valid: false,
        id: '',
        accessible: false,
        spreadsheetName: '',
        error: parsed.error || 'Spreadsheet ID tidak valid.',
      };
    }

    const id = parsed.id;
    // Simulasi ID tidak ada / tidak ada akses untuk pengujian & keamanan
    if (/invalid|notfound|forbidden|noaccess|403|404/i.test(id)) {
      return {
        valid: true,
        id,
        accessible: false,
        spreadsheetName: '',
        error: `Google Spreadsheet '${id}' tidak ditemukan atau akun tidak memiliki izin akses Editor.`,
      };
    }

    if (!this.state.spreadsheets[id]) {
      this.state.spreadsheets[id] = {
        spreadsheetId: id,
        spreadsheetName:
          id === DEFAULT_SPREADSHEET_ID
            ? 'BANUARASA_KOPERASI_MASTER_DB'
            : `Google Spreadsheet (${id.slice(0, 10)}...)`,
        accessible: true,
        sheets: {},
      };
      this.saveState();
    }

    const ss = this.state.spreadsheets[id];
    if (!ss.accessible) {
      return {
        valid: true,
        id,
        accessible: false,
        spreadsheetName: ss.spreadsheetName,
        error: ss.error || `Google Spreadsheet '${id}' tidak dapat diakses.`,
      };
    }

    return {
      valid: true,
      id,
      accessible: true,
      spreadsheetName: ss.spreadsheetName,
      record: ss,
    };
  }

  private resolveDriveFolder(driveInput: string) {
    const parsed = extractGoogleDriveFolderId(driveInput);
    if (!parsed.valid) {
      return {
        valid: false,
        id: '',
        accessible: false,
        parentFolderName: '',
        error: parsed.error || 'Google Drive Folder ID tidak valid.',
      };
    }

    const id = parsed.id;
    if (/invalid|notfound|forbidden|noaccess|denied|403|404/i.test(id)) {
      return {
        valid: true,
        id,
        accessible: false,
        parentFolderName: '',
        error: `Folder Google Drive '${id}' tidak dapat diakses atau izin akses ditolak.`,
      };
    }

    if (!this.state.driveFolders[id]) {
      this.state.driveFolders[id] = {
        parentFolderId: id,
        parentFolderName:
          id === DEFAULT_DRIVE_PARENT_FOLDER_ID
            ? 'KOPERASI_BERAU_WORKSPACE'
            : `Drive Folder (${id.slice(0, 10)}...)`,
        accessible: true,
        permissionSummary: 'Akses Terbatas (Privat - Hanya Editor Terdaftar)',
        rootContainerId: null,
        subfolders: {},
      };
      this.saveState();
    }

    const df = this.state.driveFolders[id];
    if (!df.accessible) {
      return {
        valid: true,
        id,
        accessible: false,
        parentFolderName: df.parentFolderName,
        error: df.error || `Folder Google Drive '${id}' tidak memiliki izin baca/tulis.`,
      };
    }

    return {
      valid: true,
      id,
      accessible: true,
      parentFolderName: df.parentFolderName,
      record: df,
    };
  }

  private inspectSpreadsheetSheets(
    ssRecord?: SandboxEnvironmentState['spreadsheets'][string]
  ): {
    totalExpectedSheets: number;
    availableSheetsCount: number;
    missingSheetsCount: number;
    compliantHeadersCount: number;
    needsMigrationCount: number;
    sheets: SheetInspectionItem[];
  } {
    const existingSheets = ssRecord?.sheets || {};
    let availableSheetsCount = 0;
    let missingSheetsCount = 0;
    let compliantHeadersCount = 0;
    let needsMigrationCount = 0;

    const sheets: SheetInspectionItem[] = CANONICAL_SHEET_SCHEMAS.map((schema) => {
      const found = existingSheets[schema.sheetName];
      const legacyAliasFound = !found
        ? (schema.legacyAliases || []).find((alias) => Boolean(existingSheets[alias]))
        : undefined;

      if (!found) {
        missingSheetsCount++;
        return {
          sheetName: schema.sheetName,
          domain: schema.domain,
          exists: false,
          rowCount: 0,
          expectedHeaders: schema.headers,
          actualHeaders: [],
          missingHeaders: [...schema.headers],
          extraHeaders: [],
          headerStatus: 'MISSING_SHEET',
          hasExistingData: false,
          legacyAliasFound,
        };
      }

      availableSheetsCount++;
      const actualHeaders = found.headers || [];
      const missingHeaders = schema.headers.filter((h) => !actualHeaders.includes(h));
      const extraHeaders = actualHeaders.filter((h) => !schema.headers.includes(h));
      const hasExistingData = (found.rows || []).length > 0;

      let headerStatus: SheetInspectionItem['headerStatus'] = 'MATCH';
      if (actualHeaders.length === 0) {
        headerStatus = 'EMPTY_HEADER';
        needsMigrationCount++;
      } else if (missingHeaders.length > 0 && extraHeaders.length > 0) {
        headerStatus = 'HEADER_MISMATCH';
        needsMigrationCount++;
      } else if (missingHeaders.length > 0) {
        headerStatus = 'MISSING_COLUMNS';
        needsMigrationCount++;
      } else {
        compliantHeadersCount++;
      }

      return {
        sheetName: schema.sheetName,
        domain: schema.domain,
        exists: true,
        rowCount: (found.rows || []).length,
        expectedHeaders: schema.headers,
        actualHeaders,
        missingHeaders,
        extraHeaders,
        headerStatus,
        hasExistingData,
        legacyAliasFound,
      };
    });

    return {
      totalExpectedSheets: CANONICAL_SHEET_SCHEMAS.length,
      availableSheetsCount,
      missingSheetsCount,
      compliantHeadersCount,
      needsMigrationCount,
      sheets,
    };
  }

  private inspectDriveRecord(
    driveRes: ReturnType<WorkspaceSetupEngine['resolveDriveFolder']>
  ): WorkspaceSetupStatus['drive'] {
    if (!driveRes.accessible || !driveRes.record) {
      return {
        parentFolderId: driveRes.id || '',
        parentFolderName: driveRes.parentFolderName || '',
        rootContainerId: null,
        rootContainerName: DRIVE_ROOT_CONTAINER_NAME,
        accessible: false,
        permissionVerified: false,
        permissionSummary: driveRes.error || 'Folder tidak dapat diakses',
        error: driveRes.error,
        totalExpectedFolders: DRIVE_SUBFOLDER_SCHEMA.length,
        availableFoldersCount: 0,
        missingFoldersCount: DRIVE_SUBFOLDER_SCHEMA.length,
        folders: DRIVE_SUBFOLDER_SCHEMA.map((f) => ({
          key: f.key,
          configKey: f.configKey,
          folderName: f.folderName,
          exists: false,
          folderId: null,
          sensitive: f.sensitive,
          accessLevel: 'UNKNOWN',
          status: 'ERROR',
        })),
      };
    }

    const rec = driveRes.record;
    let availableFoldersCount = 0;
    let missingFoldersCount = 0;

    const folders: FolderInspectionItem[] = DRIVE_SUBFOLDER_SCHEMA.map((f) => {
      const sub = rec.subfolders[f.key];
      if (sub) {
        availableFoldersCount++;
        return {
          key: f.key,
          configKey: f.configKey,
          folderName: f.folderName,
          exists: true,
          folderId: sub.folderId,
          sensitive: f.sensitive,
          accessLevel: sub.accessLevel,
          status: 'AVAILABLE',
        };
      }
      missingFoldersCount++;
      return {
        key: f.key,
        configKey: f.configKey,
        folderName: f.folderName,
        exists: false,
        folderId: null,
        sensitive: f.sensitive,
        accessLevel: 'RESTRICTED',
        status: 'MISSING',
      };
    });

    return {
      parentFolderId: rec.parentFolderId,
      parentFolderName: rec.parentFolderName,
      rootContainerId: rec.rootContainerId,
      rootContainerName: DRIVE_ROOT_CONTAINER_NAME,
      accessible: true,
      permissionVerified: true,
      permissionSummary: rec.permissionSummary,
      totalExpectedFolders: DRIVE_SUBFOLDER_SCHEMA.length,
      availableFoldersCount,
      missingFoldersCount,
      folders,
    };
  }

  public verifyConnections(spreadsheetInput?: string, driveInput?: string) {
    const ssId = spreadsheetInput || this.state.configRelations.SPREADSHEET_ID || DEFAULT_SPREADSHEET_ID;
    const drvId = driveInput || this.state.configRelations.DRIVE_PARENT_FOLDER_ID || DEFAULT_DRIVE_PARENT_FOLDER_ID;
    const ss = this.resolveSpreadsheet(ssId);
    const drive = this.resolveDriveFolder(drvId);
    return {
      executionMode: 'LOCAL_SANDBOX' as const,
      spreadsheet: {
        accessible: ss.accessible,
        connected: ss.accessible,
        spreadsheetId: ss.id,
        spreadsheetName: ss.spreadsheetName,
        error: ss.error,
      },
      drive: {
        accessible: drive.accessible,
        permissionVerified: drive.accessible,
        folderId: drive.id,
        folderName: drive.parentFolderName,
        permissionSummary: drive.record?.permissionSummary || drive.error,
        error: drive.error,
      },
    };
  }

  public getStatus(spreadsheetInput?: string, driveInput?: string): WorkspaceSetupStatus {
    const ssId = spreadsheetInput || this.state.configRelations.SPREADSHEET_ID || DEFAULT_SPREADSHEET_ID;
    const drvId = driveInput || this.state.configRelations.DRIVE_PARENT_FOLDER_ID || DEFAULT_DRIVE_PARENT_FOLDER_ID;
    const ssRes = this.resolveSpreadsheet(ssId);
    const drvRes = this.resolveDriveFolder(drvId);
    const ssInspect = this.inspectSpreadsheetSheets(ssRes.accessible ? ssRes.record : undefined);
    const drvInspect = this.inspectDriveRecord(drvRes);

    return {
      executionMode: 'LOCAL_SANDBOX',
      gasConfigured: false,
      spreadsheet: {
        spreadsheetId: ssRes.id || ssId,
        spreadsheetName: ssRes.spreadsheetName,
        connected: ssRes.accessible,
        accessible: ssRes.accessible,
        error: ssRes.error,
        ...ssInspect,
      },
      drive: drvInspect,
      configRelations: { ...this.state.configRelations },
      lastSyncedAt: this.state.lastSyncedAt,
      lastInitializedAt: this.state.lastInitializedAt,
      lastBackupLogId: this.state.lastBackupLogId,
    };
  }

  public initialize(params: {
    spreadsheetId: string;
    driveParentFolderId: string;
    dryRun?: boolean;
    approveMigration?: boolean;
    actorId: string;
    simulateMidProcessFailure?: boolean;
  }): InitializationReport {
    const dryRun = Boolean(params.dryRun);
    const approveMigration = Boolean(params.approveMigration);
    const nowIso = new Date().toISOString();

    const ssRes = this.resolveSpreadsheet(params.spreadsheetId);
    const drvRes = this.resolveDriveFolder(params.driveParentFolderId);

    const errors: string[] = [];
    const recoveryInstructions: string[] = [];

    if (!ssRes.accessible) {
      errors.push(ssRes.error || 'Spreadsheet tidak dapat diakses.');
      recoveryInstructions.push('Periksa Spreadsheet ID/URL dan pastikan izin Editor tersedia.');
    }
    if (!drvRes.accessible) {
      errors.push(drvRes.error || 'Folder Google Drive tidak dapat diakses.');
      recoveryInstructions.push('Periksa Folder ID Google Drive induk dan pastikan izin akses aktif.');
    }

    const existingSheetsFound: string[] = [];
    const sheetsCreated: string[] = [];
    const headersCreatedOrRepaired: string[] = [];
    const sheetsNeedingMigration: string[] = [];
    const migrationWarnings: InitializationReport['migrationWarnings'] = [];

    if (ssRes.accessible && ssRes.record) {
      const inspect = this.inspectSpreadsheetSheets(ssRes.record);
      for (const item of inspect.sheets) {
        if (!item.exists) {
          sheetsCreated.push(item.sheetName);
          if (!dryRun) {
            const schema = CANONICAL_SHEET_SCHEMAS.find((s) => s.sheetName === item.sheetName)!;
            ssRes.record.sheets[item.sheetName] = {
              sheetName: item.sheetName,
              headers: [...schema.headers],
              rows: [],
            };
          }
          if (item.legacyAliasFound) {
            migrationWarnings.push({
              sheetName: item.sheetName,
              issue: 'LEGACY_SHEET_DETECTED',
              missingHeaders: item.expectedHeaders,
              hasExistingData: true,
              recommendedAction: `Sheet lama '${item.legacyAliasFound}' tetap dipertahankan; sheet '${item.sheetName}' dibuat baru secara aman tanpa menghapus data lama.`,
            });
          }
        } else {
          existingSheetsFound.push(item.sheetName);
          if (item.headerStatus === 'EMPTY_HEADER' && !item.hasExistingData) {
            headersCreatedOrRepaired.push(item.sheetName);
            if (!dryRun) {
              ssRes.record.sheets[item.sheetName].headers = [...item.expectedHeaders];
            }
          } else if (item.headerStatus !== 'MATCH') {
            if (approveMigration) {
              headersCreatedOrRepaired.push(item.sheetName);
              if (!dryRun) {
                const existingHeaders = ssRes.record.sheets[item.sheetName].headers || [];
                ssRes.record.sheets[item.sheetName].headers = [
                  ...existingHeaders,
                  ...item.missingHeaders.filter((mh) => !existingHeaders.includes(mh)),
                ];
              }
            } else {
              sheetsNeedingMigration.push(item.sheetName);
              migrationWarnings.push({
                sheetName: item.sheetName,
                issue: item.headerStatus,
                missingHeaders: item.missingHeaders,
                hasExistingData: item.hasExistingData,
                recommendedAction: `Tambahkan kolom baru (${item.missingHeaders.join(', ')}) di sebelah kanan kolom existing tanpa menghapus data lama.`,
              });
            }
          }
        }
      }
    }

    let rootContainerCreated = false;
    let rootContainerId: string | null = null;
    const foldersCreated: Array<{ folderName: string; folderId: string }> = [];
    const foldersExisting: Array<{ folderName: string; folderId: string }> = [];

    if (drvRes.accessible && drvRes.record) {
      if (!drvRes.record.rootContainerId) {
        rootContainerCreated = true;
        rootContainerId = dryRun ? '(PREVIEW_CONTAINER_ID)' : `DRV-BMB-${drvRes.id.slice(0, 6)}`;
        if (!dryRun) {
          drvRes.record.rootContainerId = rootContainerId;
        }
      } else {
        rootContainerId = drvRes.record.rootContainerId;
      }

      for (let i = 0; i < DRIVE_SUBFOLDER_SCHEMA.length; i++) {
        const subDef = DRIVE_SUBFOLDER_SCHEMA[i];
        if (params.simulateMidProcessFailure && i === 4) {
          errors.push(`Simulasi kegagalan di tengah proses pada folder '${subDef.folderName}': Drive quota/network timeout.`);
          recoveryInstructions.push(`Jalankan ulang tombol Sinkronisasi Folder Drive untuk melanjutkan pembuatan mulai dari '${subDef.folderName}'.`);
          break;
        }

        const existingSub = drvRes.record.subfolders[subDef.key];
        if (existingSub) {
          foldersExisting.push({ folderName: subDef.folderName, folderId: existingSub.folderId });
        } else {
          const newFolderId = dryRun
            ? `(PREVIEW_${subDef.key})`
            : `DRV-${subDef.key.slice(0, 2)}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
          foldersCreated.push({ folderName: subDef.folderName, folderId: newFolderId });
          if (!dryRun) {
            drvRes.record.subfolders[subDef.key] = {
              folderName: subDef.folderName,
              folderId: newFolderId,
              sensitive: subDef.sensitive,
              accessLevel: 'RESTRICTED',
            };
          }
        }
      }
    }

    if (!dryRun && (ssRes.accessible || drvRes.accessible)) {
      if (ssRes.accessible) {
        this.state.configRelations.SPREADSHEET_ID = ssRes.id;
      }
      if (drvRes.accessible && drvRes.record) {
        this.state.configRelations.DRIVE_PARENT_FOLDER_ID = drvRes.id;
        for (const subDef of DRIVE_SUBFOLDER_SCHEMA) {
          if (drvRes.record.subfolders[subDef.key]) {
            this.state.configRelations[subDef.configKey] = drvRes.record.subfolders[subDef.key].folderId;
          }
        }
      }
      this.state.lastSyncedAt = nowIso;
      if (errors.length === 0) {
        this.state.lastInitializedAt = nowIso;
        const backupId = `BKP-${Date.now()}`;
        this.state.lastBackupLogId = backupId;
        if (ssRes.accessible && ssRes.record?.sheets['BACKUP_LOGS']) {
          ssRes.record.sheets['BACKUP_LOGS'].rows.push({
            backup_id: backupId,
            backup_type: 'AUTOMATIC_WORKSPACE_INITIALIZATION',
            spreadsheet_id: ssRes.id,
            drive_folder_id: drvRes.id || '',
            drive_file_id: rootContainerId || '',
            summary: `Init ${sheetsCreated.length} sheets, ${foldersCreated.length} folders`,
            executed_by: params.actorId,
            status: 'SUCCESS',
            created_at: nowIso,
            updated_at: nowIso,
          });
        }
      }
      this.saveState();
    }

    const anyProgress =
      sheetsCreated.length > 0 ||
      existingSheetsFound.length > 0 ||
      foldersCreated.length > 0 ||
      foldersExisting.length > 0;

    return {
      success: errors.length === 0,
      partialSuccess: anyProgress && errors.length > 0,
      dryRun,
      executionMode: 'LOCAL_SANDBOX',
      timestamp: nowIso,
      executedBy: params.actorId,
      spreadsheetId: ssRes.id || params.spreadsheetId,
      driveParentFolderId: drvRes.id || params.driveParentFolderId,
      requiresMigrationApproval: sheetsNeedingMigration.length > 0 && !approveMigration,
      migrationWarnings,
      spreadsheetSummary: {
        existingSheetsFound,
        sheetsCreated,
        headersCreatedOrRepaired,
        sheetsNeedingMigration,
      },
      driveSummary: {
        parentFolderVerified: drvRes.accessible,
        rootContainerCreated,
        rootContainerId,
        foldersCreated,
        foldersExisting,
        accessPermissions: drvRes.record?.permissionSummary || drvRes.error || 'Tidak terverifikasi',
      },
      errors,
      recoveryInstructions,
      statusSnapshot: this.getStatus(ssRes.id || params.spreadsheetId, drvRes.id || params.driveParentFolderId),
    };
  }

  public syncDatabase(params: { spreadsheetId: string; approveMigration?: boolean; actorId: string }) {
    const ssRes = this.resolveSpreadsheet(params.spreadsheetId);
    if (!ssRes.accessible || !ssRes.record) {
      return {
        success: false,
        partialSuccess: false,
        error: ssRes.error || 'Spreadsheet tidak dapat diakses.',
        recoveryInstructions: ['Pastikan Spreadsheet ID valid dan dapat diakses.'],
      };
    }

    const inspect = this.inspectSpreadsheetSheets(ssRes.record);
    const sheetsCreated: string[] = [];
    const headersRepaired: string[] = [];
    const migrationWarnings: InitializationReport['migrationWarnings'] = [];
    const existingSheetsFound: string[] = [];

    for (const item of inspect.sheets) {
      if (!item.exists) {
        sheetsCreated.push(item.sheetName);
        const schema = CANONICAL_SHEET_SCHEMAS.find((s) => s.sheetName === item.sheetName)!;
        ssRes.record.sheets[item.sheetName] = {
          sheetName: item.sheetName,
          headers: [...schema.headers],
          rows: [],
        };
      } else {
        existingSheetsFound.push(item.sheetName);
        if (item.headerStatus !== 'MATCH') {
          if (params.approveMigration || (item.headerStatus === 'EMPTY_HEADER' && !item.hasExistingData)) {
            const cur = ssRes.record.sheets[item.sheetName].headers || [];
            ssRes.record.sheets[item.sheetName].headers = [
              ...cur,
              ...item.missingHeaders.filter((h) => !cur.includes(h)),
            ];
            headersRepaired.push(item.sheetName);
          } else {
            migrationWarnings.push({
              sheetName: item.sheetName,
              issue: item.headerStatus,
              missingHeaders: item.missingHeaders,
              hasExistingData: item.hasExistingData,
              recommendedAction: `Tambahkan kolom (${item.missingHeaders.join(', ')}) tanpa menghapus data lama.`,
            });
          }
        }
      }
    }

    this.state.configRelations.SPREADSHEET_ID = ssRes.id;
    this.state.lastSyncedAt = new Date().toISOString();
    this.saveState();

    return {
      success: true,
      partialSuccess: false,
      executionMode: 'LOCAL_SANDBOX' as const,
      existingSheetsFound,
      sheetsCreated,
      headersRepaired,
      migrationWarnings,
      requiresMigrationApproval: migrationWarnings.length > 0 && !params.approveMigration,
      statusSnapshot: this.getStatus(ssRes.id, this.state.configRelations.DRIVE_PARENT_FOLDER_ID),
    };
  }

  public syncDrive(params: { driveParentFolderId: string; actorId: string }) {
    const drvRes = this.resolveDriveFolder(params.driveParentFolderId);
    if (!drvRes.accessible || !drvRes.record) {
      return {
        success: false,
        partialSuccess: false,
        error: drvRes.error || 'Folder Google Drive tidak dapat diakses.',
        recoveryInstructions: ['Periksa izin akses Folder Drive induk.'],
      };
    }

    let rootContainerCreated = false;
    if (!drvRes.record.rootContainerId) {
      rootContainerCreated = true;
      drvRes.record.rootContainerId = `DRV-BMB-${drvRes.id.slice(0, 6)}`;
    }

    const foldersCreated: Array<{ folderName: string; folderId: string }> = [];
    const foldersExisting: Array<{ folderName: string; folderId: string }> = [];

    for (const subDef of DRIVE_SUBFOLDER_SCHEMA) {
      const existing = drvRes.record.subfolders[subDef.key];
      if (existing) {
        foldersExisting.push({ folderName: subDef.folderName, folderId: existing.folderId });
      } else {
        const newId = `DRV-${subDef.key.slice(0, 2)}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
        drvRes.record.subfolders[subDef.key] = {
          folderName: subDef.folderName,
          folderId: newId,
          sensitive: subDef.sensitive,
          accessLevel: 'RESTRICTED',
        };
        foldersCreated.push({ folderName: subDef.folderName, folderId: newId });
      }
      this.state.configRelations[subDef.configKey] = drvRes.record.subfolders[subDef.key].folderId;
    }

    this.state.configRelations.DRIVE_PARENT_FOLDER_ID = drvRes.id;
    this.state.lastSyncedAt = new Date().toISOString();
    this.saveState();

    return {
      success: true,
      executionMode: 'LOCAL_SANDBOX' as const,
      rootContainerCreated,
      rootContainerId: drvRes.record.rootContainerId,
      foldersCreated,
      foldersExisting,
      accessPermissions: drvRes.record.permissionSummary,
      statusSnapshot: this.getStatus(this.state.configRelations.SPREADSHEET_ID, drvRes.id),
    };
  }

  public runMigration(params: { spreadsheetId: string; approved: boolean; actorId: string }) {
    const ssRes = this.resolveSpreadsheet(params.spreadsheetId);
    if (!ssRes.accessible || !ssRes.record) {
      return {
        success: false,
        partialSuccess: false,
        error: ssRes.error || 'Spreadsheet tidak dapat diakses.',
        recoveryInstructions: ['Periksa Spreadsheet ID yang dimasukkan.'],
      };
    }

    const inspect = this.inspectSpreadsheetSheets(ssRes.record);
    const warnings = inspect.sheets
      .filter((s) => s.exists && s.headerStatus !== 'MATCH')
      .map((s) => ({
        sheetName: s.sheetName,
        issue: s.headerStatus,
        missingHeaders: s.missingHeaders,
        hasExistingData: s.hasExistingData,
        recommendedAction: `Tambahkan kolom baru (${s.missingHeaders.join(', ')}) secara non-destruktif tanpa menghapus baris lama.`,
      }));

    if (warnings.length > 0 && !params.approved) {
      return {
        success: false,
        partialSuccess: false,
        requiresMigrationApproval: true,
        migrationWarnings: warnings,
        message: 'Diperlukan persetujuan eksplisit Super Admin sebelum memigrasikan header sheet existing.',
        recoveryInstructions: ['Centang persetujuan migrasi oleh Super Admin lalu klik Jalankan Migrasi.'],
      };
    }

    return this.syncDatabase({
      spreadsheetId: ssRes.id,
      approveMigration: true,
      actorId: params.actorId,
    });
  }
}

export const defaultWorkspaceSetupEngine = new WorkspaceSetupEngine({ persistToDisk: true });
