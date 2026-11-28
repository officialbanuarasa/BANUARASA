import { CSRF_COOKIE_NAME, getCookieValue } from './cookies';
import { safeEqualHex, sha256Hex } from './crypto';
import {
  ApiRequest,
  getHeaderValue,
  getRequestHost,
  isOriginAllowed,
} from './http';

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export interface CsrfValidationResult {
  valid: boolean;
  reason?: string;
}

export function validateCsrfRequest(
  req: ApiRequest,
  expectedSessionCsrfToken?: string
): CsrfValidationResult {
  const method = String(req.method || 'GET').toUpperCase();
  if (!STATE_CHANGING_METHODS.has(method)) {
    return { valid: true };
  }

  // 1. Validate Origin / Referer against allowed origins / same host
  const origin = getHeaderValue(req, 'origin').trim();
  const referer = getHeaderValue(req, 'referer').trim();
  const host = getRequestHost(req);

  if (origin) {
    if (!isOriginAllowed(origin, req)) {
      return { valid: false, reason: 'Permintaan lintas origin tidak diizinkan (CSRF protection).' };
    }
  } else if (referer) {
    try {
      const refOrigin = new URL(referer).origin;
      if (!isOriginAllowed(refOrigin, req) && (!host || new URL(referer).host !== host)) {
        return { valid: false, reason: 'Referer permintaan tidak sesuai kebijakan keamanan (CSRF protection).' };
      }
    } catch {
      return { valid: false, reason: 'Header Referer tidak valid.' };
    }
  }

  // 2. Validate X-CSRF-Token header against session CSRF token OR signed double-submit cookie
  const headerToken = getHeaderValue(req, 'x-csrf-token').trim();
  const cookieToken = getCookieValue(req, CSRF_COOKIE_NAME).trim();

  if (!headerToken) {
    return { valid: false, reason: 'Token CSRF (X-CSRF-Token) tidak ditemukan.' };
  }

  if (expectedSessionCsrfToken) {
    const matchSession = safeEqualHex(sha256Hex(headerToken), sha256Hex(expectedSessionCsrfToken));
    if (!matchSession) {
      return { valid: false, reason: 'Token CSRF sesi tidak valid.' };
    }
    return { valid: true };
  }

  // Pre-auth double-submit CSRF check
  if (!cookieToken || !safeEqualHex(sha256Hex(headerToken), sha256Hex(cookieToken))) {
    return { valid: false, reason: 'Token CSRF tidak cocok dengan cookie keamanan.' };
  }

  return { valid: true };
}
