import { INITIAL_EVENTS, INITIAL_MEMBERS, INITIAL_REGISTRATIONS, INITIAL_SAVINGS } from '../../src/data/initialData';
import {
  DEFAULT_STAND_CONFIG,
  TOTAL_STANDS_COUNT,
  generateAll64Stands,
  getStandCategory,
  getStandPrice,
  isStandOccupiedStatus,
  isValidStandCode,
  normalizeStandCode,
  validateStandConfig,
} from '../../src/services/standEngine';
import {
  DEFAULT_DRIVE_PARENT_FOLDER_ID,
  DEFAULT_SPREADSHEET_ID,
  extractGoogleDriveFolderId,
  extractGoogleSpreadsheetId,
} from '../../src/services/workspaceSchema';
import { defaultWorkspaceSetupEngine } from '../workspaceSetupEngine';
import {
  CSRF_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  clearAuthCookies,
  getCookieValue,
  setAuthCookies,
  setCsrfCookie,
} from './cookies';
import { generateOpaqueToken, generateUniqueId, hashSessionToken } from './crypto';
import { validateCsrfRequest } from './csrf';
import { callSignedGasGateway, getConfiguredGasUrl, getConfiguredHmacSecret } from './gasGateway';
import {
  ApiRequest,
  ApiResponse,
  applyStrictCors,
  getClientIp,
  getHeaderValue,
  getQueryParam,
  parseJsonBody,
  sendJson,
} from './http';
import { requestEmailOtp, SESSION_TTL_MS, verifyEmailOtp } from './otpService';
import { loadSharedAppState, saveSharedAppState, securityStore } from './persistentStore';
import {
  canAccessCooperativeSavings,
  canAccessTenantData,
  canManageBanuarasaMarket,
  canManageCooperative,
  requireAuth,
  resolveAuthenticatedRequest,
} from './rbac';
import { CanonicalRole, SessionRecord, TenantRecord, UserRecord, normalizeRole } from './types';

function serializeClientUser(user: UserRecord) {
  return {
    id: user.user_id,
    user_id: user.user_id,
    username: user.username,
    name: user.full_name,
    full_name: user.full_name,
    email: user.email,
    role: user.role,
    member_id: user.member_id,
    tenant_id: user.tenant_id,
    is_cooperative_member: user.is_cooperative_member,
    status_koperasi: user.status_koperasi,
    is_banuarasa_tenant: user.is_banuarasa_tenant,
    tenant_status: user.tenant_status,
    foto_profil_url: user.foto_profil_url,
    nomor_anggota: user.nomor_anggota,
    nama_usaha: user.nama_usaha,
  };
}

function getEffectiveMembersList() {
  const state = loadSharedAppState();
  return Array.isArray(state.members) && state.members.length > 0 ? state.members : INITIAL_MEMBERS;
}

function getEffectiveEventsList() {
  const state = loadSharedAppState();
  return Array.isArray(state.events) && state.events.length > 0 ? state.events : INITIAL_EVENTS;
}

function getEffectiveRegistrationsList() {
  const state = loadSharedAppState();
  const raw =
    Array.isArray(state.registrations) && state.registrations.length > 0
      ? state.registrations
      : INITIAL_REGISTRATIONS;
  return raw.map((r: any) => ({ ...r, stand_code: normalizeStandCode(r?.stand_code) }));
}

function getEffectiveSavingsList() {
  const state = loadSharedAppState();
  return Array.isArray(state.savings) && state.savings.length > 0 ? state.savings : INITIAL_SAVINGS;
}

function getEffectivePaymentsList() {
  const state = loadSharedAppState();
  return Array.isArray(state.payments) ? state.payments : [];
}

function getEffectiveSalesList() {
  const state = loadSharedAppState();
  return Array.isArray(state.salesReports) ? state.salesReports : [];
}

function requirePreAuthCsrf(req: ApiRequest, res: ApiResponse): boolean {
  const active = resolveAuthenticatedRequest(req);
  const csrf = validateCsrfRequest(req, active?.session.csrf_token);
  if (!csrf.valid) {
    sendJson(res, 403, {
      success: false,
      error: csrf.reason || 'Validasi keamanan CSRF gagal.',
    });
    return false;
  }
  return true;
}

export async function handleAuthCsrf(req: ApiRequest, res: ApiResponse) {
  if (applyStrictCors(req, res)) return;
  if (req.method !== 'GET') {
    return sendJson(res, 405, { success: false, error: 'Method not allowed' });
  }

  const active = resolveAuthenticatedRequest(req);
  if (active) {
    setCsrfCookie(req, res, active.session.csrf_token);
    return sendJson(res, 200, { success: true, csrfToken: active.session.csrf_token });
  }

  const existing = getCookieValue(req, CSRF_COOKIE_NAME);
  const token = existing && existing.length >= 24 ? existing : generateOpaqueToken(24);
  setCsrfCookie(req, res, token);
  return sendJson(res, 200, { success: true, csrfToken: token });
}

export async function handleAuthOtpRequest(req: ApiRequest, res: ApiResponse) {
  if (applyStrictCors(req, res)) return;
  if (req.method !== 'POST') {
    return sendJson(res, 405, { success: false, error: 'Method not allowed' });
  }
  if (!requirePreAuthCsrf(req, res)) return;

  const body = await parseJsonBody(req);
  const outcome = await requestEmailOtp({
    email: String(body.email || ''),
    purpose: body.purpose === 'REGISTER' ? 'REGISTER' : 'LOGIN',
    ipAddress: getClientIp(req),
    userAgent: getHeaderValue(req, 'user-agent'),
  });

  if (outcome.retryAfterSeconds) {
    res.setHeader('Retry-After', String(outcome.retryAfterSeconds));
  }
  return sendJson(res, outcome.statusCode, {
    success: outcome.success,
    message: outcome.message,
    error: outcome.error,
    cooldownSeconds: outcome.cooldownSeconds,
    expiresInSeconds: outcome.expiresInSeconds,
    retryAfterSeconds: outcome.retryAfterSeconds,
  });
}

export async function handleAuthOtpVerify(req: ApiRequest, res: ApiResponse) {
  if (applyStrictCors(req, res)) return;
  if (req.method !== 'POST') {
    return sendJson(res, 405, { success: false, error: 'Method not allowed' });
  }
  if (!requirePreAuthCsrf(req, res)) return;

  const body = await parseJsonBody(req);
  const previousRawToken = getCookieValue(req, SESSION_COOKIE_NAME);
  const outcome = await verifyEmailOtp({
    email: String(body.email || ''),
    otp: String(body.otp || body.code || ''),
    ipAddress: getClientIp(req),
    userAgent: getHeaderValue(req, 'user-agent'),
    previousRawSessionToken: previousRawToken,
  });

  if (!outcome.success || !outcome.user || !outcome.rawSessionToken || !outcome.csrfToken) {
    return sendJson(res, outcome.statusCode, {
      success: false,
      error: outcome.error || 'Verifikasi OTP gagal.',
    });
  }

  setAuthCookies(req, res, outcome.rawSessionToken, outcome.csrfToken, Math.floor(SESSION_TTL_MS / 1000));
  return sendJson(res, 200, {
    success: true,
    message: outcome.message,
    csrfToken: outcome.csrfToken,
    data: {
      user: serializeClientUser(outcome.user),
    },
  });
}

export async function handleAuthMe(req: ApiRequest, res: ApiResponse) {
  if (applyStrictCors(req, res)) return;
  if (req.method !== 'GET') {
    return sendJson(res, 405, { success: false, error: 'Method not allowed' });
  }

  const ctx = resolveAuthenticatedRequest(req);
  if (!ctx) {
    return sendJson(res, 401, {
      success: false,
      error: 'Belum terotentikasi atau sesi kedaluwarsa.',
    });
  }

  setCsrfCookie(req, res, ctx.session.csrf_token);
  return sendJson(res, 200, {
    success: true,
    csrfToken: ctx.session.csrf_token,
    data: {
      user: serializeClientUser(ctx.user),
      session: {
        session_id: ctx.session.session_id,
        expires_at: ctx.session.expires_at,
      },
    },
  });
}

export async function handleAuthLogout(req: ApiRequest, res: ApiResponse) {
  if (applyStrictCors(req, res)) return;
  if (req.method !== 'POST') {
    return sendJson(res, 405, { success: false, error: 'Method not allowed' });
  }

  const ctx = requireAuth(req, res, { enforceCsrf: true });
  if (!ctx) return;

  securityStore.revokeSessionById(ctx.session.session_id, 'REVOKED');
  clearAuthCookies(req, res);

  securityStore.appendAudit({
    user_id: ctx.user.user_id,
    user_role: ctx.user.role,
    action: 'LOGOUT',
    module: 'AUTH',
    reference_id: ctx.session.session_id,
    description: 'Sesi pengguna dicabut melalui logout',
    ip_address: getClientIp(req),
    user_agent: getHeaderValue(req, 'user-agent'),
    result: 'SUCCESS',
  });

  return sendJson(res, 200, { success: true, message: 'Berhasil keluar dari sistem.' });
}

export async function handleAuthRefresh(req: ApiRequest, res: ApiResponse) {
  if (applyStrictCors(req, res)) return;
  if (req.method !== 'POST') {
    return sendJson(res, 405, { success: false, error: 'Method not allowed' });
  }

  const ctx = requireAuth(req, res, { enforceCsrf: true });
  if (!ctx) return;

  // Rotate session token cleanly
  securityStore.revokeSessionById(ctx.session.session_id, 'REVOKED');
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const rawSessionToken = generateOpaqueToken(32);
  const csrfToken = generateOpaqueToken(24);
  const newSession: SessionRecord = {
    session_id: generateUniqueId('SES'),
    user_id: ctx.user.user_id,
    role: ctx.user.role,
    token_hash: hashSessionToken(rawSessionToken),
    csrf_token: csrfToken,
    ip_address: getClientIp(req),
    user_agent: getHeaderValue(req, 'user-agent'),
    expires_at: new Date(nowMs + SESSION_TTL_MS).toISOString(),
    status: 'ACTIVE',
    created_at: nowIso,
    updated_at: nowIso,
  };

  securityStore.mutate((db) => {
    db.sessions.push(newSession);
  });

  setAuthCookies(req, res, rawSessionToken, csrfToken, Math.floor(SESSION_TTL_MS / 1000));
  return sendJson(res, 200, {
    success: true,
    csrfToken,
    data: {
      user: serializeClientUser(ctx.user),
      session: { session_id: newSession.session_id, expires_at: newSession.expires_at },
    },
  });
}

export async function handleAuthBootstrapSuperAdmin(req: ApiRequest, res: ApiResponse) {
  if (applyStrictCors(req, res)) return;
  if (req.method !== 'POST') {
    return sendJson(res, 405, { success: false, error: 'Method not allowed' });
  }
  if (!requirePreAuthCsrf(req, res)) return;

  if (securityStore.hasAnySuperAdmin() || Boolean(String(process.env.SUPER_ADMIN_EMAILS || '').trim())) {
    return sendJson(res, 403, {
      success: false,
      error: 'Inisialisasi Super Admin pertama sudah terkunci.',
    });
  }

  const body = await parseJsonBody(req);
  const email = String(body.email || '').trim().toLowerCase();
  const fullName = String(body.fullName || 'Super Admin Banuarasa').trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return sendJson(res, 400, { success: false, error: 'Email valid wajib diisi.' });
  }

  const now = new Date().toISOString();
  const created = securityStore.upsertUser({
    user_id: generateUniqueId('USR-SA'),
    username: email,
    email,
    full_name: fullName,
    role: 'SUPER_ADMIN',
    is_cooperative_member: false,
    status_koperasi: 'BELUM_AKTIF',
    is_banuarasa_tenant: false,
    tenant_status: 'NONE',
    is_verified: false,
    status: 'ACTIVE',
    created_at: now,
    updated_at: now,
  });

  return sendJson(res, 201, {
    success: true,
    message: 'Email Super Admin pertama berhasil didaftarkan. Silakan lanjutkan login dengan Email OTP.',
    data: { email: created.email, role: created.role },
  });
}

// --- PUBLIC ENDPOINTS ---
export async function handlePublicEvents(req: ApiRequest, res: ApiResponse) {
  if (applyStrictCors(req, res)) return;
  if (req.method !== 'GET') {
    return sendJson(res, 405, { success: false, error: 'Method not allowed' });
  }

  const eventsList = getEffectiveEventsList();
  const regsList = getEffectiveRegistrationsList();

  const mappedEvents = eventsList.map((ev: any) => {
    const occupiedSet = new Set(
      regsList
        .filter(
          (r: any) =>
            r?.event_id === ev?.event_id &&
            isValidStandCode(r?.stand_code) &&
            isStandOccupiedStatus(r?.registration_status)
        )
        .map((r: any) => normalizeStandCode(r?.stand_code))
    );

    return {
      ...ev,
      total_stands: TOTAL_STANDS_COUNT,
      occupied_stands: occupiedSet.size,
      available_stands: Math.max(0, TOTAL_STANDS_COUNT - occupiedSet.size),
    };
  });

  return sendJson(res, 200, {
    success: true,
    total_stands: TOTAL_STANDS_COUNT,
    data: mappedEvents,
  });
}

export async function handlePublicStands(req: ApiRequest, res: ApiResponse) {
  if (applyStrictCors(req, res)) return;
  if (req.method !== 'GET') {
    return sendJson(res, 405, { success: false, error: 'Method not allowed' });
  }

  const state = loadSharedAppState();
  const eventsList = getEffectiveEventsList();
  const requestedEventId = getQueryParam(req, 'event_id').trim() || String(eventsList[0]?.event_id || '').trim();
  const regsList = getEffectiveRegistrationsList();
  const standConfig = validateStandConfig(state.standConfig).normalized || DEFAULT_STAND_CONFIG;
  const all64Stands = generateAll64Stands(standConfig);

  const occupiedMap = new Map<string, any>();
  for (const r of regsList) {
    if (
      (!requestedEventId || r?.event_id === requestedEventId) &&
      isValidStandCode(r?.stand_code) &&
      isStandOccupiedStatus(r?.registration_status)
    ) {
      occupiedMap.set(normalizeStandCode(r.stand_code), r);
    }
  }

  return sendJson(res, 200, {
    success: true,
    event_id: requestedEventId || null,
    total_stands: TOTAL_STANDS_COUNT,
    available_count: Math.max(0, TOTAL_STANDS_COUNT - occupiedMap.size),
    stand_config: standConfig,
    data: all64Stands.map((stand) => {
      const reg = occupiedMap.get(stand.stand_code);
      return {
        ...stand,
        is_available: !reg,
        registration_status: reg ? reg.registration_status : 'AVAILABLE',
      };
    }),
  });
}

export async function handlePublicContent(req: ApiRequest, res: ApiResponse) {
  if (applyStrictCors(req, res)) return;
  if (req.method !== 'GET') {
    return sendJson(res, 405, { success: false, error: 'Method not allowed' });
  }

  const state = loadSharedAppState();
  return sendJson(res, 200, {
    success: true,
    data: {
      branding: state.branding || null,
      announcements: Array.isArray(state.announcements) ? state.announcements.filter((a: any) => a?.status === 'PUBLISHED') : [],
      news: Array.isArray(state.news) ? state.news : [],
      gallery: Array.isArray(state.gallery) ? state.gallery : [],
      sponsors: Array.isArray(state.sponsors) ? state.sponsors.filter((s: any) => s?.is_active !== false) : [],
      products: Array.isArray(state.products) ? state.products.filter((p: any) => p?.status === 'ACTIVE') : [],
    },
  });
}

// --- MEMBERS ROUTES ---
export async function handleMembersProfile(req: ApiRequest, res: ApiResponse) {
  if (applyStrictCors(req, res)) return;
  if (req.method !== 'GET' && req.method !== 'PATCH') {
    return sendJson(res, 405, { success: false, error: 'Method not allowed' });
  }

  const ctx = requireAuth(req, res, { enforceCsrf: req.method !== 'GET' });
  if (!ctx) return;

  const members = getEffectiveMembersList();
  const matched = members.find(
    (m: any) =>
      (ctx.user.member_id && m.member_id === ctx.user.member_id) ||
      String(m.email || '').toLowerCase() === ctx.user.email.toLowerCase()
  );

  if (req.method === 'GET') {
    return sendJson(res, 200, {
      success: true,
      data: {
        user: serializeClientUser(ctx.user),
        member: matched || null,
      },
    });
  }

  // Self-profile safe fields update only (NEVER allow changing role or status_koperasi)
  const body = await parseJsonBody(req);
  const safeUpdates: Record<string, any> = {};
  if (typeof body.nama_usaha === 'string') safeUpdates.nama_usaha = body.nama_usaha.trim();
  if (typeof body.deskripsi_usaha === 'string') safeUpdates.deskripsi_usaha = body.deskripsi_usaha.trim();
  if (typeof body.alamat_usaha === 'string') safeUpdates.alamat_usaha = body.alamat_usaha.trim();
  if (typeof body.whatsapp === 'string') safeUpdates.whatsapp = body.whatsapp.trim();

  if (matched) {
    const nextMembers = members.map((m: any) =>
      m.member_id === matched.member_id
        ? { ...m, ...safeUpdates, updated_at: new Date().toISOString() }
        : m
    );
    saveSharedAppState({ members: nextMembers });
  }

  return sendJson(res, 200, {
    success: true,
    message: 'Profil usaha berhasil diperbarui.',
    data: { ...matched, ...safeUpdates },
  });
}

export async function handleMembersIndex(req: ApiRequest, res: ApiResponse) {
  if (applyStrictCors(req, res)) return;

  if (req.method === 'POST') {
    // Public UMKM/Tenant registration (never auto-activates as cooperative member!)
    if (!requirePreAuthCsrf(req, res)) return;
    const body = await parseJsonBody(req);
    const email = String(body.email || '').trim().toLowerCase();
    const namaLengkap = String(body.nama_lengkap || '').trim();
    const namaUsaha = String(body.nama_usaha || '').trim();
    const registrationType = String(body.registration_type || 'PASAR_ONLY').toUpperCase();

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !namaLengkap || !namaUsaha) {
      return sendJson(res, 400, {
        success: false,
        error: 'Nama lengkap, nama usaha, dan email yang valid wajib diisi.',
      });
    }

    const existing = securityStore.findUserByEmail(email);
    if (existing) {
      return sendJson(res, 409, {
        success: false,
        error: 'Email tersebut sudah terdaftar. Silakan masuk menggunakan Email OTP.',
      });
    }

    const now = new Date().toISOString();
    const memberId = generateUniqueId('MBR');
    const tenantId = generateUniqueId('TNT');
    const isCoopRequest = registrationType === 'KOPERASI';

    // CRITICAL FASE 3 RULE: Never auto-activate as cooperative member! Role starts as TENANT (or PENDING member without active koperasi status).
    const newUser = securityStore.upsertUser({
      user_id: memberId,
      username: email,
      email,
      full_name: namaLengkap,
      role: 'TENANT',
      member_id: memberId,
      tenant_id: tenantId,
      is_cooperative_member: false,
      status_koperasi: 'BELUM_AKTIF',
      is_banuarasa_tenant: true,
      tenant_status: 'ACTIVE',
      is_verified: false,
      status: 'ACTIVE',
      nama_usaha: namaUsaha,
      created_at: now,
      updated_at: now,
    });

    securityStore.mutate((db) => {
      db.tenants.push({
        tenant_id: tenantId,
        user_id: newUser.user_id,
        member_id: memberId,
        tenant_code: `TNT-${Date.now().toString().slice(-6)}`,
        tenant_name: namaUsaha,
        owner_name: namaLengkap,
        email,
        phone: String(body.whatsapp || body.nomor_hp || '').trim(),
        category: String(body.kategori_usaha || 'Kuliner').trim(),
        status: 'ACTIVE',
        created_at: now,
        updated_at: now,
      });
    });

    const currentMembers = getEffectiveMembersList();
    const newMember = {
      member_id: memberId,
      nomor_anggota: isCoopRequest ? `PENDING-${Date.now().toString().slice(-5)}` : `PASAR-${Date.now().toString().slice(-5)}`,
      nama_lengkap: namaLengkap,
      nik: String(body.nik || '').trim(),
      tempat_lahir: String(body.tempat_lahir || '').trim(),
      tanggal_lahir: String(body.tanggal_lahir || '').trim(),
      jenis_kelamin: body.jenis_kelamin === 'L' ? 'L' : 'P',
      alamat: String(body.alamat || '').trim(),
      nomor_hp: String(body.nomor_hp || body.whatsapp || '').trim(),
      whatsapp: String(body.whatsapp || body.nomor_hp || '').trim(),
      email,
      foto_profil_url: '',
      nama_usaha: namaUsaha,
      deskripsi_usaha: String(body.deskripsi_usaha || '').trim(),
      kategori_usaha: String(body.kategori_usaha || 'Kuliner').trim(),
      alamat_usaha: String(body.alamat_usaha || '').trim(),
      status_keanggotaan: 'PENDING',
      tipe_keanggotaan: isCoopRequest ? 'KOPERASI' : 'PASAR_ONLY',
      status_koperasi: 'BELUM_AKTIF',
      is_cooperative_member: false,
      tanggal_bergabung: now,
      role: 'TENANT',
      created_at: now,
      updated_at: now,
    };
    saveSharedAppState({ members: [...currentMembers, newMember] });

    return sendJson(res, 201, {
      success: true,
      message: 'Pendaftaran berhasil dibuat. Keanggotaan koperasi menunggu verifikasi Pengurus Koperasi. Silakan masuk menggunakan Email OTP.',
      data: {
        user: serializeClientUser(newUser),
        is_cooperative_member: false,
      },
    });
  }

  if (req.method === 'GET') {
    const ctx = requireAuth(req, res, { enforceCsrf: false });
    if (!ctx) return;

    if (!canManageCooperative(ctx.user)) {
      return sendJson(res, 403, {
        success: false,
        error: 'Akses ditolak. Data lengkap anggota koperasi hanya untuk Admin Koperasi atau Super Admin.',
      });
    }

    const members = getEffectiveMembersList().map((m: any) => {
      const { password, password_hash, ...safe } = m;
      return safe;
    });
    return sendJson(res, 200, { success: true, count: members.length, data: members });
  }

  if (req.method === 'PATCH') {
    const ctx = requireAuth(req, res, {
      allowedRoles: ['SUPER_ADMIN', 'ADMIN_KOPERASI'],
      enforceCsrf: true,
    });
    if (!ctx) return;

    const body = await parseJsonBody(req);
    const memberId = String(body.member_id || '').trim();
    if (!memberId) {
      return sendJson(res, 400, { success: false, error: 'member_id wajib diisi.' });
    }

    const approveCoop = body.is_cooperative_member === true;
    const members = getEffectiveMembersList();
    let updatedMember: any = null;
    const nextMembers = members.map((m: any) => {
      if (m.member_id !== memberId) return m;
      updatedMember = {
        ...m,
        is_cooperative_member: approveCoop,
        status_koperasi: approveCoop ? 'AKTIF' : 'BELUM_AKTIF',
        status_keanggotaan: approveCoop ? 'ACTIVE' : m.status_keanggotaan,
        tipe_keanggotaan: approveCoop ? 'KOPERASI' : 'PASAR_ONLY',
        updated_at: new Date().toISOString(),
      };
      return updatedMember;
    });

    if (!updatedMember) {
      return sendJson(res, 404, { success: false, error: 'Anggota tidak ditemukan.' });
    }

    saveSharedAppState({ members: nextMembers });
    securityStore.mutate((db) => {
      const u = db.users.find(
        (usr) => usr.member_id === memberId || usr.email.toLowerCase() === String(updatedMember.email || '').toLowerCase()
      );
      if (u) {
        u.is_cooperative_member = approveCoop;
        u.status_koperasi = approveCoop ? 'AKTIF' : 'BELUM_AKTIF';
        if (approveCoop && u.role === 'TENANT') {
          u.role = 'MEMBER';
        }
        u.updated_at = new Date().toISOString();
      }
    });

    return sendJson(res, 200, {
      success: true,
      message: 'Status keanggotaan koperasi berhasil diperbarui.',
      data: updatedMember,
    });
  }

  return sendJson(res, 405, { success: false, error: 'Method not allowed' });
}

// --- SAVINGS ROUTES (Cooperative Domain: SUPER_ADMIN, ADMIN_KOPERASI, and Cooperative MEMBER own data; NEVER ADMIN_BANUARASA / TENANT) ---
export async function handleSavingsIndex(req: ApiRequest, res: ApiResponse) {
  if (applyStrictCors(req, res)) return;
  const ctx = requireAuth(req, res, { enforceCsrf: req.method !== 'GET' });
  if (!ctx) return;

  if (!canAccessCooperativeSavings(ctx.user)) {
    return sendJson(res, 403, {
      success: false,
      error: 'Akses ditolak. Modul simpanan koperasi hanya tersedia bagi Anggota Koperasi aktif dan Admin Koperasi.',
    });
  }

  const savings = getEffectiveSavingsList();

  if (req.method === 'GET') {
    const requestedMemberId = getQueryParam(req, 'member_id').trim();
    if (canManageCooperative(ctx.user)) {
      const filtered = requestedMemberId
        ? savings.filter((s: any) => s.member_id === requestedMemberId)
        : savings;
      return sendJson(res, 200, { success: true, data: filtered });
    }

    // Cooperative MEMBER can ONLY view own savings
    if (requestedMemberId && requestedMemberId !== ctx.user.member_id) {
      return sendJson(res, 403, {
        success: false,
        error: 'Akses ditolak. Anda tidak dapat melihat data simpanan anggota lain.',
      });
    }
    const own = savings.filter((s: any) => s.member_id === ctx.user.member_id);
    return sendJson(res, 200, { success: true, data: own });
  }

  if (req.method === 'POST') {
    const body = await parseJsonBody(req);
    const targetMemberId = canManageCooperative(ctx.user)
      ? String(body.member_id || ctx.user.member_id || '').trim()
      : String(ctx.user.member_id || '');

    if (!targetMemberId) {
      return sendJson(res, 400, { success: false, error: 'member_id tidak valid.' });
    }

    const amount = Number(body.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      return sendJson(res, 400, { success: false, error: 'Nominal simpanan harus lebih besar dari 0.' });
    }

    const now = new Date().toISOString();
    const record = {
      saving_id: generateUniqueId('SAV'),
      member_id: targetMemberId,
      saving_type: body.saving_type || 'SIMPANAN_WAJIB',
      amount,
      payment_status: canManageCooperative(ctx.user) ? body.payment_status || 'PAID' : 'PENDING',
      payment_date: body.payment_date || now.slice(0, 10),
      period_month_year: body.period_month_year || now.slice(0, 7),
      notes: String(body.notes || '').trim(),
      created_at: now,
    };

    saveSharedAppState({ savings: [...savings, record] });
    return sendJson(res, 201, { success: true, data: record });
  }

  return sendJson(res, 405, { success: false, error: 'Method not allowed' });
}

// --- TENANTS ROUTES (Ownership enforced for TENANT & MEMBER; ADMIN_BANUARASA & SUPER_ADMIN manage all; ADMIN_KOPERASI blocked) ---
export async function handleTenantsIndex(req: ApiRequest, res: ApiResponse) {
  if (applyStrictCors(req, res)) return;
  const ctx = requireAuth(req, res, { enforceCsrf: req.method !== 'GET' });
  if (!ctx) return;

  if (ctx.user.role === 'ADMIN_KOPERASI') {
    return sendJson(res, 403, {
      success: false,
      error: 'Akses ditolak. Pengelolaan tenant pasar dikhususkan untuk Admin Banuarasa dan Super Admin.',
    });
  }

  const db = securityStore.read();
  const members = getEffectiveMembersList();
  // Ensure every business/member record is represented cleanly alongside explicit tenant records
  const tenantMap = new Map<string, TenantRecord>();
  for (const t of db.tenants) {
    tenantMap.set(t.tenant_id, t);
  }
  for (const m of members) {
    if (m?.nama_usaha && !Array.from(tenantMap.values()).some((t) => t.member_id === m.member_id)) {
      const tid = `TNT-${m.member_id}`;
      tenantMap.set(tid, {
        tenant_id: tid,
        user_id: m.member_id,
        member_id: m.member_id,
        tenant_code: tid,
        tenant_name: m.nama_usaha,
        owner_name: m.nama_lengkap,
        email: m.email,
        phone: m.whatsapp || m.nomor_hp || '',
        category: m.kategori_usaha || 'Kuliner',
        status: m.status_keanggotaan === 'SUSPENDED' ? 'SUSPENDED' : 'ACTIVE',
        created_at: m.created_at || new Date().toISOString(),
        updated_at: m.updated_at || new Date().toISOString(),
      });
    }
  }
  const allTenants = Array.from(tenantMap.values());

  if (req.method === 'GET') {
    const requestedTenantId = getQueryParam(req, 'tenant_id').trim();
    if (requestedTenantId) {
      const target = allTenants.find((t) => t.tenant_id === requestedTenantId || t.member_id === requestedTenantId);
      if (!target) {
        if (!canManageBanuarasaMarket(ctx.user)) {
          return sendJson(res, 403, {
            success: false,
            error: 'Akses ditolak. Anda tidak memiliki izin melihat data tenant lain.',
          });
        }
        return sendJson(res, 404, { success: false, error: 'Tenant tidak ditemukan.' });
      }
      if (
        !canAccessTenantData(ctx.user, {
          userId: target.user_id,
          tenantId: target.tenant_id,
          memberId: target.member_id,
          email: target.email,
        })
      ) {
        return sendJson(res, 403, {
          success: false,
          error: 'Akses ditolak. Anda hanya dapat mengakses data tenant milik Anda sendiri.',
        });
      }
      return sendJson(res, 200, { success: true, data: target });
    }

    if (canManageBanuarasaMarket(ctx.user)) {
      return sendJson(res, 200, { success: true, data: allTenants });
    }

    const own = allTenants.filter((t) =>
      canAccessTenantData(ctx.user, {
        userId: t.user_id,
        tenantId: t.tenant_id,
        memberId: t.member_id,
        email: t.email,
      })
    );
    return sendJson(res, 200, { success: true, data: own });
  }

  if (req.method === 'PATCH') {
    const body = await parseJsonBody(req);
    const targetTenantId = String(body.tenant_id || '').trim();
    const target = allTenants.find((t) => t.tenant_id === targetTenantId || t.member_id === targetTenantId);
    if (!target) {
      return sendJson(res, 403, {
        success: false,
        error: 'Akses ditolak atau tenant target tidak valid.',
      });
    }
    if (
      !canAccessTenantData(ctx.user, {
        userId: target.user_id,
        tenantId: target.tenant_id,
        memberId: target.member_id,
        email: target.email,
      })
    ) {
      return sendJson(res, 403, {
        success: false,
        error: 'Akses ditolak. Anda tidak diizinkan mengubah data tenant lain.',
      });
    }

    const updated: TenantRecord = {
      ...target,
      tenant_name: typeof body.tenant_name === 'string' ? body.tenant_name.trim() : target.tenant_name,
      category: typeof body.category === 'string' ? body.category.trim() : target.category,
      phone: typeof body.phone === 'string' ? body.phone.trim() : target.phone,
      updated_at: new Date().toISOString(),
    };
    securityStore.mutate((s) => {
      const idx = s.tenants.findIndex((t) => t.tenant_id === updated.tenant_id);
      if (idx >= 0) s.tenants[idx] = updated;
      else s.tenants.push(updated);
    });
    return sendJson(res, 200, { success: true, data: updated });
  }

  return sendJson(res, 405, { success: false, error: 'Method not allowed' });
}

// --- MARKET ROUTES (64 Stands & Events) ---
export async function handleMarketEvents(req: ApiRequest, res: ApiResponse) {
  if (applyStrictCors(req, res)) return;
  if (req.method === 'GET') {
    return handlePublicEvents(req, res);
  }
  const ctx = requireAuth(req, res, {
    allowedRoles: ['SUPER_ADMIN', 'ADMIN_BANUARASA'],
    enforceCsrf: true,
  });
  if (!ctx) return;

  if (req.method === 'POST') {
    const body = await parseJsonBody(req);
    const eventName = String(body.event_name || '').trim();
    const eventDate = String(body.event_date || '').trim();
    if (!eventName || !eventDate) {
      return sendJson(res, 400, { success: false, error: 'event_name dan event_date wajib diisi.' });
    }
    const events = getEffectiveEventsList();
    const now = new Date().toISOString();
    const newEvent = {
      event_id: generateUniqueId('BWM'),
      event_number: events.length + 1,
      event_name: eventName,
      event_date: eventDate,
      start_time: body.start_time || '16:00',
      end_time: body.end_time || '22:00',
      location: body.location || 'Tepian Teratai, Tanjung Redeb, Berau',
      description: String(body.description || ''),
      banner_url: String(body.banner_url || ''),
      registration_open: now,
      registration_close: eventDate,
      event_status: 'OPEN_REGISTRATION',
      created_at: now,
      updated_at: now,
    };
    saveSharedAppState({ events: [newEvent, ...events] });
    return sendJson(res, 201, { success: true, total_stands: TOTAL_STANDS_COUNT, data: newEvent });
  }

  return sendJson(res, 405, { success: false, error: 'Method not allowed' });
}

export async function handleMarketStands(req: ApiRequest, res: ApiResponse) {
  if (applyStrictCors(req, res)) return;
  if (req.method === 'GET') {
    return handlePublicStands(req, res);
  }

  const ctx = requireAuth(req, res, { enforceCsrf: true });
  if (!ctx) return;

  if (req.method === 'POST') {
    // Book 1 of the 64 official stands (SUPER_ADMIN, ADMIN_BANUARASA, MEMBER, TENANT; never ADMIN_KOPERASI booking arbitrary tenant)
    if (ctx.user.role === 'ADMIN_KOPERASI') {
      return sendJson(res, 403, { success: false, error: 'Admin Koperasi tidak mengelola pemesanan stand pasar.' });
    }

    const body = await parseJsonBody(req);
    const eventId = String(body.event_id || '').trim();
    const rawStandCode = String(body.stand_code || '').trim();
    const standCode = normalizeStandCode(rawStandCode);

    if (!eventId || !isValidStandCode(standCode)) {
      return sendJson(res, 400, {
        success: false,
        error: `Kode stand '${rawStandCode}' tidak valid. Gunakan 64 lokasi resmi (A-J, 1-43, 44-54).`,
      });
    }

    const state = loadSharedAppState();
    const standConfig = validateStandConfig(state.standConfig).normalized || DEFAULT_STAND_CONFIG;
    const price = getStandPrice(standCode, standConfig);
    const category = getStandCategory(standCode);
    if (!price || !category) {
      return sendJson(res, 400, { success: false, error: 'Tarif stand tidak valid.' });
    }

    const regs = getEffectiveRegistrationsList();
    const conflict = regs.find(
      (r: any) =>
        r.event_id === eventId &&
        normalizeStandCode(r.stand_code) === standCode &&
        isStandOccupiedStatus(r.registration_status)
    );
    if (conflict) {
      return sendJson(res, 409, {
        success: false,
        error: `Stand ${standCode} sudah dipesan pada event ${eventId}.`,
      });
    }

    const ownerMemberId =
      canManageBanuarasaMarket(ctx.user) && body.member_id
        ? String(body.member_id)
        : String(ctx.user.member_id || ctx.user.user_id);

    const now = new Date();
    const newReg = {
      registration_id: generateUniqueId('REG'),
      event_id: eventId,
      member_id: ownerMemberId,
      stand_code: standCode,
      stand_price: price,
      registration_date: now.toISOString(),
      registration_status: 'WAITING_PAYMENT',
      payment_status: 'UNPAID',
      payment_deadline: new Date(now.getTime() + 2 * 60 * 60 * 1000).toISOString(),
      check_in_status: 'NOT_CHECKED_IN',
      notes: String(body.notes || ''),
      created_at: now.toISOString(),
      updated_at: now.toISOString(),
    };

    saveSharedAppState({ registrations: [...regs, newReg] });
    return sendJson(res, 201, { success: true, data: newReg });
  }

  return sendJson(res, 405, { success: false, error: 'Method not allowed' });
}

// --- PAYMENTS ROUTES ---
export async function handlePaymentsIndex(req: ApiRequest, res: ApiResponse) {
  if (applyStrictCors(req, res)) return;
  const ctx = requireAuth(req, res, { enforceCsrf: req.method !== 'GET' });
  if (!ctx) return;

  const payments = getEffectivePaymentsList();

  if (req.method === 'GET') {
    if (ctx.user.role === 'SUPER_ADMIN') {
      return sendJson(res, 200, { success: true, data: payments });
    }
    if (ctx.user.role === 'ADMIN_KOPERASI') {
      return sendJson(res, 200, {
        success: true,
        data: payments.filter((p: any) => p.payment_type !== 'EVENT_PARTICIPATION'),
      });
    }
    if (ctx.user.role === 'ADMIN_BANUARASA') {
      return sendJson(res, 200, {
        success: true,
        data: payments.filter((p: any) => p.payment_type === 'EVENT_PARTICIPATION'),
      });
    }
    return sendJson(res, 200, {
      success: true,
      data: payments.filter((p: any) => p.member_id === (ctx.user.member_id || ctx.user.user_id)),
    });
  }

  if (req.method === 'PATCH') {
    if (!canManageCooperative(ctx.user) && !canManageBanuarasaMarket(ctx.user)) {
      return sendJson(res, 403, { success: false, error: 'Akses ditolak untuk verifikasi pembayaran.' });
    }
    const body = await parseJsonBody(req);
    const paymentId = String(body.payment_id || '').trim();
    const target = payments.find((p: any) => p.payment_id === paymentId);
    if (!target) {
      return sendJson(res, 404, { success: false, error: 'Data pembayaran tidak ditemukan.' });
    }
    if (ctx.user.role === 'ADMIN_BANUARASA' && target.payment_type !== 'EVENT_PARTICIPATION') {
      return sendJson(res, 403, { success: false, error: 'Admin Banuarasa hanya memverifikasi pembayaran stand event.' });
    }
    if (ctx.user.role === 'ADMIN_KOPERASI' && target.payment_type === 'EVENT_PARTICIPATION') {
      return sendJson(res, 403, { success: false, error: 'Admin Koperasi hanya memverifikasi pembayaran simpanan koperasi.' });
    }

    const updated = {
      ...target,
      verification_status: body.verification_status === 'REJECTED' ? 'REJECTED' : 'VERIFIED',
      verified_by: ctx.user.user_id,
      verified_at: new Date().toISOString(),
      rejection_reason: body.rejection_reason || undefined,
      updated_at: new Date().toISOString(),
    };
    saveSharedAppState({
      payments: payments.map((p: any) => (p.payment_id === paymentId ? updated : p)),
    });
    return sendJson(res, 200, { success: true, data: updated });
  }

  return sendJson(res, 405, { success: false, error: 'Method not allowed' });
}

// --- SALES ROUTES ---
export async function handleSalesIndex(req: ApiRequest, res: ApiResponse) {
  if (applyStrictCors(req, res)) return;
  const ctx = requireAuth(req, res, { enforceCsrf: req.method !== 'GET' });
  if (!ctx) return;

  if (ctx.user.role === 'ADMIN_KOPERASI') {
    return sendJson(res, 403, {
      success: false,
      error: 'Laporan penjualan Banuarasa hanya untuk Tenant/Anggota pemilik, Admin Banuarasa, dan Super Admin.',
    });
  }

  const reports = getEffectiveSalesList();

  if (req.method === 'GET') {
    if (canManageBanuarasaMarket(ctx.user)) {
      return sendJson(res, 200, { success: true, data: reports });
    }
    const ownerId = ctx.user.member_id || ctx.user.user_id;
    return sendJson(res, 200, {
      success: true,
      data: reports.filter((r: any) => r.member_id === ownerId),
    });
  }

  if (req.method === 'POST') {
    const body = await parseJsonBody(req);
    const now = new Date().toISOString();
    const record = {
      sales_report_id: generateUniqueId('SLS'),
      event_id: String(body.event_id || ''),
      member_id: canManageBanuarasaMarket(ctx.user) && body.member_id ? String(body.member_id) : (ctx.user.member_id || ctx.user.user_id),
      registration_id: String(body.registration_id || ''),
      total_transactions: Number(body.total_transactions || 0),
      total_items_sold: Number(body.total_items_sold || 0),
      gross_sales: Number(body.gross_sales || 0),
      cost: Number(body.cost || 0),
      net_profit: Number(body.gross_sales || 0) - Number(body.cost || 0),
      report_status: 'SUBMITTED',
      submitted_at: now,
      notes: String(body.notes || ''),
    };
    saveSharedAppState({ salesReports: [...reports, record] });
    return sendJson(res, 201, { success: true, data: record });
  }

  return sendJson(res, 405, { success: false, error: 'Method not allowed' });
}

// --- ADMIN ROUTES ---
export async function handleAdminAuditLogs(req: ApiRequest, res: ApiResponse) {
  if (applyStrictCors(req, res)) return;
  if (req.method !== 'GET') {
    return sendJson(res, 405, { success: false, error: 'Method not allowed' });
  }

  const ctx = requireAuth(req, res, {
    allowedRoles: ['SUPER_ADMIN'],
    enforceCsrf: false,
  });
  if (!ctx) return;

  const db = securityStore.read();
  return sendJson(res, 200, { success: true, data: db.auditLogs });
}

export async function handleAdminUsers(req: ApiRequest, res: ApiResponse) {
  if (applyStrictCors(req, res)) return;
  const ctx = requireAuth(req, res, {
    allowedRoles: ['SUPER_ADMIN'],
    enforceCsrf: req.method !== 'GET',
  });
  if (!ctx) return;

  if (req.method === 'GET') {
    const db = securityStore.read();
    return sendJson(res, 200, {
      success: true,
      data: db.users.map((u) => serializeClientUser(u)),
    });
  }

  if (req.method === 'PATCH' || req.method === 'POST') {
    const body = await parseJsonBody(req);
    const email = String(body.email || '').trim().toLowerCase();
    const requestedRole = normalizeRole(body.role);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || requestedRole === 'PUBLIC') {
      return sendJson(res, 400, { success: false, error: 'Email valid dan role kanonik wajib diisi.' });
    }

    const now = new Date().toISOString();
    const existing = securityStore.findUserByEmail(email);
    const updated = securityStore.upsertUser({
      user_id: existing?.user_id || generateUniqueId('USR'),
      username: existing?.username || email,
      email,
      full_name: String(body.full_name || existing?.full_name || email),
      role: requestedRole as CanonicalRole,
      member_id: existing?.member_id,
      tenant_id: existing?.tenant_id,
      is_cooperative_member:
        typeof body.is_cooperative_member === 'boolean'
          ? body.is_cooperative_member
          : existing?.is_cooperative_member ?? false,
      status_koperasi:
        typeof body.is_cooperative_member === 'boolean'
          ? body.is_cooperative_member
            ? 'AKTIF'
            : 'BELUM_AKTIF'
          : existing?.status_koperasi || 'BELUM_AKTIF',
      is_banuarasa_tenant:
        typeof body.is_banuarasa_tenant === 'boolean'
          ? body.is_banuarasa_tenant
          : existing?.is_banuarasa_tenant ?? false,
      tenant_status: existing?.tenant_status || 'NONE',
      is_verified: existing?.is_verified ?? true,
      status: 'ACTIVE',
      created_at: existing?.created_at || now,
      updated_at: now,
    });

    return sendJson(res, 200, { success: true, data: serializeClientUser(updated) });
  }

  return sendJson(res, 405, { success: false, error: 'Method not allowed' });
}

// --- WORKSPACE SETUP (SUPER_ADMIN ONLY + HMAC-SIGNED GAS GATEWAY) ---
export async function handleWorkspaceSetupAction(req: ApiRequest, res: ApiResponse, actionName: string) {
  if (applyStrictCors(req, res)) return;
  const ctx = requireAuth(req, res, {
    allowedRoles: ['SUPER_ADMIN'],
    enforceCsrf: req.method !== 'GET',
  });
  if (!ctx) return;

  const body = req.method === 'GET' ? {} : await parseJsonBody(req);
  const requestedMode = String(
    body.executionMode || getQueryParam(req, 'executionMode') || 'AUTO'
  )
    .trim()
    .toUpperCase();

  const gasUrl = getConfiguredGasUrl();
  const hasHmac = Boolean(getConfiguredHmacSecret());
  const useLiveGas = requestedMode !== 'LOCAL_SANDBOX' && Boolean(gasUrl) && hasHmac;

  const ssRaw = String(body.spreadsheetId || getQueryParam(req, 'spreadsheetId') || '').trim();
  const drvRaw = String(body.driveParentFolderId || getQueryParam(req, 'driveParentFolderId') || '').trim();

  if (actionName === 'status') {
    const ssParsed = ssRaw ? extractGoogleSpreadsheetId(ssRaw) : { valid: true, id: '' };
    const drvParsed = drvRaw ? extractGoogleDriveFolderId(drvRaw) : { valid: true, id: '' };

    if (useLiveGas) {
      const gasRes = await callSignedGasGateway({
        action: 'getInitializationStatus',
        payload: {
          spreadsheetId: ssParsed.valid ? ssParsed.id : '',
          driveParentFolderId: drvParsed.valid ? drvParsed.id : '',
        },
        actorRole: ctx.user.role,
        actorId: ctx.user.user_id,
      });
      if (gasRes.success) {
        return sendJson(res, 200, { success: true, data: { ...gasRes.data, executionMode: 'GAS_LIVE', gasConfigured: true } });
      }
      const fallbackStatus = defaultWorkspaceSetupEngine.getStatus(
        ssParsed.valid && ssParsed.id ? ssParsed.id : undefined,
        drvParsed.valid && drvParsed.id ? drvParsed.id : undefined
      );
      return sendJson(res, 200, {
        success: true,
        data: { ...fallbackStatus, gasConfigured: Boolean(gasUrl), gasConnectionError: gasRes.error },
        warning: gasRes.error,
        recoveryInstructions: gasRes.recoveryInstructions,
      });
    }

    const status = defaultWorkspaceSetupEngine.getStatus(
      ssParsed.valid && ssParsed.id ? ssParsed.id : undefined,
      drvParsed.valid && drvParsed.id ? drvParsed.id : undefined
    );
    return sendJson(res, 200, { success: true, data: { ...status, gasConfigured: Boolean(gasUrl && hasHmac) } });
  }

  const targetSsRaw = ssRaw || DEFAULT_SPREADSHEET_ID;
  const targetDrvRaw = drvRaw || DEFAULT_DRIVE_PARENT_FOLDER_ID;
  const ssParsed = extractGoogleSpreadsheetId(targetSsRaw);
  const drvParsed = extractGoogleDriveFolderId(targetDrvRaw);

  if (actionName === 'verify') {
    if (!ssParsed.valid && !drvParsed.valid) {
      return sendJson(res, 400, { success: false, error: ssParsed.error || drvParsed.error });
    }
    if (useLiveGas) {
      const gasRes = await callSignedGasGateway({
        action: 'verifySetupConnections',
        payload: {
          spreadsheetId: ssParsed.valid ? ssParsed.id : '',
          driveParentFolderId: drvParsed.valid ? drvParsed.id : '',
        },
        actorRole: ctx.user.role,
        actorId: ctx.user.user_id,
      });
      if (!gasRes.success) return sendJson(res, 502, gasRes);
      return sendJson(res, 200, { success: true, data: { ...gasRes.data, executionMode: 'GAS_LIVE' } });
    }
    const verified = defaultWorkspaceSetupEngine.verifyConnections(
      ssParsed.valid ? ssParsed.id : targetSsRaw,
      drvParsed.valid ? drvParsed.id : targetDrvRaw
    );
    return sendJson(res, 200, { success: true, data: verified });
  }

  if (actionName === 'inspect' || actionName === 'preview') {
    if (!ssParsed.valid) return sendJson(res, 400, { success: false, error: ssParsed.error });
    if (!drvParsed.valid) return sendJson(res, 400, { success: false, error: drvParsed.error });

    if (useLiveGas) {
      const gasRes = await callSignedGasGateway({
        action: actionName === 'inspect' ? 'inspectDatabaseStructure' : 'previewInitialization',
        payload: {
          spreadsheetId: ssParsed.id,
          driveParentFolderId: drvParsed.id,
          actorId: ctx.user.email,
          dryRun: actionName === 'preview',
        },
        actorRole: ctx.user.role,
        actorId: ctx.user.user_id,
      });
      if (!gasRes.success) return sendJson(res, 502, gasRes);
      return sendJson(res, 200, { success: true, data: gasRes.data });
    }

    const data =
      actionName === 'inspect'
        ? defaultWorkspaceSetupEngine.getStatus(ssParsed.id, drvParsed.id)
        : defaultWorkspaceSetupEngine.initialize({
            spreadsheetId: ssParsed.id,
            driveParentFolderId: drvParsed.id,
            dryRun: true,
            actorId: ctx.user.email,
          });
    return sendJson(res, 200, { success: true, data });
  }

  if (actionName === 'initialize') {
    if (!ssParsed.valid) return sendJson(res, 400, { success: false, error: ssParsed.error });
    if (!drvParsed.valid) return sendJson(res, 400, { success: false, error: drvParsed.error });
    const approveMigration = body.approveMigration === true;

    if (useLiveGas) {
      const gasRes = await callSignedGasGateway({
        action: 'initializeDatabase',
        payload: {
          spreadsheetId: ssParsed.id,
          driveParentFolderId: drvParsed.id,
          approveMigration,
          actorId: ctx.user.email,
          dryRun: false,
        },
        actorRole: ctx.user.role,
        actorId: ctx.user.user_id,
      });
      if (!gasRes.success) return sendJson(res, 502, gasRes);
      return sendJson(res, 200, { success: gasRes.data?.success !== false, data: gasRes.data });
    }

    const report = defaultWorkspaceSetupEngine.initialize({
      spreadsheetId: ssParsed.id,
      driveParentFolderId: drvParsed.id,
      dryRun: false,
      approveMigration,
      actorId: ctx.user.email,
    });
    return sendJson(res, report.success ? 200 : 422, { success: report.success, data: report });
  }

  if (actionName === 'sync-database') {
    if (!ssParsed.valid) return sendJson(res, 400, { success: false, error: ssParsed.error });
    const approveMigration = body.approveMigration === true;

    if (useLiveGas) {
      const gasRes = await callSignedGasGateway({
        action: 'syncDatabaseStructure',
        payload: { spreadsheetId: ssParsed.id, approveMigration, actorId: ctx.user.email },
        actorRole: ctx.user.role,
        actorId: ctx.user.user_id,
      });
      if (!gasRes.success) return sendJson(res, 502, gasRes);
      return sendJson(res, 200, { success: gasRes.data?.success !== false, data: gasRes.data });
    }

    const result = defaultWorkspaceSetupEngine.syncDatabase({
      spreadsheetId: ssParsed.id,
      approveMigration,
      actorId: ctx.user.email,
    });
    return sendJson(res, result.success ? 200 : 422, { success: result.success, data: result });
  }

  if (actionName === 'sync-drive') {
    if (!drvParsed.valid) return sendJson(res, 400, { success: false, error: drvParsed.error });

    if (useLiveGas) {
      const gasRes = await callSignedGasGateway({
        action: 'syncDriveStructure',
        payload: { driveParentFolderId: drvParsed.id, actorId: ctx.user.email },
        actorRole: ctx.user.role,
        actorId: ctx.user.user_id,
      });
      if (!gasRes.success) return sendJson(res, 502, gasRes);
      return sendJson(res, 200, { success: gasRes.data?.success !== false, data: gasRes.data });
    }

    const result = defaultWorkspaceSetupEngine.syncDrive({
      driveParentFolderId: drvParsed.id,
      actorId: ctx.user.email,
    });
    return sendJson(res, result.success ? 200 : 422, { success: result.success, data: result });
  }

  if (actionName === 'migrate') {
    if (!ssParsed.valid) return sendJson(res, 400, { success: false, error: ssParsed.error });
    const approved = body.approved === true;

    if (useLiveGas) {
      const gasRes = await callSignedGasGateway({
        action: 'runDatabaseMigration',
        payload: { spreadsheetId: ssParsed.id, approved, actorId: ctx.user.email },
        actorRole: ctx.user.role,
        actorId: ctx.user.user_id,
      });
      if (!gasRes.success) return sendJson(res, 502, gasRes);
      return sendJson(res, 200, { success: gasRes.data?.success !== false, data: gasRes.data });
    }

    const result = defaultWorkspaceSetupEngine.runMigration({
      spreadsheetId: ssParsed.id,
      approved,
      actorId: ctx.user.email,
    });
    return sendJson(res, result.success ? 200 : 422, { success: result.success, data: result });
  }

  return sendJson(res, 404, { success: false, error: `Action '${actionName}' tidak ditemukan.` });
}
