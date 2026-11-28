import crypto from 'crypto';

// Ephemeral fallback pepper per process so dev runs never hardcode static cryptographic secrets
const EPHEMERAL_OTP_PEPPER = crypto.randomBytes(32).toString('hex');

export function getOtpPepper(): string {
  const configured = String(process.env.OTP_PEPPER || '').trim();
  return configured || EPHEMERAL_OTP_PEPPER;
}

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function hmacSha256Hex(secret: string, message: string): string {
  return crypto.createHmac('sha256', secret).update(message, 'utf8').digest('hex');
}

export function safeEqualHex(aHex: string, bHex: string): boolean {
  const cleanA = String(aHex || '').trim().toLowerCase();
  const cleanB = String(bHex || '').trim().toLowerCase();
  if (!cleanA || !cleanB || cleanA.length !== cleanB.length) return false;
  if (!/^[0-9a-f]+$/.test(cleanA) || !/^[0-9a-f]+$/.test(cleanB)) return false;
  const bufA = Buffer.from(cleanA, 'hex');
  const bufB = Buffer.from(cleanB, 'hex');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function hashOtp(email: string, otpCode: string): string {
  const normalizedEmail = String(email || '').trim().toLowerCase();
  const cleanOtp = String(otpCode || '').trim();
  return hmacSha256Hex(getOtpPepper(), `otp:v1:${normalizedEmail}:${cleanOtp}`);
}

export function hashSessionToken(rawToken: string): string {
  return sha256Hex(`sess:v1:${String(rawToken || '').trim()}`);
}

export function generateOtpCode(): string {
  const num = crypto.randomInt(100000, 1000000);
  return String(num);
}

export function generateOpaqueToken(byteLength = 32): string {
  return crypto.randomBytes(byteLength).toString('hex');
}

export function generateUniqueId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}
