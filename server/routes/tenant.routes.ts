import type { ApiRequest, ApiResponse } from '../lib/http';
import { sendJson } from '../lib/http';
import { handleTenantsIndex } from '../lib/domainHandlers';

export { handleTenantsIndex };

export async function dispatchTenantRoute(subpath: string, req: ApiRequest, res: ApiResponse): Promise<void> {
  const clean = subpath.replace(/\/+$/, '') || '/';

  if (clean === '' || clean === '/') {
    return handleTenantsIndex(req, res);
  }

  sendJson(res, 404, { success: false, error: `Tenant endpoint ${subpath} tidak ditemukan.` });
}
