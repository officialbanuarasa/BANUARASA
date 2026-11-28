import { handleWorkspaceSetupAction } from '../../../server/lib/domainHandlers';
import { getQueryParam } from '../../../server/lib/http';
import type { ApiRequest, ApiResponse } from '../../../server/lib/http';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  const action = getQueryParam(req, 'action') || String(req.url || '').split('?')[0].split('/').pop() || '';
  return handleWorkspaceSetupAction(req, res, action);
}
