import nodemailer from 'nodemailer';
import { callSignedGasGateway, getConfiguredGasUrl, getConfiguredHmacSecret } from './gasGateway';
import { securityStore } from './persistentStore';

export interface OtpEmailDeliveryResult {
  delivered: boolean;
  provider: string;
  error?: string;
}

function buildOtpHtml(otpCode: string, recipientName: string): string {
  return `
    <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 520px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 16px; overflow: hidden; background: #ffffff;">
      <div style="background: #064e3b; padding: 24px; color: #ffffff;">
        <h2 style="margin: 0; font-size: 18px; letter-spacing: 0.5px;">KOPERASI BERAU MELANGKAH BERSAMA</h2>
        <p style="margin: 4px 0 0; font-size: 12px; color: #a7f3d0;">Banuarasa Weekend Market • Verifikasi Masuk Aman</p>
      </div>
      <div style="padding: 28px 24px; color: #1e293b;">
        <p style="margin: 0 0 12px; font-size: 14px;">Halo <strong>${recipientName}</strong>,</p>
        <p style="margin: 0 0 20px; font-size: 14px; line-height: 1.6;">
          Gunakan kode verifikasi satu kali (OTP) berikut untuk masuk ke akun Anda:
        </p>
        <div style="text-align: center; background: #f8fafc; border: 2px dashed #10b981; border-radius: 12px; padding: 18px; margin: 20px 0;">
          <span style="font-size: 32px; font-weight: 800; letter-spacing: 8px; color: #065f46; font-family: monospace;">${otpCode}</span>
        </div>
        <p style="margin: 0 0 8px; font-size: 13px; color: #475569;">
          • Kode ini hanya berlaku selama <strong>5 menit</strong> dan hanya dapat dipakai <strong>1 kali</strong>.
        </p>
        <p style="margin: 0; font-size: 13px; color: #dc2626;">
          • Jangan bagikan kode ini kepada siapa pun termasuk pihak yang mengaku pengurus.
        </p>
      </div>
      <div style="background: #f1f5f9; padding: 14px 24px; font-size: 11px; color: #64748b; text-align: center;">
        Sistem Keamanan Banuarasa & Koperasi Berau Melangkah Bersama
      </div>
    </div>
  `;
}

export async function sendOtpEmail(params: {
  email: string;
  otpCode: string;
  recipientName: string;
  userId: string;
  purpose: 'LOGIN' | 'REGISTER';
  expiresAt: string;
}): Promise<OtpEmailDeliveryResult> {
  const providerPreference = String(process.env.EMAIL_PROVIDER || '').trim().toLowerCase();
  const fromAddress = String(process.env.EMAIL_FROM || 'Banuarasa Koperasi <noreply@banuarasa.id>').trim();
  const subject = 'Kode Verifikasi Masuk (OTP) - Banuarasa & Koperasi Berau';
  const html = buildOtpHtml(params.otpCode, params.recipientName);
  const text = `Kode OTP Anda untuk masuk ke Banuarasa / Koperasi Berau adalah: ${params.otpCode}. Berlaku 5 menit, sekali pakai, dan bersifat rahasia.`;

  // Record in non-public sandbox outbox only when NOT production and no external provider is configured (for test harness inspection)
  const hasResend = Boolean(process.env.RESEND_API_KEY);
  const hasSmtp = Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
  const hasSignedGas = Boolean(getConfiguredGasUrl() && getConfiguredHmacSecret());

  // 1. Resend API
  if (providerPreference === 'resend' || (!providerPreference && hasResend)) {
    const apiKey = String(process.env.RESEND_API_KEY || '').trim();
    if (apiKey) {
      try {
        const resp = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: fromAddress,
            to: [params.email],
            subject,
            html,
            text,
          }),
        });
        if (resp.ok) {
          securityStore.appendNotificationLog({
            user_id: params.userId,
            channel: 'EMAIL',
            recipient: params.email,
            subject,
            provider: 'RESEND',
            status: 'SENT',
          });
          return { delivered: true, provider: 'RESEND' };
        }
        const errText = await resp.text().catch(() => '');
        securityStore.appendNotificationLog({
          user_id: params.userId,
          channel: 'EMAIL',
          recipient: params.email,
          subject,
          provider: 'RESEND',
          status: 'FAILED',
          error_message: `HTTP ${resp.status}: ${errText.slice(0, 120)}`,
        });
      } catch (err: any) {
        securityStore.appendNotificationLog({
          user_id: params.userId,
          channel: 'EMAIL',
          recipient: params.email,
          subject,
          provider: 'RESEND',
          status: 'FAILED',
          error_message: err?.message || 'Resend error',
        });
      }
    }
  }

  // 2. Nodemailer SMTP
  if (providerPreference === 'smtp' || (!providerPreference && hasSmtp)) {
    const host = String(process.env.SMTP_HOST || '').trim();
    const port = Number(process.env.SMTP_PORT || 587);
    const secure = String(process.env.SMTP_SECURE || '').toLowerCase() === 'true' || port === 465;
    const user = String(process.env.SMTP_USER || '').trim();
    const pass = String(process.env.SMTP_PASS || '').trim();

    if (host && user && pass) {
      try {
        const transporter = nodemailer.createTransport({
          host,
          port,
          secure,
          auth: { user, pass },
        });
        await transporter.sendMail({
          from: fromAddress,
          to: params.email,
          subject,
          text,
          html,
        });
        securityStore.appendNotificationLog({
          user_id: params.userId,
          channel: 'EMAIL',
          recipient: params.email,
          subject,
          provider: 'SMTP',
          status: 'SENT',
        });
        return { delivered: true, provider: 'SMTP' };
      } catch (err: any) {
        securityStore.appendNotificationLog({
          user_id: params.userId,
          channel: 'EMAIL',
          recipient: params.email,
          subject,
          provider: 'SMTP',
          status: 'FAILED',
          error_message: err?.message || 'SMTP error',
        });
      }
    }
  }

  // 3. Google Apps Script MailApp via HMAC-signed Gateway
  if (providerPreference === 'gas' || (!providerPreference && hasSignedGas)) {
    const gasRes = await callSignedGasGateway({
      action: 'sendOtpEmail',
      payload: {
        recipient: params.email,
        subject,
        textBody: text,
        htmlBody: html,
      },
      actorRole: 'SYSTEM',
      actorId: params.userId,
    });
    if (gasRes.success) {
      securityStore.appendNotificationLog({
        user_id: params.userId,
        channel: 'EMAIL',
        recipient: params.email,
        subject,
        provider: 'GAS_MAILAPP',
        status: 'SENT',
      });
      return { delivered: true, provider: 'GAS_MAILAPP' };
    }
  }

  // 4. Local/Sandbox Outbox (never exposed over HTTP; allows automated testing and dev verification)
  if (process.env.NODE_ENV !== 'production') {
    securityStore.recordDevOtpOutbox(params.email, params.otpCode, params.purpose, params.expiresAt);
    securityStore.appendNotificationLog({
      user_id: params.userId,
      channel: 'EMAIL',
      recipient: params.email,
      subject,
      provider: 'SANDBOX_OUTBOX',
      status: 'SANDBOX_OUTBOX',
    });
    return { delivered: true, provider: 'SANDBOX_OUTBOX' };
  }

  securityStore.appendNotificationLog({
    user_id: params.userId,
    channel: 'EMAIL',
    recipient: params.email,
    subject,
    provider: 'UNCONFIGURED',
    status: 'FAILED',
    error_message: 'Email delivery provider is not configured in production.',
  });
  return {
    delivered: false,
    provider: 'UNCONFIGURED',
    error: 'Layanan pengiriman email OTP belum dikonfigurasi.',
  };
}
