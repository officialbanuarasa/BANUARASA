import React, { useState, useEffect } from 'react';
import { AuthUser, Member } from '../types';
import { authApi } from '../services/apiClient';
import { storage } from '../services/storage';
import { Mail, ShieldCheck, KeyRound, RefreshCw, ArrowLeft, CheckCircle2, AlertCircle } from 'lucide-react';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialMode?: 'MEMBER_LOGIN' | 'ADMIN_LOGIN' | 'REGISTER';
  onLoginSuccess: (user: AuthUser) => void;
  onRegisterSuccess?: (member: Member, user: AuthUser) => void;
  onOpenRegister?: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  onClose,
  initialMode = 'MEMBER_LOGIN',
  onLoginSuccess,
  onOpenRegister,
}) => {
  const [step, setStep] = useState<'EMAIL' | 'OTP'>('EMAIL');
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [infoMessage, setInfoMessage] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [otpExpirySeconds, setOtpExpirySeconds] = useState(0);

  useEffect(() => {
    if (isOpen) {
      setStep('EMAIL');
      setOtp('');
      setErrorMessage('');
      setInfoMessage('');
      setResendCooldown(0);
      setOtpExpirySeconds(0);
    }
  }, [isOpen, initialMode]);

  useEffect(() => {
    if (!isOpen || (resendCooldown <= 0 && otpExpirySeconds <= 0)) return;
    const timer = setInterval(() => {
      setResendCooldown((prev) => (prev > 0 ? prev - 1 : 0));
      setOtpExpirySeconds((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [isOpen, resendCooldown, otpExpirySeconds]);

  if (!isOpen) return null;

  const handleRequestOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setErrorMessage('');
    setInfoMessage('');

    const cleanEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setErrorMessage('Masukkan alamat email yang valid.');
      return;
    }

    setIsLoading(true);
    const res = await authApi.requestOtp(cleanEmail, 'LOGIN');
    setIsLoading(false);

    if (!res.success) {
      if (res.retryAfterSeconds) {
        setResendCooldown(res.retryAfterSeconds);
      }
      setErrorMessage(res.error || 'Gagal mengirim kode OTP. Silakan coba lagi.');
      return;
    }

    setStep('OTP');
    setResendCooldown(res.cooldownSeconds || 60);
    setOtpExpirySeconds(res.expiresInSeconds || 300);
    setInfoMessage(
      res.message ||
        'Jika email Anda terdaftar dan aktif, kode OTP 6 digit telah dikirimkan. Berlaku 5 menit.'
    );
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');

    const cleanEmail = email.trim().toLowerCase();
    const cleanOtp = otp.replace(/\D/g, '').slice(0, 6);
    if (!/^\d{6}$/.test(cleanOtp)) {
      setErrorMessage('Masukkan kode OTP 6 digit angka dengan benar.');
      return;
    }

    setIsLoading(true);
    const res = await authApi.verifyOtp(cleanEmail, cleanOtp);
    setIsLoading(false);

    if (!res.success || !res.user) {
      setErrorMessage(res.error || 'Kode OTP tidak valid atau telah kedaluwarsa.');
      return;
    }

    storage.setCurrentUser(res.user);
    storage.logAudit({
      user_id: res.user.id,
      user_role: res.user.role,
      action: 'OTP_LOGIN_SUCCESS',
      module: 'AUTH',
      reference_id: res.user.id,
      description: `Masuk terverifikasi melalui Email OTP sebagai ${res.user.role}`,
      result: 'SUCCESS',
    });
    onLoginSuccess(res.user);
  };

  const formatSeconds = (total: number) => {
    const mins = Math.floor(total / 60);
    const secs = total % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-3xl bg-white p-6 sm:p-8 shadow-2xl border border-slate-100 overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-emerald-50 text-emerald-700 flex items-center justify-center border border-emerald-200">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-black text-slate-900">
                {initialMode === 'ADMIN_LOGIN' ? 'Masuk Pengurus & Admin' : 'Masuk ke Banuarasa'}
              </h2>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Verifikasi aman menggunakan kode Email OTP 6 digit
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition cursor-pointer"
          >
            ✕
          </button>
        </div>

        {errorMessage && (
          <div className="mt-4 p-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}

        {infoMessage && (
          <div className="mt-4 p-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
            <span>{infoMessage}</span>
          </div>
        )}

        {step === 'EMAIL' ? (
          <form onSubmit={handleRequestOtp} className="mt-5 space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Alamat Email Terdaftar
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="nama@email.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full pl-10 pr-3.5 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-emerald-500 bg-slate-50/50 focus:bg-white transition"
                />
              </div>
              <p className="text-[11px] text-slate-500 mt-1.5">
                Peran akun (Super Admin, Admin Koperasi, Admin Banuarasa, Anggota, atau Tenant) diverifikasi otomatis dari sistem.
              </p>
            </div>

            <button
              type="submit"
              disabled={isLoading || resendCooldown > 0}
              className="w-full py-3 px-4 bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white text-sm font-bold rounded-xl shadow-md transition disabled:opacity-50 cursor-pointer"
            >
              {isLoading
                ? 'Mengirim Kode OTP...'
                : resendCooldown > 0
                ? `Tunggu ${resendCooldown} detik`
                : 'Kirim Kode OTP 6 Digit'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerifyOtp} className="mt-5 space-y-4">
            <div className="flex items-center justify-between text-xs bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
              <span className="text-slate-600 truncate font-medium">{email.trim().toLowerCase()}</span>
              <button
                type="button"
                onClick={() => {
                  setStep('EMAIL');
                  setOtp('');
                  setErrorMessage('');
                  setInfoMessage('');
                }}
                className="text-emerald-700 font-bold hover:underline flex items-center gap-1 shrink-0 cursor-pointer ml-2"
              >
                <ArrowLeft className="w-3 h-3" />
                Ganti Email
              </button>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-bold text-slate-700">
                  Kode Verifikasi OTP (6 Digit)
                </label>
                {otpExpirySeconds > 0 && (
                  <span className="text-[11px] font-mono font-bold text-amber-700">
                    Berlaku {formatSeconds(otpExpirySeconds)}
                  </span>
                )}
              </div>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="\d{6}"
                  maxLength={6}
                  required
                  placeholder="000000"
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  className="w-full pl-10 pr-3.5 py-2.5 text-center text-lg tracking-[0.4em] font-mono font-black border border-slate-200 rounded-xl focus:outline-emerald-500 bg-slate-50/50 focus:bg-white transition"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isLoading || otp.length !== 6}
              className="w-full py-3 px-4 bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white text-sm font-bold rounded-xl shadow-md transition disabled:opacity-50 cursor-pointer"
            >
              {isLoading ? 'Memverifikasi OTP...' : 'Verifikasi & Masuk'}
            </button>

            <div className="flex items-center justify-between pt-1">
              <span className="text-[11px] text-slate-500">Kode hanya berlaku sekali pakai</span>
              <button
                type="button"
                disabled={isLoading || resendCooldown > 0}
                onClick={() => handleRequestOtp()}
                className="text-xs font-bold text-emerald-700 hover:underline disabled:text-slate-400 disabled:no-underline flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                {resendCooldown > 0 ? `Kirim Ulang (${resendCooldown}s)` : 'Kirim Ulang OTP'}
              </button>
            </div>
          </form>
        )}

        {onOpenRegister && (
          <div className="mt-5 pt-4 border-t border-slate-100 text-center text-xs text-slate-500">
            Belum terdaftar sebagai UMKM atau Tenant Pasar?{' '}
            <button
              type="button"
              onClick={onOpenRegister}
              className="font-bold text-emerald-600 hover:underline cursor-pointer"
            >
              Daftar Akun Baru
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default AuthModal;
