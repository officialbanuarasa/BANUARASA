import type { ApiRequest, ApiResponse } from '../lib/http';
import { getQueryParam, sendJson } from '../lib/http';
import { handleAdminAuditLogs, handleAdminUsers, handleWorkspaceSetupAction } from '../lib/domainHandlers';

export { handleAdminAuditLogs, handleAdminUsers, handleWorkspaceSetupAction };

export async function dispatchAdminRoute(subpath: string, req: ApiRequest, res: ApiResponse): Promise<void> {
  const clean = subpath.replace(/\/+$/, '') || '/';

  if (clean === '/audit-logs') {
    return handleAdminAuditLogs(req, res);
  }
  if (clean === '/users') {
    return handleAdminUsers(req, res);
  }
  if (clean.startsWith('/workspace-setup')) {
    const parts = clean.split('/').filter(Boolean);
    // e.g. ['workspace-setup', 'status']
    const action = getQueryParam(req, 'action') || parts[1] || '';
    return handleWorkspaceSetupAction(req, res, action);
  }

  sendJson(res, 404, { success: false, error: `Admin endpoint ${subpath} tidak ditemukan.` });
}
