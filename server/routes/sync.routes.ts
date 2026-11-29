import {
  DEFAULT_STAND_CONFIG,
  normalizeStandCode,
  validateStandConfig,
} from '../../src/services/standEngine';
import { callSignedGasGateway, getConfiguredGasUrl, getConfiguredHmacSecret } from '../lib/gasGateway';
import { ApiRequest, ApiResponse, parseJsonBody, sendJson } from '../lib/http';
import { loadSharedAppState, saveSharedAppState } from '../lib/persistentStore';
import { requireAuth } from '../lib/rbac';

export function mergeById<T extends { [key: string]: any }>(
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

export function mergeNotifications(existing: any[] = [], incoming: any[] = []): any[] {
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

export function sanitizeIncomingMembers(members: any[]): any[] {
  return members.map((m) => {
    if (!m || typeof m !== 'object') return m;
    const { password, password_hash, ...rest } = m;
    return rest;
  });
}

export async function handleGetAppState(req: ApiRequest, res: ApiResponse): Promise<void> {
  const state = loadSharedAppState();
  const sanitizedMembers = Array.isArray(state.members) ? sanitizeIncomingMembers(state.members) : [];
  return sendJson(res, 200, {
    success: true,
    data: {
      ...state,
      members: sanitizedMembers,
    },
    updatedAt: state?.updatedAt || null,
  });
}

export async function handlePostAppState(req: ApiRequest, res: ApiResponse): Promise<void> {
  try {
    const incoming = (await parseJsonBody(req)) || {};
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

    return sendJson(res, 200, {
      success: true,
      message: 'Application state synchronized successfully.',
      updatedAt: next.updatedAt,
    });
  } catch (err: any) {
    return sendJson(res, 500, { success: false, error: err?.message || 'Failed to save state' });
  }
}

export async function handleGetGasUrl(req: ApiRequest, res: ApiResponse): Promise<void> {
  const gasUrl = getConfiguredGasUrl();
  return sendJson(res, 200, { success: true, configured: Boolean(gasUrl), gasUrl });
}

export async function handlePostGasUrl(req: ApiRequest, res: ApiResponse): Promise<void> {
  const ctx = requireAuth(req, res, { allowedRoles: ['SUPER_ADMIN'], enforceCsrf: true });
  if (!ctx) return;

  const body = await parseJsonBody(req);
  const gasUrl = body?.gasUrl;
  if (typeof gasUrl === 'string') {
    saveSharedAppState({ gasUrl: gasUrl.trim() });
    return sendJson(res, 200, { success: true, gasUrl: gasUrl.trim() });
  }
  return sendJson(res, 400, { success: false, error: 'Invalid gasUrl' });
}

export async function handlePostGasProxy(req: ApiRequest, res: ApiResponse): Promise<void> {
  const ctx = requireAuth(req, res, {
    allowedRoles: ['SUPER_ADMIN', 'ADMIN_KOPERASI', 'ADMIN_BANUARASA'],
    enforceCsrf: true,
  });
  if (!ctx) return;

  const body = (await parseJsonBody(req)) || {};
  const action = String(body.action || body.payload?.action || '').trim();
  const payload = body.data || body.payload?.data || body.payload || {};
  const gasUrlOverride = typeof body.gasUrl === 'string' ? body.gasUrl.trim() : undefined;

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
}

export async function dispatchSyncRoute(subpath: string, req: ApiRequest, res: ApiResponse): Promise<void> {
  const clean = subpath.replace(/\/+$/, '') || '/';
  const method = (req.method || 'GET').toUpperCase();

  if (clean === '/app-state') {
    if (method === 'GET') return handleGetAppState(req, res);
    if (method === 'POST') return handlePostAppState(req, res);
    return sendJson(res, 405, { success: false, error: `Method ${method} tidak diizinkan pada /api/app-state.` });
  }

  if (clean === '/gas-url') {
    if (method === 'GET') return handleGetGasUrl(req, res);
    if (method === 'POST') return handlePostGasUrl(req, res);
    return sendJson(res, 405, { success: false, error: `Method ${method} tidak diizinkan pada /api/gas-url.` });
  }

  if (clean === '/gas-proxy') {
    if (method === 'POST') return handlePostGasProxy(req, res);
    return sendJson(res, 405, { success: false, error: `Method ${method} tidak diizinkan pada /api/gas-proxy.` });
  }

  sendJson(res, 404, { success: false, error: `Sync endpoint ${subpath} tidak ditemukan.` });
}
