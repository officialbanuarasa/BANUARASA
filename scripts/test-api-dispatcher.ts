import { EventEmitter } from 'events';
import type { ApiRequest, ApiResponse } from '../server/lib/http';
import { dispatchApiRequest, extractNormalizedPath } from '../server/lib/apiDispatcher';

class MockResponse extends EventEmitter {
  statusCode: number = 200;
  headers: Record<string, string> = {};
  body: any = null;
  ended: boolean = false;

  setHeader(name: string, value: string) {
    this.headers[name.toLowerCase()] = value;
    return this as any;
  }

  getHeader(name: string) {
    return this.headers[name.toLowerCase()];
  }

  status(code: number) {
    this.statusCode = code;
    return this as any;
  }

  json(data: any) {
    this.body = data;
    this.ended = true;
    this.emit('finish');
    return this as any;
  }

  send(data: any) {
    this.body = data;
    this.ended = true;
    this.emit('finish');
    return this as any;
  }

  end(data?: any) {
    if (data) {
      try {
        this.body = JSON.parse(data);
      } catch {
        this.body = data;
      }
    }
    this.ended = true;
    this.emit('finish');
    return this as any;
  }
}

function createMockRequest(options: {
  url: string;
  method?: string;
  headers?: Record<string, string>;
  body?: any;
  query?: Record<string, any>;
}): ApiRequest {
  const req = new EventEmitter() as unknown as ApiRequest;
  req.url = options.url;
  req.method = options.method || 'GET';
  req.headers = options.headers || { host: 'localhost:3000' };
  req.body = options.body;
  req.query = options.query;
  return req;
}

async function executeTest(name: string, req: ApiRequest, expectedStatus: number): Promise<boolean> {
  const res = new MockResponse() as unknown as ApiResponse;
  await dispatchApiRequest(req, res);
  const status = (res as any).statusCode || 200;
  const passed = status === expectedStatus;
  const statusIcon = passed ? '✅' : '❌';
  console.log(`${statusIcon} ${name.padEnd(45)} -> Status ${status} (expected ${expectedStatus})`);
  if (!passed) {
    console.error(`   Body:`, (res as any).body);
  }
  return passed;
}

async function runTests() {
  console.log('='.repeat(65));
  console.log('TEST SUITE: API DISPATCHER & ENDPOINT ROUTING VERIFICATION');
  console.log('='.repeat(65));

  let total = 0;
  let passed = 0;

  async function check(name: string, req: ApiRequest, expectedStatus: number) {
    total++;
    const ok = await executeTest(name, req, expectedStatus);
    if (ok) passed++;
  }

  // 1. Path Resolver tests
  console.log('\n--- 1. Path Normalization Tests ---');
  const pathTest1 = extractNormalizedPath(createMockRequest({ url: '/api/health' }));
  console.log(`Path: /api/health -> ${pathTest1} ${pathTest1 === '/health' ? '✅' : '❌'}`);

  const pathTest2 = extractNormalizedPath(createMockRequest({ url: '/api/[...path]', query: { path: ['auth', 'csrf'] } }));
  console.log(`Path: /api/[...path] with query.path -> ${pathTest2} ${pathTest2 === '/auth/csrf' ? '✅' : '❌'}`);

  const pathTest3 = extractNormalizedPath(createMockRequest({ url: '/api/admin/workspace-setup/status?mode=test' }));
  console.log(`Path with query string -> ${pathTest3} ${pathTest3 === '/admin/workspace-setup/status' ? '✅' : '❌'}`);

  // 2. Health & System
  console.log('\n--- 2. System Endpoints ---');
  await check('GET /api/health', createMockRequest({ url: '/api/health' }), 200);
  await check('GET /api/app-state', createMockRequest({ url: '/api/app-state' }), 200);
  await check('GET /api/gas-url', createMockRequest({ url: '/api/gas-url' }), 200);

  // 3. Auth
  console.log('\n--- 3. Auth Endpoints ---');
  await check('GET /api/auth/csrf', createMockRequest({ url: '/api/auth/csrf' }), 200);
  await check('GET /api/auth/me (unauthenticated)', createMockRequest({ url: '/api/auth/me' }), 401);

  // 4. Public Content & 64 Stands
  console.log('\n--- 4. Public Endpoints ---');
  await check('GET /api/public/events', createMockRequest({ url: '/api/public/events' }), 200);
  await check('GET /api/public/stands', createMockRequest({ url: '/api/public/stands' }), 200);
  await check('GET /api/public/content', createMockRequest({ url: '/api/public/content' }), 200);

  // 5. Protected / Role-based Endpoints
  console.log('\n--- 5. Domain Protected Endpoints ---');
  await check('GET /api/members (unauthenticated)', createMockRequest({ url: '/api/members' }), 401);
  await check('GET /api/savings (unauthenticated)', createMockRequest({ url: '/api/savings' }), 401);
  await check('GET /api/tenants (unauthenticated)', createMockRequest({ url: '/api/tenants' }), 401);
  await check('GET /api/market/events', createMockRequest({ url: '/api/market/events' }), 200);
  await check('GET /api/market/stands', createMockRequest({ url: '/api/market/stands' }), 200);
  await check('GET /api/payments (unauthenticated)', createMockRequest({ url: '/api/payments' }), 401);
  await check('GET /api/sales (unauthenticated)', createMockRequest({ url: '/api/sales' }), 401);
  await check('GET /api/admin/audit-logs (unauthenticated)', createMockRequest({ url: '/api/admin/audit-logs' }), 401);
  await check('GET /api/admin/users (unauthenticated)', createMockRequest({ url: '/api/admin/users' }), 401);

  // 6. Unknown route (404) & CORS Preflight (204)
  console.log('\n--- 6. Fallback & Error Handling ---');
  await check('GET /api/nonexistent-route', createMockRequest({ url: '/api/nonexistent-route' }), 404);
  await check('OPTIONS /api/health (CORS Preflight)', createMockRequest({
    url: '/api/health',
    method: 'OPTIONS',
    headers: { origin: 'http://localhost:3000', 'access-control-request-method': 'GET' },
  }), 204);

  console.log('\n' + '='.repeat(65));
  console.log(`HASIL: ${passed} dari ${total} pengujian berhasil (${Math.round((passed / total) * 100)}%).`);
  console.log('='.repeat(65));

  if (passed !== total) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error('Test execution error:', err);
  process.exit(1);
});
