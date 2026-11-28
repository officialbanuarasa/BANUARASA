import { SESSION_COOKIE_NAME, getCookieValue } from './cookies';
import { validateCsrfRequest } from './csrf';
import { ApiRequest, ApiResponse, getClientIp, getHeaderValue, sendJson } from './http';
import { securityStore } from './persistentStore';
import { AuthenticatedContext, CanonicalRole, UserRecord } from './types';

export function resolveAuthenticatedRequest(req: ApiRequest): AuthenticatedContext | null {
  const rawToken = getCookieValue(req, SESSION_COOKIE_NAME);
  if (!rawToken) return null;
  return securityStore.findSessionByRawToken(rawToken);
}

export function requireAuth(
  req: ApiRequest,
  res: ApiResponse,
  options?: {
    allowedRoles?: CanonicalRole[];
    enforceCsrf?: boolean;
  }
): AuthenticatedContext | null {
  const ctx = resolveAuthenticatedRequest(req);
  if (!ctx) {
    sendJson(res, 401, {
      success: false,
      error: 'Sesi otentikasi tidak ditemukan, kedaluwarsa, atau telah dicabut. Silakan masuk kembali.',
    });
    return null;
  }

  if (options?.enforceCsrf !== false) {
    const csrf = validateCsrfRequest(req, ctx.session.csrf_token);
    if (!csrf.valid) {
      securityStore.appendAudit({
        user_id: ctx.user.user_id,
        user_role: ctx.user.role,
        action: 'CSRF_BLOCKED',
        module: 'SECURITY',
        reference_id: ctx.session.session_id,
        description: csrf.reason || 'Permintaan ditolak oleh proteksi CSRF',
        ip_address: getClientIp(req),
        user_agent: getHeaderValue(req, 'user-agent'),
        result: 'BLOCKED',
      });
      sendJson(res, 403, {
        success: false,
        error: csrf.reason || 'Validasi keamanan CSRF gagal.',
      });
      return null;
    }
  }

  if (options?.allowedRoles && !options.allowedRoles.includes(ctx.user.role)) {
    securityStore.appendAudit({
      user_id: ctx.user.user_id,
      user_role: ctx.user.role,
      action: 'RBAC_FORBIDDEN',
      module: 'SECURITY',
      reference_id: req.url || '',
      description: `Peran ${ctx.user.role} mencoba mengakses endpoint khusus [${options.allowedRoles.join(', ')}]`,
      ip_address: getClientIp(req),
      user_agent: getHeaderValue(req, 'user-agent'),
      result: 'BLOCKED',
    });
    sendJson(res, 403, {
      success: false,
      error: 'Akses ditolak. Peran akun Anda tidak memiliki izin untuk operasi ini.',
    });
    return null;
  }

  return ctx;
}

export function canManageCooperative(user: UserRecord): boolean {
  return user.role === 'SUPER_ADMIN' || user.role === 'ADMIN_KOPERASI';
}

export function canManageBanuarasaMarket(user: UserRecord): boolean {
  return user.role === 'SUPER_ADMIN' || user.role === 'ADMIN_BANUARASA';
}

export function canManageSystemSetup(user: UserRecord): boolean {
  return user.role === 'SUPER_ADMIN';
}

export function canAccessCooperativeSavings(user: UserRecord): boolean {
  if (user.role === 'SUPER_ADMIN' || user.role === 'ADMIN_KOPERASI') return true;
  if (user.role === 'MEMBER' && user.is_cooperative_member) return true;
  return false;
}

export function canAccessTenantData(
  user: UserRecord,
  target: { userId?: string; tenantId?: string; memberId?: string; email?: string }
): boolean {
  if (user.role === 'SUPER_ADMIN' || user.role === 'ADMIN_BANUARASA') return true;
  if (user.role === 'ADMIN_KOPERASI') return false;
  if (user.role === 'TENANT' || user.role === 'MEMBER') {
    if (target.userId && target.userId === user.user_id) return true;
    if (target.tenantId && user.tenant_id && target.tenantId === user.tenant_id) return true;
    if (target.memberId && user.member_id && target.memberId === user.member_id) return true;
    if (target.email && target.email.toLowerCase() === user.email.toLowerCase()) return true;
  }
  return false;
}
