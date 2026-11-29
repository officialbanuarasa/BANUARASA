import fs from 'fs';
import path from 'path';
import { INITIAL_MEMBERS } from '../../src/data/initialData';
import {
  DEFAULT_STAND_CONFIG,
  normalizeStandCode,
  validateStandConfig,
} from '../../src/services/standEngine';
import { generateUniqueId, hashSessionToken } from './crypto';
import {
  CanonicalRole,
  NotificationLog,
  OtpRecord,
  ServerAuditLog,
  SessionRecord,
  TenantRecord,
  UserRecord,
  normalizeRole,
} from './types';

interface RateLimitBucket {
  timestamps: number[];
}

interface NonceEntry {
  nonce: string;
  expiresAtMs: number;
}

interface ServerSecurityDb {
  users: UserRecord[];
  sessions: SessionRecord[];
  otpVerifications: OtpRecord[];
  tenants: TenantRecord[];
  auditLogs: ServerAuditLog[];
  notificationLogs: NotificationLog[];
  rateLimits: Record<string, RateLimitBucket>;
  hmacNonces: NonceEntry[];
  devOtpOutbox: Array<{
    email: string;
    otp: string;
    purpose: string;
    createdAt: string;
    expiresAt: string;
  }>;
}

function resolveDataDir(): string {
  const localDir = path.join(process.cwd(), 'data');
  try {
    if (!fs.existsSync(localDir)) {
      fs.mkdirSync(localDir, { recursive: true });
    }
    fs.accessSync(localDir, fs.constants.W_OK);
    return localDir;
  } catch {
    const tmpDir = '/tmp/banuarasa-data';
    if (!fs.existsSync(tmpDir)) {
      fs.mkdirSync(tmpDir, { recursive: true });
    }
    return tmpDir;
  }
}

const DATA_DIR = resolveDataDir();
const SECURITY_DB_FILE = path.join(DATA_DIR, 'server-security-db.json');
const SHARED_STATE_FILE = path.join(DATA_DIR, 'shared-app-state.json');

function createEmptySecurityDb(): ServerSecurityDb {
  return {
    users: [],
    sessions: [],
    otpVerifications: [],
    tenants: [],
    auditLogs: [],
    notificationLogs: [],
    rateLimits: {},
    hmacNonces: [],
    devOtpOutbox: [],
  };
}

function parseEmailEnvList(envValue?: string): string[] {
  return String(envValue || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e));
}

function loadSecurityDbFromDisk(): ServerSecurityDb {
  try {
    if (fs.existsSync(SECURITY_DB_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(SECURITY_DB_FILE, 'utf8'));
      return {
        ...createEmptySecurityDb(),
        ...parsed,
      };
    }
  } catch (err) {
    console.warn('[SecurityStore] Failed reading security db:', err);
  }
  return createEmptySecurityDb();
}

function saveSecurityDbToDisk(db: ServerSecurityDb): void {
  try {
    // Keep devOtpOutbox for 15 minutes past expiry so simulated expired test tokens can be inspected
    const now = Date.now();
    const outboxCutoff = now - 15 * 60 * 1000;
    db.hmacNonces = (db.hmacNonces || []).filter((n) => n.expiresAtMs > now).slice(-1000);
    db.devOtpOutbox = (db.devOtpOutbox || [])
      .filter((item) => new Date(item.expiresAt).getTime() > outboxCutoff)
      .slice(-50);
    db.auditLogs = (db.auditLogs || []).slice(0, 500);
    db.notificationLogs = (db.notificationLogs || []).slice(0, 200);
    fs.writeFileSync(SECURITY_DB_FILE, JSON.stringify(db, null, 2), 'utf8');
  } catch (err) {
    console.warn('[SecurityStore] Could not persist security db:', err);
  }
}

export function loadSharedAppState(): Record<string, any> {
  try {
    if (fs.existsSync(SHARED_STATE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(SHARED_STATE_FILE, 'utf8'));
      if (parsed && Array.isArray(parsed.registrations)) {
        parsed.registrations = parsed.registrations.map((r: any) => ({
          ...r,
          stand_code: normalizeStandCode(r?.stand_code),
        }));
      }
      return parsed || {};
    }
  } catch (err) {
    console.warn('[SharedState] Could not read shared-app-state.json:', err);
  }
  return {};
}

export function saveSharedAppState(partial: Record<string, any>): Record<string, any> {
  const prev = loadSharedAppState();
  const next = {
    ...prev,
    ...partial,
    standConfig: partial.standConfig
      ? validateStandConfig(partial.standConfig).normalized || prev.standConfig || DEFAULT_STAND_CONFIG
      : prev.standConfig || DEFAULT_STAND_CONFIG,
    updatedAt: new Date().toISOString(),
  };
  try {
    fs.writeFileSync(SHARED_STATE_FILE, JSON.stringify(next, null, 2), 'utf8');
  } catch (err) {
    console.warn('[SharedState] Could not save shared-app-state.json:', err);
  }
  return next;
}

export function getEnvAssignedRole(email: string): CanonicalRole | null {
  const clean = String(email || '').trim().toLowerCase();
  if (!clean) return null;
  if (parseEmailEnvList(process.env.SUPER_ADMIN_EMAILS).includes(clean)) return 'SUPER_ADMIN';
  if (parseEmailEnvList(process.env.ADMIN_KOPERASI_EMAILS).includes(clean)) return 'ADMIN_KOPERASI';
  if (parseEmailEnvList(process.env.ADMIN_BANUARASA_EMAILS).includes(clean)) return 'ADMIN_BANUARASA';
  return null;
}

function ensureInitialMembersAndEnvRoles(db: ServerSecurityDb): ServerSecurityDb {
  const now = new Date().toISOString();
  const sharedState = loadSharedAppState();
  const stateMembers: any[] = Array.isArray(sharedState.members) && sharedState.members.length > 0
    ? sharedState.members
    : INITIAL_MEMBERS;

  // Synchronize non-credential member records into backend USERS store (role = MEMBER, never demo passwords)
  for (const m of stateMembers) {
    const email = String(m?.email || '').trim().toLowerCase();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) continue;

    const envRole = getEnvAssignedRole(email);
    const existing = db.users.find((u) => u.email.toLowerCase() === email);
    const isCoopMember = m.is_cooperative_member !== false && m.tipe_keanggotaan !== 'PASAR_ONLY';

    if (!existing) {
      db.users.push({
        user_id: String(m.member_id || generateUniqueId('USR')),
        username: email,
        email,
        full_name: String(m.nama_lengkap || email),
        role: envRole || 'MEMBER',
        member_id: String(m.member_id || ''),
        is_cooperative_member: isCoopMember,
        status_koperasi: isCoopMember && m.status_keanggotaan === 'ACTIVE' ? 'AKTIF' : 'BELUM_AKTIF',
        is_banuarasa_tenant: Boolean(m.nama_usaha),
        tenant_status: m.nama_usaha ? 'ACTIVE' : 'NONE',
        is_verified: m.status_keanggotaan === 'ACTIVE',
        status: m.status_keanggotaan === 'SUSPENDED' ? 'SUSPENDED' : m.status_keanggotaan === 'PENDING' ? 'PENDING' : 'ACTIVE',
        foto_profil_url: m.foto_profil_url || m.avatar_url || '',
        nomor_anggota: m.nomor_anggota || '',
        nama_usaha: m.nama_usaha || '',
        created_at: m.created_at || now,
        updated_at: m.updated_at || now,
      });
    } else if (envRole && existing.role !== envRole) {
      existing.role = envRole;
      existing.updated_at = now;
    }
  }

  // Ensure any env-configured admins exist in USERS even if not in INITIAL_MEMBERS
  const envRoleEntries: Array<{ emails: string[]; role: CanonicalRole; label: string }> = [
    { emails: parseEmailEnvList(process.env.SUPER_ADMIN_EMAILS), role: 'SUPER_ADMIN', label: 'Super Admin Banuarasa' },
    { emails: parseEmailEnvList(process.env.ADMIN_KOPERASI_EMAILS), role: 'ADMIN_KOPERASI', label: 'Admin Koperasi' },
    { emails: parseEmailEnvList(process.env.ADMIN_BANUARASA_EMAILS), role: 'ADMIN_BANUARASA', label: 'Admin Banuarasa' },
  ];

  for (const entry of envRoleEntries) {
    for (const email of entry.emails) {
      const existing = db.users.find((u) => u.email.toLowerCase() === email);
      if (!existing) {
        db.users.push({
          user_id: generateUniqueId('USR'),
          username: email,
          email,
          full_name: entry.label,
          role: entry.role,
          is_cooperative_member: false,
          status_koperasi: 'BELUM_AKTIF',
          is_banuarasa_tenant: false,
          tenant_status: 'NONE',
          is_verified: true,
          status: 'ACTIVE',
          created_at: now,
          updated_at: now,
        });
      } else {
        existing.role = entry.role;
        existing.status = 'ACTIVE';
        existing.is_verified = true;
      }
    }
  }

  return db;
}

export const securityStore = {
  read(): ServerSecurityDb {
    const db = ensureInitialMembersAndEnvRoles(loadSecurityDbFromDisk());
    return db;
  },

  mutate<T>(fn: (db: ServerSecurityDb) => T): T {
    const db = ensureInitialMembersAndEnvRoles(loadSecurityDbFromDisk());
    const result = fn(db);
    saveSecurityDbToDisk(db);
    return result;
  },

  findUserByEmail(email: string): UserRecord | undefined {
    const clean = String(email || '').trim().toLowerCase();
    if (!clean) return undefined;
    const db = this.read();
    return db.users.find((u) => u.email.toLowerCase() === clean);
  },

  findUserById(userId: string): UserRecord | undefined {
    const clean = String(userId || '').trim();
    if (!clean) return undefined;
    const db = this.read();
    return db.users.find((u) => u.user_id === clean);
  },

  upsertUser(user: UserRecord): UserRecord {
    return this.mutate((db) => {
      const envRole = getEnvAssignedRole(user.email);
      const safeRole = envRole || (normalizeRole(user.role) === 'PUBLIC' ? 'TENANT' : (normalizeRole(user.role) as CanonicalRole));
      const normalized: UserRecord = {
        ...user,
        email: user.email.trim().toLowerCase(),
        role: safeRole,
        updated_at: new Date().toISOString(),
      };
      const idx = db.users.findIndex(
        (u) => u.user_id === normalized.user_id || u.email.toLowerCase() === normalized.email
      );
      if (idx >= 0) {
        db.users[idx] = { ...db.users[idx], ...normalized };
        return db.users[idx];
      }
      db.users.push(normalized);
      return normalized;
    });
  },

  hasAnySuperAdmin(): boolean {
    const db = this.read();
    return db.users.some((u) => u.role === 'SUPER_ADMIN' && u.status === 'ACTIVE');
  },

  findSessionByRawToken(rawToken: string): { session: SessionRecord; user: UserRecord } | null {
    const tokenHash = hashSessionToken(rawToken);
    if (!rawToken || !tokenHash) return null;

    const db = this.read();
    const session = db.sessions.find((s) => s.token_hash === tokenHash);
    if (!session) return null;

    if (session.status !== 'ACTIVE' || session.revoked_at) return null;
    if (new Date(session.expires_at).getTime() <= Date.now()) {
      this.revokeSessionById(session.session_id, 'EXPIRED');
      return null;
    }

    const user = db.users.find((u) => u.user_id === session.user_id);
    if (!user || user.status === 'SUSPENDED') return null;

    // Resolve role strictly from authoritative backend user record & env overrides
    const authoritativeRole = getEnvAssignedRole(user.email) || user.role;
    const effectiveUser: UserRecord = {
      ...user,
      role: authoritativeRole,
    };

    return {
      session: { ...session, role: authoritativeRole },
      user: effectiveUser,
    };
  },

  revokeSessionById(sessionId: string, status: 'REVOKED' | 'EXPIRED' = 'REVOKED'): boolean {
    return this.mutate((db) => {
      const idx = db.sessions.findIndex((s) => s.session_id === sessionId);
      if (idx === -1) return false;
      const now = new Date().toISOString();
      db.sessions[idx] = {
        ...db.sessions[idx],
        status,
        revoked_at: db.sessions[idx].revoked_at || now,
        updated_at: now,
      };
      return true;
    });
  },

  revokeSessionByRawToken(rawToken: string): boolean {
    const tokenHash = hashSessionToken(rawToken);
    return this.mutate((db) => {
      const idx = db.sessions.findIndex((s) => s.token_hash === tokenHash);
      if (idx === -1) return false;
      const now = new Date().toISOString();
      db.sessions[idx] = {
        ...db.sessions[idx],
        status: 'REVOKED',
        revoked_at: now,
        updated_at: now,
      };
      return true;
    });
  },

  isHmacNonceUsed(nonce: string): boolean {
    const db = this.read();
    const now = Date.now();
    return (db.hmacNonces || []).some((n) => n.nonce === nonce && n.expiresAtMs > now);
  },

  markHmacNonceUsed(nonce: string, ttlMs = 5 * 60 * 1000): void {
    this.mutate((db) => {
      const now = Date.now();
      db.hmacNonces = (db.hmacNonces || []).filter((n) => n.expiresAtMs > now);
      db.hmacNonces.push({ nonce, expiresAtMs: now + ttlMs });
    });
  },

  appendAudit(entry: Omit<ServerAuditLog, 'log_id' | 'timestamp'>): ServerAuditLog {
    const record: ServerAuditLog = {
      ...entry,
      log_id: generateUniqueId('LOG'),
      timestamp: new Date().toISOString(),
    };
    this.mutate((db) => {
      db.auditLogs.unshift(record);
    });
    return record;
  },

  appendNotificationLog(entry: Omit<NotificationLog, 'notification_id' | 'sent_at'>): NotificationLog {
    const record: NotificationLog = {
      ...entry,
      notification_id: generateUniqueId('NOTIF'),
      sent_at: new Date().toISOString(),
    };
    this.mutate((db) => {
      db.notificationLogs.unshift(record);
    });
    return record;
  },

  recordDevOtpOutbox(email: string, otp: string, purpose: string, expiresAt: string): void {
    this.mutate((db) => {
      db.devOtpOutbox.push({
        email: email.trim().toLowerCase(),
        otp,
        purpose,
        createdAt: new Date().toISOString(),
        expiresAt,
      });
    });
  },

  // Internal test-only helper (never exposed on any public HTTP endpoint)
  getLatestDevOtpForTest(email: string): string | null {
    const clean = email.trim().toLowerCase();
    const db = this.read();
    const matches = (db.devOtpOutbox || []).filter((o) => o.email === clean);
    return matches.length > 0 ? matches[matches.length - 1].otp : null;
  },
};
