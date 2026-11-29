import type { ApiRequest, ApiResponse } from '../lib/http';
import { sendJson } from '../lib/http';
import { handleSalesIndex } from '../lib/domainHandlers';

export { handleSalesIndex };

export async function dispatchSalesRoute(subpath: string, req: ApiRequest, res: ApiResponse): Promise<void> {
  const clean = subpath.replace(/\/+$/, '') || '/';

  if (clean === '' || clean === '/') {
    return handleSalesIndex(req, res);
  }

  sendJson(res, 404, { success: false, error: `Sales endpoint ${subpath} tidak ditemukan.` });
}
