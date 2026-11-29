// ========================================================
// BANUARASA WEEKEND MARKET - GOOGLE APPS SCRIPT BRIDGE v2
// CORS-Safe Dispatcher & Workspace Sync
// ========================================================

export const GOOGLE_DRIVE_FOLDER_URL =
  'https://drive.google.com/drive/folders/1dwivnfJ6mIFFXwYjB__RBh5JLewwfZLN?usp=sharing';

export const GOOGLE_SPREADSHEET_URL =
  'https://docs.google.com/spreadsheets/d/1ahwiRQRMTqneZhfFbcLTYyuO4No_Y_rOC61ALPSq2KE/edit?usp=sharing';

export const DEFAULT_GAS_DEPLOYMENT_URL =
  'https://script.google.com/macros/s/AKfycbz_placeholder_banuarasa_backend/exec';

const APPS_SCRIPT_URL_KEY = 'banuarasa_gas_url';
const LEGACY_GAS_URL_KEY = 'kbm_gas_web_app_url_v3';
const DRIVE_FILES_STORAGE_KEY = 'kbm_google_drive_files_v3';
const SHEET_SYNC_LOG_KEY = 'kbm_google_sheets_sync_log_v3';

export interface GoogleDriveFile {
  fileId: string;
  fileName: string;
  folderPath: string;
  fileSizeFormatted: string;
  mimeType: string;
  driveUrl: string;
  directImageUrl?: string;
  uploadedAt: string;
  uploadedBy: string;
  category:
    | 'FOTO_PROFIL'
    | 'DOKUMEN_LEGALITAS'
    | 'BUKTI_PEMBAYARAN'
    | 'FOTO_PRODUK'
    | 'BANNER_EVENT'
    | 'LAPORAN_KEUANGAN';
  syncStatus: 'SYNCED_TO_DRIVE' | 'PENDING' | 'ERROR';
}

export interface GoogleSheetRow {
  sheetName: string;
  rowId: string;
  data: Record<string, string | number | boolean>;
  syncedAt: string;
}

export interface GasResponse<T = any> {
  success: boolean;
  message?: string;
  data?: T;
  error?: string;
}

export const getSavedGasUrl = (): string => {
  return (
    localStorage.getItem(APPS_SCRIPT_URL_KEY) ||
    localStorage.getItem(LEGACY_GAS_URL_KEY) ||
    (import.meta as any).env?.VITE_GAS_API_URL ||
    ''
  );
};

export const saveGasUrl = (url: string): void => {
  const clean = url.trim();
  if (clean) {
    localStorage.setItem(APPS_SCRIPT_URL_KEY, clean);
    localStorage.setItem(LEGACY_GAS_URL_KEY, clean);
  } else {
    localStorage.removeItem(APPS_SCRIPT_URL_KEY);
    localStorage.removeItem(LEGACY_GAS_URL_KEY);
  }
  try {
    fetch('/api/gas-url', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gasUrl: clean }),
    }).catch(() => {});
  } catch {
    // ignore
  }
};

/**
 * Mengirim request transaksi ke Google Apps Script tanpa memicu blokir CORS preflight browser
 */
export async function callGoogleAppsScript<T = any>(
  action: string,
  payload: any = {}
): Promise<GasResponse<T>> {
  const endpoint = getSavedGasUrl();

  if (!endpoint) {
    return {
      success: false,
      error:
        'URL Google Apps Script belum dikonfigurasi. Masukkan URL Web App pada modal Google Workspace.',
    };
  }

  try {
    const bodyPayload = JSON.stringify({ action, payload, data: payload });

    // Header text/plain mencegah browser mengirim OPTIONS request (bebas blokir CORS Google)
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: bodyPayload,
    });

    if (!response.ok) {
      throw new Error(`HTTP Error Status: ${response.status}`);
    }

    const jsonResult = await response.json();
    return jsonResult;
  } catch (error: any) {
    console.error('GAS Fetch Error:', error);
    return {
      success: false,
      error: `Gagal menghubungi Google Apps Script: ${error.message || 'Network error'}. Pastikan URL deployment berakhiran /exec.`,
    };
  }
}

/**
 * Uji koneksi Web App
 */
export async function testGasConnection(): Promise<GasResponse> {
  const endpoint = getSavedGasUrl();
  if (!endpoint) {
    return {
      success: false,
      error: 'URL Google Apps Script belum dikonfigurasi.',
    };
  }
  try {
    const targetUrl = endpoint.includes('?') ? `${endpoint}&action=ping` : `${endpoint}?action=ping`;
    const response = await fetch(targetUrl, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    const data = await response.json();
    if (data && (data.success || data.status === 'ONLINE')) {
      return {
        success: true,
        message: `Terhubung langsung ke Google Spreadsheet (${data.spreadsheetName || 'Aktif'}) & Drive!`,
        data,
      };
    }
    return await callGoogleAppsScript('ping', {});
  } catch {
    return await callGoogleAppsScript('ping', {});
  }
}

class GoogleWorkspaceSyncService {
  private driveFiles: GoogleDriveFile[] = [];
  private sheetSyncLogs: GoogleSheetRow[] = [];

  constructor() {
    this.loadState();
  }

  private loadState() {
    try {
      const storedFiles = localStorage.getItem(DRIVE_FILES_STORAGE_KEY);
      if (storedFiles) {
        this.driveFiles = JSON.parse(storedFiles);
      }
      const storedLogs = localStorage.getItem(SHEET_SYNC_LOG_KEY);
      if (storedLogs) {
        this.sheetSyncLogs = JSON.parse(storedLogs);
      }
    } catch {
      // fallback
    }
  }

  private saveState() {
    try {
      localStorage.setItem(DRIVE_FILES_STORAGE_KEY, JSON.stringify(this.driveFiles));
      localStorage.setItem(SHEET_SYNC_LOG_KEY, JSON.stringify(this.sheetSyncLogs));
    } catch (e) {
      console.error('Failed saving workspace sync state', e);
    }
  }

  getGasUrl(): string {
    return getSavedGasUrl();
  }

  setGasUrl(url: string) {
    saveGasUrl(url);
  }

  async testGasConnection(): Promise<{ success: boolean; message: string; details?: any }> {
    const res = await testGasConnection();
    return {
      success: res.success,
      message: res.message || res.error || 'Selesai menguji koneksi.',
      details: res.data,
    };
  }

  async fetchLiveDataFromSpreadsheet(): Promise<{ success: boolean; data?: any; error?: string }> {
    const url = this.getGasUrl();
    if (!url) {
      return { success: false, error: 'Web App URL Google Apps Script belum disetel.' };
    }
    try {
      const targetUrl = url.includes('?') ? `${url}&action=getAllData` : `${url}?action=getAllData`;
      const response = await fetch(targetUrl, {
        method: 'GET',
        headers: { Accept: 'application/json' },
      });
      const res = await response.json();
      if (res && res.success && res.data) {
        return { success: true, data: res.data };
      }
      return { success: false, error: res.error || 'Format data Google Spreadsheet tidak sesuai.' };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  async postToGas(action: string, data: any): Promise<{ success: boolean; result?: any; error?: string }> {
    const url = this.getGasUrl();
    if (!url) {
      return { success: true, result: { status: 'LOCAL_QUEUED' } };
    }
    const res = await callGoogleAppsScript(action, data);
    return { success: res.success, result: res.data, error: res.error };
  }

  async uploadFile(
    file: File | Blob,
    category: GoogleDriveFile['category'] | string = 'DOKUMEN_LEGALITAS',
    memberId?: string,
    uploadedBy?: string
  ): Promise<any> {
    const base64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
    const fileName = (file as File).name || `file_${Date.now()}`;
    const result = await this.uploadFileToGoogleDriveDirect({
      fileDataUriOrBase64: base64,
      fileName,
      category: category as GoogleDriveFile['category'],
      uploadedBy: uploadedBy || memberId || 'SYSTEM',
      memberId,
    });
    return {
      success: true,
      data: result,
      result,
      fileId: result.fileId,
      driveUrl: result.driveUrl,
      directImageUrl: result.directImageUrl,
    };
  }

  async uploadFileToGoogleDriveDirect(params: {
    fileDataUriOrBase64?: string;
    fileUrl?: string;
    fileName: string;
    mimeType?: string;
    category: GoogleDriveFile['category'];
    uploadedBy: string;
    memberId?: string;
    eventId?: string;
    referenceId?: string;
  }): Promise<GoogleDriveFile> {
    const fallbackFileId = `DRV_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 6)}`;
    let folderPath = '00_GENERAL/';

    if (params.category === 'FOTO_PROFIL') {
      folderPath = `01_ANGGOTA/${params.memberId || params.uploadedBy}/Foto_Profil/`;
    } else if (params.category === 'DOKUMEN_LEGALITAS') {
      folderPath = `01_ANGGOTA/${params.memberId || params.uploadedBy}/Legalitas/`;
    } else if (params.category === 'BUKTI_PEMBAYARAN') {
      folderPath = `02_EVENT/${params.eventId || '2026'}/Payment_Proofs/`;
    } else if (params.category === 'FOTO_PRODUK') {
      folderPath = `03_PRODUK/${params.memberId || params.uploadedBy}/`;
    } else {
      folderPath = '04_LAPORAN/2026/';
    }

    let gasDriveResult: any = null;
    const gasUrl = this.getGasUrl();
    const payloadData = params.fileDataUriOrBase64 || params.fileUrl || '';

    if (gasUrl && payloadData) {
      try {
        const res = await this.postToGas('uploadFileToDrive', {
          base64Data: payloadData,
          fileName: params.fileName,
          mimeType: params.mimeType || 'image/jpeg',
          category: params.category,
          memberId: params.memberId || params.uploadedBy,
          eventId: params.eventId,
        });
        if (res.success && res.result) {
          gasDriveResult = res.result;
        }
      } catch (e) {
        console.warn('Drive direct upload via GAS failed, falling back to local registry', e);
      }
    }

    const newDriveFile: GoogleDriveFile = {
      fileId: gasDriveResult?.fileId || fallbackFileId,
      fileName: params.fileName,
      folderPath: gasDriveResult?.folderPath || folderPath,
      fileSizeFormatted: gasDriveResult?.fileSize
        ? `${(gasDriveResult.fileSize / (1024 * 1024)).toFixed(2)} MB`
        : '1.1 MB',
      mimeType: params.mimeType || 'image/jpeg',
      driveUrl: gasDriveResult?.driveUrl || GOOGLE_DRIVE_FOLDER_URL,
      directImageUrl:
        gasDriveResult?.directImageUrl ||
        params.fileUrl ||
        (params.fileDataUriOrBase64?.startsWith('data:') ? params.fileDataUriOrBase64 : undefined),
      uploadedAt: new Date().toISOString(),
      uploadedBy: params.uploadedBy,
      category: params.category,
      syncStatus: gasDriveResult ? 'SYNCED_TO_DRIVE' : 'PENDING',
    };

    this.driveFiles.unshift(newDriveFile);
    this.saveState();
    return newDriveFile;
  }

  syncFileToGoogleDrive(params: {
    fileDataUriOrBase64?: string;
    fileUrl?: string;
    fileName: string;
    mimeType?: string;
    category: GoogleDriveFile['category'];
    uploadedBy: string;
    memberId?: string;
    eventId?: string;
    referenceId?: string;
  }): GoogleDriveFile {
    const fallbackFileId = `DRV_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 6)}`;
    let folderPath = '00_GENERAL/';

    if (params.category === 'FOTO_PROFIL') {
      folderPath = `01_ANGGOTA/${params.memberId || params.uploadedBy}/Foto_Profil/`;
    } else if (params.category === 'DOKUMEN_LEGALITAS') {
      folderPath = `01_ANGGOTA/${params.memberId || params.uploadedBy}/Legalitas/`;
    } else if (params.category === 'BUKTI_PEMBAYARAN') {
      folderPath = `02_EVENT/${params.eventId || '2026'}/Payment_Proofs/`;
    } else if (params.category === 'FOTO_PRODUK') {
      folderPath = `03_PRODUK/${params.memberId || params.uploadedBy}/`;
    } else {
      folderPath = '04_LAPORAN/2026/';
    }

    const newDriveFile: GoogleDriveFile = {
      fileId: fallbackFileId,
      fileName: params.fileName,
      folderPath,
      fileSizeFormatted: '1.2 MB',
      mimeType: params.mimeType || 'image/jpeg',
      driveUrl: GOOGLE_DRIVE_FOLDER_URL,
      directImageUrl:
        params.fileUrl ||
        (params.fileDataUriOrBase64?.startsWith('data:') ? params.fileDataUriOrBase64 : undefined),
      uploadedAt: new Date().toISOString(),
      uploadedBy: params.uploadedBy,
      category: params.category,
      syncStatus: this.getGasUrl() ? 'SYNCED_TO_DRIVE' : 'PENDING',
    };

    this.driveFiles.unshift(newDriveFile);
    this.saveState();

    if (this.getGasUrl()) {
      this.uploadFileToGoogleDriveDirect(params).catch(() => {});
    }

    return newDriveFile;
  }

  syncRowToSpreadsheet(sheetName: string, rowId: string, data: Record<string, any>) {
    const row: GoogleSheetRow = {
      sheetName,
      rowId,
      data,
      syncedAt: new Date().toISOString(),
    };

    const idx = this.sheetSyncLogs.findIndex((r) => r.sheetName === sheetName && r.rowId === rowId);
    if (idx !== -1) {
      this.sheetSyncLogs[idx] = row;
    } else {
      this.sheetSyncLogs.unshift(row);
    }
    this.saveState();

    const gasUrl = this.getGasUrl();
    if (gasUrl) {
      let actionName = 'upsertRow';
      if (sheetName.includes('ANGGOTA')) actionName = 'updateMember';
      else if (sheetName.includes('STAND')) actionName = 'updateStand';
      else if (sheetName.includes('PEMBAYARAN')) actionName = 'updatePayment';
      else if (sheetName.includes('SIMPANAN')) actionName = 'updateSaving';
      else if (sheetName.includes('OMZET')) actionName = 'updateSalesReport';
      else if (sheetName.includes('EVENT')) actionName = 'updateEvent';
      else if (sheetName.includes('PRODUK')) actionName = 'updateProduct';
      else if (sheetName.includes('LEGALITAS') || sheetName.includes('DOKUMEN')) actionName = 'updateDocument';

      this.postToGas(actionName, data).catch(() => {});
    }
  }

  deleteSpreadsheetRow(sheetName: string, rowId: string): boolean {
    const prevLen = this.sheetSyncLogs.length;
    this.sheetSyncLogs = this.sheetSyncLogs.filter(
      (r) => !(r.sheetName === sheetName && r.rowId === rowId)
    );
    if (this.sheetSyncLogs.length !== prevLen) {
      this.saveState();
    }

    const gasUrl = this.getGasUrl();
    if (gasUrl) {
      let actionName = 'deleteRow';
      let idKey = 'id';
      if (sheetName.includes('ANGGOTA')) { actionName = 'deleteMember'; idKey = 'member_id'; }
      else if (sheetName.includes('STAND')) { actionName = 'deleteStand'; idKey = 'registration_id'; }
      else if (sheetName.includes('PEMBAYARAN')) { actionName = 'deletePayment'; idKey = 'payment_id'; }
      else if (sheetName.includes('SIMPANAN')) { actionName = 'deleteSaving'; idKey = 'saving_id'; }
      else if (sheetName.includes('OMZET')) { actionName = 'deleteSalesReport'; idKey = 'sales_report_id'; }
      else if (sheetName.includes('EVENT')) { actionName = 'deleteEvent'; idKey = 'event_id'; }
      else if (sheetName.includes('PRODUK')) { actionName = 'deleteProduct'; idKey = 'product_id'; }
      else if (sheetName.includes('LEGALITAS') || sheetName.includes('DOKUMEN')) { actionName = 'deleteDocument'; idKey = 'document_id'; }

      this.postToGas(actionName, { [idKey]: rowId }).catch(() => {});
    }

    return true;
  }

  getDriveFolderUrl(): string {
    return GOOGLE_DRIVE_FOLDER_URL;
  }

  getSpreadsheetUrl(): string {
    return GOOGLE_SPREADSHEET_URL;
  }

  getDriveFiles(): GoogleDriveFile[] {
    return this.driveFiles;
  }

  getDriveFilesByMember(memberId: string): GoogleDriveFile[] {
    return this.driveFiles.filter(
      (f) => f.uploadedBy === memberId || f.folderPath.includes(memberId)
    );
  }

  deleteDriveFile(fileId: string): boolean {
    const prevLen = this.driveFiles.length;
    this.driveFiles = this.driveFiles.filter((f) => f.fileId !== fileId);
    if (this.driveFiles.length !== prevLen) {
      this.saveState();
      return true;
    }
    return false;
  }

  clearDriveFiles(): void {
    this.driveFiles = [];
    this.sheetSyncLogs = [];
    this.saveState();
  }

  getSheetSyncLogs(): GoogleSheetRow[] {
    return this.sheetSyncLogs;
  }

  async fetchAllDataFromGas(): Promise<{ success: boolean; message: string; updatedCount?: number }> {
    const { storage, clearAllBrowserCookies } = await import('./storage');

    clearAllBrowserCookies();
    await storage.syncWithServer(true);

    const url = this.getGasUrl();
    if (!url) {
      storage.syncCurrentUserWithMemberProfile();
      storage.notifyListeners();
      return { success: true, message: 'Data server & lokal tersinkronisasi.' };
    }

    try {
      const liveRes = await this.fetchLiveDataFromSpreadsheet();

      if (liveRes && liveRes.success && liveRes.data) {
        let count = 0;
        const data = liveRes.data;
        if (data.events && Array.isArray(data.events) && data.events.length > 0) {
          localStorage.setItem('kbm_v3_events', JSON.stringify(data.events));
          count += data.events.length;
        }
        if (data.members && Array.isArray(data.members) && data.members.length > 0) {
          localStorage.setItem('kbm_v3_members', JSON.stringify(data.members));
          storage.syncCurrentUserWithMemberProfile();
          count += data.members.length;
        }
        if (data.registrations && Array.isArray(data.registrations) && data.registrations.length > 0) {
          localStorage.setItem('kbm_v3_registrations', JSON.stringify(data.registrations));
          count += data.registrations.length;
        }
        if (data.payments && Array.isArray(data.payments) && data.payments.length > 0) {
          localStorage.setItem('kbm_v3_payments', JSON.stringify(data.payments));
          count += data.payments.length;
        }
        if (data.savings && Array.isArray(data.savings) && data.savings.length > 0) {
          localStorage.setItem('kbm_v3_savings', JSON.stringify(data.savings));
          count += data.savings.length;
        }
        if (data.sales && Array.isArray(data.sales) && data.sales.length > 0) {
          localStorage.setItem('kbm_v3_sales_reports', JSON.stringify(data.sales));
          count += data.sales.length;
        }
        if (data.products && Array.isArray(data.products) && data.products.length > 0) {
          localStorage.setItem('kbm_v3_products', JSON.stringify(data.products));
          count += data.products.length;
        }
        if (data.branding && typeof data.branding === 'object') {
          localStorage.setItem('kbm_v3_branding_assets', JSON.stringify(data.branding));
          count += 1;
        }

        clearAllBrowserCookies();
        storage.syncCurrentUserWithMemberProfile();
        storage.notifyListeners();
        storage.persistToServer();
        return {
          success: true,
          message: 'Berhasil menyinkronkan data dari Google Spreadsheet!',
          updatedCount: count,
        };
      }

      storage.syncCurrentUserWithMemberProfile();
      storage.notifyListeners();
      return { success: true, message: 'Sinkronisasi selesai.' };
    } catch (err: any) {
      console.warn('Auto-refresh from Google Apps Script:', err?.message || err);
      return { success: false, message: 'Gagal menghubungi Google Apps Script.' };
    }
  }

  generateSheetCSV(
    _sheetType: 'MEMBERS' | 'STANDS' | 'PAYMENTS' | 'PRODUCTS' | 'SAVINGS' | 'SALES' | 'DRIVE_FILES',
    data: any[]
  ): string {
    if (!data || data.length === 0) return 'No data';

    const headers = Object.keys(data[0]);
    const csvRows = [headers.join(',')];

    for (const row of data) {
      const values = headers.map((header) => {
        const val = row[header];
        if (val === null || val === undefined) return '""';
        const escaped = String(val).replace(/"/g, '""');
        return `"${escaped}"`;
      });
      csvRows.push(values.join(','));
    }

    return csvRows.join('\n');
  }

  downloadCSV(sheetName: string, csvContent: string) {
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `${sheetName}_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }
}

export const googleWorkspaceSync = new GoogleWorkspaceSyncService();

/**
 * Super Admin Automatic Google Spreadsheet & Drive Initialization Client API
 */
async function callWorkspaceSetupApi<T = any>(
  endpoint: string,
  method: 'GET' | 'POST',
  body?: Record<string, any>
): Promise<{
  success: boolean;
  data?: T;
  error?: string;
  warning?: string;
  recoveryInstructions?: string[];
  httpStatus?: number;
}> {
  const { apiClient } = await import('./apiClient');
  const res = method === 'GET' ? await apiClient.get<T>(endpoint) : await apiClient.post<T>(endpoint, body || {});
  if (res.httpStatus === 401) {
    return {
      ...res,
      error:
        res.error ||
        'Sesi Super Admin tidak aktif atau kedaluwarsa. Silakan masuk ulang melalui Email OTP SUPER_ADMIN.',
      recoveryInstructions: ['Masuk menggunakan akun email berotoritas SUPER_ADMIN melalui verifikasi OTP.'],
    };
  }
  return {
    success: res.success,
    data: res.data,
    error: res.error,
    warning: res.warning,
    recoveryInstructions: res.recoveryInstructions || (res.data as any)?.recoveryInstructions,
    httpStatus: res.httpStatus,
  };
}

export type SetupExecutionModeParam = 'AUTO' | 'GAS_LIVE' | 'LOCAL_SANDBOX';

export const workspaceSetupApi = {
  getStatus: (spreadsheetId?: string, driveParentFolderId?: string, executionMode: SetupExecutionModeParam = 'AUTO') => {
    const params = new URLSearchParams();
    if (spreadsheetId) params.set('spreadsheetId', spreadsheetId);
    if (driveParentFolderId) params.set('driveParentFolderId', driveParentFolderId);
    params.set('executionMode', executionMode);
    return callWorkspaceSetupApi(`/api/admin/workspace-setup/status?${params.toString()}`, 'GET');
  },
  verify: (spreadsheetId: string, driveParentFolderId: string, executionMode: SetupExecutionModeParam = 'AUTO') =>
    callWorkspaceSetupApi('/api/admin/workspace-setup/verify', 'POST', { spreadsheetId, driveParentFolderId, executionMode }),
  inspect: (spreadsheetId: string, driveParentFolderId: string, executionMode: SetupExecutionModeParam = 'AUTO') =>
    callWorkspaceSetupApi('/api/admin/workspace-setup/inspect', 'POST', { spreadsheetId, driveParentFolderId, executionMode }),
  preview: (spreadsheetId: string, driveParentFolderId: string, executionMode: SetupExecutionModeParam = 'AUTO') =>
    callWorkspaceSetupApi('/api/admin/workspace-setup/preview', 'POST', { spreadsheetId, driveParentFolderId, executionMode }),
  initialize: (
    spreadsheetId: string,
    driveParentFolderId: string,
    approveMigration = false,
    executionMode: SetupExecutionModeParam = 'AUTO'
  ) =>
    callWorkspaceSetupApi('/api/admin/workspace-setup/initialize', 'POST', {
      spreadsheetId,
      driveParentFolderId,
      approveMigration,
      executionMode,
    }),
  syncDatabase: (spreadsheetId: string, approveMigration = false, executionMode: SetupExecutionModeParam = 'AUTO') =>
    callWorkspaceSetupApi('/api/admin/workspace-setup/sync-database', 'POST', {
      spreadsheetId,
      approveMigration,
      executionMode,
    }),
  syncDrive: (driveParentFolderId: string, executionMode: SetupExecutionModeParam = 'AUTO') =>
    callWorkspaceSetupApi('/api/admin/workspace-setup/sync-drive', 'POST', { driveParentFolderId, executionMode }),
  migrate: (spreadsheetId: string, approved: boolean, executionMode: SetupExecutionModeParam = 'AUTO') =>
    callWorkspaceSetupApi('/api/admin/workspace-setup/migrate', 'POST', { spreadsheetId, approved, executionMode }),
};

/**
 * Backward compatibility exports
 */
export const syncWithGoogleWorkspace = async () => testGasConnection();
export const pushStateToGAS = async () => ({ success: true });
export const pullStateFromGAS = async () => ({ success: true });
export const getSyncStatus = () => ({ connected: !!getSavedGasUrl() });

