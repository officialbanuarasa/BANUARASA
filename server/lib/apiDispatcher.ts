import type { ApiRequest, ApiResponse } from './http';
import { applyStrictCors, sendJson } from './http';

import { handleHealth } from '../routes/health.routes';
import { dispatchAuthRoute } from '../routes/auth.routes';
import { dispatchMemberRoute } from '../routes/member.routes';
import { dispatchSavingsRoute } from '../routes/savings.routes';
import { dispatchTenantRoute } from '../routes/tenant.routes';
import { dispatchMarketRoute } from '../routes/market.routes';
import { dispatchPaymentRoute } from '../routes/payment.routes';
import { dispatchSalesRoute } from '../routes/sales.routes';
import { dispatchAdminRoute } from '../routes/admin.routes';
import { dispatchPublicRoute } from '../routes/public.routes';
import { dispatchSyncRoute } from '../routes/sync.routes';

/**
 * Normalizes request path into a clean route path (without /api prefix or trailing slashes).
 * Handles:
 * - Vercel Serverless catch-all query params: req.query.path
 * - Direct HTTP req.url with /api/ or without
 */
export function extractNormalizedPath(req: ApiRequest): string {
  // 1. If Vercel catch-all route populated req.query.path
  if (req.query?.path) {
    const rawPath = req.query.path;
    const segments = Array.isArray(rawPath) ? rawPath : String(rawPath).split('/');
    const joined = '/' + segments.filter(Boolean).join('/');
    return joined.toLowerCase();
  }

  // 2. Extract from raw req.url
  const rawUrl = req.url || '/';
  const pathname = rawUrl.split('?')[0].trim();
  // Strip optional /api prefix
  const stripped = pathname.replace(/^\/api(?:\/|$)/, '/');
  const clean = stripped.replace(/\/+$/, '') || '/';
  return clean.toLowerCase();
}

/**
 * Single Master Dispatcher for all API routes.
 * Used by Vercel Serverless Function (api/[...path].ts) and local Dev Server (server.ts).
 */
export async function dispatchApiRequest(req: ApiRequest, res: ApiResponse): Promise<void> {
  // 1. Enforce strict CORS
  if (applyStrictCors(req, res)) {
    return;
  }

  try {
    const normPath = extractNormalizedPath(req);

    // Root API ping
    if (normPath === '/' || normPath === '') {
      return sendJson(res, 200, {
        status: 'ok',
        service: 'Koperasi Berau Melangkah Bersama & Banuarasa API Gateway',
        runtime: 'unified-dispatcher',
        timestamp: new Date().toISOString(),
      });
    }

    // Health
    if (normPath === '/health') {
      return handleHealth(req, res);
    }

    // Auth routes: /auth/*
    if (normPath.startsWith('/auth')) {
      const subpath = normPath.replace(/^\/auth/, '') || '/';
      return await dispatchAuthRoute(subpath, req, res);
    }

    // Member routes: /members, /members/*, /member/*
    if (normPath.startsWith('/members') || normPath.startsWith('/member')) {
      const subpath = normPath.replace(/^\/(?:members|member)/, '') || '/';
      return await dispatchMemberRoute(subpath, req, res);
    }

    // Savings routes: /savings, /savings/*
    if (normPath.startsWith('/savings')) {
      const subpath = normPath.replace(/^\/savings/, '') || '/';
      return await dispatchSavingsRoute(subpath, req, res);
    }

    // Tenant routes: /tenants, /tenants/*
    if (normPath.startsWith('/tenants')) {
      const subpath = normPath.replace(/^\/tenants/, '') || '/';
      return await dispatchTenantRoute(subpath, req, res);
    }

    // Market routes: /market/*
    if (normPath.startsWith('/market')) {
      const subpath = normPath.replace(/^\/market/, '') || '/';
      return await dispatchMarketRoute(subpath, req, res);
    }

    // Payments routes: /payments, /payments/*
    if (normPath.startsWith('/payments')) {
      const subpath = normPath.replace(/^\/payments/, '') || '/';
      return await dispatchPaymentRoute(subpath, req, res);
    }

    // Sales routes: /sales, /sales/*
    if (normPath.startsWith('/sales')) {
      const subpath = normPath.replace(/^\/sales/, '') || '/';
      return await dispatchSalesRoute(subpath, req, res);
    }

    // Admin routes: /admin/*
    if (normPath.startsWith('/admin')) {
      const subpath = normPath.replace(/^\/admin/, '') || '/';
      return await dispatchAdminRoute(subpath, req, res);
    }

    // Public routes: /public/*
    if (normPath.startsWith('/public')) {
      const subpath = normPath.replace(/^\/public/, '') || '/';
      return await dispatchPublicRoute(subpath, req, res);
    }

    // Sync / Proxy routes: /app-state, /gas-url, /gas-proxy
    if (normPath === '/app-state' || normPath === '/gas-url' || normPath === '/gas-proxy') {
      return await dispatchSyncRoute(normPath, req, res);
    }

    // Unmatched API endpoint
    return sendJson(res, 404, {
      success: false,
      error: `Endpoint API ${normPath} tidak ditemukan pada server gateway.`,
    });
  } catch (error: any) {
    console.error('[API Gateway Error]:', error);
    return sendJson(res, 500, {
      success: false,
      error: 'Terjadi kesalahan sistem internal pada API Gateway.',
      message: error?.message || 'Internal Server Error',
    });
  }
}
