import type { ApiRequest, ApiResponse } from '../lib/http';
import { sendJson } from '../lib/http';
import {
  handleAuthBootstrapSuperAdmin,
  handleAuthCsrf,
  handleAuthLogout,
  handleAuthMe,
  handleAuthOtpRequest,
  handleAuthOtpVerify,
  handleAuthRefresh,
} from '../lib/domainHandlers';

export {
  handleAuthBootstrapSuperAdmin,
  handleAuthCsrf,
  handleAuthLogout,
  handleAuthMe,
  handleAuthOtpRequest,
  handleAuthOtpVerify,
  handleAuthRefresh,
};

export async function dispatchAuthRoute(subpath: string, req: ApiRequest, res: ApiResponse): Promise<void> {
  const clean = subpath.replace(/\/+$/, '') || '/';

  if (clean === '/csrf') {
    return handleAuthCsrf(req, res);
  }
  if (clean === '/otp-request' || clean === '/otp/request') {
    return handleAuthOtpRequest(req, res);
  }
  if (clean === '/otp-verify' || clean === '/otp/verify') {
    return handleAuthOtpVerify(req, res);
  }
  if (clean === '/me') {
    return handleAuthMe(req, res);
  }
  if (clean === '/logout') {
    return handleAuthLogout(req, res);
  }
  if (clean === '/refresh') {
    return handleAuthRefresh(req, res);
  }
  if (clean === '/bootstrap-super-admin') {
    return handleAuthBootstrapSuperAdmin(req, res);
  }

  sendJson(res, 404, { success: false, error: `Auth endpoint ${subpath} tidak ditemukan.` });
}
