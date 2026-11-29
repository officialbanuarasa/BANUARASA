import type { ApiRequest, ApiResponse } from '../lib/http';
import { sendJson } from '../lib/http';
import { handlePaymentsIndex } from '../lib/domainHandlers';

export { handlePaymentsIndex };

export async function dispatchPaymentRoute(subpath: string, req: ApiRequest, res: ApiResponse): Promise<void> {
  const clean = subpath.replace(/\/+$/, '') || '/';

  if (clean === '' || clean === '/') {
    return handlePaymentsIndex(req, res);
  }

  sendJson(res, 404, { success: false, error: `Payments endpoint ${subpath} tidak ditemukan.` });
}
