/**
 * ============================================================================
 * SpreadsheetSchemaService.gs
 * Centralized Schema & Non-Destructive Header Validation for 41 Sheets
 * Koperasi Berau Melangkah Bersama - Banuarasa Weekend Market
 * ============================================================================
 */

var CANONICAL_SCHEMAS_MAP = {
  // 1. AUTH & SESSIONS
  "USERS": {
    domain: "AUTH",
    primaryKey: "user_id",
    headers: ["user_id", "username", "email", "password_hash", "role", "member_id", "full_name", "is_verified", "status", "last_login_at", "created_at", "updated_at", "created_by"]
  },
  "USER_SESSIONS": {
    domain: "AUTH",
    primaryKey: "session_id",
    headers: ["session_id", "user_id", "role", "token_hash", "ip_address", "user_agent", "expires_at", "revoked_at", "status", "created_at", "updated_at"]
  },
  "OTP_VERIFICATIONS": {
    domain: "AUTH",
    primaryKey: "otp_id",
    headers: ["otp_id", "user_id", "email", "otp_hash", "purpose", "attempt_count", "expires_at", "verified_at", "status", "created_at", "updated_at"]
  },

  // 2. COOPERATIVE & MEMBERS
  "MEMBERS": {
    domain: "MEMBERSHIP",
    primaryKey: "member_id",
    legacyAliases: ["SHEET_ANGGOTA_KOPERASI"],
    headers: ["member_id", "nomor_anggota", "user_id", "nik", "nama_lengkap", "tempat_lahir", "tanggal_lahir", "jenis_kelamin", "alamat", "nomor_hp", "whatsapp", "email", "tipe_keanggotaan", "status_koperasi", "is_cooperative_member", "foto_profil_url", "status", "tanggal_bergabung", "created_at", "updated_at", "created_by"]
  },
  "MEMBER_VERIFICATIONS": {
    domain: "MEMBERSHIP",
    primaryKey: "verification_id",
    headers: ["verification_id", "member_id", "verification_type", "verification_status", "notes", "verified_by", "verified_at", "status", "created_at", "updated_at"]
  },
  "BUSINESSES": {
    domain: "MEMBERSHIP",
    primaryKey: "business_id",
    headers: ["business_id", "member_id", "nama_usaha", "kategori_usaha", "deskripsi_usaha", "alamat_usaha", "instagram", "whatsapp", "logo_url", "status", "created_at", "updated_at", "created_by"]
  },
  "LEGALITIES": {
    domain: "MEMBERSHIP",
    primaryKey: "legality_id",
    legacyAliases: ["SHEET_DOKUMEN_LEGALITAS"],
    headers: ["legality_id", "member_id", "business_id", "document_type", "document_number", "file_id", "file_name", "drive_file_id", "drive_url", "verification_status", "verified_by", "verified_at", "rejection_reason", "status", "created_at", "updated_at", "created_by"]
  },

  // 3. SAVINGS
  "SAVINGS_TYPES": {
    domain: "SAVINGS",
    primaryKey: "savings_type_id",
    headers: ["savings_type_id", "code", "name", "description", "default_amount", "installment_amount", "is_mandatory", "frequency", "status", "created_at", "updated_at", "created_by"]
  },
  "SAVINGS_ACCOUNTS": {
    domain: "SAVINGS",
    primaryKey: "savings_account_id",
    headers: ["savings_account_id", "member_id", "savings_type_id", "total_balance", "target_amount", "paid_installments", "last_payment_date", "status", "created_at", "updated_at"]
  },
  "SAVINGS_TRANSACTIONS": {
    domain: "SAVINGS",
    primaryKey: "savings_transaction_id",
    legacyAliases: ["SHEET_SIMPANAN"],
    headers: ["savings_transaction_id", "savings_account_id", "member_id", "savings_type_id", "payment_id", "period_month_year", "transaction_type", "amount", "payment_date", "notes", "status", "created_at", "updated_at", "created_by"]
  },
  "SAVINGS_SETTINGS": {
    domain: "SAVINGS",
    primaryKey: "settings_id",
    headers: ["settings_id", "simpanan_pokok_nominal", "simpanan_pokok_cicilan_nominal", "simpanan_wajib_nominal", "nama_koperasi", "nama_bank", "nomor_rekening", "atas_nama_rekening", "nomor_wa_konfirmasi", "catatan_iuran", "status", "created_at", "updated_at", "created_by"]
  },

  // 4. BANUARASA TENANTS & 64 STAND EVENTS
  "TENANTS": {
    domain: "BANUARASA_EVENT",
    primaryKey: "tenant_id",
    headers: ["tenant_id", "member_id", "business_id", "tenant_code", "tenant_name", "category", "contact_phone", "status", "created_at", "updated_at", "created_by"]
  },
  "TENANT_LOCATIONS": {
    domain: "BANUARASA_EVENT",
    primaryKey: "location_id",
    headers: ["location_id", "stand_code", "stand_category", "zone_name", "default_tariff", "display_order", "status", "created_at", "updated_at"]
  },
  "TENANT_TARIFFS": {
    domain: "BANUARASA_EVENT",
    primaryKey: "tariff_id",
    legacyAliases: ["SHEET_KONFIGURASI_STAND"],
    headers: ["tariff_id", "stand_category", "label", "stand_range", "stand_count", "amount", "effective_from", "status", "created_at", "updated_at", "created_by"]
  },
  "MARKET_EVENTS": {
    domain: "BANUARASA_EVENT",
    primaryKey: "event_id",
    legacyAliases: ["SHEET_EVENT_MARKET"],
    headers: ["event_id", "event_number", "event_name", "event_date", "start_time", "end_time", "location", "description", "banner_file_id", "banner_url", "registration_open", "registration_close", "total_stands", "status", "created_at", "updated_at", "created_by"]
  },
  "TENANT_BOOKINGS": {
    domain: "BANUARASA_EVENT",
    primaryKey: "booking_id",
    legacyAliases: ["SHEET_REGISTRASI_STAND"],
    headers: ["booking_id", "event_id", "member_id", "tenant_id", "stand_code", "stand_category", "stand_price", "booking_date", "booking_status", "payment_status", "payment_deadline", "check_in_status", "check_in_time", "notes", "status", "created_at", "updated_at", "created_by"]
  },
  "TENANT_PAYMENTS": {
    domain: "BANUARASA_EVENT",
    primaryKey: "payment_id",
    legacyAliases: ["SHEET_PEMBAYARAN"],
    headers: ["payment_id", "booking_id", "member_id", "payment_type", "amount", "payment_method", "payment_date", "proof_file_id", "proof_file_url", "verification_status", "verified_by", "verified_at", "rejection_reason", "status", "created_at", "updated_at", "created_by"]
  },

  // 5. SALES REPORTS
  "SALES_REPORTS": {
    domain: "SALES",
    primaryKey: "sales_report_id",
    legacyAliases: ["SHEET_OMZET_PENJUALAN"],
    headers: ["sales_report_id", "event_id", "member_id", "booking_id", "total_transactions", "total_items_sold", "gross_sales", "cost", "net_profit", "notes", "report_status", "submitted_at", "verified_by", "verified_at", "status", "created_at", "updated_at", "created_by"]
  },
  "SALES_ITEMS": {
    domain: "SALES",
    primaryKey: "sales_item_id",
    headers: ["sales_item_id", "sales_report_id", "product_id", "product_name", "quantity", "unit_price", "subtotal", "status", "created_at", "updated_at"]
  },
  "SALES_REPORT_REVISIONS": {
    domain: "SALES",
    primaryKey: "revision_id",
    headers: ["revision_id", "sales_report_id", "revised_by", "previous_gross_sales", "new_gross_sales", "reason", "status", "created_at", "updated_at"]
  },

  // 6. STORAGE & DOCUMENTATION
  "FILE_STORAGE": {
    domain: "STORAGE_DOCS",
    primaryKey: "file_id",
    headers: ["file_id", "drive_file_id", "folder_key", "drive_folder_id", "file_name", "mime_type", "file_size", "drive_url", "direct_url", "entity_type", "entity_id", "uploaded_by", "status", "created_at", "updated_at"]
  },
  "PAYMENT_ATTACHMENTS": {
    domain: "STORAGE_DOCS",
    primaryKey: "attachment_id",
    headers: ["attachment_id", "payment_id", "file_id", "drive_file_id", "drive_url", "mime_type", "status", "created_at", "updated_at", "created_by"]
  },
  "DOCUMENTATION": {
    domain: "STORAGE_DOCS",
    primaryKey: "documentation_id",
    headers: ["documentation_id", "event_id", "title", "year", "category", "caption", "cover_file_id", "status", "created_at", "updated_at", "created_by"]
  },
  "DOCUMENTATION_FILES": {
    domain: "STORAGE_DOCS",
    primaryKey: "doc_file_id",
    headers: ["doc_file_id", "documentation_id", "file_id", "drive_file_id", "drive_url", "caption", "sort_order", "status", "created_at", "updated_at"]
  },

  // 7. WEBSITE CMS & CONTENT
  "WEBSITE_SETTINGS": {
    domain: "WEBSITE_CMS",
    primaryKey: "setting_id",
    headers: ["setting_id", "setting_key", "setting_value", "organization_name", "tagline", "sub_tagline", "logo_url", "status", "created_at", "updated_at", "created_by"]
  },
  "WEBSITE_SECTIONS": {
    domain: "WEBSITE_CMS",
    primaryKey: "section_id",
    headers: ["section_id", "page_slug", "section_key", "title", "subtitle", "content_json", "sort_order", "status", "created_at", "updated_at", "created_by"]
  },
  "WEBSITE_MEDIA": {
    domain: "WEBSITE_CMS",
    primaryKey: "media_id",
    legacyAliases: ["SHEET_PRODUK_UMKM"],
    headers: ["media_id", "category", "title", "source_type", "media_url", "drive_file_id", "alt_text", "sort_order", "status", "created_at", "updated_at", "created_by"]
  },
  "WEBSITE_NAVIGATION": {
    domain: "WEBSITE_CMS",
    primaryKey: "nav_id",
    headers: ["nav_id", "label", "target_path", "icon_name", "parent_id", "sort_order", "required_role", "status", "created_at", "updated_at", "created_by"]
  },
  "WEBSITE_THEMES": {
    domain: "WEBSITE_CMS",
    primaryKey: "theme_id",
    headers: ["theme_id", "theme_name", "primary_color", "secondary_color", "accent_color", "font_family", "config_json", "status", "created_at", "updated_at", "created_by"]
  },
  "WEBSITE_PAGES": {
    domain: "WEBSITE_CMS",
    primaryKey: "page_id",
    headers: ["page_id", "slug", "title", "summary", "body_content", "template", "status", "created_at", "updated_at", "created_by"]
  },
  "WEBSITE_SEO": {
    domain: "WEBSITE_CMS",
    primaryKey: "seo_id",
    headers: ["seo_id", "page_id", "meta_title", "meta_description", "og_image_url", "keywords", "canonical_url", "status", "created_at", "updated_at", "created_by"]
  },
  "NEWS": {
    domain: "WEBSITE_CMS",
    primaryKey: "news_id",
    headers: ["news_id", "title", "slug", "summary", "content", "category", "author", "cover_image_url", "published_at", "status", "created_at", "updated_at", "created_by"]
  },
  "ANNOUNCEMENTS": {
    domain: "WEBSITE_CMS",
    primaryKey: "announcement_id",
    headers: ["announcement_id", "title", "content", "category", "image_url", "publish_date", "expiration_date", "status", "created_at", "updated_at", "created_by"]
  },
  "CONTACT_SETTINGS": {
    domain: "WEBSITE_CMS",
    primaryKey: "contact_id",
    headers: ["contact_id", "office_name", "address", "phone", "whatsapp", "email", "instagram_url", "facebook_url", "maps_url", "operating_hours", "status", "created_at", "updated_at", "created_by"]
  },
  "CONTENT_REVISIONS": {
    domain: "WEBSITE_CMS",
    primaryKey: "revision_id",
    headers: ["revision_id", "entity_type", "entity_id", "snapshot_json", "change_summary", "status", "created_at", "updated_at", "created_by"]
  },

  // 8. AUDIT, TRANSACTION, NOTIFICATION, BACKUP & SYSTEM
  "AUDIT_LOGS": {
    domain: "SYSTEM_LOGS",
    primaryKey: "log_id",
    legacyAliases: ["SHEET_AUDIT_LOGS"],
    headers: ["log_id", "timestamp", "user_id", "user_role", "action", "module", "reference_id", "description", "ip_address", "user_agent", "result", "status", "created_at", "updated_at"]
  },
  "TRANSACTION_LOGS": {
    domain: "SYSTEM_LOGS",
    primaryKey: "tx_log_id",
    headers: ["tx_log_id", "transaction_type", "reference_id", "member_id", "amount", "previous_status", "new_status", "notes", "status", "created_at", "updated_at", "created_by"]
  },
  "NOTIFICATION_LOGS": {
    domain: "SYSTEM_LOGS",
    primaryKey: "notification_id",
    headers: ["notification_id", "recipient_user_id", "channel", "title", "message", "sent_at", "delivery_status", "error_message", "status", "created_at", "updated_at"]
  },
  "BACKUP_LOGS": {
    domain: "SYSTEM_LOGS",
    primaryKey: "backup_id",
    headers: ["backup_id", "backup_type", "spreadsheet_id", "drive_folder_id", "drive_file_id", "summary", "executed_by", "status", "created_at", "updated_at"]
  },
  "API_IDEMPOTENCY": {
    domain: "SYSTEM_LOGS",
    primaryKey: "idempotency_key",
    headers: ["idempotency_key", "action", "actor_id", "request_hash", "response_json", "expires_at", "status", "created_at", "updated_at"]
  },
  "SYSTEM_SETTINGS": {
    domain: "SYSTEM_LOGS",
    primaryKey: "setting_key",
    headers: ["setting_key", "setting_value", "category", "description", "is_sensitive", "status", "created_at", "updated_at", "created_by"]
  }
};

function getCanonicalSheetNames() {
  return Object.keys(CANONICAL_SCHEMAS_MAP);
}

function getSchemaDefinition(sheetName) {
  return CANONICAL_SCHEMAS_MAP[sheetName] || null;
}

function formatHeaderRowStyle_(sheet, colCount) {
  if (!sheet || colCount <= 0) return;
  var headerRange = sheet.getRange(1, 1, 1, colCount);
  headerRange.setBackground("#0f5132");
  headerRange.setFontColor("#ffffff");
  headerRange.setFontWeight("bold");
  sheet.setFrozenRows(1);
}

/**
 * Validasi struktur schema seluruh 41 sheet secara non-destruktif (read-only).
 */
function validateSheetSchema(ss) {
  var sheetNames = getCanonicalSheetNames();
  var items = [];
  var availableCount = 0;
  var missingCount = 0;
  var compliantCount = 0;
  var needsMigrationCount = 0;

  // Map existing sheets once (batch inspection)
  var existingSheetsMap = {};
  var allSheets = ss.getSheets();
  for (var s = 0; s < allSheets.length; s++) {
    existingSheetsMap[allSheets[s].getName()] = allSheets[s];
  }

  for (var i = 0; i < sheetNames.length; i++) {
    var name = sheetNames[i];
    var def = CANONICAL_SCHEMAS_MAP[name];
    var expected = def.headers;
    var sheet = existingSheetsMap[name] || null;

    var legacyFound = "";
    if (!sheet && def.legacyAliases) {
      for (var a = 0; a < def.legacyAliases.length; a++) {
        if (existingSheetsMap[def.legacyAliases[a]]) {
          legacyFound = def.legacyAliases[a];
          break;
        }
      }
    }

    if (!sheet) {
      missingCount++;
      items.push({
        sheetName: name,
        domain: def.domain,
        exists: false,
        rowCount: 0,
        expectedHeaders: expected,
        actualHeaders: [],
        missingHeaders: expected.slice(),
        extraHeaders: [],
        headerStatus: "MISSING_SHEET",
        hasExistingData: false,
        legacyAliasFound: legacyFound || undefined
      });
      continue;
    }

    availableCount++;
    var lastRow = sheet.getLastRow();
    var lastCol = sheet.getLastColumn();
    var actualHeaders = [];
    if (lastRow >= 1 && lastCol >= 1) {
      var rawHeader = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
      for (var c = 0; c < rawHeader.length; c++) {
        var h = String(rawHeader[c] || "").trim();
        if (h) actualHeaders.push(h);
      }
    }

    var missingHeaders = [];
    for (var eIdx = 0; eIdx < expected.length; eIdx++) {
      if (actualHeaders.indexOf(expected[eIdx]) === -1) {
        missingHeaders.push(expected[eIdx]);
      }
    }

    var extraHeaders = [];
    for (var aIdx = 0; aIdx < actualHeaders.length; aIdx++) {
      if (expected.indexOf(actualHeaders[aIdx]) === -1) {
        extraHeaders.push(actualHeaders[aIdx]);
      }
    }

    var hasExistingData = lastRow > 1;
    var headerStatus = "MATCH";
    if (actualHeaders.length === 0) {
      headerStatus = "EMPTY_HEADER";
      needsMigrationCount++;
    } else if (missingHeaders.length > 0 && extraHeaders.length > 0) {
      headerStatus = "HEADER_MISMATCH";
      needsMigrationCount++;
    } else if (missingHeaders.length > 0) {
      headerStatus = "MISSING_COLUMNS";
      needsMigrationCount++;
    } else {
      compliantCount++;
    }

    items.push({
      sheetName: name,
      domain: def.domain,
      exists: true,
      rowCount: Math.max(0, lastRow - 1),
      expectedHeaders: expected,
      actualHeaders: actualHeaders,
      missingHeaders: missingHeaders,
      extraHeaders: extraHeaders,
      headerStatus: headerStatus,
      hasExistingData: hasExistingData,
      legacyAliasFound: legacyFound || undefined
    });
  }

  return {
    totalExpectedSheets: sheetNames.length,
    availableSheetsCount: availableCount,
    missingSheetsCount: missingCount,
    compliantHeadersCount: compliantCount,
    needsMigrationCount: needsMigrationCount,
    sheets: items
  };
}

/**
 * Membuat sheet yang belum ada beserta header resmi secara idempotent (batch).
 * Tidak pernah menghapus atau mengosongkan sheet yang sudah ada.
 */
function createMissingSheets(ss, dryRun) {
  var sheetNames = getCanonicalSheetNames();
  var created = [];
  var existing = [];
  var errors = [];

  for (var i = 0; i < sheetNames.length; i++) {
    var name = sheetNames[i];
    var def = CANONICAL_SCHEMAS_MAP[name];
    try {
      var sheet = ss.getSheetByName(name);
      if (sheet) {
        existing.push(name);
        continue;
      }
      if (!dryRun) {
        sheet = ss.insertSheet(name);
        sheet.getRange(1, 1, 1, def.headers.length).setValues([def.headers]);
        formatHeaderRowStyle_(sheet, def.headers.length);
      }
      created.push(name);
    } catch (err) {
      errors.push("Gagal membuat sheet '" + name + "': " + err.message);
    }
  }

  return {
    existingSheets: existing,
    createdSheets: created,
    errors: errors
  };
}

/**
 * Menjamin sheet memiliki header lengkap secara non-destruktif:
 * - Jika baris 1 kosong dan belum ada data: tulis header lengkap.
 * - Jika ada kolom yang kurang dan allowAppendColumns=true: tambahkan kolom yang kurang di ujung kanan (TIDAK PERNAH menghapus kolom lama!).
 */
function ensureSheetHeaders(ss, dryRun, allowAppendColumns) {
  var inspection = validateSheetSchema(ss);
  var repaired = [];
  var migrationWarnings = [];
  var errors = [];

  for (var i = 0; i < inspection.sheets.length; i++) {
    var item = inspection.sheets[i];
    if (!item.exists) continue;

    if (item.headerStatus === "MATCH") continue;

    try {
      var sheet = ss.getSheetByName(item.sheetName);
      if (!sheet) continue;

      if (item.headerStatus === "EMPTY_HEADER" && !item.hasExistingData) {
        if (!dryRun) {
          sheet.getRange(1, 1, 1, item.expectedHeaders.length).setValues([item.expectedHeaders]);
          formatHeaderRowStyle_(sheet, item.expectedHeaders.length);
        }
        repaired.push(item.sheetName);
      } else if (item.missingHeaders.length > 0) {
        if (allowAppendColumns) {
          if (!dryRun) {
            var startCol = Math.max(1, sheet.getLastColumn() + 1);
            sheet.getRange(1, startCol, 1, item.missingHeaders.length).setValues([item.missingHeaders]);
            formatHeaderRowStyle_(sheet, sheet.getLastColumn());
          }
          repaired.push(item.sheetName);
        } else {
          migrationWarnings.push({
            sheetName: item.sheetName,
            issue: item.headerStatus,
            missingHeaders: item.missingHeaders,
            hasExistingData: item.hasExistingData,
            recommendedAction: "Tambahkan kolom yang kurang (" + item.missingHeaders.join(", ") + ") di ujung kanan tanpa menghapus kolom lama."
          });
        }
      }
    } catch (err) {
      errors.push("Gagal memeriksa/memperbaiki header sheet '" + item.sheetName + "': " + err.message);
    }
  }

  return {
    headersCreatedOrRepaired: repaired,
    migrationWarnings: migrationWarnings,
    errors: errors
  };
}
