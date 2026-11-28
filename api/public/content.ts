import { handlePublicContent } from '../../server/lib/domainHandlers';
import type { ApiRequest, ApiResponse } from '../../server/lib/http';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  return handlePublicContent(req, res);
}
