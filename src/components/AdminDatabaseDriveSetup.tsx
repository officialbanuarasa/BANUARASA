import React, { useState, useEffect, useCallback } from 'react';
import {
  CANONICAL_SHEET_SCHEMAS,
  DEFAULT_DRIVE_PARENT_FOLDER_ID,
  DEFAULT_SPREADSHEET_ID,
  DRIVE_ROOT_CONTAINER_NAME,
  InitializationReport,
  WorkspaceSetupStatus,
  extractGoogleDriveFolderId,
  extractGoogleSpreadsheetId,
} from '../services/workspaceSchema';
import {
  GOOGLE_DRIVE_FOLDER_URL,
  GOOGLE_SPREADSHEET_URL,
  SetupExecutionModeParam,
  workspaceSetupApi,
} from '../services/googleWorkspaceSync';
import { UserRole } from '../types';
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  Database,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  Folder,
  FolderCheck,
  FolderPlus,
  Lock,
  Play,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Table2,
  Wrench,
  XCircle,
} from 'lucide-react';

interface AdminDatabaseDriveSetupProps {
  userRole: UserRole;
  onOpenGoogleWorkspaceModal?: () => void;
}

export const AdminDatabaseDriveSetup: React.FC<AdminDatabaseDriveSetupProps> = ({
  userRole,
  onOpenGoogleWorkspaceModal,
}) => {
  const [spreadsheetInput, setSpreadsheetInput] = useState<string>(DEFAULT_SPREADSHEET_ID);
  const [driveInput, setDriveInput] = useState<string>(DEFAULT_DRIVE_PARENT_FOLDER_ID);
  const [executionMode, setExecutionMode] = useState<SetupExecutionModeParam>('AUTO');

  const [status, setStatus] = useState<WorkspaceSetupStatus | null>(null);
  const [report, setReport] = useState<InitializationReport | null>(null);
  const [migrationApprovalChecked, setMigrationApprovalChecked] = useState(false);

  const [isLoading, setIsLoading] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'warning' | 'error' | 'info';
    title: string;
    message: string;
    recovery?: string[];
  } | null>(null);

  const [sheetSearch, setSheetSearch] = useState('');
  const [sheetFilter, setSheetFilter] = useState<'ALL' | 'AVAILABLE' | 'MISSING' | 'NEEDS_MIGRATION'>('ALL');
  const [showAllSheets, setShowAllSheets] = useState(true);

  const isSuperAdmin = userRole === 'SUPER_ADMIN';

  const loadStatus = useCallback(async () => {
    if (!isSuperAdmin) return;
    setIsLoading(true);
    const res = await workspaceSetupApi.getStatus(spreadsheetInput, driveInput, executionMode);
    setIsLoading(false);

    if (res.success && res.data) {
      setStatus(res.data);
      if ((res as any).warning) {
        setFeedback({
          type: 'warning',
          title: 'Web App Google Apps Script Memerlukan Pembaruan / Deploy Ulang',
          message: (res as any).warning,
          recovery: res.recoveryInstructions,
        });
      }
    } else if (res.error) {
      setFeedback({
        type: 'warning',
        title: 'Perlu Otentikasi Sesi / Verifikasi',
        message: res.error,
        recovery: res.recoveryInstructions,
      });
    }
  }, [isSuperAdmin, spreadsheetInput, driveInput, executionMode]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  if (!isSuperAdmin) {
    return (
      <div className="bg-white rounded-3xl border border-rose-200 p-8 text-center space-y-4 shadow-sm">
        <div className="w-14 h-14 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
          <ShieldAlert className="w-7 h-7" />
        </div>
        <h3 className="text-lg font-black text-slate-900">Akses Terbatas — Khusus Super Admin</h3>
        <p className="text-xs text-slate-600 max-w-md mx-auto leading-relaxed">
          Konfigurasi Google Spreadsheet, inisialisasi 41 sheet database, migrasi schema, dan struktur folder Google Drive
          hanya dapat diakses dan dijalankan oleh peran <strong>SUPER_ADMIN</strong>.
        </p>
      </div>
    );
  }

  const parsedSs = extractGoogleSpreadsheetId(spreadsheetInput);
  const parsedDrive = extractGoogleDriveFolderId(driveInput);

  const handleVerify = async () => {
    setBusyAction('verify');
    setFeedback(null);
    const res = await workspaceSetupApi.verify(spreadsheetInput, driveInput, executionMode);
    setBusyAction(null);

    if (!res.success || !res.data) {
      setFeedback({
        type: 'error',
        title: 'Verifikasi Koneksi Gagal',
        message: res.error || 'Gagal memverifikasi akses Spreadsheet atau Google Drive.',
        recovery: res.recoveryInstructions,
      });
      return;
    }

    const ssOk = res.data.spreadsheet?.accessible;
    const drvOk = res.data.drive?.accessible;
    setFeedback({
      type: ssOk && drvOk ? 'success' : 'warning',
      title: ssOk && drvOk ? 'Koneksi Spreadsheet & Drive Terverifikasi' : 'Sebagian Koneksi Bermasalah',
      message: `Spreadsheet: ${ssOk ? `Terhubung (${res.data.spreadsheet.spreadsheetName || res.data.spreadsheet.spreadsheetId})` : res.data.spreadsheet?.error} | Drive: ${drvOk ? `Terhubung (${res.data.drive.folderName || res.data.drive.folderId})` : res.data.drive?.error}`,
    });
    await loadStatus();
  };

  const handleInspect = async () => {
    setBusyAction('inspect');
    setFeedback(null);
    const res = await workspaceSetupApi.inspect(spreadsheetInput, driveInput, executionMode);
    setBusyAction(null);

    if (res.success && res.data) {
      setStatus(res.data);
      setFeedback({
        type: 'info',
        title: 'Pemeriksaan Struktur Selesai',
        message: `Ditemukan ${res.data.spreadsheet.availableSheetsCount}/${res.data.spreadsheet.totalExpectedSheets} sheet dan ${res.data.drive.availableFoldersCount}/${res.data.drive.totalExpectedFolders} folder Drive.`,
      });
    } else {
      setFeedback({
        type: 'error',
        title: 'Pemeriksaan Struktur Gagal',
        message: res.error || 'Tidak dapat memeriksa struktur database.',
        recovery: res.recoveryInstructions,
      });
    }
  };

  const handlePreviewDryRun = async () => {
    setBusyAction('preview');
    setFeedback(null);
    const res = await workspaceSetupApi.preview(spreadsheetInput, driveInput, executionMode);
    setBusyAction(null);

    if (res.data) {
      setReport(res.data);
      if (res.data.statusSnapshot) setStatus(res.data.statusSnapshot);
    }

    if (res.success && res.data) {
      setFeedback({
        type: 'info',
        title: 'Simulasi Dry-Run Selesai (Belum Ada Data Diubah)',
        message: `Akan membuat ${res.data.spreadsheetSummary?.sheetsCreated?.length || 0} sheet baru, mempertahankan ${res.data.spreadsheetSummary?.existingSheetsFound?.length || 0} sheet existing, dan membuat ${res.data.driveSummary?.foldersCreated?.length || 0} folder Drive baru.`,
      });
    } else {
      setFeedback({
        type: 'error',
        title: 'Simulasi Dry-Run Menemukan Kendala',
        message: res.error || res.data?.errors?.join(' ') || 'Dry-run gagal.',
        recovery: res.recoveryInstructions,
      });
    }
  };

  const handleInitialize = async () => {
    setBusyAction('initialize');
    setFeedback(null);
    const res = await workspaceSetupApi.initialize(spreadsheetInput, driveInput, migrationApprovalChecked, executionMode);
    setBusyAction(null);

    if (res.data) {
      setReport(res.data);
      if (res.data.statusSnapshot) setStatus(res.data.statusSnapshot);
    }

    if (res.success && res.data?.success) {
      setFeedback({
        type: res.data.requiresMigrationApproval ? 'warning' : 'success',
        title: res.data.requiresMigrationApproval
          ? 'Inisialisasi Selesai — Menunggu Persetujuan Migrasi Header'
          : 'Inisialisasi Database & Google Drive Berhasil',
        message: `${res.data.spreadsheetSummary.sheetsCreated.length} sheet dibuat (${res.data.spreadsheetSummary.existingSheetsFound.length} sheet lama dipertahankan), ${res.data.driveSummary.foldersCreated.length} subfolder dibuat.`,
        recovery: res.data.recoveryInstructions,
      });
    } else {
      setFeedback({
        type: 'error',
        title: res.data?.partialSuccess ? 'Inisialisasi Selesai Sebagian (Ada Error)' : 'Inisialisasi Gagal',
        message: res.error || res.data?.errors?.join(' | ') || 'Proses inisialisasi gagal.',
        recovery: res.recoveryInstructions || res.data?.recoveryInstructions,
      });
    }
  };

  const handleSyncDatabase = async () => {
    setBusyAction('syncDb');
    setFeedback(null);
    const res = await workspaceSetupApi.syncDatabase(spreadsheetInput, migrationApprovalChecked, executionMode);
    setBusyAction(null);

    if (res.data?.statusSnapshot) setStatus(res.data.statusSnapshot);
    if (res.success && res.data) {
      setFeedback({
        type: res.data.requiresMigrationApproval ? 'warning' : 'success',
        title: 'Sinkronisasi Struktur Spreadsheet Selesai',
        message: `Sheet baru dibuat: ${res.data.sheetsCreated?.length || 0}, header diperbaiki: ${res.data.headersRepaired?.length || 0}. Seluruh data lama tetap aman.`,
      });
    } else {
      setFeedback({
        type: 'error',
        title: 'Sinkronisasi Struktur Database Gagal',
        message: res.error || 'Gagal menyinkronkan struktur Spreadsheet.',
        recovery: res.recoveryInstructions,
      });
    }
  };

  const handleSyncDrive = async () => {
    setBusyAction('syncDrive');
    setFeedback(null);
    const res = await workspaceSetupApi.syncDrive(driveInput, executionMode);
    setBusyAction(null);

    if (res.data?.statusSnapshot) setStatus(res.data.statusSnapshot);
    if (res.success && res.data) {
      setFeedback({
        type: 'success',
        title: 'Struktur Folder Google Drive Tersinkronisasi',
        message: `Folder baru dibuat: ${res.data.foldersCreated?.length || 0}, folder tersedia sebelumnya: ${res.data.foldersExisting?.length || 0}. Izin folder tetap privat.`,
      });
    } else {
      setFeedback({
        type: 'error',
        title: 'Sinkronisasi Folder Drive Gagal',
        message: res.error || 'Gagal membuat atau memeriksa struktur folder Drive.',
        recovery: res.recoveryInstructions,
      });
    }
  };

  const handleRunMigration = async () => {
    setBusyAction('migrate');
    setFeedback(null);
    const res = await workspaceSetupApi.migrate(spreadsheetInput, migrationApprovalChecked, executionMode);
    setBusyAction(null);

    if (res.data?.statusSnapshot) setStatus(res.data.statusSnapshot);
    if (res.success && res.data) {
      setFeedback({
        type: 'success',
        title: 'Migrasi Non-Destruktif Berhasil',
        message: `Header diperbarui pada ${res.data.headersRepaired?.length || 0} sheet tanpa menghapus data atau mengubah ID record lama.`,
      });
      setMigrationApprovalChecked(false);
    } else {
      setFeedback({
        type: 'warning',
        title: 'Persetujuan Migrasi Diperlukan / Gagal',
        message: res.error || res.data?.message || 'Centang persetujuan Super Admin sebelum menjalankan migrasi.',
        recovery: res.recoveryInstructions,
      });
    }
  };

  const filteredSheets = (status?.spreadsheet.sheets || []).filter((s) => {
    const matchesSearch =
      !sheetSearch.trim() ||
      s.sheetName.toLowerCase().includes(sheetSearch.toLowerCase()) ||
      s.domain.toLowerCase().includes(sheetSearch.toLowerCase());
    if (!matchesSearch) return false;
    if (sheetFilter === 'AVAILABLE') return s.exists;
    if (sheetFilter === 'MISSING') return !s.exists;
    if (sheetFilter === 'NEEDS_MIGRATION') return s.exists && s.headerStatus !== 'MATCH';
    return true;
  });

  return (
    <div className="space-y-6">
      {/* HEADER & MODE INDICATOR */}
      <div className="bg-gradient-to-br from-slate-900 via-emerald-950 to-slate-900 text-white rounded-3xl p-6 shadow-md border border-emerald-500/30">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2.5 py-1 rounded-lg bg-amber-400 text-slate-950 text-[10px] font-black uppercase tracking-wider flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5" />
                Khusus Super Admin
              </span>
              <span
                className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider ${
                  status?.executionMode === 'GAS_LIVE'
                    ? 'bg-emerald-500 text-slate-950'
                    : 'bg-sky-400 text-slate-950'
                }`}
              >
                {status?.executionMode === 'GAS_LIVE'
                  ? 'Terhubung Live Google Apps Script'
                  : 'Mode Verifikasi Sandbox Lokal (GAS Web App Belum Disetel)'}
              </span>
            </div>
            <h3 className="text-xl font-black tracking-tight">
              Pengaturan Sistem → Database & Google Drive (Inisialisasi Otomatis)
            </h3>
            <p className="text-xs text-slate-300 max-w-3xl leading-relaxed">
              Tentukan ID/URL Google Spreadsheet dan Folder Google Drive induk. Sistem akan memverifikasi akses,
              membuat seluruh <strong>{CANONICAL_SHEET_SCHEMAS.length} sheet database</strong> lengkap dengan header
              dan struktur folder <strong>{DRIVE_ROOT_CONTAINER_NAME}</strong> secara idempotent dan non-destruktif.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <select
              value={executionMode}
              onChange={(e) => setExecutionMode(e.target.value as SetupExecutionModeParam)}
              className="px-3 py-2.5 bg-slate-800 text-amber-300 border border-amber-400/50 rounded-xl text-xs font-bold cursor-pointer focus:outline-hidden"
              title="Pilih Mode Eksekusi Setup"
            >
              <option value="AUTO">Mode: Otomatis (Live GAS bila aktif)</option>
              <option value="LOCAL_SANDBOX">Mode: Verifikasi Sandbox Lokal</option>
            </select>
            {onOpenGoogleWorkspaceModal && (
              <button
                type="button"
                onClick={onOpenGoogleWorkspaceModal}
                className="px-3.5 py-2.5 bg-white/10 hover:bg-white/20 text-white border border-white/20 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
              >
                <Cloud className="w-4 h-4 text-emerald-300" />
                <span>Setel Web App GAS</span>
              </button>
            )}
            <button
              type="button"
              onClick={loadStatus}
              disabled={isLoading || Boolean(busyAction)}
              className="px-3.5 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 rounded-xl text-xs font-black flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Muat Ulang Status</span>
            </button>
          </div>
        </div>

        {status?.executionMode !== 'GAS_LIVE' && (
          <div className="mt-4 p-3 rounded-2xl bg-sky-950/70 border border-sky-400/30 text-[11px] text-sky-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span>
              <strong>Catatan Transparansi:</strong> URL Web App Google Apps Script produksi belum disetel, sehingga
              operasi dijalankan pada engine verifikasi lokal yang memvalidasi schema 41 sheet, hierarki 7 folder,
              idempotensi, dan proteksi data tanpa mengubah Google Cloud eksternal sebelum GAS dideploy.
            </span>
            <a
              href={GOOGLE_SPREADSHEET_URL}
              target="_blank"
              rel="noreferrer"
              className="text-amber-300 font-bold hover:underline flex items-center gap-1 shrink-0"
            >
              <span>Buka Spreadsheet</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        )}
      </div>

      {/* FEEDBACK BANNER */}
      {feedback && (
        <div
          className={`rounded-2xl p-4 border text-xs space-y-2 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : feedback.type === 'warning'
              ? 'bg-amber-50 border-amber-200 text-amber-900'
              : feedback.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-900'
              : 'bg-sky-50 border-sky-200 text-sky-900'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            ) : feedback.type === 'error' ? (
              <XCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            )}
            <div className="space-y-1 flex-1">
              <p className="font-black text-sm">{feedback.title}</p>
              <p className="leading-relaxed">{feedback.message}</p>
              {feedback.recovery && feedback.recovery.length > 0 && (
                <ul className="list-disc pl-4 pt-1 space-y-0.5 text-[11px] font-semibold">
                  {feedback.recovery.map((rec, idx) => (
                    <li key={idx}>{rec}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      {/* A & B: CONFIGURATION CARDS */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* A. GOOGLE SPREADSHEET CONFIGURATION */}
        <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 space-y-4">
          <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-2xl bg-emerald-50 text-emerald-700">
                <FileSpreadsheet className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-sm font-black text-slate-900">A. Konfigurasi Google Spreadsheet</h4>
                <p className="text-[11px] text-slate-500">Database terpusat 41 sheet operasional & CMS</p>
              </div>
            </div>
            <span
              className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase ${
                status?.spreadsheet.connected
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-rose-100 text-rose-800'
              }`}
            >
              {status?.spreadsheet.connected ? 'Terhubung' : 'Belum Terhubung'}
            </span>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-bold text-slate-700">
              Spreadsheet ID atau URL Google Spreadsheet
            </label>
            <input
              type="text"
              value={spreadsheetInput}
              onChange={(e) => setSpreadsheetInput(e.target.value)}
              placeholder="Masukkan Spreadsheet ID atau https://docs.google.com/spreadsheets/d/..."
              className="w-full px-3.5 py-2.5 text-xs font-mono bg-slate-50 border border-slate-200 rounded-xl focus:outline-emerald-500"
            />
            <div className="flex items-center justify-between text-[11px]">
              <span className={parsedSs.valid ? 'text-emerald-700 font-semibold' : 'text-rose-600 font-semibold'}>
                {parsedSs.valid ? `ID Terdeteksi: ${parsedSs.id}` : parsedSs.error}
              </span>
              <a
                href={GOOGLE_SPREADSHEET_URL}
                target="_blank"
                rel="noreferrer"
                className="text-slate-500 hover:text-emerald-700 font-bold flex items-center gap-1"
              >
                <span>Buka Sheet</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={handleVerify}
              disabled={Boolean(busyAction)}
              className="px-3 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-50"
            >
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <span>{busyAction === 'verify' ? 'Memverifikasi...' : 'Verifikasi Koneksi'}</span>
            </button>
            <button
              type="button"
              onClick={handleInspect}
              disabled={Boolean(busyAction)}
              className="px-3 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-50"
            >
              <Database className="w-4 h-4 text-sky-600" />
              <span>{busyAction === 'inspect' ? 'Memeriksa...' : 'Periksa Struktur DB'}</span>
            </button>
            <button
              type="button"
              onClick={handlePreviewDryRun}
              disabled={Boolean(busyAction)}
              className="px-3 py-2.5 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-50"
            >
              <Eye className="w-4 h-4 text-amber-600" />
              <span>{busyAction === 'preview' ? 'Simulasi...' : 'Preview / Dry-Run'}</span>
            </button>
            <button
              type="button"
              onClick={handleSyncDatabase}
              disabled={Boolean(busyAction)}
              className="px-3 py-2.5 bg-sky-50 hover:bg-sky-100 text-sky-900 border border-sky-200 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className="w-4 h-4 text-sky-600" />
              <span>{busyAction === 'syncDb' ? 'Menyinkronkan...' : 'Sinkronisasi Struktur'}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={handleInitialize}
            disabled={Boolean(busyAction)}
            className="w-full py-3 px-4 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black shadow-md shadow-emerald-600/20 flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-50"
          >
            <Play className="w-4 h-4" />
            <span>
              {busyAction === 'initialize'
                ? 'Menjalankan Inisialisasi Otomatis...'
                : 'Inisialisasi Database & Folder Otomatis'}
            </span>
          </button>
        </div>

        {/* B. GOOGLE DRIVE CONFIGURATION */}
        <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 space-y-4">
          <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-2xl bg-sky-50 text-sky-700">
                <Cloud className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-sm font-black text-slate-900">B. Konfigurasi Google Drive</h4>
                <p className="text-[11px] text-slate-500">Folder induk & 7 sub-direktori berkas koperasi</p>
              </div>
            </div>
            <span
              className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase ${
                status?.drive.accessible
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-rose-100 text-rose-800'
              }`}
            >
              {status?.drive.accessible ? 'Akses Valid' : 'Akses Bermasalah'}
            </span>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-bold text-slate-700">
              Google Drive Folder ID atau URL Folder Induk
            </label>
            <input
              type="text"
              value={driveInput}
              onChange={(e) => setDriveInput(e.target.value)}
              placeholder="Masukkan Folder ID atau https://drive.google.com/drive/folders/..."
              className="w-full px-3.5 py-2.5 text-xs font-mono bg-slate-50 border border-slate-200 rounded-xl focus:outline-emerald-500"
            />
            <div className="flex items-center justify-between text-[11px]">
              <span className={parsedDrive.valid ? 'text-emerald-700 font-semibold' : 'text-rose-600 font-semibold'}>
                {parsedDrive.valid ? `ID Terdeteksi: ${parsedDrive.id}` : parsedDrive.error}
              </span>
              <a
                href={GOOGLE_DRIVE_FOLDER_URL}
                target="_blank"
                rel="noreferrer"
                className="text-slate-500 hover:text-sky-700 font-bold flex items-center gap-1"
              >
                <span>Buka Drive</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={handleVerify}
              disabled={Boolean(busyAction)}
              className="px-3 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-50"
            >
              <FolderCheck className="w-4 h-4 text-emerald-600" />
              <span>Verifikasi Folder</span>
            </button>
            <button
              type="button"
              onClick={handleInspect}
              disabled={Boolean(busyAction)}
              className="px-3 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-50"
            >
              <Lock className="w-4 h-4 text-amber-600" />
              <span>Periksa Izin Akses</span>
            </button>
            <button
              type="button"
              onClick={handleSyncDrive}
              disabled={Boolean(busyAction)}
              className="px-3 py-2.5 bg-sky-600 hover:bg-sky-700 text-white rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-50"
            >
              <FolderPlus className="w-4 h-4" />
              <span>{busyAction === 'syncDrive' ? 'Membuat...' : 'Buat Struktur Folder'}</span>
            </button>
            <button
              type="button"
              onClick={handleSyncDrive}
              disabled={Boolean(busyAction)}
              className="px-3 py-2.5 bg-sky-50 hover:bg-sky-100 text-sky-900 border border-sky-200 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className="w-4 h-4 text-sky-600" />
              <span>Sinkronisasi Folder</span>
            </button>
          </div>

          <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 text-[11px] text-slate-600 flex items-start gap-2">
            <Lock className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-slate-800">Keamanan & Privasi Folder Otomatis:</p>
              <p>{status?.drive.permissionSummary || 'Akses folder privat tetap dipertahankan; tidak pernah otomatis dibuka untuk publik.'}</p>
            </div>
          </div>
        </div>
      </div>

      {/* C. STATUS INTEGRASI RINGKASAN */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
          <p className="text-[11px] font-bold text-slate-500">Sheet Tersedia</p>
          <p className="text-2xl font-black text-emerald-700 mt-1">
            {status?.spreadsheet.availableSheetsCount ?? 0}
            <span className="text-xs font-bold text-slate-400"> / {status?.spreadsheet.totalExpectedSheets ?? 41}</span>
          </p>
          <p className="text-[10px] text-slate-500 mt-1">
            Belum dibuat: {status?.spreadsheet.missingSheetsCount ?? 41}
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
          <p className="text-[11px] font-bold text-slate-500">Header Sesuai Schema</p>
          <p className="text-2xl font-black text-slate-900 mt-1">
            {status?.spreadsheet.compliantHeadersCount ?? 0}
            <span className="text-xs font-bold text-slate-400"> / {status?.spreadsheet.totalExpectedSheets ?? 41}</span>
          </p>
          <p className="text-[10px] text-amber-600 font-bold mt-1">
            Perlu migrasi/perbaikan: {status?.spreadsheet.needsMigrationCount ?? 0}
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
          <p className="text-[11px] font-bold text-slate-500">Folder Drive Tersedia</p>
          <p className="text-2xl font-black text-sky-700 mt-1">
            {status?.drive.availableFoldersCount ?? 0}
            <span className="text-xs font-bold text-slate-400"> / {status?.drive.totalExpectedFolders ?? 7}</span>
          </p>
          <p className="text-[10px] text-slate-500 mt-1">
            Belum dibuat: {status?.drive.missingFoldersCount ?? 7}
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
          <p className="text-[11px] font-bold text-slate-500">Sinkronisasi Terakhir</p>
          <p className="text-xs font-black text-slate-900 mt-2">
            {status?.lastSyncedAt ? new Date(status.lastSyncedAt).toLocaleString('id-ID') : 'Belum pernah'}
          </p>
          <p className="text-[10px] text-slate-500 mt-1">
            Init: {status?.lastInitializedAt ? new Date(status.lastInitializedAt).toLocaleDateString('id-ID') : '-'}
          </p>
        </div>
      </div>

      {/* MIGRATION APPROVAL PANEL IF NEEDED */}
      {(report?.requiresMigrationApproval || (status?.spreadsheet.needsMigrationCount || 0) > 0) && (
        <div className="bg-amber-50 border-2 border-amber-300 rounded-3xl p-6 space-y-4">
          <div className="flex items-start gap-3">
            <Wrench className="w-6 h-6 text-amber-700 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h4 className="text-sm font-black text-amber-950">
                Laporan Migrasi Struktur Lama — Diperlukan Persetujuan Super Admin
              </h4>
              <p className="text-xs text-amber-900 leading-relaxed">
                Ditemukan sheet existing dengan kolom header yang belum lengkap. Sistem TIDAK akan menghapus sheet,
                kolom, atau data transaksi lama. Penambahan kolom baru dilakukan di ujung kanan secara non-destruktif.
              </p>
            </div>
          </div>

          {report?.migrationWarnings && report.migrationWarnings.length > 0 && (
            <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
              {report.migrationWarnings.map((w, idx) => (
                <div key={idx} className="p-3 bg-white rounded-xl border border-amber-200 text-xs">
                  <div className="flex items-center justify-between font-bold text-slate-900">
                    <span>{w.sheetName}</span>
                    <span className="text-[10px] px-2 py-0.5 rounded bg-amber-100 text-amber-800">{w.issue}</span>
                  </div>
                  <p className="text-[11px] text-slate-600 mt-1">{w.recommendedAction}</p>
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-amber-200">
            <label className="flex items-center gap-2 text-xs font-bold text-amber-950 cursor-pointer">
              <input
                type="checkbox"
                checked={migrationApprovalChecked}
                onChange={(e) => setMigrationApprovalChecked(e.target.checked)}
                className="w-4 h-4 accent-amber-600 rounded"
              />
              <span>Saya menyetujui migrasi non-destruktif sebagai SUPER_ADMIN</span>
            </label>
            <button
              type="button"
              onClick={handleRunMigration}
              disabled={!migrationApprovalChecked || Boolean(busyAction)}
              className="px-4 py-2.5 bg-amber-600 hover:bg-amber-700 disabled:opacity-40 text-white rounded-xl text-xs font-black transition cursor-pointer"
            >
              {busyAction === 'migrate' ? 'Memigrasi...' : 'Jalankan Migrasi Non-Destruktif'}
            </button>
          </div>
        </div>
      )}

      {/* INITIALIZATION / DRY-RUN REPORT */}
      {report && (
        <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h4 className="text-sm font-black text-slate-900">
                {report.dryRun ? 'Hasil Preview / Dry-Run Inisialisasi' : 'Laporan Hasil Inisialisasi Database & Drive'}
              </h4>
              <p className="text-[11px] text-slate-500">
                Waktu: {new Date(report.timestamp).toLocaleString('id-ID')} • Eksekutor: {report.executedBy} • Mode: {report.executionMode}
              </p>
            </div>
            <span
              className={`px-3 py-1 rounded-xl text-xs font-black ${
                report.success
                  ? 'bg-emerald-100 text-emerald-800'
                  : report.partialSuccess
                  ? 'bg-amber-100 text-amber-800'
                  : 'bg-rose-100 text-rose-800'
              }`}
            >
              {report.success ? 'BERHASIL LENGKAP' : report.partialSuccess ? 'SUKSES SEBAGIAN' : 'GAGAL'}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
              <p className="font-black text-slate-900">Ringkasan Google Spreadsheet</p>
              <p>• Sheet existing ditemukan: <strong>{report.spreadsheetSummary.existingSheetsFound.length}</strong></p>
              <p>• Sheet baru dibuat: <strong className="text-emerald-700">{report.spreadsheetSummary.sheetsCreated.length}</strong></p>
              <p>• Header dibuat / diperbaiki: <strong>{report.spreadsheetSummary.headersCreatedOrRepaired.length}</strong></p>
              <p>• Sheet perlu perbaikan manual/migrasi: <strong className="text-amber-700">{report.spreadsheetSummary.sheetsNeedingMigration.length}</strong></p>
            </div>
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
              <p className="font-black text-slate-900">Ringkasan Google Drive</p>
              <p>• Folder induk terverifikasi: <strong>{report.driveSummary.parentFolderVerified ? 'Ya' : 'Tidak'}</strong></p>
              <p>• Subfolder baru dibuat: <strong className="text-sky-700">{report.driveSummary.foldersCreated.length}</strong></p>
              <p>• Subfolder existing dipertahankan: <strong>{report.driveSummary.foldersExisting.length}</strong></p>
              <p>• Izin akses: <strong>{report.driveSummary.accessPermissions}</strong></p>
            </div>
          </div>
        </div>
      )}

      {/* DRIVE FOLDER TREE */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            <Folder className="w-5 h-5 text-sky-600" />
            <div>
              <h4 className="text-sm font-black text-slate-900">Struktur Folder Google Drive ({DRIVE_ROOT_CONTAINER_NAME})</h4>
              <p className="text-[11px] text-slate-500">
                Root Container ID: <code className="font-mono">{status?.drive.rootContainerId || 'Belum dibuat'}</code>
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {(status?.drive.folders || []).map((folder) => (
            <div
              key={folder.key}
              className={`p-3.5 rounded-2xl border text-xs space-y-1.5 ${
                folder.exists ? 'bg-emerald-50/40 border-emerald-200' : 'bg-slate-50 border-slate-200'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-black text-slate-900 truncate">{folder.folderName}/</span>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-black shrink-0 ${
                    folder.exists ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {folder.exists ? 'TERSEDIA' : 'BELUM ADA'}
                </span>
              </div>
              <p className="text-[10px] font-mono text-slate-500 truncate">
                {folder.configKey}: {folder.folderId || '-'}
              </p>
              <div className="flex items-center justify-between text-[10px]">
                <span className={folder.sensitive ? 'text-slate-700 font-semibold' : 'text-slate-500'}>
                  {folder.sensitive ? '🔒 Dokumen Privat' : '🖼️ Aset Publik/Dokumentasi'}
                </span>
                <span className="font-bold text-emerald-700">{folder.accessLevel}</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* SHEET SCHEMA INSPECTION TABLE */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            <Table2 className="w-5 h-5 text-emerald-600" />
            <div>
              <h4 className="text-sm font-black text-slate-900">
                Status Struktur & Header {status?.spreadsheet.totalExpectedSheets ?? 41} Sheet Database
              </h4>
              <p className="text-[11px] text-slate-500">
                Menampilkan kesesuaian kolom header setiap sheet secara non-destruktif
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={sheetSearch}
                onChange={(e) => setSheetSearch(e.target.value)}
                placeholder="Cari sheet..."
                className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-emerald-500"
              />
            </div>
            <select
              value={sheetFilter}
              onChange={(e) => setSheetFilter(e.target.value as any)}
              className="px-3 py-1.5 text-xs font-bold bg-slate-50 border border-slate-200 rounded-xl"
            >
              <option value="ALL">Semua ({status?.spreadsheet.sheets.length || 0})</option>
              <option value="AVAILABLE">Tersedia ({status?.spreadsheet.availableSheetsCount || 0})</option>
              <option value="MISSING">Belum Dibuat ({status?.spreadsheet.missingSheetsCount || 0})</option>
              <option value="NEEDS_MIGRATION">Perlu Perbaikan ({status?.spreadsheet.needsMigrationCount || 0})</option>
            </select>
            <button
              type="button"
              onClick={() => setShowAllSheets((v) => !v)}
              className="px-3 py-1.5 text-xs font-bold bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer"
            >
              {showAllSheets ? 'Ringkas' : 'Tampilkan Semua'}
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] text-slate-500 uppercase">
                <th className="py-2.5 px-3">Sheet</th>
                <th className="py-2.5 px-3">Domain</th>
                <th className="py-2.5 px-3">Baris Data</th>
                <th className="py-2.5 px-3">Kolom</th>
                <th className="py-2.5 px-3">Status Header</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(showAllSheets ? filteredSheets : filteredSheets.slice(0, 12)).map((s) => (
                <tr key={s.sheetName} className="hover:bg-slate-50/70">
                  <td className="py-2.5 px-3 font-bold text-slate-900">
                    {s.sheetName}
                    {s.legacyAliasFound && (
                      <span className="block text-[10px] font-normal text-amber-700">
                        Legacy terdeteksi: {s.legacyAliasFound}
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-[11px] font-mono text-slate-600">{s.domain}</td>
                  <td className="py-2.5 px-3 font-semibold text-slate-700">{s.rowCount}</td>
                  <td className="py-2.5 px-3 text-[11px] text-slate-600">
                    {s.exists ? `${s.actualHeaders.length}/${s.expectedHeaders.length}` : `0/${s.expectedHeaders.length}`}
                  </td>
                  <td className="py-2.5 px-3">
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-black ${
                        s.headerStatus === 'MATCH'
                          ? 'bg-emerald-100 text-emerald-800'
                          : s.headerStatus === 'MISSING_SHEET'
                          ? 'bg-slate-100 text-slate-700'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {s.headerStatus}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!showAllSheets && filteredSheets.length > 12 && (
            <p className="text-[11px] text-slate-500 text-center pt-3">
              Menampilkan 12 dari {filteredSheets.length} sheet. Klik "Tampilkan Semua" untuk melihat seluruh daftar.
            </p>
          )}
        </div>
      </div>
    </div>
  );
};

export default AdminDatabaseDriveSetup;
