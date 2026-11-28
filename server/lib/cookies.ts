import { ApiRequest, ApiResponse, getHeaderValue, isHttpsRequest } from './http';

export const SESSION_COOKIE_NAME = 'banuarasa_session';
export const CSRF_COOKIE_NAME = 'banuarasa_csrf';

export function parseCookies(req: ApiRequest): Record<string, string> {
  if (req.cookies && typeof req.cookies === 'object' && Object.keys(req.cookies).length > 0) {
    return req.cookies;
  }
  const raw = getHeaderValue(req, 'cookie');
  const result: Record<string, string> = {};
  if (!raw) return result;

  for (const part of raw.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(val);
    } catch {
      result[key] = val;
    }
  }
  return result;
}

export function getCookieValue(req: ApiRequest, name: string): string {
  return parseCookies(req)[name] || '';
}

export interface CookieOptions {
  httpOnly?: boolean;
  maxAgeSeconds?: number;
  path?: string;
  secure?: boolean;
  sameSite?: 'Strict' | 'Lax' | 'None';
  partitioned?: boolean;
  expires?: Date;
}

export function serializeCookie(name: string, value: string, opts: CookieOptions = {}): string {
  const parts = [`${name}=${encodeURIComponent(value)}`];
  parts.push(`Path=${opts.path || '/'}`);

  if (typeof opts.maxAgeSeconds === 'number') {
    parts.push(`Max-Age=${Math.max(0, Math.floor(opts.maxAgeSeconds))}`);
  }
  if (opts.expires) {
    parts.push(`Expires=${opts.expires.toUTCString()}`);
  }
  if (opts.httpOnly) {
    parts.push('HttpOnly');
  }
  if (opts.sameSite) {
    parts.push(`SameSite=${opts.sameSite}`);
  }
  if (opts.secure) {
    parts.push('Secure');
  }
  if (opts.partitioned && opts.secure) {
    parts.push('Partitioned');
  }
  return parts.join('; ');
}

export function appendSetCookie(res: ApiResponse, cookieHeader: string): void {
  const existing = res.getHeader('Set-Cookie');
  if (!existing) {
    res.setHeader('Set-Cookie', [cookieHeader]);
  } else if (Array.isArray(existing)) {
    res.setHeader('Set-Cookie', [...existing.map(String), cookieHeader]);
  } else {
    res.setHeader('Set-Cookie', [String(existing), cookieHeader]);
  }
}

export function buildCookieSecurityPolicy(req: ApiRequest): {
  secure: boolean;
  sameSite: 'None' | 'Lax';
  partitioned: boolean;
} {
  const https = isHttpsRequest(req);
  const isProd = process.env.NODE_ENV === 'production';
  if (https || isProd) {
    // SameSite=None + Secure + Partitioned supports both Vercel production & HTTPS preview iframe
    return { secure: true, sameSite: 'None', partitioned: true };
  }
  // Plain HTTP local dev (http://localhost:3000)
  return { secure: false, sameSite: 'Lax', partitioned: false };
}

export function setAuthCookies(
  req: ApiRequest,
  res: ApiResponse,
  rawSessionToken: string,
  csrfToken: string,
  maxAgeSeconds = 12 * 60 * 60
): void {
  const policy = buildCookieSecurityPolicy(req);
  appendSetCookie(
    res,
    serializeCookie(SESSION_COOKIE_NAME, rawSessionToken, {
      httpOnly: true,
      maxAgeSeconds,
      path: '/',
      secure: policy.secure,
      sameSite: policy.sameSite,
      partitioned: policy.partitioned,
    })
  );
  appendSetCookie(
    res,
    serializeCookie(CSRF_COOKIE_NAME, csrfToken, {
      httpOnly: false,
      maxAgeSeconds,
      path: '/',
      secure: policy.secure,
      sameSite: policy.sameSite,
      partitioned: policy.partitioned,
    })
  );
}

export function setCsrfCookie(
  req: ApiRequest,
  res: ApiResponse,
  csrfToken: string,
  maxAgeSeconds = 2 * 60 * 60
): void {
  const policy = buildCookieSecurityPolicy(req);
  appendSetCookie(
    res,
    serializeCookie(CSRF_COOKIE_NAME, csrfToken, {
      httpOnly: false,
      maxAgeSeconds,
      path: '/',
      secure: policy.secure,
      sameSite: policy.sameSite,
      partitioned: policy.partitioned,
    })
  );
}

export function clearAuthCookies(req: ApiRequest, res: ApiResponse): void {
  const policy = buildCookieSecurityPolicy(req);
  const expired = new Date(0);
  appendSetCookie(
    res,
    serializeCookie(SESSION_COOKIE_NAME, '', {
      httpOnly: true,
      maxAgeSeconds: 0,
      expires: expired,
      path: '/',
      secure: policy.secure,
      sameSite: policy.sameSite,
      partitioned: policy.partitioned,
    })
  );
  appendSetCookie(
    res,
    serializeCookie(CSRF_COOKIE_NAME, '', {
      httpOnly: false,
      maxAgeSeconds: 0,
      expires: expired,
      path: '/',
      secure: policy.secure,
      sameSite: policy.sameSite,
      partitioned: policy.partitioned,
    })
  );
}
