import { generateOpaqueToken, hmacSha256Hex, safeEqualHex, sha256Hex } from './crypto';
import { securityStore } from './persistentStore';

export const HMAC_DEFAULT_SKEW_MS = 5 * 60 * 1000; // 5 minutes replay protection window

export function canonicalizeValue(value: any): any {
  if (value === null || value === undefined) return null;
  if (Array.isArray(value)) {
    return value.map((item) => canonicalizeValue(item));
  }
  if (typeof value === 'object') {
    const sorted: Record<string, any> = {};
    const keys = Object.keys(value).sort();
    for (const k of keys) {
      if (value[k] !== undefined) {
        sorted[k] = canonicalizeValue(value[k]);
      }
    }
    return sorted;
  }
  return value;
}

export function canonicalJson(value: any): string {
  return JSON.stringify(canonicalizeValue(value ?? {}));
}

export function buildCanonicalSigningString(params: {
  method: string;
  action: string;
  timestamp: string | number;
  nonce: string;
  payload: any;
}): string {
  const payloadHash = sha256Hex(canonicalJson(params.payload || {}));
  return [
    String(params.method || 'POST').trim().toUpperCase(),
    String(params.action || '').trim(),
    String(params.timestamp || '').trim(),
    String(params.nonce || '').trim(),
    payloadHash,
  ].join('\n');
}

export interface SignedGasEnvelope {
  timestamp: string;
  nonce: string;
  payloadHash: string;
  signature: string;
  canonicalString: string;
}

export function signGasRequest(params: {
  action: string;
  payload: any;
  secret: string;
  method?: string;
  timestamp?: string | number;
  nonce?: string;
}): SignedGasEnvelope {
  const method = String(params.method || 'POST').trim().toUpperCase();
  const timestamp = String(params.timestamp ?? Date.now());
  const nonce = params.nonce || generateOpaqueToken(16);
  const payloadHash = sha256Hex(canonicalJson(params.payload || {}));
  const canonicalString = [method, String(params.action || '').trim(), timestamp, nonce, payloadHash].join('\n');
  const signature = hmacSha256Hex(params.secret, canonicalString);

  return {
    timestamp,
    nonce,
    payloadHash,
    signature,
    canonicalString,
  };
}

export interface HmacVerificationResult {
  valid: boolean;
  reason?: string;
}

export function verifyGasRequest(params: {
  method?: string;
  action: string;
  payload: any;
  timestamp: string | number;
  nonce: string;
  signature: string;
  secret: string;
  nowMs?: number;
  maxSkewMs?: number;
  isNonceUsed?: (nonce: string) => boolean;
  markNonceUsed?: (nonce: string, ttlMs: number) => void;
}): HmacVerificationResult {
  const secret = String(params.secret || '').trim();
  if (!secret) {
    return { valid: false, reason: 'HMAC secret belum dikonfigurasi di server.' };
  }

  const tsNum = Number(params.timestamp);
  if (!Number.isFinite(tsNum) || tsNum <= 0) {
    return { valid: false, reason: 'Timestamp HMAC tidak valid.' };
  }

  const nowMs = params.nowMs ?? Date.now();
  const maxSkewMs = params.maxSkewMs ?? HMAC_DEFAULT_SKEW_MS;
  if (Math.abs(nowMs - tsNum) > maxSkewMs) {
    return { valid: false, reason: 'Timestamp permintaan telah kedaluwarsa (melebihi jendela 5 menit).' };
  }

  const nonce = String(params.nonce || '').trim();
  if (nonce.length < 16) {
    return { valid: false, reason: 'Nonce unik tidak valid.' };
  }

  const isNonceUsedFn = params.isNonceUsed ?? ((n: string) => securityStore.isHmacNonceUsed(n));
  if (isNonceUsedFn(nonce)) {
    return { valid: false, reason: 'Nonce sudah pernah digunakan (replay attack ditolak).' };
  }

  const expectedString = buildCanonicalSigningString({
    method: params.method || 'POST',
    action: params.action,
    timestamp: String(params.timestamp),
    nonce,
    payload: params.payload,
  });

  const expectedSig = hmacSha256Hex(secret, expectedString);
  if (!safeEqualHex(expectedSig, params.signature)) {
    return { valid: false, reason: 'Signature HMAC-SHA256 tidak valid.' };
  }

  const markNonceUsedFn = params.markNonceUsed ?? ((n: string, ttl: number) => securityStore.markHmacNonceUsed(n, ttl));
  markNonceUsedFn(nonce, maxSkewMs);

  return { valid: true };
}
