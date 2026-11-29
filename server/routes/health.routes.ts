import { applyStrictCors, sendJson } from '../lib/http';
import type { ApiRequest, ApiResponse } from '../lib/http';

export async function handleHealth(req: ApiRequest, res: ApiResponse) {
  if (applyStrictCors(req, res)) return;
  return sendJson(res, 200, {
    status: 'ok',
    runtime: 'vercel-serverless',
    timestamp: new Date().toISOString(),
  });
}
