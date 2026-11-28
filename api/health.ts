import { applyStrictCors, sendJson } from '../server/lib/http';
import type { ApiRequest, ApiResponse } from '../server/lib/http';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (applyStrictCors(req, res)) return;
  return sendJson(res, 200, { status: 'ok', runtime: 'vercel-serverless', timestamp: new Date().toISOString() });
}
