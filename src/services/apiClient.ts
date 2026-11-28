import { AuthUser, normalizeUserRole } from '../types';

export interface ApiResponsePayload<T = any> {
  success: boolean;
  data?: T;
  message?: string;
  error?: string;
  warning?: string;
  recoveryInstructions?: string[];
  httpStatus?: number;
  cooldownSeconds?: number;
  expiresInSeconds?: number;
  retryAfterSeconds?: number;
  csrfToken?: string;
}

// Memory-only CSRF token cache (never stored in localStorage)
let inMemoryCsrfToken = '';

function readCsrfCookieFromDocument(): string {
  if (typeof document === 'undefined') return '';
  const match = document.cookie
    .split(';')
    .map((p) => p.trim())
    .find((p) => p.startsWith('banuarasa_csrf='));
  if (!match) return '';
  try {
    return decodeURIComponent(match.split('=').slice(1).join('='));
  } catch {
    return '';
  }
}

export async function ensureCsrfToken(forceRefresh = false): Promise<string> {
  if (!forceRefresh && inMemoryCsrfToken) {
    return inMemoryCsrfToken;
  }
  const fromCookie = readCsrfCookieFromDocument();
  if (!forceRefresh && fromCookie && fromCookie.length >= 24) {
    inMemoryCsrfToken = fromCookie;
    return fromCookie;
  }

  try {
    const resp = await fetch('/api/auth/csrf', {
      method: 'GET',
      credentials: 'include',
      headers: { Accept: 'application/json' },
    });
    const json = await resp.json().catch(() => ({}));
    if (json?.csrfToken) {
      inMemoryCsrfToken = String(json.csrfToken);
      return inMemoryCsrfToken;
    }
  } catch {
    // ignore
  }
  return fromCookie || inMemoryCsrfToken;
}

export function setInMemoryCsrfToken(token: string) {
  if (token) inMemoryCsrfToken = token;
}

export function clearInMemoryCsrfToken() {
  inMemoryCsrfToken = '';
}

async function request<T = any>(
  url: string,
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  body?: Record<string, any>
): Promise<ApiResponsePayload<T>> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };

  if (method !== 'GET') {
    headers['Content-Type'] = 'application/json';
    const csrfToken = await ensureCsrfToken();
    if (csrfToken) {
      headers['X-CSRF-Token'] = csrfToken;
    }
  }

  try {
    let resp = await fetch(url, {
      method,
      credentials: 'include',
      headers,
      body: method !== 'GET' ? JSON.stringify(body || {}) : undefined,
    });

    // Retry once if CSRF token rolled over
    if (resp.status === 403 && method !== 'GET') {
      const firstJson = await resp.clone().json().catch(() => ({}));
      if (String(firstJson?.error || '').toLowerCase().includes('csrf')) {
        const refreshed = await ensureCsrfToken(true);
        if (refreshed) {
          headers['X-CSRF-Token'] = refreshed;
          resp = await fetch(url, {
            method,
            credentials: 'include',
            headers,
            body: JSON.stringify(body || {}),
          });
        }
      }
    }

    const json = await resp.json().catch(() => ({}));
    if (json?.csrfToken) {
      setInMemoryCsrfToken(String(json.csrfToken));
    }

    return {
      ...json,
      success: Boolean(resp.ok && json.success !== false),
      data: json.data,
      error: json.error || (!resp.ok ? `HTTP ${resp.status}` : undefined),
      httpStatus: resp.status,
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Gagal terhubung ke server API Banuarasa.',
    };
  }
}

export const apiClient = {
  get: <T = any>(url: string) => request<T>(url, 'GET'),
  post: <T = any>(url: string, body?: Record<string, any>) => request<T>(url, 'POST', body),
  put: <T = any>(url: string, body?: Record<string, any>) => request<T>(url, 'PUT', body),
  patch: <T = any>(url: string, body?: Record<string, any>) => request<T>(url, 'PATCH', body),
  delete: <T = any>(url: string, body?: Record<string, any>) => request<T>(url, 'DELETE', body),
};

function mapServerUser(raw: any): AuthUser {
  return {
    id: String(raw?.id || raw?.user_id || ''),
    user_id: String(raw?.user_id || raw?.id || ''),
    username: String(raw?.username || raw?.email || ''),
    name: String(raw?.name || raw?.full_name || raw?.email || 'Pengguna'),
    role: normalizeUserRole(raw?.role),
    member_id: raw?.member_id ? String(raw.member_id) : undefined,
    tenant_id: raw?.tenant_id ? String(raw.tenant_id) : undefined,
    email: raw?.email ? String(raw.email) : undefined,
    foto_profil_url: raw?.foto_profil_url ? String(raw.foto_profil_url) : undefined,
    nomor_anggota: raw?.nomor_anggota ? String(raw.nomor_anggota) : undefined,
    nama_usaha: raw?.nama_usaha ? String(raw.nama_usaha) : undefined,
    is_cooperative_member: Boolean(raw?.is_cooperative_member),
    status_koperasi: raw?.status_koperasi === 'AKTIF' ? 'AKTIF' : 'BELUM_AKTIF',
    is_banuarasa_tenant: Boolean(raw?.is_banuarasa_tenant),
    tenant_status: raw?.tenant_status || 'NONE',
  };
}

export const authApi = {
  requestOtp: (email: string, purpose: 'LOGIN' | 'REGISTER' = 'LOGIN') =>
    apiClient.post('/api/auth/otp-request', { email: email.trim().toLowerCase(), purpose }),

  verifyOtp: async (email: string, otp: string) => {
    const res = await apiClient.post<{ user: any }>('/api/auth/otp-verify', {
      email: email.trim().toLowerCase(),
      otp: otp.trim(),
    });
    if (res.success && res.data?.user) {
      return {
        ...res,
        user: mapServerUser(res.data.user),
      };
    }
    return { ...res, user: undefined };
  },

  me: async () => {
    const res = await apiClient.get<{ user: any }>('/api/auth/me');
    if (res.success && res.data?.user) {
      return { ...res, user: mapServerUser(res.data.user) };
    }
    return { ...res, user: null };
  },

  logout: async () => {
    const res = await apiClient.post('/api/auth/logout', {});
    clearInMemoryCsrfToken();
    return res;
  },

  refresh: async () => {
    const res = await apiClient.post<{ user: any }>('/api/auth/refresh', {});
    if (res.success && res.data?.user) {
      return { ...res, user: mapServerUser(res.data.user) };
    }
    return { ...res, user: null };
  },

  bootstrapSuperAdmin: (email: string, fullName?: string) =>
    apiClient.post('/api/auth/bootstrap-super-admin', { email, fullName }),
};
