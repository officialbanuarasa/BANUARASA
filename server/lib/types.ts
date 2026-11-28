export type CanonicalRole =
  | 'SUPER_ADMIN'
  | 'ADMIN_KOPERASI'
  | 'ADMIN_BANUARASA'
  | 'MEMBER'
  | 'TENANT';

export type AnyRole = CanonicalRole | 'PUBLIC';

export const CANONICAL_ROLES: CanonicalRole[] = [
  'SUPER_ADMIN',
  'ADMIN_KOPERASI',
  'ADMIN_BANUARASA',
  'MEMBER',
  'TENANT',
];

export function normalizeRole(input?: string | null): AnyRole {
  const clean = String(input || '')
    .trim()
    .toUpperCase();
  if (clean === 'ADMIN_EVENT') return 'ADMIN_BANUARASA';
  if ((CANONICAL_ROLES as string[]).includes(clean)) {
    return clean as CanonicalRole;
  }
  return 'PUBLIC';
}

export interface UserRecord {
  user_id: string;
  username: string;
  email: string;
  full_name: string;
  role: CanonicalRole;
  member_id?: string;
  tenant_id?: string;
  is_cooperative_member: boolean;
  status_koperasi: 'AKTIF' | 'BELUM_AKTIF';
  is_banuarasa_tenant: boolean;
  tenant_status: 'ACTIVE' | 'PENDING' | 'NONE';
  is_verified: boolean;
  status: 'ACTIVE' | 'PENDING' | 'SUSPENDED';
  foto_profil_url?: string;
  nomor_anggota?: string;
  nama_usaha?: string;
  last_login_at?: string;
  created_at: string;
  updated_at: string;
}

export interface SessionRecord {
  session_id: string;
  user_id: string;
  role: CanonicalRole;
  token_hash: string;
  csrf_token: string;
  ip_address: string;
  user_agent: string;
  expires_at: string;
  revoked_at?: string;
  status: 'ACTIVE' | 'REVOKED' | 'EXPIRED';
  created_at: string;
  updated_at: string;
}

export interface OtpRecord {
  otp_id: string;
  user_id: string;
  email: string;
  otp_hash: string;
  purpose: 'LOGIN' | 'REGISTER';
  attempt_count: number;
  max_attempts: number;
  expires_at: string;
  verified_at?: string;
  status: 'ACTIVE' | 'USED' | 'EXPIRED' | 'LOCKED' | 'SUPERSEDED';
  created_at: string;
  updated_at: string;
}

export interface TenantRecord {
  tenant_id: string;
  user_id: string;
  member_id?: string;
  tenant_code: string;
  tenant_name: string;
  owner_name: string;
  email: string;
  phone: string;
  category: string;
  status: 'ACTIVE' | 'PENDING' | 'SUSPENDED';
  created_at: string;
  updated_at: string;
}

export interface ServerAuditLog {
  log_id: string;
  timestamp: string;
  user_id: string;
  user_role: string;
  action: string;
  module: string;
  reference_id: string;
  description: string;
  ip_address?: string;
  user_agent?: string;
  result: 'SUCCESS' | 'FAILED' | 'BLOCKED';
}

export interface NotificationLog {
  notification_id: string;
  user_id: string;
  channel: 'EMAIL';
  recipient: string;
  subject: string;
  provider: string;
  status: 'SENT' | 'FAILED' | 'SANDBOX_OUTBOX';
  error_message?: string;
  sent_at: string;
}

export interface AuthenticatedContext {
  user: UserRecord;
  session: SessionRecord;
}
