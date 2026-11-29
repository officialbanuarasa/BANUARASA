import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { EventEmitter } from 'node:events';

// Backup existing data files so workspace stays pristine after test
const secDbPath = path.join(process.cwd(), 'data', 'server-security-db.json');
const sharedDbPath = path.join(process.cwd(), 'data', 'shared-app-state.json');
const secDbBackup = fs.existsSync(secDbPath) ? fs.readFileSync(secDbPath, 'utf8') : null;
const sharedDbBackup = fs.existsSync(sharedDbPath) ? fs.readFileSync(sharedDbPath, 'utf8') : null;

process.env.SUPER_ADMIN_EMAILS = 'officialbanuarasa@gmail.com';
process.env.ADMIN_KOPERASI_EMAILS = 'admin.koperasi.test@banuarasa.id';
process.env.ADMIN_BANUARASA_EMAILS = 'admin.banuarasa.test@banuarasa.id';
process.env.GAS_HMAC_SECRET = 'test-hmac-secret-fase3-super-secure-key-2026';
process.env.OTP_PEPPER = 'test-otp-pepper-fase3-2026';

import { securityStore } from './server/lib/persistentStore';
import { requestEmailOtp, verifyEmailOtp } from './server/lib/otpService';
import { signGasRequest, verifyGasRequest } from './server/lib/hmac';
import { hashOtp, hashSessionToken } from './server/lib/crypto';
import { TOTAL_STANDS_COUNT, ALL_64_STAND_CODES } from './src/services/standEngine';

// Vercel Serverless Function handler (Consolidated single entrypoint)
import unifiedApiHandler from './api/[...path]';

const createRouteInvoker = (defaultUrl: string) => async (req: any, res: any) => {
  if (!req.url || req.url === '/api/test') {
    req.url = defaultUrl;
  }
  return unifiedApiHandler(req, res);
};

const apiHealth = createRouteInvoker('/api/health');
const apiAuthCsrf = createRouteInvoker('/api/auth/csrf');
const apiAuthOtpRequest = createRouteInvoker('/api/auth/otp-request');
const apiAuthOtpVerify = createRouteInvoker('/api/auth/otp-verify');
const apiAuthMe = createRouteInvoker('/api/auth/me');
const apiAuthLogout = createRouteInvoker('/api/auth/logout');
const apiAuthRefresh = createRouteInvoker('/api/auth/refresh');
const apiMembersIndex = createRouteInvoker('/api/members');
const apiSavingsIndex = createRouteInvoker('/api/savings');
const apiTenantsIndex = createRouteInvoker('/api/tenants');
const apiMarketStands = createRouteInvoker('/api/market/stands');
const apiSalesIndex = createRouteInvoker('/api/sales');
const apiAdminAuditLogs = createRouteInvoker('/api/admin/audit-logs');
const apiWorkspaceSetup = createRouteInvoker('/api/admin/workspace-setup');
const apiPublicStands = createRouteInvoker('/api/public/stands');

interface MockResult {
  statusCode: number;
  headers: Record<string, any>;
  cookies: Record<string, string>;
  setCookies: string[];
  body: any;
}

async function invokeHandler(
  handler: (req: any, res: any) => Promise<any>,
  opts: {
    method?: string;
    url?: string;
    headers?: Record<string, string>;
    body?: any;
    query?: Record<string, any>;
    cookies?: Record<string, string>;
    ip?: string;
  } = {}
): Promise<MockResult> {
  const method = (opts.method || 'GET').toUpperCase();
  const url = opts.url || '/api/test';
  const reqHeaders: Record<string, string> = {
    host: 'localhost:3000',
    ...(opts.headers || {}),
  };

  if (opts.cookies && Object.keys(opts.cookies).length > 0) {
    reqHeaders.cookie = Object.entries(opts.cookies)
      .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
      .join('; ');
  }

  const req: any = new EventEmitter();
  req.method = method;
  req.url = url;
  req.headers = reqHeaders;
  req.query = opts.query || {};
  req.body = opts.body;
  req.ip = opts.ip || '127.0.0.10';
  req.socket = { remoteAddress: req.ip };

  const outHeaders: Record<string, any> = {};
  let rawBody = '';
  const res: any = {
    statusCode: 200,
    headersSent: false,
    writableEnded: false,
    setHeader(k: string, v: any) {
      outHeaders[k.toLowerCase()] = v;
    },
    getHeader(k: string) {
      return outHeaders[k.toLowerCase()];
    },
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(data: any) {
      rawBody = JSON.stringify(data);
      this.headersSent = true;
      this.writableEnded = true;
      return this;
    },
    send(data: any) {
      rawBody = typeof data === 'string' ? data : JSON.stringify(data);
      this.headersSent = true;
      this.writableEnded = true;
      return this;
    },
    end(data?: any) {
      if (data) rawBody += String(data);
      this.headersSent = true;
      this.writableEnded = true;
      return this;
    },
  };

  await handler(req, res);

  const setCookieHeader = outHeaders['set-cookie'];
  const setCookies: string[] = Array.isArray(setCookieHeader)
    ? setCookieHeader
    : setCookieHeader
    ? [String(setCookieHeader)]
    : [];

  const parsedCookies: Record<string, string> = {};
  for (const sc of setCookies) {
    const first = sc.split(';')[0] || '';
    const idx = first.indexOf('=');
    if (idx > 0) {
      parsedCookies[first.slice(0, idx).trim()] = decodeURIComponent(first.slice(idx + 1).trim());
    }
  }

  let parsedBody: any = rawBody;
  try {
    parsedBody = rawBody ? JSON.parse(rawBody) : {};
  } catch {
    // raw text
  }

  return {
    statusCode: res.statusCode,
    headers: outHeaders,
    cookies: parsedCookies,
    setCookies,
    body: parsedBody,
  };
}

function getLatestOutboxOtp(email: string): string {
  const otp = securityStore.getLatestDevOtpForTest(email);
  if (!otp) throw new Error(`No OTP outbox log found for ${email}`);
  return otp;
}

async function main() {
  const results: Array<{ id: number; name: string; status: string }> = [];
  const record = (id: number, name: string, fn: () => Promise<void> | void) =>
    Promise.resolve(fn()).then(() => {
      results.push({ id, name, status: 'PASS' });
      console.log(`PASS [${id}] ${name}`);
    });

  // Seed deterministic test users for RBAC
  const nowIso = new Date().toISOString();
  securityStore.upsertUser({
    user_id: 'USR-SUPER',
    username: 'officialbanuarasa@gmail.com',
    email: 'officialbanuarasa@gmail.com',
    full_name: 'Super Admin Test',
    role: 'SUPER_ADMIN',
    is_cooperative_member: true,
    status_koperasi: 'AKTIF',
    is_banuarasa_tenant: false,
    tenant_status: 'NONE',
    is_verified: true,
    status: 'ACTIVE',
    created_at: nowIso,
    updated_at: nowIso,
  });
  securityStore.upsertUser({
    user_id: 'USR-ADM-KOP',
    username: 'admin.koperasi.test@banuarasa.id',
    email: 'admin.koperasi.test@banuarasa.id',
    full_name: 'Admin Koperasi Test',
    role: 'ADMIN_KOPERASI',
    is_cooperative_member: true,
    status_koperasi: 'AKTIF',
    is_banuarasa_tenant: false,
    tenant_status: 'NONE',
    is_verified: true,
    status: 'ACTIVE',
    created_at: nowIso,
    updated_at: nowIso,
  });
  securityStore.upsertUser({
    user_id: 'USR-ADM-BNR',
    username: 'admin.banuarasa.test@banuarasa.id',
    email: 'admin.banuarasa.test@banuarasa.id',
    full_name: 'Admin Banuarasa Test',
    role: 'ADMIN_BANUARASA',
    is_cooperative_member: false,
    status_koperasi: 'BELUM_AKTIF',
    is_banuarasa_tenant: false,
    tenant_status: 'NONE',
    is_verified: true,
    status: 'ACTIVE',
    created_at: nowIso,
    updated_at: nowIso,
  });
  securityStore.upsertUser({
    user_id: 'USR-MBR-1',
    username: 'member.test@banuarasa.id',
    email: 'member.test@banuarasa.id',
    full_name: 'Member Koperasi Test',
    role: 'MEMBER',
    member_id: 'MBR-0001',
    tenant_id: 'TNT-MBR-1',
    is_cooperative_member: true,
    status_koperasi: 'AKTIF',
    is_banuarasa_tenant: true,
    tenant_status: 'ACTIVE',
    is_verified: true,
    status: 'ACTIVE',
    created_at: nowIso,
    updated_at: nowIso,
  });
  securityStore.upsertUser({
    user_id: 'USR-TNT-1',
    username: 'tenant1.test@banuarasa.id',
    email: 'tenant1.test@banuarasa.id',
    full_name: 'Tenant Satu Test',
    role: 'TENANT',
    tenant_id: 'TNT-0001',
    is_cooperative_member: false,
    status_koperasi: 'BELUM_AKTIF',
    is_banuarasa_tenant: true,
    tenant_status: 'ACTIVE',
    is_verified: true,
    status: 'ACTIVE',
    created_at: nowIso,
    updated_at: nowIso,
  });
  securityStore.mutate((db) => {
    db.tenants = [
      {
        tenant_id: 'TNT-0001',
        user_id: 'USR-TNT-1',
        tenant_code: 'TNT-001',
        tenant_name: 'Kedai Tenant Satu',
        owner_name: 'Tenant Satu Test',
        email: 'tenant1.test@banuarasa.id',
        phone: '08111',
        category: 'Kuliner',
        status: 'ACTIVE',
        created_at: nowIso,
        updated_at: nowIso,
      },
      {
        tenant_id: 'TNT-0002',
        user_id: 'USR-TNT-2',
        tenant_code: 'TNT-002',
        tenant_name: 'Kedai Tenant Dua (Orang Lain)',
        owner_name: 'Tenant Dua',
        email: 'tenant2.test@banuarasa.id',
        phone: '08222',
        category: 'Kriya',
        status: 'ACTIVE',
        created_at: nowIso,
        updated_at: nowIso,
      },
    ];
  });

  // Helper to mint CSRF + login via real OTP flow
  async function loginViaOtp(email: string, ip = '10.10.1.1'): Promise<{ sessionCookie: string; csrfToken: string }> {
    const csrfRes = await invokeHandler(apiAuthCsrf, { method: 'GET', url: '/api/auth/csrf', ip });
    const csrfToken = csrfRes.body.csrfToken;
    const reqRes = await invokeHandler(apiAuthOtpRequest, {
      method: 'POST',
      url: '/api/auth/otp-request',
      headers: { origin: 'http://localhost:3000', 'x-csrf-token': csrfToken },
      cookies: { banuarasa_csrf: csrfToken },
      body: { email, purpose: 'LOGIN' },
      ip,
    });
    assert.equal(reqRes.statusCode, 200);
    const code = getLatestOutboxOtp(email);
    const verRes = await invokeHandler(apiAuthOtpVerify, {
      method: 'POST',
      url: '/api/auth/otp-verify',
      headers: { origin: 'http://localhost:3000', 'x-csrf-token': csrfToken },
      cookies: { banuarasa_csrf: csrfToken },
      body: { email, otp: code },
      ip,
    });
    assert.equal(verRes.statusCode, 200);
    assert.ok(verRes.cookies.banuarasa_session, 'Must set banuarasa_session HttpOnly cookie');
    const scHeader = verRes.setCookies.find((c) => c.startsWith('banuarasa_session=')) || '';
    assert.ok(scHeader.includes('HttpOnly'), 'Session cookie must have HttpOnly attribute');
    return {
      sessionCookie: verRes.cookies.banuarasa_session,
      csrfToken: verRes.cookies.banuarasa_csrf || csrfToken,
    };
  }

  // [1] Login dengan OTP valid
  const superCreds = await (async () => {
    let creds!: { sessionCookie: string; csrfToken: string };
    await record(1, 'Login dengan OTP valid (200 + HttpOnly Cookie + token hashed)', async () => {
      creds = await loginViaOtp('officialbanuarasa@gmail.com', '10.10.1.1');
      const db = securityStore.read();
      const hashed = hashSessionToken(creds.sessionCookie);
      const storedSession = db.sessions.find((s) => s.token_hash === hashed);
      assert.ok(storedSession, 'Session hash must exist in USER_SESSIONS');
      assert.equal(JSON.stringify(storedSession).includes(creds.sessionCookie), false, 'Plaintext token must NEVER be stored');
    });
    return creds;
  })();

  // [2] Login dengan OTP salah -> 401
  await record(2, 'Login dengan OTP salah ditolak (401)', async () => {
    const csrfRes = await invokeHandler(apiAuthCsrf, { method: 'GET', ip: '10.10.1.2' });
    const csrf = csrfRes.body.csrfToken;
    await invokeHandler(apiAuthOtpRequest, {
      method: 'POST',
      headers: { origin: 'http://localhost:3000', 'x-csrf-token': csrf },
      cookies: { banuarasa_csrf: csrf },
      body: { email: 'member.test@banuarasa.id' },
      ip: '10.10.1.2',
    });
    const badRes = await invokeHandler(apiAuthOtpVerify, {
      method: 'POST',
      headers: { origin: 'http://localhost:3000', 'x-csrf-token': csrf },
      cookies: { banuarasa_csrf: csrf },
      body: { email: 'member.test@banuarasa.id', otp: '000000' },
      ip: '10.10.1.2',
    });
    assert.equal(badRes.statusCode, 401);
  });

  // [3] Login dengan OTP kedaluwarsa (>5 menit) -> 401
  await record(3, 'Login dengan OTP kedaluwarsa > 5 menit ditolak (401)', async () => {
    const now = Date.now();
    await requestEmailOtp({
      email: 'admin.koperasi.test@banuarasa.id',
      ipAddress: '10.10.1.3',
      userAgent: 'TestAgent',
      nowMs: now - 6 * 60 * 1000,
    });
    const code = getLatestOutboxOtp('admin.koperasi.test@banuarasa.id');
    const expiredRes = await verifyEmailOtp({
      email: 'admin.koperasi.test@banuarasa.id',
      otp: code,
      ipAddress: '10.10.1.3',
      userAgent: 'TestAgent',
      nowMs: now,
    });
    assert.equal(expiredRes.statusCode, 401);
  });

  // [4] OTP tidak dapat digunakan ulang (single-use)
  await record(4, 'OTP yang sudah dipakai ditolak saat digunakan ulang (401)', async () => {
    const memberEmail = 'member.test@banuarasa.id';
    // Force fresh OTP via service beyond cooldown using future timestamp
    const tFuture = Date.now() + 90_000;
    await requestEmailOtp({
      email: memberEmail,
      ipAddress: '10.10.1.4',
      userAgent: 'TestAgent',
      nowMs: tFuture,
    });
    const code = getLatestOutboxOtp(memberEmail);
    const first = await verifyEmailOtp({
      email: memberEmail,
      otp: code,
      ipAddress: '10.10.1.4',
      userAgent: 'TestAgent',
      nowMs: tFuture + 1000,
    });
    assert.equal(first.statusCode, 200);
    const second = await verifyEmailOtp({
      email: memberEmail,
      otp: code,
      ipAddress: '10.10.1.4',
      userAgent: 'TestAgent',
      nowMs: tFuture + 2000,
    });
    assert.equal(second.statusCode, 401);
  });

  // [5] Brute-force OTP (>5 percobaan salah mengunci OTP -> 429)
  await record(5, 'Brute-force OTP 5x salah mengunci OTP (429)', async () => {
    const tFuture = Date.now() + 180_000;
    const targetEmail = 'admin.banuarasa.test@banuarasa.id';
    await requestEmailOtp({
      email: targetEmail,
      ipAddress: '10.10.1.5',
      userAgent: 'TestAgent',
      nowMs: tFuture,
    });
    const realOtp = getLatestOutboxOtp(targetEmail);
    const wrongOtp = realOtp === '999999' ? '888888' : '999999';
    for (let i = 1; i <= 4; i++) {
      const r = await verifyEmailOtp({
        email: targetEmail,
        otp: wrongOtp,
        ipAddress: '10.10.1.5',
        userAgent: 'TestAgent',
        nowMs: tFuture + i * 100,
      });
      assert.equal(r.statusCode, 401, `Attempt ${i} should return 401`);
    }
    const fifth = await verifyEmailOtp({
      email: targetEmail,
      otp: wrongOtp,
      ipAddress: '10.10.1.5',
      userAgent: 'TestAgent',
      nowMs: tFuture + 600,
    });
    assert.equal(fifth.statusCode, 429, '5th failed attempt must lock OTP with 429');
    const afterLock = await verifyEmailOtp({
      email: targetEmail,
      otp: realOtp,
      ipAddress: '10.10.1.5',
      userAgent: 'TestAgent',
      nowMs: tFuture + 700,
    });
    assert.equal(afterLock.statusCode, 401, 'Even real OTP must be rejected once locked');
  });

  // [6] Spam request OTP -> cooldown / rate limit 429
  await record(6, 'Spam request OTP terkena cooldown & rate limit (429)', async () => {
    const now = Date.now() + 300_000;
    const first = await requestEmailOtp({
      email: 'tenant1.test@banuarasa.id',
      ipAddress: '10.10.1.6',
      userAgent: 'TestAgent',
      nowMs: now,
    });
    assert.equal(first.statusCode, 200);
    const immediateSecond = await requestEmailOtp({
      email: 'tenant1.test@banuarasa.id',
      ipAddress: '10.10.1.6',
      userAgent: 'TestAgent',
      nowMs: now + 5000,
    });
    assert.equal(immediateSecond.statusCode, 429);
  });

  // [7] User belum terdaftar -> anti-enumeration (200 netral) + tidak auto aktif anggota koperasi
  await record(7, 'User belum terdaftar: anti-enumeration & daftar tidak auto-aktif koperasi', async () => {
    const tFuture = Date.now() + 400_000;
    const known = await requestEmailOtp({
      email: 'officialbanuarasa@gmail.com',
      ipAddress: '10.10.1.7',
      userAgent: 'TestAgent',
      nowMs: tFuture,
    });
    const unknown = await requestEmailOtp({
      email: 'belum.terdaftar.sama.sekali@example.com',
      ipAddress: '10.10.1.8',
      userAgent: 'TestAgent',
      nowMs: tFuture,
    });
    assert.equal(known.statusCode, 200);
    assert.equal(unknown.statusCode, 200);
    assert.equal(known.message, unknown.message, 'Anti-enumeration message must be identical');

    // Verify public registration creates TENANT with is_cooperative_member = false
    const csrfRes = await invokeHandler(apiAuthCsrf, { method: 'GET', ip: '10.10.1.9' });
    const csrf = csrfRes.body.csrfToken;
    const regRes = await invokeHandler(apiMembersIndex, {
      method: 'POST',
      headers: { origin: 'http://localhost:3000', 'x-csrf-token': csrf },
      cookies: { banuarasa_csrf: csrf },
      body: {
        nama_lengkap: 'Calon Baru',
        nama_usaha: 'Warung Baru',
        email: 'calon.baru.test@example.com',
        registration_type: 'KOPERASI',
      },
      ip: '10.10.1.9',
    });
    assert.equal(regRes.statusCode, 201);
    assert.equal(regRes.body.data.user.role, 'TENANT');
    assert.equal(regRes.body.data.is_cooperative_member, false);
  });

  // [8] Akses endpoint tanpa login -> 401
  await record(8, 'Akses endpoint terlindungi tanpa login ditolak (401)', async () => {
    const rMe = await invokeHandler(apiAuthMe, { method: 'GET' });
    const rSav = await invokeHandler(apiSavingsIndex, { method: 'GET' });
    const rMem = await invokeHandler(apiMembersIndex, { method: 'GET' });
    const rAdm = await invokeHandler(apiAdminAuditLogs, { method: 'GET' });
    assert.equal(rMe.statusCode, 401);
    assert.equal(rSav.statusCode, 401);
    assert.equal(rMem.statusCode, 401);
    assert.equal(rAdm.statusCode, 401);
  });

  // [9] Akses endpoint dengan session kedaluwarsa -> 401
  await record(9, 'Akses endpoint dengan session kedaluwarsa ditolak (401)', async () => {
    const expiredRawToken = 'expired-session-token-1234567890';
    securityStore.mutate((db) => {
      db.sessions.push({
        session_id: 'SES-EXPIRED-TEST',
        user_id: 'USR-SUPER',
        role: 'SUPER_ADMIN',
        token_hash: hashSessionToken(expiredRawToken),
        csrf_token: 'csrf-expired-123',
        ip_address: '10.10.1.1',
        user_agent: 'TestAgent',
        status: 'ACTIVE',
        expires_at: new Date(Date.now() - 60_000).toISOString(),
        created_at: new Date(Date.now() - 120_000).toISOString(),
        updated_at: new Date(Date.now() - 60_000).toISOString(),
      });
    });
    const res = await invokeHandler(apiAuthMe, {
      method: 'GET',
      cookies: { banuarasa_session: expiredRawToken },
    });
    assert.equal(res.statusCode, 401);
  });

  // [10] Logout -> session tidak bisa dipakai lagi + Session Rotation check
  await record(10, 'Logout merevokasi sesi & sesi lama tidak dapat dipakai kembali (401)', async () => {
    securityStore.mutate((db) => { db.rateLimits = {}; });
    const creds = await loginViaOtp('officialbanuarasa@gmail.com', '10.10.1.10');
    const preMe = await invokeHandler(apiAuthMe, {
      method: 'GET',
      cookies: { banuarasa_session: creds.sessionCookie },
    });
    assert.equal(preMe.statusCode, 200);

    // Also test session rotation via /api/auth/refresh
    const refRes = await invokeHandler(apiAuthRefresh, {
      method: 'POST',
      headers: { origin: 'http://localhost:3000', 'x-csrf-token': creds.csrfToken },
      cookies: { banuarasa_session: creds.sessionCookie, banuarasa_csrf: creds.csrfToken },
    });
    assert.equal(refRes.statusCode, 200);
    const rotatedCookie = refRes.cookies.banuarasa_session;
    assert.ok(rotatedCookie && rotatedCookie !== creds.sessionCookie, 'Session rotation must issue new token');

    // Old token must now be invalid (401)
    const oldReuse = await invokeHandler(apiAuthMe, {
      method: 'GET',
      cookies: { banuarasa_session: creds.sessionCookie },
    });
    assert.equal(oldReuse.statusCode, 401);

    // Logout rotated session
    const rotatedCsrf = refRes.cookies.banuarasa_csrf || creds.csrfToken;
    const outRes = await invokeHandler(apiAuthLogout, {
      method: 'POST',
      headers: { origin: 'http://localhost:3000', 'x-csrf-token': rotatedCsrf },
      cookies: { banuarasa_session: rotatedCookie, banuarasa_csrf: rotatedCsrf },
    });
    assert.equal(outRes.statusCode, 200);

    const postLogoutMe = await invokeHandler(apiAuthMe, {
      method: 'GET',
      cookies: { banuarasa_session: rotatedCookie },
    });
    assert.equal(postLogoutMe.statusCode, 401);
  });

  // Helper mint active session directly (avoids cooldown conflict across RBAC tests)
  function mintActiveCreds(userId: string) {
    const raw = crypto.randomBytes(24).toString('hex');
    const csrf = crypto.randomBytes(16).toString('hex');
    securityStore.mutate((db) => {
      const usr = db.users.find((u) => u.user_id === userId);
      db.sessions.push({
        session_id: `SES-TEST-${crypto.randomBytes(4).toString('hex')}`,
        user_id: userId,
        role: usr?.role || 'TENANT',
        token_hash: hashSessionToken(raw),
        csrf_token: csrf,
        ip_address: '10.10.1.20',
        user_agent: 'TestAgent',
        status: 'ACTIVE',
        expires_at: new Date(Date.now() + 3600_000).toISOString(),
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
    });
    return { sessionCookie: raw, csrfToken: csrf };
  }

  // [11] MEMBER mengakses endpoint admin -> 403
  await record(11, 'MEMBER mengakses endpoint admin ditolak (403)', async () => {
    const mbrCreds = mintActiveCreds('USR-MBR-1');
    const rAudit = await invokeHandler(apiAdminAuditLogs, {
      method: 'GET',
      cookies: { banuarasa_session: mbrCreds.sessionCookie },
    });
    const rSetup = await invokeHandler(apiWorkspaceSetup, {
      method: 'GET',
      url: '/api/admin/workspace-setup/status',
      query: { action: 'status' },
      cookies: { banuarasa_session: mbrCreds.sessionCookie },
    });
    assert.equal(rAudit.statusCode, 403);
    assert.equal(rSetup.statusCode, 403);
  });

  // [12] TENANT mengakses data tenant lain / simpanan koperasi -> 403
  await record(12, 'TENANT mengakses tenant lain & simpanan koperasi ditolak (403)', async () => {
    const tntCreds = mintActiveCreds('USR-TNT-1');
    // Own tenant works (200)
    const rOwn = await invokeHandler(apiTenantsIndex, {
      method: 'GET',
      url: '/api/tenants?tenant_id=TNT-0001',
      query: { tenant_id: 'TNT-0001' },
      cookies: { banuarasa_session: tntCreds.sessionCookie },
    });
    assert.equal(rOwn.statusCode, 200);

    // Other tenant blocked (403)
    const rOther = await invokeHandler(apiTenantsIndex, {
      method: 'GET',
      url: '/api/tenants?tenant_id=TNT-0002',
      query: { tenant_id: 'TNT-0002' },
      cookies: { banuarasa_session: tntCreds.sessionCookie },
    });
    assert.equal(rOther.statusCode, 403);

    // Cooperative savings blocked for non-cooperative TENANT (403)
    const rSav = await invokeHandler(apiSavingsIndex, {
      method: 'GET',
      cookies: { banuarasa_session: tntCreds.sessionCookie },
    });
    assert.equal(rSav.statusCode, 403);
  });

  // [13] ADMIN_BANUARASA mengakses data simpanan / anggota koperasi -> 403, market/sales -> 200
  await record(13, 'ADMIN_BANUARASA diblokir dari simpanan & setup (403), pasar & sales diizinkan (200)', async () => {
    const admBnr = mintActiveCreds('USR-ADM-BNR');
    const rSav = await invokeHandler(apiSavingsIndex, {
      method: 'GET',
      cookies: { banuarasa_session: admBnr.sessionCookie },
    });
    const rMem = await invokeHandler(apiMembersIndex, {
      method: 'GET',
      cookies: { banuarasa_session: admBnr.sessionCookie },
    });
    const rSetup = await invokeHandler(apiWorkspaceSetup, {
      method: 'GET',
      url: '/api/admin/workspace-setup/status',
      query: { action: 'status' },
      cookies: { banuarasa_session: admBnr.sessionCookie },
    });
    assert.equal(rSav.statusCode, 403);
    assert.equal(rMem.statusCode, 403);
    assert.equal(rSetup.statusCode, 403);

    const rStands = await invokeHandler(apiMarketStands, {
      method: 'GET',
      cookies: { banuarasa_session: admBnr.sessionCookie },
    });
    const rSales = await invokeHandler(apiSalesIndex, {
      method: 'GET',
      cookies: { banuarasa_session: admBnr.sessionCookie },
    });
    assert.equal(rStands.statusCode, 200);
    assert.equal(rSales.statusCode, 200);
  });

  // [14] Request HMAC valid + Paritas bit-for-bit dengan GAS HmacAuthService.gs
  await record(14, 'HMAC Server-to-Server valid & terverifikasi bit-for-bit dengan HmacAuthService.gs', async () => {
    const signed = signGasRequest({
      method: 'POST',
      action: 'sendOtpEmail',
      payload: { zKey: 1, aKey: 'halo-berau', nested: { b: true, a: 2 } },
      secret: process.env.GAS_HMAC_SECRET!,
    });
    const nodeVerif = verifyGasRequest({
      method: 'POST',
      action: 'sendOtpEmail',
      payload: { nested: { a: 2, b: true }, aKey: 'halo-berau', zKey: 1 },
      timestamp: signed.timestamp,
      nonce: signed.nonce,
      signature: signed.signature,
      secret: process.env.GAS_HMAC_SECRET!,
    });
    assert.equal(nodeVerif.valid, true);

    // Execute real GAS HmacAuthService.gs inside Node VM sandbox using Utilities & PropertiesService mocks
    const gasSource = fs.readFileSync(path.join(process.cwd(), 'google-apps-script', 'HmacAuthService.gs'), 'utf8');
    const gasCache = new Map<string, string>();
    const sandbox: any = {
      PropertiesService: {
        getScriptProperties: () => ({
          getProperty: (k: string) => (k === 'HMAC_SHARED_SECRET' ? process.env.GAS_HMAC_SECRET : ''),
        }),
      },
      CacheService: {
        getScriptCache: () => ({
          get: (k: string) => gasCache.get(k) || null,
          put: (k: string, v: string) => gasCache.set(k, v),
        }),
      },
      LockService: {
        getScriptLock: () => ({ waitLock: () => {}, releaseLock: () => {} }),
      },
      SpreadsheetApp: { getActiveSpreadsheet: () => null },
      Logger: { log: () => {} },
      Utilities: {
        Charset: { UTF_8: 'UTF_8' },
        DigestAlgorithm: { SHA_256: 'SHA_256' },
        computeDigest: (_algo: string, txt: string) => {
          const buf = crypto.createHash('sha256').update(txt, 'utf8').digest();
          return Array.from(buf).map((b) => (b > 127 ? b - 256 : b));
        },
        computeHmacSha256Signature: (msg: string, secret: string) => {
          const buf = crypto.createHmac('sha256', secret).update(msg, 'utf8').digest();
          return Array.from(buf).map((b) => (b > 127 ? b - 256 : b));
        },
      },
      Date,
      Math,
      JSON,
      String,
      Number,
      Array,
      Object,
      Error,
      isFinite,
    };
    vm.createContext(sandbox);
    vm.runInContext(gasSource, sandbox);

    const signed2 = signGasRequest({
      method: 'POST',
      action: 'upsertOtpVerification',
      payload: { email: 'officialbanuarasa@gmail.com', otp_id: 'OTP-1' },
      secret: process.env.GAS_HMAC_SECRET!,
    });
    const gasResult = sandbox.verifyHmacGasRequest_({
      action: 'upsertOtpVerification',
      data: { otp_id: 'OTP-1', email: 'officialbanuarasa@gmail.com' },
      auth: {
        timestamp: signed2.timestamp,
        nonce: signed2.nonce,
        signature: signed2.signature,
      },
    });
    assert.equal(gasResult, true);

    // [15] & [16] inside GAS VM too!
    assert.throws(
      () =>
        sandbox.verifyHmacGasRequest_({
          action: 'upsertOtpVerification',
          data: { otp_id: 'OTP-1', email: 'officialbanuarasa@gmail.com' },
          auth: {
            timestamp: signed2.timestamp,
            nonce: signed2.nonce,
            signature: signed2.signature, // Replay nonce!
          },
        }),
      /replay attack/i
    );
  });

  // [15] Request HMAC signature tidak valid ditolak
  await record(15, 'Request HMAC dengan signature tidak valid ditolak', () => {
    const signed = signGasRequest({
      method: 'POST',
      action: 'getDatabaseStatus',
      payload: { check: true },
      secret: process.env.GAS_HMAC_SECRET!,
    });
    const tamperedSig = `${signed.signature.slice(0, -2)}00`;
    const verif = verifyGasRequest({
      method: 'POST',
      action: 'getDatabaseStatus',
      payload: { check: true },
      timestamp: signed.timestamp,
      nonce: signed.nonce,
      signature: tamperedSig === signed.signature ? `${signed.signature.slice(0, -2)}ff` : tamperedSig,
      secret: process.env.GAS_HMAC_SECRET!,
    });
    assert.equal(verif.valid, false);
  });

  // [16] Replay attack HMAC (nonce ulang & timestamp kedaluwarsa > 5m) ditolak
  await record(16, 'Replay attack HMAC (nonce berulang & timestamp > 5 menit) ditolak', () => {
    const signed = signGasRequest({
      method: 'POST',
      action: 'syncDatabaseStructure',
      payload: { step: 1 },
      secret: process.env.GAS_HMAC_SECRET!,
    });
    const first = verifyGasRequest({
      method: 'POST',
      action: 'syncDatabaseStructure',
      payload: { step: 1 },
      timestamp: signed.timestamp,
      nonce: signed.nonce,
      signature: signed.signature,
      secret: process.env.GAS_HMAC_SECRET!,
    });
    assert.equal(first.valid, true);

    const replay = verifyGasRequest({
      method: 'POST',
      action: 'syncDatabaseStructure',
      payload: { step: 1 },
      timestamp: signed.timestamp,
      nonce: signed.nonce,
      signature: signed.signature,
      secret: process.env.GAS_HMAC_SECRET!,
    });
    assert.equal(replay.valid, false);

    const expiredTs = String(Date.now() - 6 * 60 * 1000);
    const expiredNonce = crypto.randomBytes(16).toString('hex');
    const expiredSigned = signGasRequest({
      method: 'POST',
      action: 'syncDatabaseStructure',
      payload: { step: 1 },
      secret: process.env.GAS_HMAC_SECRET!,
      timestamp: expiredTs,
      nonce: expiredNonce,
    });
    const expiredVerif = verifyGasRequest({
      method: 'POST',
      action: 'syncDatabaseStructure',
      payload: { step: 1 },
      timestamp: expiredSigned.timestamp,
      nonce: expiredSigned.nonce,
      signature: expiredSigned.signature,
      secret: process.env.GAS_HMAC_SECRET!,
    });
    assert.equal(expiredVerif.valid, false);
  });

  // [17] Request mutasi tanpa CSRF / lintas-origin ditolak (403)
  await record(17, 'Serangan CSRF lintas-origin & tanpa X-CSRF-Token ditolak (403)', async () => {
    const mbrCreds = mintActiveCreds('USR-MBR-1');
    const missingCsrf = await invokeHandler(apiSavingsIndex, {
      method: 'POST',
      headers: { origin: 'http://localhost:3000' },
      cookies: { banuarasa_session: mbrCreds.sessionCookie, banuarasa_csrf: mbrCreds.csrfToken },
      body: { amount: 25000, saving_type: 'SIMPANAN_WAJIB' },
    });
    assert.equal(missingCsrf.statusCode, 403);

    const evilOrigin = await invokeHandler(apiSavingsIndex, {
      method: 'POST',
      headers: { origin: 'https://evil-attacker.example', 'x-csrf-token': mbrCreds.csrfToken },
      cookies: { banuarasa_session: mbrCreds.sessionCookie, banuarasa_csrf: mbrCreds.csrfToken },
      body: { amount: 25000, saving_type: 'SIMPANAN_WAJIB' },
    });
    assert.equal(evilOrigin.statusCode, 403);
  });

  // [18] Endpoint Vercel serverless & invariant 64 stand
  await record(18, 'Vercel Serverless Functions (/api/*) & Invarian 64 Stand terverifikasi', async () => {
    assert.equal(TOTAL_STANDS_COUNT, 64);
    assert.equal(ALL_64_STAND_CODES.length, 64);

    const healthRes = await invokeHandler(apiHealth, { method: 'GET', url: '/api/health' });
    assert.equal(healthRes.statusCode, 200);
    assert.equal(healthRes.body.status, 'ok');
    assert.equal(healthRes.body.runtime, 'vercel-serverless');

    const standsRes = await invokeHandler(apiPublicStands, { method: 'GET', url: '/api/public/stands' });
    assert.equal(standsRes.statusCode, 200);
    assert.equal(standsRes.body.total_stands, 64);

    const superSession = mintActiveCreds('USR-SUPER');
    const wsStatusRes = await invokeHandler(apiWorkspaceSetup, {
      method: 'GET',
      url: '/api/admin/workspace-setup/status',
      query: { action: 'status' },
      cookies: { banuarasa_session: superSession.sessionCookie },
    });
    assert.equal(wsStatusRes.statusCode, 200);
    assert.equal(wsStatusRes.body.success, true);

    const admKop = mintActiveCreds('USR-ADM-KOP');
    const savAdminRes = await invokeHandler(apiSavingsIndex, {
      method: 'GET',
      cookies: { banuarasa_session: admKop.sessionCookie },
    });
    assert.equal(savAdminRes.statusCode, 200);
  });

  console.log(`\nALL ${results.length}/18 FASE 3 TESTS PASSED!`);
}

main()
  .catch((err) => {
    console.error('TEST FAILURE:', err);
    process.exitCode = 1;
  })
  .finally(() => {
    // Restore original data files
    if (secDbBackup !== null) fs.writeFileSync(secDbPath, secDbBackup, 'utf8');
    else if (fs.existsSync(secDbPath)) fs.unlinkSync(secDbPath);
    if (sharedDbBackup !== null) fs.writeFileSync(sharedDbPath, sharedDbBackup, 'utf8');
    else if (fs.existsSync(sharedDbPath)) fs.unlinkSync(sharedDbPath);
  });
