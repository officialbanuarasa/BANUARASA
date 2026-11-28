import React, { useState } from 'react';
import { Member } from '../types';
import { storage } from '../services/storage';
import { apiClient } from '../services/apiClient';

interface RegisterMemberModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: (newMember: Member) => void;
  onRegisterSuccess?: (newMember: Member) => void;
  onRequireOtpLogin?: (email: string) => void;
}

export const RegisterMemberModal: React.FC<RegisterMemberModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  onRegisterSuccess,
  onRequireOtpLogin,
}) => {
  const [formData, setFormData] = useState({
    nama_lengkap: '',
    nama_usaha: '',
    kategori_usaha: 'Kuliner' as Member['kategori_usaha'],
    alamat: '',
    nomor_hp: '',
    email: '',
    registration_type: 'PASAR_ONLY' as 'PASAR_ONLY' | 'KOPERASI',
  });

  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    const cleanEmail = formData.email.trim().toLowerCase();
    if (!formData.nama_lengkap.trim() || !formData.nama_usaha.trim() || !formData.nomor_hp.trim()) {
      setErrorMsg('Nama lengkap, nama usaha, dan nomor HP/WhatsApp wajib diisi.');
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setErrorMsg('Masukkan alamat email aktif yang valid untuk verifikasi OTP.');
      return;
    }

    setIsLoading(true);

    try {
      const res = await apiClient.post('/api/members', {
        nama_lengkap: formData.nama_lengkap.trim(),
        nama_usaha: formData.nama_usaha.trim(),
        kategori_usaha: formData.kategori_usaha,
        alamat: formData.alamat.trim() || 'Berau, Kalimantan Timur',
        alamat_usaha: formData.alamat.trim() || 'Berau, Kalimantan Timur',
        nomor_hp: formData.nomor_hp.trim(),
        whatsapp: formData.nomor_hp.trim(),
        email: cleanEmail,
        registration_type: formData.registration_type,
      });

      if (!res.success) {
        setIsLoading(false);
        setErrorMsg(res.error || 'Gagal menyimpan data pendaftaran.');
        return;
      }

      await storage.syncWithServer(true);
      const syncedMember =
        storage.getMembers().find((m) => String(m.email || '').toLowerCase() === cleanEmail) ||
        ({
          member_id: res.data?.user?.member_id || `MBR-${Date.now()}`,
          nomor_anggota: res.data?.user?.nomor_anggota || 'PENDING',
          nik: '',
          nama_lengkap: formData.nama_lengkap.trim(),
          tempat_lahir: 'Tanjung Redeb',
          tanggal_lahir: '1995-01-01',
          jenis_kelamin: 'L',
          nama_usaha: formData.nama_usaha.trim(),
          deskripsi_usaha: `Usaha ${formData.kategori_usaha}`,
          kategori_usaha: formData.kategori_usaha,
          alamat: formData.alamat.trim() || 'Berau, Kalimantan Timur',
          alamat_usaha: formData.alamat.trim() || 'Berau, Kalimantan Timur',
          nomor_hp: formData.nomor_hp.trim(),
          whatsapp: formData.nomor_hp.trim(),
          email: cleanEmail,
          foto_profil_url: '',
          status_keanggotaan: 'PENDING',
          tipe_keanggotaan: formData.registration_type,
          status_koperasi: 'BELUM_AKTIF',
          is_cooperative_member: false,
          tanggal_bergabung: new Date().toISOString().split('T')[0],
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        } as Member);

      setIsLoading(false);
      setSuccessMsg(
        res.message ||
          'Pendaftaran berhasil dicatat. Silakan masuk dengan kode Email OTP 6 digit ke email Anda.'
      );

      if (onRegisterSuccess) onRegisterSuccess(syncedMember);
      if (onSuccess) onSuccess(syncedMember);

      setTimeout(() => {
        onClose();
        if (onRequireOtpLogin) {
          onRequireOtpLogin(cleanEmail);
        }
      }, 900);
    } catch (err: any) {
      setIsLoading(false);
      setErrorMsg(err?.message || 'Gagal menyimpan data pendaftaran.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs overflow-y-auto">
      <div className="w-full max-w-md bg-white rounded-3xl p-6 sm:p-8 shadow-2xl overflow-hidden my-6 border border-slate-100">
        {/* Header Modal */}
        <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-4">
          <div>
            <h2 className="text-xl font-black text-slate-900">Pendaftaran Pelaku UMKM / Tenant</h2>
            <p className="text-xs text-slate-500 mt-0.5">Gabung ekosistem Banuarasa Weekend Market</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg transition cursor-pointer"
          >
            ✕
          </button>
        </div>

        {errorMsg && (
          <div className="mb-4 p-3 bg-red-50 border border-red-200 text-red-600 text-xs font-semibold rounded-xl leading-relaxed">
            {errorMsg}
          </div>
        )}

        {successMsg && (
          <div className="mb-4 p-3 bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold rounded-xl leading-relaxed">
            {successMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <div>
            <label className="block font-bold text-slate-700 mb-1">Nama Lengkap Pemilik Usaha</label>
            <input
              type="text"
              required
              placeholder="Contoh: Budi Santoso"
              value={formData.nama_lengkap}
              onChange={(e) => setFormData({ ...formData, nama_lengkap: e.target.value })}
              className="w-full px-3.5 py-2 border border-slate-200 rounded-xl focus:outline-emerald-500 font-semibold"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">Nama Usaha / Brand UMKM</label>
            <input
              type="text"
              required
              placeholder="Contoh: Dapur Pesisir Berau"
              value={formData.nama_usaha}
              onChange={(e) => setFormData({ ...formData, nama_usaha: e.target.value })}
              className="w-full px-3.5 py-2 border border-slate-200 rounded-xl focus:outline-emerald-500 font-semibold"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Kategori Produk</label>
              <select
                value={formData.kategori_usaha}
                onChange={(e) =>
                  setFormData({ ...formData, kategori_usaha: e.target.value as Member['kategori_usaha'] })
                }
                className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white focus:outline-emerald-500 font-semibold"
              >
                <option value="Kuliner">KULINER</option>
                <option value="Kriya">KERAJINAN / KRIYA</option>
                <option value="Fashion">FASHION</option>
                <option value="Pertanian">PERTANIAN</option>
                <option value="Jasa">JASA</option>
                <option value="Lainnya">UMUM / LAINNYA</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">No. WhatsApp / HP</label>
              <input
                type="tel"
                required
                placeholder="0812xxxxxxxx"
                value={formData.nomor_hp}
                onChange={(e) => setFormData({ ...formData, nomor_hp: e.target.value })}
                className="w-full px-3.5 py-2 border border-slate-200 rounded-xl focus:outline-emerald-500 font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">Email Aktif (Untuk Login OTP)</label>
            <input
              type="email"
              required
              placeholder="email@domain.com"
              value={formData.email}
              onChange={(e) => setFormData({ ...formData, email: e.target.value })}
              className="w-full px-3.5 py-2 border border-slate-200 rounded-xl focus:outline-emerald-500 font-semibold"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-600 mb-1">Jalur Pendaftaran</label>
            <select
              value={formData.registration_type}
              onChange={(e) =>
                setFormData({ ...formData, registration_type: e.target.value as 'PASAR_ONLY' | 'KOPERASI' })
              }
              className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white focus:outline-emerald-500 font-semibold"
            >
              <option value="PASAR_ONLY">Peserta / Tenant Banuarasa Weekend Market</option>
              <option value="KOPERASI">Ajukan Calon Anggota Koperasi + Tenant Pasar</option>
            </select>
          </div>

          <div>
            <label className="block font-semibold text-slate-600 mb-1">Alamat di Berau</label>
            <input
              type="text"
              placeholder="Kecamatan / Kelurahan"
              value={formData.alamat}
              onChange={(e) => setFormData({ ...formData, alamat: e.target.value })}
              className="w-full px-3.5 py-2 border border-slate-200 rounded-xl focus:outline-emerald-500"
            />
          </div>

          <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-[11px] text-emerald-900 leading-relaxed">
            Akun diamankan menggunakan <strong>Email OTP 6 digit</strong> tanpa kata sandi statis. Pengajuan keanggotaan koperasi akan diverifikasi oleh Pengurus Koperasi terlebih dahulu.
          </div>

          <div className="pt-2">
            <button
              type="submit"
              disabled={isLoading}
              className="w-full py-3 bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white text-xs font-black rounded-xl shadow-md transition disabled:opacity-50 cursor-pointer"
            >
              {isLoading ? 'Mendaftarkan...' : 'Daftar & Verifikasi Email OTP'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default RegisterMemberModal;
