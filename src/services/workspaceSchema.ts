// ============================================================================
// BANUARASA - CENTRALIZED GOOGLE SPREADSHEET & GOOGLE DRIVE SCHEMA DEFINITION
// Single Source of Truth for 41 Canonical Sheets & 7 Drive Subfolders
// ============================================================================

export const DEFAULT_SPREADSHEET_ID = '1ahwiRQRMTqneZhfFbcLTYyuO4No_Y_rOC61ALPSq2KE';
export const DEFAULT_DRIVE_PARENT_FOLDER_ID = '1dwivnfJ6mIFFXwYjB__RBh5JLewwfZLN';

export const DRIVE_ROOT_CONTAINER_NAME = 'BERAU_MELANGKAH_BERSAMA';

export interface SheetSchemaDefinition {
  sheetName: string;
  domain:
    | 'AUTH'
    | 'MEMBERSHIP'
    | 'SAVINGS'
    | 'BANUARASA_EVENT'
    | 'SALES'
    | 'STORAGE_DOCS'
    | 'WEBSITE_CMS'
    | 'SYSTEM_LOGS';
  primaryKey: string;
  description: string;
  headers: string[];
  legacyAliases?: string[];
}

export interface DriveSubfolderDefinition {
  key: string;
  configKey:
    | 'MEMBER_DOCUMENTS_FOLDER_ID'
    | 'SAVINGS_PROOFS_FOLDER_ID'
    | 'BANUARASA_PAYMENTS_FOLDER_ID'
    | 'SALES_DOCUMENTS_FOLDER_ID'
    | 'DOCUMENTATION_FOLDER_ID'
    | 'WEBSITE_ASSETS_FOLDER_ID'
    | 'SYSTEM_BACKUPS_FOLDER_ID';
  folderName: string;
  description: string;
  sensitive: boolean;
}

export const DRIVE_SUBFOLDER_SCHEMA: DriveSubfolderDefinition[] = [
  {
    key: '01_MEMBER_DOCUMENTS',
    configKey: 'MEMBER_DOCUMENTS_FOLDER_ID',
    folderName: '01_MEMBER_DOCUMENTS',
    description: 'Dokumen identitas, KTP, NIB, Halal, PIRT, dan legalitas usaha anggota',
    sensitive: true,
  },
  {
    key: '02_SAVINGS_PROOFS',
    configKey: 'SAVINGS_PROOFS_FOLDER_ID',
    folderName: '02_SAVINGS_PROOFS',
    description: 'Bukti transfer dan dokumen setoran simpanan pokok, wajib, dan sukarela',
    sensitive: true,
  },
  {
    key: '03_BANUARASA_PAYMENTS',
    configKey: 'BANUARASA_PAYMENTS_FOLDER_ID',
    folderName: '03_BANUARASA_PAYMENTS',
    description: 'Bukti pembayaran partisipasi 64 stand Banuarasa Weekend Market',
    sensitive: true,
  },
  {
    key: '04_SALES_DOCUMENTS',
    configKey: 'SALES_DOCUMENTS_FOLDER_ID',
    folderName: '04_SALES_DOCUMENTS',
    description: 'Lampiran rekap omzet penjualan dan dokumen transaksi tenant UMKM',
    sensitive: true,
  },
  {
    key: '05_DOCUMENTATION',
    configKey: 'DOCUMENTATION_FOLDER_ID',
    folderName: '05_DOCUMENTATION',
    description: 'Dokumentasi kegiatan mingguan, arsip foto event, dan berita koperasi',
    sensitive: false,
  },
  {
    key: '06_WEBSITE_ASSETS',
    configKey: 'WEBSITE_ASSETS_FOLDER_ID',
    folderName: '06_WEBSITE_ASSETS',
    description: 'Logo, banner hero, carousel produk, logo mitra pentahelix, dan aset tema web',
    sensitive: false,
  },
  {
    key: '07_SYSTEM_BACKUPS',
    configKey: 'SYSTEM_BACKUPS_FOLDER_ID',
    folderName: '07_SYSTEM_BACKUPS',
    description: 'Arsip cadangan snapshot database dan log migrasi sistem koperasi',
    sensitive: true,
  },
];

export const CANONICAL_SHEET_SCHEMAS: SheetSchemaDefinition[] = [
  // 1. AUTH & SESSIONS
  {
    sheetName: 'USERS',
    domain: 'AUTH',
    primaryKey: 'user_id',
    description: 'Akun otentikasi pengguna dan peran RBAC',
    headers: [
      'user_id', 'username', 'email', 'password_hash', 'role', 'member_id',
      'full_name', 'is_verified', 'status', 'last_login_at', 'created_at', 'updated_at', 'created_by',
    ],
  },
  {
    sheetName: 'USER_SESSIONS',
    domain: 'AUTH',
    primaryKey: 'session_id',
    description: 'Sesi otentikasi server-side pengguna aktif',
    headers: [
      'session_id', 'user_id', 'role', 'token_hash', 'ip_address', 'user_agent',
      'expires_at', 'revoked_at', 'status', 'created_at', 'updated_at',
    ],
  },
  {
    sheetName: 'OTP_VERIFICATIONS',
    domain: 'AUTH',
    primaryKey: 'otp_id',
    description: 'Catatan verifikasi Email OTP dan batas percobaan',
    headers: [
      'otp_id', 'user_id', 'email', 'otp_hash', 'purpose', 'attempt_count',
      'expires_at', 'verified_at', 'status', 'created_at', 'updated_at',
    ],
  },

  // 2. COOPERATIVE & MEMBERS
  {
    sheetName: 'MEMBERS',
    domain: 'MEMBERSHIP',
    primaryKey: 'member_id',
    description: 'Master data anggota koperasi dan pasar UMKM',
    legacyAliases: ['SHEET_ANGGOTA_KOPERASI'],
    headers: [
      'member_id', 'nomor_anggota', 'user_id', 'nik', 'nama_lengkap', 'tempat_lahir',
      'tanggal_lahir', 'jenis_kelamin', 'alamat', 'nomor_hp', 'whatsapp', 'email',
      'tipe_keanggotaan', 'status_koperasi', 'is_cooperative_member', 'foto_profil_url',
      'status', 'tanggal_bergabung', 'created_at', 'updated_at', 'created_by',
    ],
  },
  {
    sheetName: 'MEMBER_VERIFICATIONS',
    domain: 'MEMBERSHIP',
    primaryKey: 'verification_id',
    description: 'Riwayat verifikasi keanggotaan oleh pengurus koperasi',
    headers: [
      'verification_id', 'member_id', 'verification_type', 'verification_status',
      'notes', 'verified_by', 'verified_at', 'status', 'created_at', 'updated_at',
    ],
  },
  {
    sheetName: 'BUSINESSES',
    domain: 'MEMBERSHIP',
    primaryKey: 'business_id',
    description: 'Profil unit usaha UMKM milik anggota',
    headers: [
      'business_id', 'member_id', 'nama_usaha', 'kategori_usaha', 'deskripsi_usaha',
      'alamat_usaha', 'instagram', 'whatsapp', 'logo_url', 'status', 'created_at', 'updated_at', 'created_by',
    ],
  },
  {
    sheetName: 'LEGALITIES',
    domain: 'MEMBERSHIP',
    primaryKey: 'legality_id',
    description: 'Dokumen legalitas usaha (NIB, Halal, PIRT, NPWP, KTP)',
    legacyAliases: ['SHEET_DOKUMEN_LEGALITAS'],
    headers: [
      'legality_id', 'member_id', 'business_id', 'document_type', 'document_number',
      'file_id', 'file_name', 'drive_file_id', 'drive_url', 'verification_status',
      'verified_by', 'verified_at', 'rejection_reason', 'status', 'created_at', 'updated_at', 'created_by',
    ],
  },

  // 3. SAVINGS
  {
    sheetName: 'SAVINGS_TYPES',
    domain: 'SAVINGS',
    primaryKey: 'savings_type_id',
    description: 'Master jenis simpanan koperasi (Pokok, Wajib, Sukarela)',
    headers: [
      'savings_type_id', 'code', 'name', 'description', 'default_amount',
      'installment_amount', 'is_mandatory', 'frequency', 'status', 'created_at', 'updated_at', 'created_by',
    ],
  },
  {
    sheetName: 'SAVINGS_ACCOUNTS',
    domain: 'SAVINGS',
    primaryKey: 'savings_account_id',
    description: 'Saldo rekening simpanan per anggota',
    headers: [
      'savings_account_id', 'member_id', 'savings_type_id', 'total_balance',
      'target_amount', 'paid_installments', 'last_payment_date', 'status', 'created_at', 'updated_at',
    ],
  },
  {
    sheetName: 'SAVINGS_TRANSACTIONS',
    domain: 'SAVINGS',
    primaryKey: 'savings_transaction_id',
    description: 'Mutasi setoran dan transaksi simpanan anggota',
    legacyAliases: ['SHEET_SIMPANAN'],
    headers: [
      'savings_transaction_id', 'savings_account_id', 'member_id', 'savings_type_id',
      'payment_id', 'period_month_year', 'transaction_type', 'amount', 'payment_date',
      'notes', 'status', 'created_at', 'updated_at', 'created_by',
    ],
  },
  {
    sheetName: 'SAVINGS_SETTINGS',
    domain: 'SAVINGS',
    primaryKey: 'settings_id',
    description: 'Konfigurasi nominal simpanan & rekening kas koperasi',
    headers: [
      'settings_id', 'simpanan_pokok_nominal', 'simpanan_pokok_cicilan_nominal',
      'simpanan_wajib_nominal', 'nama_koperasi', 'nama_bank', 'nomor_rekening',
      'atas_nama_rekening', 'nomor_wa_konfirmasi', 'catatan_iuran', 'status', 'created_at', 'updated_at', 'created_by',
    ],
  },

  // 4. BANUARASA TENANTS & 64 STAND EVENTS
  {
    sheetName: 'TENANTS',
    domain: 'BANUARASA_EVENT',
    primaryKey: 'tenant_id',
    description: 'Master tenant peserta Banuarasa Weekend Market',
    headers: [
      'tenant_id', 'member_id', 'business_id', 'tenant_code', 'tenant_name',
      'category', 'contact_phone', 'status', 'created_at', 'updated_at', 'created_by',
    ],
  },
  {
    sheetName: 'TENANT_LOCATIONS',
    domain: 'BANUARASA_EVENT',
    primaryKey: 'location_id',
    description: 'Master 64 lokasi stand resmi (A-J, 1-43, 44-54)',
    headers: [
      'location_id', 'stand_code', 'stand_category', 'zone_name', 'default_tariff',
      'display_order', 'status', 'created_at', 'updated_at',
    ],
  },
  {
    sheetName: 'TENANT_TARIFFS',
    domain: 'BANUARASA_EVENT',
    primaryKey: 'tariff_id',
    description: 'Konfigurasi tarif resmi per kategori stand',
    legacyAliases: ['SHEET_KONFIGURASI_STAND'],
    headers: [
      'tariff_id', 'stand_category', 'label', 'stand_range', 'stand_count',
      'amount', 'effective_from', 'status', 'created_at', 'updated_at', 'created_by',
    ],
  },
  {
    sheetName: 'MARKET_EVENTS',
    domain: 'BANUARASA_EVENT',
    primaryKey: 'event_id',
    description: 'Jadwal event mingguan Banuarasa Weekend Market',
    legacyAliases: ['SHEET_EVENT_MARKET'],
    headers: [
      'event_id', 'event_number', 'event_name', 'event_date', 'start_time', 'end_time',
      'location', 'description', 'banner_file_id', 'banner_url', 'registration_open',
      'registration_close', 'total_stands', 'status', 'created_at', 'updated_at', 'created_by',
    ],
  },
  {
    sheetName: 'TENANT_BOOKINGS',
    domain: 'BANUARASA_EVENT',
    primaryKey: 'booking_id',
    description: 'Pemesanan stand per event dengan aturan anti double-booking',
    legacyAliases: ['SHEET_REGISTRASI_STAND'],
    headers: [
      'booking_id', 'event_id', 'member_id', 'tenant_id', 'stand_code', 'stand_category',
      'stand_price', 'booking_date', 'booking_status', 'payment_status', 'payment_deadline',
      'check_in_status', 'check_in_time', 'notes', 'status', 'created_at', 'updated_at', 'created_by',
    ],
  },
  {
    sheetName: 'TENANT_PAYMENTS',
    domain: 'BANUARASA_EVENT',
    primaryKey: 'payment_id',
    description: 'Pembayaran sewa stand & iuran dengan verifikasi pengurus',
    legacyAliases: ['SHEET_PEMBAYARAN'],
    headers: [
      'payment_id', 'booking_id', 'member_id', 'payment_type', 'amount', 'payment_method',
      'payment_date', 'proof_file_id', 'proof_file_url', 'verification_status',
      'verified_by', 'verified_at', 'rejection_reason', 'status', 'created_at', 'updated_at', 'created_by',
    ],
  },

  // 5. SALES REPORTS
  {
    sheetName: 'SALES_REPORTS',
    domain: 'SALES',
    primaryKey: 'sales_report_id',
    description: 'Laporan omzet penjualan UMKM per event',
    legacyAliases: ['SHEET_OMZET_PENJUALAN'],
    headers: [
      'sales_report_id', 'event_id', 'member_id', 'booking_id', 'total_transactions',
      'total_items_sold', 'gross_sales', 'cost', 'net_profit', 'notes', 'report_status',
      'submitted_at', 'verified_by', 'verified_at', 'status', 'created_at', 'updated_at', 'created_by',
    ],
  },
  {
    sheetName: 'SALES_ITEMS',
    domain: 'SALES',
    primaryKey: 'sales_item_id',
    description: 'Rincian produk terjual dalam laporan omzet',
    headers: [
      'sales_item_id', 'sales_report_id', 'product_id', 'product_name',
      'quantity', 'unit_price', 'subtotal', 'status', 'created_at', 'updated_at',
    ],
  },
  {
    sheetName: 'SALES_REPORT_REVISIONS',
    domain: 'SALES',
    primaryKey: 'revision_id',
    description: 'Riwayat koreksi atau revisi laporan omzet UMKM',
    headers: [
      'revision_id', 'sales_report_id', 'revised_by', 'previous_gross_sales',
      'new_gross_sales', 'reason', 'status', 'created_at', 'updated_at',
    ],
  },

  // 6. FILE STORAGE & DOCUMENTATION
  {
    sheetName: 'FILE_STORAGE',
    domain: 'STORAGE_DOCS',
    primaryKey: 'file_id',
    description: 'Registri berkas terunggah ke folder Google Drive resmi',
    headers: [
      'file_id', 'drive_file_id', 'folder_key', 'drive_folder_id', 'file_name',
      'mime_type', 'file_size', 'drive_url', 'direct_url', 'entity_type', 'entity_id',
      'uploaded_by', 'status', 'created_at', 'updated_at',
    ],
  },
  {
    sheetName: 'PAYMENT_ATTACHMENTS',
    domain: 'STORAGE_DOCS',
    primaryKey: 'attachment_id',
    description: 'Relasi lampiran bukti pembayaran ke berkas Google Drive',
    headers: [
      'attachment_id', 'payment_id', 'file_id', 'drive_file_id', 'drive_url',
      'mime_type', 'status', 'created_at', 'updated_at', 'created_by',
    ],
  },
  {
    sheetName: 'DOCUMENTATION',
    domain: 'STORAGE_DOCS',
    primaryKey: 'documentation_id',
    description: 'Album dokumentasi kegiatan Koperasi & Banuarasa',
    headers: [
      'documentation_id', 'event_id', 'title', 'year', 'category', 'caption',
      'cover_file_id', 'status', 'created_at', 'updated_at', 'created_by',
    ],
  },
  {
    sheetName: 'DOCUMENTATION_FILES',
    domain: 'STORAGE_DOCS',
    primaryKey: 'doc_file_id',
    description: 'Daftar file foto/video dalam album dokumentasi',
    headers: [
      'doc_file_id', 'documentation_id', 'file_id', 'drive_file_id', 'drive_url',
      'caption', 'sort_order', 'status', 'created_at', 'updated_at',
    ],
  },

  // 7. WEBSITE CMS & CONTENT
  {
    sheetName: 'WEBSITE_SETTINGS',
    domain: 'WEBSITE_CMS',
    primaryKey: 'setting_id',
    description: 'Pengaturan identitas publik koperasi dan website',
    headers: [
      'setting_id', 'setting_key', 'setting_value', 'organization_name', 'tagline',
      'sub_tagline', 'logo_url', 'status', 'created_at', 'updated_at', 'created_by',
    ],
  },
  {
    sheetName: 'WEBSITE_SECTIONS',
    domain: 'WEBSITE_CMS',
    primaryKey: 'section_id',
    description: 'Redaksi dinamis section halaman publik',
    headers: [
      'section_id', 'page_slug', 'section_key', 'title', 'subtitle', 'content_json',
      'sort_order', 'status', 'created_at', 'updated_at', 'created_by',
    ],
  },
  {
    sheetName: 'WEBSITE_MEDIA',
    domain: 'WEBSITE_CMS',
    primaryKey: 'media_id',
    description: 'Banner hero, carousel iklan produk, dan logo mitra',
    legacyAliases: ['SHEET_PRODUK_UMKM'],
    headers: [
      'media_id', 'category', 'title', 'source_type', 'media_url', 'drive_file_id',
      'alt_text', 'sort_order', 'status', 'created_at', 'updated_at', 'created_by',
    ],
  },
  {
    sheetName: 'WEBSITE_NAVIGATION',
    domain: 'WEBSITE_CMS',
    primaryKey: 'nav_id',
    description: 'Menu navigasi publik dan portal pengguna',
    headers: [
      'nav_id', 'label', 'target_path', 'icon_name', 'parent_id', 'sort_order',
      'required_role', 'status', 'created_at', 'updated_at', 'created_by',
    ],
  },
  {
    sheetName: 'WEBSITE_THEMES',
    domain: 'WEBSITE_CMS',
    primaryKey: 'theme_id',
    description: 'Konfigurasi warna dan tampilan visual web',
    headers: [
      'theme_id', 'theme_name', 'primary_color', 'secondary_color', 'accent_color',
      'font_family', 'config_json', 'status', 'created_at', 'updated_at', 'created_by',
    ],
  },
  {
    sheetName: 'WEBSITE_PAGES',
    domain: 'WEBSITE_CMS',
    primaryKey: 'page_id',
    description: 'Halaman informasi profil, visi-misi, dan panduan',
    headers: [
      'page_id', 'slug', 'title', 'summary', 'body_content', 'template',
      'status', 'created_at', 'updated_at', 'created_by',
    ],
  },
  {
    sheetName: 'WEBSITE_SEO',
    domain: 'WEBSITE_CMS',
    primaryKey: 'seo_id',
    description: 'Metadata SEO dan OpenGraph setiap halaman',
    headers: [
      'seo_id', 'page_id', 'meta_title', 'meta_description', 'og_image_url',
      'keywords', 'canonical_url', 'status', 'created_at', 'updated_at', 'created_by',
    ],
  },
  {
    sheetName: 'NEWS',
    domain: 'WEBSITE_CMS',
    primaryKey: 'news_id',
    description: 'Artikel berita kegiatan dan rilis resmi koperasi',
    headers: [
      'news_id', 'title', 'slug', 'summary', 'content', 'category', 'author',
      'cover_image_url', 'published_at', 'status', 'created_at', 'updated_at', 'created_by',
    ],
  },
  {
    sheetName: 'ANNOUNCEMENTS',
    domain: 'WEBSITE_CMS',
    primaryKey: 'announcement_id',
    description: 'Pengumuman resmi dan papan informasi Bara',
    headers: [
      'announcement_id', 'title', 'content', 'category', 'image_url', 'publish_date',
      'expiration_date', 'status', 'created_at', 'updated_at', 'created_by',
    ],
  },
  {
    sheetName: 'CONTACT_SETTINGS',
    domain: 'WEBSITE_CMS',
    primaryKey: 'contact_id',
    description: 'Informasi alamat, WhatsApp, media sosial, dan jam layanan',
    headers: [
      'contact_id', 'office_name', 'address', 'phone', 'whatsapp', 'email',
      'instagram_url', 'facebook_url', 'maps_url', 'operating_hours', 'status',
      'created_at', 'updated_at', 'created_by',
    ],
  },
  {
    sheetName: 'CONTENT_REVISIONS',
    domain: 'WEBSITE_CMS',
    primaryKey: 'revision_id',
    description: 'Riwayat perubahan konten website untuk audit dan pemulihan',
    headers: [
      'revision_id', 'entity_type', 'entity_id', 'snapshot_json', 'change_summary',
      'status', 'created_at', 'updated_at', 'created_by',
    ],
  },

  // 8. AUDIT, TRANSACTION, NOTIFICATION, BACKUP & SYSTEM
  {
    sheetName: 'AUDIT_LOGS',
    domain: 'SYSTEM_LOGS',
    primaryKey: 'log_id',
    description: 'Log jejak audit keamanan dan aktivitas administratif',
    legacyAliases: ['SHEET_AUDIT_LOGS'],
    headers: [
      'log_id', 'timestamp', 'user_id', 'user_role', 'action', 'module', 'reference_id',
      'description', 'ip_address', 'user_agent', 'result', 'status', 'created_at', 'updated_at',
    ],
  },
  {
    sheetName: 'TRANSACTION_LOGS',
    domain: 'SYSTEM_LOGS',
    primaryKey: 'tx_log_id',
    description: 'Log mutasi transaksi pembayaran, simpanan, dan stand',
    headers: [
      'tx_log_id', 'transaction_type', 'reference_id', 'member_id', 'amount',
      'previous_status', 'new_status', 'notes', 'status', 'created_at', 'updated_at', 'created_by',
    ],
  },
  {
    sheetName: 'NOTIFICATION_LOGS',
    domain: 'SYSTEM_LOGS',
    primaryKey: 'notification_id',
    description: 'Log pengiriman notifikasi email OTP dan status verifikasi',
    headers: [
      'notification_id', 'recipient_user_id', 'channel', 'title', 'message',
      'sent_at', 'delivery_status', 'error_message', 'status', 'created_at', 'updated_at',
    ],
  },
  {
    sheetName: 'BACKUP_LOGS',
    domain: 'SYSTEM_LOGS',
    primaryKey: 'backup_id',
    description: 'Riwayat inisialisasi, sinkronisasi, migrasi, dan cadangan sistem',
    headers: [
      'backup_id', 'backup_type', 'spreadsheet_id', 'drive_folder_id', 'drive_file_id',
      'summary', 'executed_by', 'status', 'created_at', 'updated_at',
    ],
  },
  {
    sheetName: 'API_IDEMPOTENCY',
    domain: 'SYSTEM_LOGS',
    primaryKey: 'idempotency_key',
    description: 'Kunci idempotensi mencegah duplikasi eksekusi request',
    headers: [
      'idempotency_key', 'action', 'actor_id', 'request_hash', 'response_json',
      'expires_at', 'status', 'created_at', 'updated_at',
    ],
  },
  {
    sheetName: 'SYSTEM_SETTINGS',
    domain: 'SYSTEM_LOGS',
    primaryKey: 'setting_key',
    description: 'Konfigurasi relasi Spreadsheet, Folder ID Drive, dan parameter sistem',
    headers: [
      'setting_key', 'setting_value', 'category', 'description', 'is_sensitive',
      'status', 'created_at', 'updated_at', 'created_by',
    ],
  },
];

export interface SheetInspectionItem {
  sheetName: string;
  domain: string;
  exists: boolean;
  rowCount: number;
  expectedHeaders: string[];
  actualHeaders: string[];
  missingHeaders: string[];
  extraHeaders: string[];
  headerStatus: 'MISSING_SHEET' | 'MATCH' | 'MISSING_COLUMNS' | 'HEADER_MISMATCH' | 'EMPTY_HEADER';
  hasExistingData: boolean;
  legacyAliasFound?: string;
}

export interface FolderInspectionItem {
  key: string;
  configKey: string;
  folderName: string;
  exists: boolean;
  folderId: string | null;
  sensitive: boolean;
  accessLevel: 'RESTRICTED' | 'PUBLIC_WARNING' | 'UNKNOWN';
  status: 'AVAILABLE' | 'MISSING' | 'ERROR';
}

export interface WorkspaceSetupStatus {
  executionMode: 'GAS_LIVE' | 'LOCAL_SANDBOX';
  gasConfigured: boolean;
  spreadsheet: {
    spreadsheetId: string;
    spreadsheetName: string;
    connected: boolean;
    accessible: boolean;
    error?: string;
    totalExpectedSheets: number;
    availableSheetsCount: number;
    missingSheetsCount: number;
    compliantHeadersCount: number;
    needsMigrationCount: number;
    sheets: SheetInspectionItem[];
  };
  drive: {
    parentFolderId: string;
    parentFolderName: string;
    rootContainerId: string | null;
    rootContainerName: string;
    accessible: boolean;
    permissionVerified: boolean;
    permissionSummary: string;
    error?: string;
    totalExpectedFolders: number;
    availableFoldersCount: number;
    missingFoldersCount: number;
    folders: FolderInspectionItem[];
  };
  configRelations: Record<string, string>;
  lastSyncedAt: string | null;
  lastInitializedAt: string | null;
  lastBackupLogId: string | null;
}

export interface InitializationReport {
  success: boolean;
  partialSuccess: boolean;
  dryRun: boolean;
  executionMode: 'GAS_LIVE' | 'LOCAL_SANDBOX';
  timestamp: string;
  executedBy: string;
  spreadsheetId: string;
  driveParentFolderId: string;
  requiresMigrationApproval?: boolean;
  migrationWarnings: Array<{
    sheetName: string;
    issue: string;
    missingHeaders: string[];
    hasExistingData: boolean;
    recommendedAction: string;
  }>;
  spreadsheetSummary: {
    existingSheetsFound: string[];
    sheetsCreated: string[];
    headersCreatedOrRepaired: string[];
    sheetsNeedingMigration: string[];
  };
  driveSummary: {
    parentFolderVerified: boolean;
    rootContainerCreated: boolean;
    rootContainerId: string | null;
    foldersCreated: Array<{ folderName: string; folderId: string }>;
    foldersExisting: Array<{ folderName: string; folderId: string }>;
    accessPermissions: string;
  };
  errors: string[];
  recoveryInstructions: string[];
  statusSnapshot?: WorkspaceSetupStatus;
}

const VALID_GOOGLE_ID_REGEX = /^[A-Za-z0-9_-]{15,80}$/;

export function isValidGoogleResourceId(id: string): boolean {
  return VALID_GOOGLE_ID_REGEX.test(String(id || '').trim());
}

/**
 * Safely extract Google Spreadsheet ID from either a raw ID or a Google Sheets URL.
 * Rejects arbitrary external URLs / SSRF vectors.
 */
export function extractGoogleSpreadsheetId(input: string): { valid: boolean; id: string; error?: string } {
  const raw = String(input || '').trim();
  if (!raw) {
    return { valid: false, id: '', error: 'Spreadsheet ID atau URL wajib diisi.' };
  }

  if (isValidGoogleResourceId(raw)) {
    return { valid: true, id: raw };
  }

  try {
    const parsed = new URL(raw);
    if (parsed.hostname !== 'docs.google.com') {
      return {
        valid: false,
        id: '',
        error: 'URL Spreadsheet tidak valid. Harus berasal dari docs.google.com/spreadsheets/d/...',
      };
    }
    const match = parsed.pathname.match(/\/spreadsheets\/d\/([A-Za-z0-9_-]{15,80})/);
    if (match && match[1]) {
      return { valid: true, id: match[1] };
    }
    return {
      valid: false,
      id: '',
      error: 'ID Google Spreadsheet tidak ditemukan di dalam URL.',
    };
  } catch {
    return {
      valid: false,
      id: '',
      error: 'Format Spreadsheet ID tidak valid (harus 15-80 karakter alfanumerik atau URL Google Sheets resmi).',
    };
  }
}

/**
 * Safely extract Google Drive Folder ID from either a raw ID or a Google Drive URL.
 */
export function extractGoogleDriveFolderId(input: string): { valid: boolean; id: string; error?: string } {
  const raw = String(input || '').trim();
  if (!raw) {
    return { valid: false, id: '', error: 'Google Drive Folder ID atau URL wajib diisi.' };
  }

  if (isValidGoogleResourceId(raw)) {
    return { valid: true, id: raw };
  }

  try {
    const parsed = new URL(raw);
    if (parsed.hostname !== 'drive.google.com') {
      return {
        valid: false,
        id: '',
        error: 'URL Folder Drive tidak valid. Harus berasal dari drive.google.com/drive/folders/...',
      };
    }
    const folderMatch = parsed.pathname.match(/\/folders\/([A-Za-z0-9_-]{15,80})/);
    if (folderMatch && folderMatch[1]) {
      return { valid: true, id: folderMatch[1] };
    }
    const idParam = parsed.searchParams.get('id');
    if (idParam && isValidGoogleResourceId(idParam)) {
      return { valid: true, id: idParam };
    }
    return {
      valid: false,
      id: '',
      error: 'ID Folder Google Drive tidak ditemukan di dalam URL.',
    };
  } catch {
    return {
      valid: false,
      id: '',
      error: 'Format Folder ID tidak valid (harus 15-80 karakter alfanumerik atau URL Google Drive resmi).',
    };
  }
}
