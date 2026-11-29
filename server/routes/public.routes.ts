import type { ApiRequest, ApiResponse } from '../lib/http';
import { sendJson } from '../lib/http';
import { handlePublicContent, handlePublicEvents, handlePublicStands } from '../lib/domainHandlers';

export { handlePublicContent, handlePublicEvents, handlePublicStands };

export async function dispatchPublicRoute(subpath: string, req: ApiRequest, res: ApiResponse): Promise<void> {
  const clean = subpath.replace(/\/+$/, '') || '/';

  if (clean === '/events') {
    return handlePublicEvents(req, res);
  }
  if (clean === '/stands') {
    return handlePublicStands(req, res);
  }
  if (clean === '/content') {
    return handlePublicContent(req, res);
  }

  sendJson(res, 404, { success: false, error: `Public endpoint ${subpath} tidak ditemukan.` });
}
