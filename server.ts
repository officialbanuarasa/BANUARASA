// ========================================================
// BANUARASA WEEKEND MARKET - LOCAL DEV & VERCEL-COMPATIBLE SERVER
// Mounts Shared Vercel Serverless Handlers + Vite Dev Middleware on Port 3000
// Zero Hardcoded Passwords / Zero In-Memory-Only Auth / Strict CORS & Cookies
// ========================================================

import 'dotenv/config';
import express, { Request, Response } from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import {
  DEFAULT_STAND_CONFIG,
  normalizeStandCode,
  validateStandConfig,
} from './src/services/standEngine';
import {
  handleAdminAuditLogs,
  handleAdminUsers,
  handleAuthBootstrapSuperAdmin,
  handleAuthCsrf,
  handleAuthLogout,
  handleAuthMe,
  handleAuthOtpRequest,
  handleAuthOtpVerify,
  handleAuthRefresh,
  handleMarketEvents,
  handleMarketStands,
  handleMembersIndex,
  handleMembersProfile,
  handlePaymentsIndex,
  handlePublicContent,
  handlePublicEvents,
  handlePublicStands,
  handleSalesIndex,
  handleSavingsIndex,
  handleTenantsIndex,
  handleWorkspaceSetupAction,
} from './server/lib/domainHandlers';
import { callSignedGasGateway, getConfiguredGasUrl, getConfiguredHmacSecret } from './server/lib/gasGateway';
import { applyStrictCors, sendJson } from './server/lib/http';
import { loadSharedAppState, saveSharedAppState } from './server/lib/persistentStore';
import { requireAuth } from './server/lib/rbac';

function mergeById<T extends { [key: string]: any }>(
  existingList: T[] | undefined,
  incomingList: T[] | undefined,
  idKey: string,
  timeKey = 'updated_at'
): T[] {
  if (!Array.isArray(incomingList)) return existingList || [];
  if (!Array.isArray(existingList) || existingList.length === 0) return incomingList;

  const map = new Map<string, T>();
  for (const item of existingList) {
    if (item && item[idKey]) {
      map.set(String(item[idKey]), item);
    }
  }

  for (const item of incomingList) {
    if (item && item[idKey]) {
      const key = String(item[idKey]);
      const prev = map.get(key);
      if (!prev) {
        map.set(key, item);
      } else {
        const prevTime = prev[timeKey] || prev.timestamp || prev.created_at || '';
        const incomingTime = item[timeKey] || item.timestamp || item.created_at || '';
        if (incomingTime >= prevTime || !prevTime) {
          map.set(key, { ...prev, ...item });
        }
      }
    }
  }

  return Array.from(map.values());
}

function mergeNotifications(existing: any[] = [], incoming: any[] = []): any[] {
  if (!Array.isArray(incoming)) return existing || [];
  if (!Array.isArray(existing) || existing.length === 0) return incoming;

  const map = new Map<string, any>();
  for (const n of existing) {
    if (n && n.id) map.set(n.id, n);
  }
  for (const n of incoming) {
    if (n && n.id) {
      const prev = map.get(n.id);
      map.set(n.id, prev ? { ...prev, ...n } : n);
    }
  }

  return Array.from(map.values())
    .sort((a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime())
    .slice(0, 100);
}

function sanitizeIncomingMembers(members: any[]): any[] {
  return members.map((m) => {
    if (!m || typeof m !== 'object') return m;
    const { password, password_hash, ...rest } = m;
    return rest;
  });
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.set('trust proxy', 1);

  // Strict CORS (never wildcard '*' for credentialed origins)
  app.use((req: Request, res: Response, next) => {
    if (req.path.startsWith('/api/')) {
      const handled = applyStrictCors(req, res);
      if (handled) return;
    }
    next();
  });

  app.use(express.json({ limit: '50mb' }));
  app.use(express.urlencoded({ extended: true, limit: '50mb' }));

  // --- HEALTH ---
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok', runtime: 'express-dev', timestamp: new Date().toISOString() });
  });

  // --- SHARED APP STATE SYNC (sanitized: strips credential fields, protects PII) ---
  app.get('/api/app-state', (_req: Request, res: Response) => {
    const state = loadSharedAppState();
    const sanitizedMembers = Array.isArray(state.members) ? sanitizeIncomingMembers(state.members) : [];
    res.json({
      success: true,
      data: {
        ...state,
        members: sanitizedMembers,
      },
      updatedAt: state?.updatedAt || null,
    });
  });

  app.post('/api/app-state', (req: Request, res: Response) => {
    try {
      const incoming = req.body || {};
      const prev = loadSharedAppState();
      const sanitizedRegs = Array.isArray(incoming.registrations)
        ? incoming.registrations
            .filter((r: any) => Boolean(normalizeStandCode(r?.stand_code)))
            .map((r: any) => ({
              ...r,
              stand_code: normalizeStandCode(r?.stand_code),
            }))
        : prev.registrations;

      const sanitizedMembers = Array.isArray(incoming.members)
        ? mergeById(prev.members, sanitizeIncomingMembers(incoming.members), 'member_id')
        : prev.members;

      const next = saveSharedAppState({
        events: mergeById(prev.events, incoming.events, 'event_id'),
        members: sanitizedMembers,
        registrations: mergeById(prev.registrations, sanitizedRegs, 'registration_id'),
        payments: mergeById(prev.payments, incoming.payments, 'payment_id'),
        savings: mergeById(prev.savings, incoming.savings, 'saving_id'),
        salesReports: mergeById(prev.salesReports, incoming.salesReports, 'sales_report_id'),
        products: mergeById(prev.products, incoming.products, 'product_id'),
        documents: mergeById(prev.documents, incoming.documents, 'document_id'),
        announcements: mergeById(prev.announcements, incoming.announcements, 'announcement_id'),
        news: mergeById(prev.news, incoming.news, 'news_id'),
        gallery: mergeById(prev.gallery, incoming.gallery, 'gallery_id'),
        sponsors: mergeById(prev.sponsors, incoming.sponsors, 'sponsor_id'),
        auditLogs: mergeById(prev.auditLogs, incoming.auditLogs, 'log_id', 'timestamp').slice(0, 200),
        notifications: mergeNotifications(prev.notifications, incoming.notifications),
        branding: incoming.branding ? { ...(prev.branding || {}), ...incoming.branding } : prev.branding || {},
        cardDesign: incoming.cardDesign ? { ...(prev.cardDesign || {}), ...incoming.cardDesign } : prev.cardDesign,
        standConfig: incoming.standConfig
          ? validateStandConfig(incoming.standConfig).normalized || prev.standConfig || DEFAULT_STAND_CONFIG
          : prev.standConfig || DEFAULT_STAND_CONFIG,
        gasUrl:
          typeof incoming.gasUrl === 'string' && incoming.gasUrl.trim()
            ? incoming.gasUrl.trim()
            : prev.gasUrl || '',
      });

      res.json({
        success: true,
        message: 'Application state synchronized successfully.',
        updatedAt: next.updatedAt,
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Failed to save state' });
    }
  });

  app.get('/api/gas-url', (_req: Request, res: Response) => {
    const gasUrl = getConfiguredGasUrl();
    res.json({ success: true, configured: Boolean(gasUrl), gasUrl });
  });

  app.post('/api/gas-url', (req: Request, res: Response) => {
    const ctx = requireAuth(req, res, { allowedRoles: ['SUPER_ADMIN'], enforceCsrf: true });
    if (!ctx) return;

    const { gasUrl } = req.body || {};
    if (typeof gasUrl === 'string') {
      saveSharedAppState({ gasUrl: gasUrl.trim() });
      return res.json({ success: true, gasUrl: gasUrl.trim() });
    }
    return res.status(400).json({ success: false, error: 'Invalid gasUrl' });
  });

  app.post('/api/gas-proxy', async (req: Request, res: Response) => {
    const ctx = requireAuth(req, res, {
      allowedRoles: ['SUPER_ADMIN', 'ADMIN_KOPERASI', 'ADMIN_BANUARASA'],
      enforceCsrf: true,
    });
    if (!ctx) return;

    const action = String(req.body?.action || req.body?.payload?.action || '').trim();
    const payload = req.body?.data || req.body?.payload?.data || req.body?.payload || {};
    const gasUrlOverride = typeof req.body?.gasUrl === 'string' ? req.body.gasUrl.trim() : undefined;

    if (!action) {
      return sendJson(res, 400, { success: false, error: 'Action Google Apps Script wajib disertakan.' });
    }

    if (!getConfiguredHmacSecret()) {
      return sendJson(res, 503, {
        success: false,
        error: 'GAS_HMAC_SECRET belum dikonfigurasi pada server gateway.',
      });
    }

    const result = await callSignedGasGateway({
      action,
      payload,
      actorRole: ctx.user.role,
      actorId: ctx.user.user_id,
      gasUrlOverride,
    });

    return sendJson(res, result.success ? 200 : 502, result);
  });

  // --- FASE 3 AUTHENTICATION & CSRF ROUTES ---
  app.get('/api/auth/csrf', (req, res) => handleAuthCsrf(req, res));
  app.post('/api/auth/otp-request', (req, res) => handleAuthOtpRequest(req, res));
  app.post('/api/auth/otp/request', (req, res) => handleAuthOtpRequest(req, res));
  app.post('/api/auth/otp-verify', (req, res) => handleAuthOtpVerify(req, res));
  app.post('/api/auth/otp/verify', (req, res) => handleAuthOtpVerify(req, res));
  app.get('/api/auth/me', (req, res) => handleAuthMe(req, res));
  app.post('/api/auth/logout', (req, res) => handleAuthLogout(req, res));
  app.post('/api/auth/refresh', (req, res) => handleAuthRefresh(req, res));
  app.post('/api/auth/bootstrap-super-admin', (req, res) => handleAuthBootstrapSuperAdmin(req, res));

  // --- PUBLIC ROUTES ---
  app.get('/api/public/events', (req, res) => handlePublicEvents(req, res));
  app.get('/api/public/stands', (req, res) => handlePublicStands(req, res));
  app.get('/api/public/content', (req, res) => handlePublicContent(req, res));

  // --- MEMBERS ROUTES ---
  app.all('/api/members', (req, res) => handleMembersIndex(req, res));
  app.all('/api/members/profile', (req, res) => handleMembersProfile(req, res));
  app.get('/api/member/profile', (req, res) => handleMembersProfile(req, res));

  // --- SAVINGS ROUTES (Cooperative Domain) ---
  app.all('/api/savings', (req, res) => handleSavingsIndex(req, res));

  // --- TENANTS ROUTES (Banuarasa Domain with ownership check) ---
  app.all('/api/tenants', (req, res) => handleTenantsIndex(req, res));

  // --- MARKET, PAYMENTS & SALES ROUTES ---
  app.all('/api/market/events', (req, res) => handleMarketEvents(req, res));
  app.all('/api/market/stands', (req, res) => handleMarketStands(req, res));
  app.all('/api/payments', (req, res) => handlePaymentsIndex(req, res));
  app.all('/api/sales', (req, res) => handleSalesIndex(req, res));

  // --- ADMIN & WORKSPACE SETUP ROUTES ---
  app.get('/api/admin/audit-logs', (req, res) => handleAdminAuditLogs(req, res));
  app.all('/api/admin/users', (req, res) => handleAdminUsers(req, res));
  app.all('/api/admin/workspace-setup/:action', (req, res) =>
    handleWorkspaceSetupAction(req, res, String(req.params.action || ''))
  );

  // --- VITE MIDDLEWARE FOR DEV / STATIC FOR PROD ---
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[BANUARASA SERVER v3] Backend & Vite Dev Server aktif di http://0.0.0.0:${PORT}`);
  });
}

startServer();
