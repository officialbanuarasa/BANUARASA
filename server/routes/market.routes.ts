import type { ApiRequest, ApiResponse } from '../lib/http';
import { sendJson } from '../lib/http';
import { handleMarketEvents, handleMarketStands } from '../lib/domainHandlers';

export { handleMarketEvents, handleMarketStands };

export async function dispatchMarketRoute(subpath: string, req: ApiRequest, res: ApiResponse): Promise<void> {
  const clean = subpath.replace(/\/+$/, '') || '/';

  if (clean === '/events') {
    return handleMarketEvents(req, res);
  }
  if (clean === '/stands') {
    return handleMarketStands(req, res);
  }

  sendJson(res, 404, { success: false, error: `Market endpoint ${subpath} tidak ditemukan.` });
}
