import { signGasRequest } from './hmac';
import { loadSharedAppState, securityStore } from './persistentStore';

export interface GasGatewayResult<T = any> {
  success: boolean;
  data?: T;
  error?: string;
  signedWithHmac: boolean;
  recoveryInstructions?: string[];
}

export function getConfiguredGasUrl(): string {
  const fromEnv = String(process.env.GAS_WEB_APP_URL || '').trim();
  if (fromEnv && !fromEnv.includes('placeholder')) return fromEnv;
  const state = loadSharedAppState();
  const fromState = String(state?.gasUrl || process.env.VITE_GAS_API_URL || '').trim();
  if (!fromState || fromState.includes('placeholder')) return '';
  return fromState;
}

export function getConfiguredHmacSecret(): string {
  return String(process.env.GAS_HMAC_SECRET || '').trim();
}

export async function callSignedGasGateway<T = any>(params: {
  action: string;
  payload: Record<string, any>;
  actorRole?: string;
  actorId?: string;
  gasUrlOverride?: string;
}): Promise<GasGatewayResult<T>> {
  const gasUrl = String(params.gasUrlOverride || getConfiguredGasUrl()).trim();
  if (!gasUrl) {
    return {
      success: false,
      signedWithHmac: false,
      error: 'GAS_WEB_APP_URL belum dikonfigurasi di environment server.',
      recoveryInstructions: ['Konfigurasikan GAS_WEB_APP_URL dan GAS_HMAC_SECRET di environment server.'],
    };
  }

  const secret = getConfiguredHmacSecret();
  if (!secret) {
    return {
      success: false,
      signedWithHmac: false,
      error: 'GAS_HMAC_SECRET belum dikonfigurasi. Komunikasi server-to-server wajib ditandatangani HMAC-SHA256.',
      recoveryInstructions: ['Setel GAS_HMAC_SECRET di Vercel/server env dan HMAC_SHARED_SECRET di Google Apps Script Properties.'],
    };
  }

  const signed = signGasRequest({
    method: 'POST',
    action: params.action,
    payload: params.payload,
    secret,
  });

  // Record nonce locally as well to ensure gateway replay uniqueness
  securityStore.markHmacNonceUsed(signed.nonce);

  const envelope = {
    action: params.action,
    actorRole: params.actorRole || 'SYSTEM',
    actorId: params.actorId || 'GATEWAY',
    setupSecret: process.env.GAS_SETUP_ADMIN_SECRET || '',
    data: params.payload,
    auth: {
      timestamp: signed.timestamp,
      nonce: signed.nonce,
      payloadHash: signed.payloadHash,
      signature: signed.signature,
    },
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30000);

  try {
    const response = await fetch(gasUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
        'X-HMAC-Signature': signed.signature,
        'X-Timestamp': signed.timestamp,
        'X-Nonce': signed.nonce,
        'X-Payload-Hash': signed.payloadHash,
      },
      body: JSON.stringify(envelope),
      signal: controller.signal,
    });

    const text = await response.text();
    let parsed: any = null;
    try {
      parsed = JSON.parse(text);
    } catch {
      return {
        success: false,
        signedWithHmac: true,
        error: 'Respons Google Apps Script bukan JSON valid (pastikan Web App sudah di-deploy ulang dengan versi terbaru & akses Anyone).',
        recoveryInstructions: [
          'Pastikan seluruh modul .gs termasuk HmacAuthService.gs dan Code.gs terbaru sudah disimpan di Apps Script Editor.',
          'Setel Script Property HMAC_SHARED_SECRET agar sama dengan GAS_HMAC_SECRET di server.',
        ],
      };
    }

    if (!parsed || parsed.success === false) {
      return {
        success: false,
        signedWithHmac: true,
        error: parsed?.error || 'Google Apps Script menolak permintaan.',
        recoveryInstructions: ['Periksa Script Property HMAC_SHARED_SECRET dan log Apps Script Editor.'],
      };
    }

    return {
      success: true,
      signedWithHmac: true,
      data: (parsed.result || parsed.data || parsed) as T,
    };
  } catch (err: any) {
    return {
      success: false,
      signedWithHmac: true,
      error: `Koneksi gateway ke Google Apps Script gagal: ${err?.message || 'Network timeout'}`,
    };
  } finally {
    clearTimeout(timer);
  }
}
