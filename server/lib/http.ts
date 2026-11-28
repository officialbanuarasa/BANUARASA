import type { IncomingMessage, ServerResponse } from 'http';

export interface ApiRequest extends IncomingMessage {
  body?: any;
  query?: Record<string, any>;
  cookies?: Record<string, string>;
  params?: Record<string, string>;
  secure?: boolean;
  ip?: string;
}

export interface ApiResponse extends ServerResponse {
  status?: (code: number) => ApiResponse;
  json?: (body: any) => any;
  send?: (body: any) => any;
}

export function getHeaderValue(req: ApiRequest, name: string): string {
  const val = req.headers?.[name.toLowerCase()];
  if (Array.isArray(val)) return String(val[0] || '');
  return String(val || '');
}

export function getClientIp(req: ApiRequest): string {
  const forwarded = getHeaderValue(req, 'x-forwarded-for');
  if (forwarded) {
    return forwarded.split(',')[0].trim();
  }
  const realIp = getHeaderValue(req, 'x-real-ip');
  if (realIp) return realIp.trim();
  return req.ip || req.socket?.remoteAddress || '127.0.0.1';
}

export function getRequestHost(req: ApiRequest): string {
  const forwardedHost = getHeaderValue(req, 'x-forwarded-host');
  if (forwardedHost) return forwardedHost.split(',')[0].trim();
  return getHeaderValue(req, 'host').trim();
}

export function isHttpsRequest(req: ApiRequest): boolean {
  if (req.secure) return true;
  const proto = getHeaderValue(req, 'x-forwarded-proto').toLowerCase();
  if (proto.split(',')[0]?.trim() === 'https') return true;
  const origin = getHeaderValue(req, 'origin').toLowerCase();
  if (origin.startsWith('https://')) return true;
  return false;
}

export function getQueryParam(req: ApiRequest, key: string): string {
  if (req.query && req.query[key] !== undefined) {
    const v = req.query[key];
    return Array.isArray(v) ? String(v[0] || '') : String(v || '');
  }
  try {
    const rawUrl = req.url || '/';
    const parsed = new URL(rawUrl, 'http://localhost');
    return parsed.searchParams.get(key) || '';
  } catch {
    return '';
  }
}

export async function parseJsonBody(req: ApiRequest): Promise<Record<string, any>> {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
      return req.body;
    }
    if (typeof req.body === 'string') {
      try {
        return JSON.parse(req.body || '{}');
      } catch {
        return {};
      }
    }
    if (Buffer.isBuffer(req.body)) {
      try {
        return JSON.parse(req.body.toString('utf8') || '{}');
      } catch {
        return {};
      }
    }
  }

  return await new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    const MAX_BODY_BYTES = 10 * 1024 * 1024;
    let resolved = false;

    const done = (val: Record<string, any>) => {
      if (!resolved) {
        resolved = true;
        resolve(val);
      }
    };

    if (!req.readable) {
      done({});
      return;
    }

    req.on('data', (chunk: Buffer | string) => {
      const buf = typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : chunk;
      totalBytes += buf.length;
      if (totalBytes > MAX_BODY_BYTES) {
        done({});
        return;
      }
      chunks.push(buf);
    });
    req.on('end', () => {
      if (chunks.length === 0) return done({});
      const text = Buffer.concat(chunks).toString('utf8').trim();
      if (!text) return done({});
      try {
        done(JSON.parse(text));
      } catch {
        done({});
      }
    });
    req.on('error', () => done({}));
  });
}

export function sendJson(res: ApiResponse, statusCode: number, payload: any): void {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (typeof res.status === 'function' && typeof res.json === 'function') {
    res.status(statusCode).json(payload);
    return;
  }

  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

export function getAllowedOrigins(req?: ApiRequest): string[] {
  const set = new Set<string>();
  const envOrigins = String(process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim().replace(/\/$/, ''))
    .filter(Boolean);
  for (const o of envOrigins) set.add(o);

  const appUrl = String(process.env.APP_URL || '').trim();
  if (appUrl && !appUrl.includes('MY_APP_URL')) {
    try {
      set.add(new URL(appUrl).origin);
    } catch {
      // ignore invalid APP_URL
    }
  }

  const vercelUrl = String(process.env.VERCEL_URL || '').trim();
  if (vercelUrl) {
    set.add(`https://${vercelUrl.replace(/^https?:\/\//, '')}`);
  }

  if (req) {
    const host = getRequestHost(req);
    if (host) {
      set.add(`https://${host}`);
      if (process.env.NODE_ENV !== 'production') {
        set.add(`http://${host}`);
      }
    }
  }

  if (process.env.NODE_ENV !== 'production') {
    set.add('http://localhost:3000');
    set.add('http://127.0.0.1:3000');
  }

  return Array.from(set);
}

export function isOriginAllowed(origin: string, req: ApiRequest): boolean {
  const cleanOrigin = origin.trim().replace(/\/$/, '');
  if (!cleanOrigin) return false;
  const allowed = getAllowedOrigins(req);
  return allowed.includes(cleanOrigin);
}

/**
 * Enforces strict origin-allowlist CORS without wildcard (*) on authenticated routes.
 * Returns true if the request was fully handled (e.g. OPTIONS preflight or blocked).
 */
export function applyStrictCors(req: ApiRequest, res: ApiResponse): boolean {
  const origin = getHeaderValue(req, 'origin').trim();
  res.setHeader('Vary', 'Origin');

  if (origin) {
    if (isOriginAllowed(origin, req)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-CSRF-Token, X-Requested-With');
    } else if (req.method === 'OPTIONS') {
      sendJson(res, 403, {
        success: false,
        error: 'Origin tidak diizinkan oleh kebijakan CORS.',
      });
      return true;
    }
  }

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return true;
  }

  return false;
}
