import React from 'react';
import { X, ShieldCheck, Mail, Lock } from 'lucide-react';
import { AuthUser, Member } from '../types';

interface ChangePasswordModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: AuthUser | null;
  targetMember?: Member | null;
  isSuperAdminReset?: boolean;
  onSuccess?: (message: string) => void;
}

export const ChangePasswordModal: React.FC<ChangePasswordModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  targetMember,
}) => {
  if (!isOpen) return null;

  const targetEmail = targetMember?.email || currentUser?.email || currentUser?.username || '-';
  const targetName = targetMember?.nama_lengkap || currentUser?.name || 'Pengguna Terdaftar';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm">
      <div className="bg-white w-full max-w-md rounded-3xl shadow-2xl border border-slate-200 overflow-hidden">
        <div className="p-5 sm:p-6 bg-slate-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center text-emerald-400">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-black text-white">Autentikasi Email OTP Aktif</h3>
              <p className="text-[11px] text-slate-300">Keamanan Tanpa Kata Sandi Statis</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-4 text-xs text-slate-600 leading-relaxed">
          <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 flex items-start gap-2.5">
            <Mail className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-slate-900">{targetName}</p>
              <p className="text-[11px] text-emerald-800 mt-0.5">Email Terdaftar: {targetEmail}</p>
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 flex items-start gap-2.5">
            <Lock className="w-4 h-4 text-slate-700 shrink-0 mt-0.5" />
            <p>
              Sistem Banuarasa & Koperasi Berau kini menggunakan verifikasi <strong>Email OTP 6 digit satu kali pakai</strong> dengan sesi terenkripsi <strong>HttpOnly Cookie</strong>. Tidak ada lagi PIN bawaan atau kata sandi statis yang perlu diingat atau direset.
            </p>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 bg-slate-900 hover:bg-black text-white font-bold text-xs rounded-xl cursor-pointer"
            >
              Mengerti
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
