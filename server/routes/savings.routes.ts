import type { ApiRequest, ApiResponse } from '../lib/http';
import { sendJson } from '../lib/http';
import { handleSavingsIndex } from '../lib/domainHandlers';

export { handleSavingsIndex };

export async function dispatchSavingsRoute(subpath: string, req: ApiRequest, res: ApiResponse): Promise<void> {
  const clean = subpath.replace(/\/+$/, '') || '/';

  if (clean === '' || clean === '/') {
    return handleSavingsIndex(req, res);
  }

  sendJson(res, 404, { success: false, error: `Savings endpoint ${subpath} tidak ditemukan.` });
}
