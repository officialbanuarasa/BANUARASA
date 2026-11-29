import type { ApiRequest, ApiResponse } from '../lib/http';
import { sendJson } from '../lib/http';
import { handleMembersIndex, handleMembersProfile } from '../lib/domainHandlers';

export { handleMembersIndex, handleMembersProfile };

export async function dispatchMemberRoute(subpath: string, req: ApiRequest, res: ApiResponse): Promise<void> {
  const clean = subpath.replace(/\/+$/, '') || '/';

  if (clean === '' || clean === '/') {
    return handleMembersIndex(req, res);
  }
  if (clean === '/profile') {
    return handleMembersProfile(req, res);
  }

  sendJson(res, 404, { success: false, error: `Member endpoint ${subpath} tidak ditemukan.` });
}
