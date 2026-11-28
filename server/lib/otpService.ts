import {
  generateOpaqueToken,
  generateOtpCode,
  generateUniqueId,
  hashOtp,
  hashSessionToken,
  safeEqualHex,
} from './crypto';
import { sendOtpEmail } from './emailService';
import { callSignedGasGateway, getConfiguredGasUrl, getConfiguredHmacSecret } from './gasGateway';
import { getEnvAssignedRole, securityStore } from './persistentStore';
import { checkSlidingWindowRateLimit } from './rateLimit';
import { CanonicalRole, OtpRecord, SessionRecord, UserRecord } from './types';

export const OTP_TTL_MS = 5 * 60 * 1000; // 5 minutes max
export const OTP_RESEND_COOLDOWN_MS = 60 * 1000; // 60 seconds cooldown
export const OTP_MAX_VERIFY_ATTEMPTS = 5;
export const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

const GENERIC_OTP_SENT_MESSAGE =
  'Jika email Anda terdaftar dan aktif, kode OTP 6 digit telah dikirimkan. Kode berlaku selama 5 menit.';

function isValidEmailFormat(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function syncSecurityRecordToGas(action: string, payload: Record<string, any>, actorId: string) {
  if (!getConfiguredGasUrl() || !getConfiguredHmacSecret()) return;
  callSignedGasGateway({
    action,
    payload,
    actorRole: 'SYSTEM',
    actorId,
  }).catch((err) => {
    console.warn(`[GAS Sync ${action}] Non-blocking sync warning:`, err?.message || err);
  });
}

export async function requestEmailOtp(params: {
  email: string;
  purpose?: 'LOGIN' | 'REGISTER';
  ipAddress: string;
  userAgent: string;
  nowMs?: number;
}): Promise<{
  statusCode: number;
  success: boolean;
  message: string;
  cooldownSeconds?: number;
  expiresInSeconds?: number;
  retryAfterSeconds?: number;
  error?: string;
}> {
  const email = String(params.email || '').trim().toLowerCase();
  const purpose: 'LOGIN' | 'REGISTER' = params.purpose === 'REGISTER' ? 'REGISTER' : 'LOGIN';
  const nowMs = params.nowMs ?? Date.now();

  if (!isValidEmailFormat(email)) {
    return {
      statusCode: 400,
      success: false,
      message: 'Format alamat email tidak valid.',
      error: 'Format alamat email tidak valid.',
    };
  }

  // 1. Per-IP rate limit (15 requests / 15 min)
  const ipLimit = checkSlidingWindowRateLimit(`otp_req_ip:${params.ipAddress}`, 15, 15 * 60 * 1000, nowMs);
  if (!ipLimit.allowed) {
    return {
      statusCode: 429,
      success: false,
      message: `Terlalu banyak permintaan OTP dari alamat ini. Coba lagi dalam ${ipLimit.retryAfterSeconds} detik.`,
      error: `Terlalu banyak permintaan OTP dari alamat ini. Coba lagi dalam ${ipLimit.retryAfterSeconds} detik.`,
      retryAfterSeconds: ipLimit.retryAfterSeconds,
    };
  }

  // 2. Per-email resend cooldown (60 seconds)
  const cooldownLimit = checkSlidingWindowRateLimit(`otp_req_cd:${email}`, 1, OTP_RESEND_COOLDOWN_MS, nowMs);
  if (!cooldownLimit.allowed) {
    return {
      statusCode: 429,
      success: false,
      message: `Tunggu ${cooldownLimit.retryAfterSeconds} detik sebelum meminta kode OTP baru.`,
      error: `Tunggu ${cooldownLimit.retryAfterSeconds} detik sebelum meminta kode OTP baru.`,
      retryAfterSeconds: cooldownLimit.retryAfterSeconds,
    };
  }

  // 3. Per-email sliding window cap (5 requests / 15 min)
  const emailWindowLimit = checkSlidingWindowRateLimit(`otp_req_email:${email}`, 5, 15 * 60 * 1000, nowMs);
  if (!emailWindowLimit.allowed) {
    return {
      statusCode: 429,
      success: false,
      message: `Batas pengiriman ulang OTP tercapai. Silakan coba lagi dalam ${emailWindowLimit.retryAfterSeconds} detik.`,
      error: `Batas pengiriman ulang OTP tercapai. Silakan coba lagi dalam ${emailWindowLimit.retryAfterSeconds} detik.`,
      retryAfterSeconds: emailWindowLimit.retryAfterSeconds,
    };
  }

  // 4. Lookup user on backend (never trust frontend, never disclose existence, never auto-activate cooperative membership)
  const existingUser = securityStore.findUserByEmail(email);
  if (!existingUser || existingUser.status === 'SUSPENDED') {
    securityStore.appendAudit({
      user_id: email,
      user_role: 'PUBLIC',
      action: 'OTP_REQUEST_UNREGISTERED',
      module: 'AUTH',
      reference_id: email,
      description: 'Permintaan OTP untuk email belum terdaftar atau nonaktif (respons netral dikembalikan).',
      ip_address: params.ipAddress,
      user_agent: params.userAgent,
      result: 'BLOCKED',
    });

    // Identical response to prevent email enumeration
    return {
      statusCode: 200,
      success: true,
      message: GENERIC_OTP_SENT_MESSAGE,
      cooldownSeconds: 60,
      expiresInSeconds: 300,
    };
  }

  // 5. Generate 6-digit OTP, store hash only, invalidate prior active OTPs
  const otpCode = generateOtpCode();
  const otpHash = hashOtp(email, otpCode);
  const nowIso = new Date(nowMs).toISOString();
  const expiresAtIso = new Date(nowMs + OTP_TTL_MS).toISOString();
  const otpId = generateUniqueId('OTP');

  const newOtpRecord: OtpRecord = {
    otp_id: otpId,
    user_id: existingUser.user_id,
    email,
    otp_hash: otpHash,
    purpose,
    attempt_count: 0,
    max_attempts: OTP_MAX_VERIFY_ATTEMPTS,
    expires_at: expiresAtIso,
    status: 'ACTIVE',
    created_at: nowIso,
    updated_at: nowIso,
  };

  securityStore.mutate((db) => {
    for (const rec of db.otpVerifications) {
      if (rec.email === email && rec.status === 'ACTIVE') {
        rec.status = 'SUPERSEDED';
        rec.updated_at = nowIso;
      }
    }
    db.otpVerifications.push(newOtpRecord);
    db.otpVerifications = db.otpVerifications.slice(-300);
  });

  await sendOtpEmail({
    email,
    otpCode,
    recipientName: existingUser.full_name || existingUser.email,
    userId: existingUser.user_id,
    purpose,
    expiresAt: expiresAtIso,
  });

  securityStore.appendAudit({
    user_id: existingUser.user_id,
    user_role: existingUser.role,
    action: 'OTP_REQUEST_SENT',
    module: 'AUTH',
    reference_id: otpId,
    description: `Kode OTP 6 digit diterbitkan untuk ${email}`,
    ip_address: params.ipAddress,
    user_agent: params.userAgent,
    result: 'SUCCESS',
  });

  syncSecurityRecordToGas('upsertOtpVerification', newOtpRecord, existingUser.user_id);

  return {
    statusCode: 200,
    success: true,
    message: GENERIC_OTP_SENT_MESSAGE,
    cooldownSeconds: 60,
    expiresInSeconds: 300,
  };
}

export async function verifyEmailOtp(params: {
  email: string;
  otp: string;
  ipAddress: string;
  userAgent: string;
  previousRawSessionToken?: string;
  nowMs?: number;
}): Promise<{
  statusCode: number;
  success: boolean;
  message?: string;
  error?: string;
  user?: UserRecord;
  session?: SessionRecord;
  rawSessionToken?: string;
  csrfToken?: string;
}> {
  const email = String(params.email || '').trim().toLowerCase();
  const otpCode = String(params.otp || '').trim();
  const nowMs = params.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();

  // Per-IP verify rate limit
  const verifyIpLimit = checkSlidingWindowRateLimit(`otp_verify_ip:${params.ipAddress}`, 25, 15 * 60 * 1000, nowMs);
  if (!verifyIpLimit.allowed) {
    return {
      statusCode: 429,
      success: false,
      error: `Terlalu banyak percobaan verifikasi. Coba lagi dalam ${verifyIpLimit.retryAfterSeconds} detik.`,
    };
  }

  if (!isValidEmailFormat(email) || !/^\d{6}$/.test(otpCode)) {
    return {
      statusCode: 400,
      success: false,
      error: 'Email dan kode OTP 6 digit wajib diisi dengan format yang benar.',
    };
  }

  const user = securityStore.findUserByEmail(email);
  if (!user || user.status === 'SUSPENDED') {
    securityStore.appendAudit({
      user_id: email,
      user_role: 'PUBLIC',
      action: 'OTP_VERIFY_FAILED',
      module: 'AUTH',
      reference_id: email,
      description: 'Percobaan verifikasi OTP pada akun tidak terdaftar atau nonaktif',
      ip_address: params.ipAddress,
      user_agent: params.userAgent,
      result: 'FAILED',
    });
    return {
      statusCode: 401,
      success: false,
      error: 'Kode OTP tidak valid atau telah kedaluwarsa.',
    };
  }

  // Inspect latest active OTP record inside atomic mutation
  const verifyOutcome = securityStore.mutate((db): { ok: boolean; statusCode: number; error?: string; otpId?: string } => {
    const activeOtps = db.otpVerifications.filter((o) => o.email === email && o.status === 'ACTIVE');
    const latest = activeOtps[activeOtps.length - 1];

    if (!latest) {
      return {
        ok: false,
        statusCode: 401,
        error: 'Kode OTP tidak ditemukan, sudah dipakai, atau telah kedaluwarsa.',
      };
    }

    if (new Date(latest.expires_at).getTime() <= nowMs) {
      latest.status = 'EXPIRED';
      latest.updated_at = nowIso;
      return {
        ok: false,
        statusCode: 401,
        error: 'Kode OTP telah kedaluwarsa (melebihi 5 menit). Silakan minta kode baru.',
        otpId: latest.otp_id,
      };
    }

    if (latest.attempt_count >= latest.max_attempts) {
      latest.status = 'LOCKED';
      latest.updated_at = nowIso;
      return {
        ok: false,
        statusCode: 429,
        error: 'Percobaan verifikasi OTP melebihi batas maksimal. Silakan minta kode OTP baru.',
        otpId: latest.otp_id,
      };
    }

    const candidateHash = hashOtp(email, otpCode);
    if (!safeEqualHex(candidateHash, latest.otp_hash)) {
      latest.attempt_count += 1;
      latest.updated_at = nowIso;
      if (latest.attempt_count >= latest.max_attempts) {
        latest.status = 'LOCKED';
        return {
          ok: false,
          statusCode: 429,
          error: 'Terlalu banyak percobaan OTP salah (5x). Kode dikunci, silakan minta kode baru.',
          otpId: latest.otp_id,
        };
      }
      return {
        ok: false,
        statusCode: 401,
        error: 'Kode OTP tidak valid atau tidak cocok.',
        otpId: latest.otp_id,
      };
    }

    // Single-use consumption
    latest.status = 'USED';
    latest.verified_at = nowIso;
    latest.updated_at = nowIso;
    return { ok: true, statusCode: 200, otpId: latest.otp_id };
  });

  if (!verifyOutcome.ok) {
    securityStore.appendAudit({
      user_id: user.user_id,
      user_role: user.role,
      action: 'OTP_VERIFY_FAILED',
      module: 'AUTH',
      reference_id: verifyOutcome.otpId || email,
      description: verifyOutcome.error || 'OTP invalid',
      ip_address: params.ipAddress,
      user_agent: params.userAgent,
      result: 'FAILED',
    });
    return {
      statusCode: verifyOutcome.statusCode,
      success: false,
      error: verifyOutcome.error,
    };
  }

  // Rotate previous session if present
  if (params.previousRawSessionToken) {
    securityStore.revokeSessionByRawToken(params.previousRawSessionToken);
  }

  // Determine authoritative role strictly from backend
  const authoritativeRole: CanonicalRole = getEnvAssignedRole(email) || user.role;
  const rawSessionToken = generateOpaqueToken(32);
  const tokenHash = hashSessionToken(rawSessionToken);
  const csrfToken = generateOpaqueToken(24);
  const sessionId = generateUniqueId('SES');
  const sessionExpiresAt = new Date(nowMs + SESSION_TTL_MS).toISOString();

  const sessionRecord: SessionRecord = {
    session_id: sessionId,
    user_id: user.user_id,
    role: authoritativeRole,
    token_hash: tokenHash,
    csrf_token: csrfToken,
    ip_address: params.ipAddress,
    user_agent: params.userAgent,
    expires_at: sessionExpiresAt,
    status: 'ACTIVE',
    created_at: nowIso,
    updated_at: nowIso,
  };

  let updatedUser: UserRecord = { ...user, role: authoritativeRole };

  securityStore.mutate((db) => {
    const idx = db.users.findIndex((u) => u.user_id === user.user_id);
    if (idx !== -1) {
      db.users[idx] = {
        ...db.users[idx],
        role: authoritativeRole,
        is_verified: true,
        last_login_at: nowIso,
        updated_at: nowIso,
      };
      updatedUser = db.users[idx];
    }
    db.sessions.push(sessionRecord);
    db.sessions = db.sessions.slice(-500);
  });

  securityStore.appendAudit({
    user_id: updatedUser.user_id,
    user_role: updatedUser.role,
    action: 'LOGIN_OTP_SUCCESS',
    module: 'AUTH',
    reference_id: sessionId,
    description: `Login Email OTP berhasil untuk ${email} dengan peran ${updatedUser.role}`,
    ip_address: params.ipAddress,
    user_agent: params.userAgent,
    result: 'SUCCESS',
  });

  syncSecurityRecordToGas('upsertUserSession', { ...sessionRecord, csrf_token: undefined }, updatedUser.user_id);

  return {
    statusCode: 200,
    success: true,
    message: `Selamat datang, ${updatedUser.full_name}!`,
    user: updatedUser,
    session: sessionRecord,
    rawSessionToken,
    csrfToken,
  };
}
