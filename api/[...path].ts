import type { ApiRequest, ApiResponse } from '../server/lib/http';
import { dispatchApiRequest } from '../server/lib/apiDispatcher';

/**
 * Universal Vercel Serverless Function Dispatcher.
 * Consolidates all application backend endpoints into a single function to strictly
 * comply with Vercel Hobby plan limit (maximum 12 Serverless Functions).
 */
export default async function handler(req: ApiRequest, res: ApiResponse) {
  return dispatchApiRequest(req, res);
}
