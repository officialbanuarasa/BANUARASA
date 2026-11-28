import React, { useState, useEffect } from 'react';
import { storage } from '../services/storage';
import {
  TOTAL_STANDS_COUNT,
  isStandOccupiedStatus,
  isValidStandCode,
  normalizeStandCode,
} from '../services/standEngine';
import { BANUARASA_ASSETS, BARA_ASSETS } from '../assets/baraAssets';
import { AuthUser, Member, EventItem } from '../types';
import {
  Store,
  Calendar,
  MapPin,
  Clock,
  ChevronRight,
  ArrowRight,
  Cloud,
  FileSpreadsheet,
  Smile,
  CreditCard,
  LayoutDashboard,
  UserPlus,
  Megaphone,
} from 'lucide-react';
import { EDITORIAL_TOPICS, EditorialTopic } from '../data/editorialTopics';
import { EditorialDetailModal } from './EditorialDetailModal';
import { HeroProductAdCarousel } from './HeroProductAdCarousel';
import { AdminCarouselsManagerModal } from './AdminCarouselsManagerModal';
import { ScrollReveal } from './ScrollReveal';

interface LandingPageProps {
  onOpenAuthModal: (mode: 'MEMBER_LOGIN' | 'ADMIN_LOGIN' | 'REGISTER') => void;
  onOpenGoogleModal: () => void;
  onOpenSplashIntro?: () => void;
  onSelectProduct?: (product: any) => void;
  onRefresh?: () => void;
  isRefreshing?: boolean;
  currentUser?: AuthUser | null;
  currentMember?: Member | null;
  onOpenStandMap?: (event: EventItem) => void;
  onNavigateTab?: (tab: string) => void;
  onOpenBarcodeModal?: (member?: Member | null) => void;
  onOpenNoticeBoard?: () => void;
  onOpenMemberCard?: () => void;
  onOpenQRScanner?: () => void;
}

export const LandingPage: React.FC<LandingPageProps> = ({
  onOpenAuthModal,
  onOpenGoogleModal,
  onOpenSplashIntro,
  onSelectProduct,
  onRefresh,
  isRefreshing,
  currentUser,
  currentMember,
  onOpenStandMap,
  onNavigateTab,
  onOpenBarcodeModal,
  onOpenNoticeBoard,
  onOpenMemberCard,
  onOpenQRScanner,
}) => {
  const [activeEditorial, setActiveEditorial] = useState<EditorialTopic | null>(null);
  const [version, setVersion] = useState(0);
  const [isCarouselsModalOpen, setIsCarouselsModalOpen] = useState(false);
  const [carouselsInitialTab, setCarouselsInitialTab] = useState<'PRODUCT_ADS' | 'PARTNER_LOGOS'>('PRODUCT_ADS');

  const openEditorial = (topicId: string) => {
    const topic = EDITORIAL_TOPICS[topicId];
    if (topic) {
      setActiveEditorial(topic);
    }
  };

  const handleEditorialAction = (actionType?: string) => {
    switch (actionType) {
      case 'SCROLL_STAND':
        scrollToStandDisplay();
        break;
      case 'AUTH_LOGIN':
        onOpenAuthModal('MEMBER_LOGIN');
        break;
      case 'AUTH_REGISTER':
        onOpenAuthModal('REGISTER');
        break;
      case 'OPEN_GOOGLE':
        onOpenGoogleModal();
        break;
      case 'SPLASH_BARA':
        if (onOpenSplashIntro) onOpenSplashIntro();
        break;
      default:
        break;
    }
  };

  useEffect(() => {
    const unsub = storage.subscribe(() => {
      setVersion((v) => v + 1);
    });
    return unsub;
  }, []);

  const members = storage.getMembers();
  const events = storage.getEvents();
  const products = storage.getProducts();
  const announcements = storage.getAnnouncements();
  const registrations = storage.getRegistrations();
  const branding = storage.getBrandingConfig();

  const currentEvent: EventItem = events[0] || {
    event_id: 'BWM-2026-001',
    event_number: 24,
    event_name: 'Banuarasa Weekend Market Edisi #24',
    event_date: '2026-09-05',
    start_time: '06:00',
    end_time: '12:00',
    location: 'Jl. Dr. Murjani I, Tanjung Redeb Kabupaten Berau',
    description:
      'Pengalaman wisata gastronomi autentik yang menggabungkan cita rasa tradisional khas Berau, narasi budaya, interaksi langsung dengan pelaku UMKM, serta sistem reservasi 64 stand berbasis digital dan layanan kelembagaan.',
    banner_url: 'https://images.unsplash.com/photo-1555396273-367ea4eb4db5?w=1200&q=80',
    registration_open: '2026-09-01T00:00:00.000Z',
    registration_close: '2026-09-05T06:00:00.000Z',
    event_status: 'OPEN_REGISTRATION',
    created_at: '2026-08-01T00:00:00.000Z',
    updated_at: '2026-08-01T00:00:00.000Z',
  };

  const standConfig = storage.getStandConfig();
  const minStandPrice = Math.min(
    standConfig.kategori_1_price,
    standConfig.kategori_2_price,
    standConfig.kategori_3_price
  );

  const totalBooked = new Set(
    registrations
      .filter(
        (r) =>
          r.event_id === currentEvent.event_id &&
          isValidStandCode(r.stand_code) &&
          isStandOccupiedStatus(r.registration_status)
      )
      .map((r) => normalizeStandCode(r.stand_code))
  ).size;

  const totalAvailable = Math.max(0, TOTAL_STANDS_COUNT - totalBooked);

  const handleBookingClick = (_preferredStand?: string) => {
    if (
      currentUser &&
      (currentUser.role === 'MEMBER' ||
        currentUser.role === 'TENANT' ||
        currentUser.role === 'SUPER_ADMIN' ||
        currentUser.role === 'ADMIN_BANUARASA' ||
        currentMember)
    ) {
      if (onOpenStandMap) {
        onOpenStandMap(currentEvent);
      } else if (onNavigateTab) {
        onNavigateTab(
          currentUser.role === 'SUPER_ADMIN' || currentUser.role === 'ADMIN_BANUARASA'
            ? 'admin-dashboard'
            : 'member-dashboard'
        );
      }
    } else {
      onOpenAuthModal('MEMBER_LOGIN');
    }
  };

  const scrollToStandDisplay = () => {
    const el = document.getElementById('fitur-display-pendaftaran-stand');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    } else {
      handleBookingClick();
    }
  };

  return (
    <div className="space-y-12 pb-20">
      {/* 0. HERO CAROUSEL FOR MEMBER PRODUCT ADS */}
      <ScrollReveal animation="fade">
        <HeroProductAdCarousel
          onSelectStand={(_code) => {
            if (onOpenStandMap) {
              onOpenStandMap(currentEvent);
            } else {
              scrollToStandDisplay();
            }
          }}
          isSuperAdmin={currentUser?.role === 'SUPER_ADMIN'}
          onOpenAdminManage={() => {
            setCarouselsInitialTab('PRODUCT_ADS');
            setIsCarouselsModalOpen(true);
          }}
        />
      </ScrollReveal>

      {/* A & B. HERO SECTION WITH SCROLL REVEAL */}
      <ScrollReveal animation="fade-in-up">
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Main Hero Card (8 Cols) */}
          <div className="lg:col-span-8 bg-[#123D2B] text-[#F7F8F4] rounded-3xl p-8 sm:p-12 flex flex-col justify-between relative overflow-hidden shadow-2xl border border-[#123D2B] card-hover-effect">
            <div className="absolute top-0 right-0 w-96 h-96 bg-[#E5AD27]/15 rounded-full blur-3xl pointer-events-none" />
            <div className="absolute bottom-0 left-0 w-72 h-72 bg-[#DCE6DC]/10 rounded-full blur-2xl pointer-events-none" />

            <div className="space-y-6 relative z-10">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-slate-950/40 border border-[#E5AD27]/40">
                  <div className="w-5 h-5 rounded-full overflow-hidden bg-slate-900 shrink-0 border border-[#E5AD27]">
                    <img
                      src={branding.logoUrl || BANUARASA_ASSETS.logo}
                      alt={branding.logoAlt || 'Logo Resmi'}
                      className="w-full h-full object-contain"
                      onError={(e) => {
                        (e.target as HTMLImageElement).src = BANUARASA_ASSETS.logo;
                      }}
                    />
                  </div>
                  <span className="text-xs font-black text-[#E5AD27]">Wisata Gastronomi Kabupaten Berau</span>
                </div>

                {onOpenSplashIntro && (
                  <button
                    type="button"
                    onClick={onOpenSplashIntro}
                    className="flex items-center gap-1.5 px-3.5 py-1.5 bg-[#E5AD27] hover:bg-[#E5AD27]/90 text-slate-950 text-xs font-black rounded-xl shadow-xs transition-colors cursor-pointer"
                  >
                    <Smile className="w-3.5 h-3.5" />
                    <span>Sambutan Maskot Bara</span>
                  </button>
                )}
              </div>

              <div className="space-y-3">
                <h1 className="text-3xl sm:text-5xl lg:text-6xl font-black tracking-tight leading-none text-[#F7F8F4]">
                  {branding.heroBannerTitle || 'BANUARASA'} <br />
                  <span className="text-transparent bg-clip-text bg-gradient-to-r from-[#E5AD27] via-amber-200 to-[#DCE6DC]">
                    {branding.heroBannerSubtitle || 'WEEKEND MARKET'}
                  </span>
                </h1>
                <p className="text-sm sm:text-base font-bold text-[#E5AD27] tracking-wide">
                  "{branding.tagline || 'Rasa Lokal, Cerita Global'}"
                </p>
              </div>

              <p className="text-sm sm:text-base text-[#DCE6DC]/90 max-w-2xl leading-relaxed">
                {branding.subTagline ||
                  'Platform resmi kelembagaan Koperasi Berau Melangkah Bersama yang mengkoordinasikan 64 stand kuliner autentik, simpanan anggota, dan ekosistem digital yang profesional.'}
              </p>
            </div>

            <div className="pt-8 flex flex-wrap items-center gap-4 relative z-10 border-t border-white/10 mt-8">
              <button
                type="button"
                onClick={() => onOpenAuthModal('REGISTER')}
                className="px-6 py-3.5 bg-[#E5AD27] hover:bg-amber-400 text-slate-950 font-black text-xs sm:text-sm rounded-2xl shadow-lg shadow-[#E5AD27]/20 flex items-center gap-2 transition-all transform hover:-translate-y-0.5 cursor-pointer"
              >
                <UserPlus className="w-4 h-4" />
                <span>Gabung Koperasi</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (onOpenStandMap) onOpenStandMap(currentEvent);
                  else scrollToStandDisplay();
                }}
                className="px-6 py-3.5 bg-white/10 hover:bg-white/20 text-[#F7F8F4] font-bold text-xs sm:text-sm rounded-2xl border border-white/20 flex items-center gap-2 transition-all cursor-pointer"
              >
                <Store className="w-4 h-4 text-[#E5AD27]" />
                <span>Jelajahi Banuarasa (64 Stand)</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Hero Sidebar Card (4 Cols) */}
          <div className="lg:col-span-4 flex flex-col gap-6 justify-between">
            <div className="bg-[#F7F8F4] rounded-3xl p-6 border border-slate-200/80 shadow-sm flex flex-col justify-between flex-1 card-hover-effect">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="px-3 py-1 bg-amber-100 text-amber-900 rounded-full text-[10px] font-black uppercase tracking-wider">
                    Event Terdekat
                  </span>
                  <span className="text-xs font-mono font-bold text-slate-500">{currentEvent.event_date}</span>
                </div>
                <h3 className="text-lg font-black text-slate-900">{currentEvent.event_name}</h3>
                <p className="text-xs text-slate-600 leading-relaxed">{currentEvent.location}</p>
              </div>

              <div className="pt-4 mt-4 border-t border-slate-200 flex items-center justify-between">
                <div>
                  <p className="text-[10px] text-slate-400 font-bold uppercase">Ketersediaan</p>
                  <p className="text-xs font-black text-emerald-700">{totalAvailable} Stand Kosong / 64</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (onOpenStandMap) onOpenStandMap(currentEvent);
                  }}
                  className="px-4 py-2 bg-[#123D2B] hover:bg-[#123D2B]/90 text-white text-xs font-bold rounded-xl transition cursor-pointer"
                >
                  Denah Stand →
                </button>
              </div>
            </div>

            <div className="bg-[#DCE6DC]/60 rounded-3xl p-6 border border-emerald-900/10 shadow-sm flex flex-col justify-between card-hover-effect">
              <div className="flex items-center gap-2.5 mb-2">
                <Store className="w-5 h-5 text-[#123D2B]" />
                <h4 className="text-sm font-black text-[#123D2B]">Layanan Anggota & Simpanan</h4>
              </div>
              <p className="text-xs text-slate-700 leading-relaxed mb-4">
                Pendaftaran anggota, pencatatan simpanan, dan publikasi kegiatan koperasi secara transparan dan terpercaya.
              </p>
              <button
                type="button"
                onClick={() => onOpenAuthModal('MEMBER_LOGIN')}
                className="w-full py-2.5 bg-[#123D2B] hover:bg-[#123D2B]/90 text-white text-xs font-bold rounded-xl transition cursor-pointer flex items-center justify-center gap-2"
              >
                <CreditCard className="w-3.5 h-3.5 text-[#E5AD27]" />
                <span>Portal Anggota</span>
              </button>
            </div>
          </div>
        </section>
      </ScrollReveal>

      {/* C. PROFIL KOPERASI WITH STAGGER ANIMATION */}
      <ScrollReveal animation="fade-in-up" delayMs={100}>
        <section className="bg-white rounded-3xl p-8 sm:p-10 border border-slate-200 shadow-sm space-y-8">
          <div className="max-w-2xl space-y-2">
            <span className="text-xs font-extrabold text-[#123D2B] uppercase tracking-widest">
              Kelembagaan Resmi
            </span>
            <h2 className="text-2xl sm:text-3xl font-black text-slate-900">
              Profil & Visi Koperasi Berau Melangkah Bersama
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Wadah kolaborasi strategis para pelaku UMKM, kuliner, dan kriya Kabupaten Berau untuk mewujudkan kemandirian ekonomi daerah melalui pariwisata gastronomi.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="p-6 rounded-2xl bg-[#F7F8F4] border border-slate-200 space-y-3 card-hover-effect">
              <div className="w-10 h-10 rounded-xl bg-[#123D2B] text-[#E5AD27] flex items-center justify-center font-black">
                01
              </div>
              <h4 className="font-extrabold text-sm text-slate-900">Visi Utama</h4>
              <p className="text-xs text-slate-600 leading-relaxed">
                Menjadi koperasi digital terdepan yang menyejahterakan UMKM Berau melalui standar wisata gastronomi berdaya saing global.
              </p>
              <button
                type="button"
                onClick={() => openEditorial('koperasi-berau')}
                className="text-xs font-bold text-[#123D2B] hover:underline flex items-center gap-1 pt-2 cursor-pointer"
              >
                <span>Selengkapnya</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="p-6 rounded-2xl bg-[#F7F8F4] border border-slate-200 space-y-3 card-hover-effect">
              <div className="w-10 h-10 rounded-xl bg-[#123D2B] text-[#E5AD27] flex items-center justify-center font-black">
                02
              </div>
              <h4 className="font-extrabold text-sm text-slate-900">Misi Koperasi</h4>
              <p className="text-xs text-slate-600 leading-relaxed">
                Penguatan permodalan simpanan transparan, fasilitasi legalitas NIB/Halal, dan penyediaan ruang pasar mingguan terpadu.
              </p>
              <button
                type="button"
                onClick={() => openEditorial('koperasi-berau')}
                className="text-xs font-bold text-[#123D2B] hover:underline flex items-center gap-1 pt-2 cursor-pointer"
              >
                <span>Selengkapnya</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="p-6 rounded-2xl bg-[#F7F8F4] border border-slate-200 space-y-3 card-hover-effect">
              <div className="w-10 h-10 rounded-xl bg-[#123D2B] text-[#E5AD27] flex items-center justify-center font-black">
                03
              </div>
              <h4 className="font-extrabold text-sm text-slate-900">Keunggulan Utama</h4>
              <p className="text-xs text-slate-600 leading-relaxed">
                Sistem 64 Stand lock mandiri, pencatatan simpanan transparan, dan pengelolaan kelembagaan berbasis digital.
              </p>
              <button
                type="button"
                onClick={() => openEditorial('koperasi-berau')}
                className="text-xs font-bold text-[#123D2B] hover:underline flex items-center gap-1 pt-2 cursor-pointer"
              >
                <span>Selengkapnya</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </section>
      </ScrollReveal>

      {/* D. UNIT USAHA BANUARASA */}
      <ScrollReveal animation="fade-in-up" delayMs={150}>
        <section className="bg-gradient-to-br from-[#123D2B] via-slate-900 to-[#123D2B] text-white rounded-3xl p-8 sm:p-10 border border-emerald-900 shadow-xl space-y-8 card-hover-effect">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-white/10">
            <div className="space-y-2">
              <span className="px-3 py-1 bg-[#E5AD27] text-slate-950 font-black text-[10px] uppercase tracking-wider rounded-full">
                Unit Usaha Unggulan
              </span>
              <h2 className="text-2xl sm:text-3xl font-black">Banuarasa Weekend Market (64 Stand)</h2>
              <p className="text-xs sm:text-sm text-slate-300">
                Pasar kuliner & kriya mingguan yang mengusung konsep 4 Pilar Gastronomi (Food, Story, People, Experience).
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                if (onOpenStandMap) onOpenStandMap(currentEvent);
                else scrollToStandDisplay();
              }}
              className="px-6 py-3 bg-[#E5AD27] hover:bg-amber-400 text-slate-950 font-black text-xs rounded-2xl shadow-md transition cursor-pointer shrink-0"
            >
              Daftar sebagai Tenant (64 Stand) →
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
            <div className="lg:col-span-7 space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div className="bg-white/10 rounded-2xl p-4 border border-white/10">
                  <p className="text-[10px] text-slate-300 font-bold uppercase">Kategori 1 (A-J)</p>
                  <p className="text-lg font-black text-[#E5AD27]">10 Lokasi</p>
                  <p className="text-[11px] text-slate-300 mt-1">Rp50.000 / Event</p>
                </div>
                <div className="bg-white/10 rounded-2xl p-4 border border-white/10">
                  <p className="text-[10px] text-slate-300 font-bold uppercase">Kategori 2 (1-43)</p>
                  <p className="text-lg font-black text-[#E5AD27]">43 Lokasi</p>
                  <p className="text-[11px] text-slate-300 mt-1">Rp50.000 / Event</p>
                </div>
                <div className="bg-white/10 rounded-2xl p-4 border border-white/10">
                  <p className="text-[10px] text-slate-300 font-bold uppercase">Kategori 3 (44-54)</p>
                  <p className="text-lg font-black text-[#E5AD27]">11 Lokasi</p>
                  <p className="text-[11px] text-slate-300 mt-1">Rp35.000 / Event</p>
                </div>
                <div className="bg-white/10 rounded-2xl p-4 border border-white/10">
                  <p className="text-[10px] text-slate-300 font-bold uppercase">Total Tetap</p>
                  <p className="text-lg font-black text-emerald-400">64 Stand</p>
                  <p className="text-[11px] text-slate-300 mt-1">Sistem Lock Realtime</p>
                </div>
              </div>

              <p className="text-xs text-slate-300 leading-relaxed">
                Aturan baku 64 stand dipertahankan sepenuhnya tanpa penambahan kategori huruf K atau nomor di luar 1 sampai 54. Reservasi dikunci secara otomatis oleh sistem anti-bentrok.
              </p>
            </div>

            <div className="lg:col-span-5 bg-slate-950/80 rounded-2xl p-6 border border-slate-800 space-y-4">
              <h4 className="text-sm font-black text-[#E5AD27]">Jadwal & Lokasi Pasar</h4>
              <div className="space-y-2 text-xs text-slate-300">
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>Sabtu & Minggu, Pukul 06:00 - 12:00 WITA</span>
                </div>
                <div className="flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-rose-400 shrink-0" />
                  <span>{currentEvent.location}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (onOpenStandMap) onOpenStandMap(currentEvent);
                }}
                className="w-full py-2.5 bg-white/10 hover:bg-white/20 text-white text-xs font-bold rounded-xl transition cursor-pointer"
              >
                Buka Denah Interaktif 64 Stand
              </button>
            </div>
          </div>
        </section>
      </ScrollReveal>

      {/* E. LAYANAN KOPERASI */}
      <ScrollReveal animation="fade-in-up" delayMs={200}>
        <section className="space-y-6">
          <div className="max-w-2xl space-y-1">
            <span className="text-xs font-extrabold text-[#123D2B] uppercase tracking-widest">
              Fasilitas Anggota
            </span>
            <h2 className="text-2xl font-black text-slate-900">Layanan & Fitur Koperasi</h2>
            <p className="text-xs text-slate-600">
              Akses layanan kelembagaan terpadu untuk mendukung produktivitas dan legalitas usaha anggota.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            <div
              onClick={() => {
                if (currentUser && currentUser.role === 'MEMBER') {
                  if (onNavigateTab) onNavigateTab('member-dashboard');
                } else {
                  onOpenAuthModal('MEMBER_LOGIN');
                }
              }}
              className="p-6 rounded-3xl bg-white border border-slate-200 shadow-sm transition cursor-pointer flex flex-col justify-between space-y-4 group card-hover-effect"
            >
              <div className="w-12 h-12 rounded-2xl bg-[#DCE6DC] text-[#123D2B] flex items-center justify-center font-bold group-hover:bg-[#123D2B] group-hover:text-white transition">
                <LayoutDashboard className="w-6 h-6" />
              </div>
              <div>
                <h4 className="text-base font-black text-slate-900 group-hover:text-[#123D2B] transition">
                  Dashboard Anggota
                </h4>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Manajemen profil usaha, NIB/Halal, status keanggotaan, dan riwayat reservasi stand.
                </p>
              </div>
              <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-bold text-[#123D2B]">
                <span>Akses Dashboard</span>
                <ChevronRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
              </div>
            </div>

            <div
              onClick={() => {
                if (onOpenMemberCard) onOpenMemberCard();
                else onOpenAuthModal('MEMBER_LOGIN');
              }}
              className="p-6 rounded-3xl bg-white border border-slate-200 shadow-sm transition cursor-pointer flex flex-col justify-between space-y-4 group card-hover-effect"
            >
              <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-900 flex items-center justify-center font-bold group-hover:bg-[#E5AD27] group-hover:text-slate-950 transition">
                <CreditCard className="w-6 h-6" />
              </div>
              <div>
                <h4 className="text-base font-black text-slate-900 group-hover:text-[#123D2B] transition">
                  KTA Digital & Barcode
                </h4>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Kartu Tanda Anggota resmi dengan verifikasi QR Code untuk kemudahan akses fasilitas pasar.
                </p>
              </div>
              <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-bold text-[#123D2B]">
                <span>Buka KTA Digital</span>
                <ChevronRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
              </div>
            </div>

            <div
              onClick={() => {
                if (onOpenNoticeBoard) onOpenNoticeBoard();
                else openEditorial('sejarah');
              }}
              className="p-6 rounded-3xl bg-white border border-slate-200 shadow-sm transition cursor-pointer flex flex-col justify-between space-y-4 group card-hover-effect"
            >
              <div className="w-12 h-12 rounded-2xl bg-rose-100 text-rose-800 flex items-center justify-center font-bold group-hover:bg-rose-600 group-hover:text-white transition">
                <Megaphone className="w-6 h-6" />
              </div>
              <div>
                <h4 className="text-base font-black text-slate-900 group-hover:text-[#123D2B] transition">
                  Papan Pengumuman Bara
                </h4>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Maklumat resmi, jadwal event pasar mingguan, agenda pembinaan, dan siaran pengurus.
                </p>
              </div>
              <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-bold text-[#123D2B]">
                <span>Baca Pengumuman</span>
                <ChevronRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
              </div>
            </div>

            <div
              onClick={() => onOpenAuthModal('MEMBER_LOGIN')}
              className="p-6 rounded-3xl bg-white border border-slate-200 shadow-sm transition cursor-pointer flex flex-col justify-between space-y-4 group card-hover-effect"
            >
              <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-800 flex items-center justify-center font-bold group-hover:bg-emerald-700 group-hover:text-white transition">
                <Store className="w-6 h-6" />
              </div>
              <div>
                <h4 className="text-base font-black text-slate-900 group-hover:text-[#123D2B] transition">
                  Layanan Anggota & KTA
                </h4>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Akses kartu tanda anggota digital, pencatatan simpanan, dan verifikasi keanggotaan koperasi.
                </p>
              </div>
              <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-bold text-[#123D2B]">
                <span>Akses Portal</span>
                <ChevronRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
              </div>
            </div>
          </div>
        </section>
      </ScrollReveal>

      {/* F. DOKUMENTASI KEGIATAN */}
      <ScrollReveal animation="fade-in-up" delayMs={250}>
        <section className="bg-white rounded-3xl p-8 sm:p-10 border border-slate-200 shadow-sm space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <span className="text-xs font-extrabold text-[#123D2B] uppercase tracking-widest">
                Galeri Visual
              </span>
              <h3 className="text-2xl font-black text-slate-900">Dokumentasi Kegiatan Banuarasa</h3>
              <p className="text-xs text-slate-500">Galeri dokumentasi kegiatan wisata gastronomi dan pasar mingguan Banuarasa.</p>
            </div>

            <button
              type="button"
              onClick={() => scrollToStandDisplay()}
              className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold rounded-xl transition cursor-pointer"
            >
              Jelajahi Denah Stand →
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              {
                title: 'Kuliner Autentik Pesisir Berau',
                date: 'Sabtu, Edisi Terbaru',
                url: 'https://images.unsplash.com/photo-1555396273-367ea4eb4db5?w=600&q=80',
              },
              {
                title: 'Interaksi Langsung UMKM & Wisatawan',
                date: 'Minggu Pagi',
                url: 'https://images.unsplash.com/photo-1533777857889-4be7c70b33f7?w=600&q=80',
              },
              {
                title: 'Pameran Kerajinan Kriya Lokal',
                date: 'Weekend Market',
                url: 'https://images.unsplash.com/photo-1565299585323-38d6b0865b47?w=600&q=80',
              },
              {
                title: 'Suasana Meriah Tepian Teratai',
                date: 'Kawasan Tanjung Redeb',
                url: 'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?w=600&q=80',
              },
            ].map((item, idx) => (
              <div key={idx} className="group relative rounded-2xl overflow-hidden bg-slate-100 h-56 border border-slate-200 shadow-xs image-zoom-hover card-hover-effect">
                <img
                  src={item.url}
                  alt={item.title}
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-950/20 to-transparent flex flex-col justify-end p-4 text-white">
                  <span className="text-[10px] text-[#E5AD27] font-bold">{item.date}</span>
                  <h4 className="text-xs font-black leading-tight mt-0.5">{item.title}</h4>
                </div>
              </div>
            ))}
          </div>
        </section>
      </ScrollReveal>

      {/* G. BERITA DAN INFORMASI */}
      <ScrollReveal animation="fade-in-up" delayMs={300}>
        <section className="space-y-6">
          <div className="max-w-2xl space-y-1">
            <span className="text-xs font-extrabold text-[#123D2B] uppercase tracking-widest">
              Warta Koperasi
            </span>
            <h3 className="text-2xl font-black text-slate-900">Berita & Pengumuman Terbaru</h3>
            <p className="text-xs text-slate-600">Informasi resmi dari pengurus untuk seluruh anggota dan tenant.</p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {announcements.slice(0, 3).map((ann, idx) => (
              <div
                key={ann.announcement_id || idx}
                onClick={() => {
                  if (onOpenNoticeBoard) onOpenNoticeBoard();
                }}
                className="bg-white rounded-3xl p-6 border border-slate-200 shadow-sm transition cursor-pointer flex flex-col justify-between space-y-4 group card-hover-effect"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="px-2.5 py-1 bg-[#DCE6DC] text-[#123D2B] rounded-lg text-[10px] font-black uppercase">
                      {ann.category}
                    </span>
                    <span className="text-[11px] text-slate-400 font-mono">{ann.publish_date}</span>
                  </div>
                  <h4 className="text-base font-black text-slate-900 group-hover:text-[#123D2B] transition line-clamp-2">
                    {ann.title}
                  </h4>
                  <p className="text-xs text-slate-600 line-clamp-3 leading-relaxed">{ann.content}</p>
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-bold text-[#123D2B]">
                  <span>Baca Selengkapnya</span>
                  <ChevronRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                </div>
              </div>
            ))}
          </div>
        </section>
      </ScrollReveal>

      {/* H. CALL TO ACTION */}
      <ScrollReveal animation="fade-in-up" delayMs={350}>
        <section className="bg-[#123D2B] text-white rounded-3xl p-8 sm:p-12 text-center space-y-6 border border-emerald-900 shadow-xl relative overflow-hidden card-hover-effect">
          <div className="absolute top-0 right-0 w-80 h-80 bg-[#E5AD27]/10 rounded-full blur-3xl pointer-events-none" />
          <div className="max-w-2xl mx-auto space-y-3 relative z-10">
            <span className="text-xs font-black text-[#E5AD27] uppercase tracking-widest">
              Mari Bergabung
            </span>
            <h3 className="text-2xl sm:text-4xl font-black">
              Kembangkan Usaha Anda Bersama Koperasi Berau Melangkah Bersama
            </h3>
            <p className="text-xs sm:text-sm text-slate-300">
              Daftarkan UMKM Anda sekarang, nikmati kemudahan reservasi 64 stand, dan perkuat jaringan ekonomi kerakyatan di Berau.
            </p>
          </div>

          <div className="flex items-center justify-center gap-3 pt-2 relative z-10">
            <button
              type="button"
              onClick={() => onOpenAuthModal('REGISTER')}
              className="px-6 py-3 bg-[#E5AD27] hover:bg-amber-400 text-slate-950 font-black text-xs sm:text-sm rounded-2xl shadow-lg transition cursor-pointer"
            >
              Daftar Anggota / Tenant Sekarang
            </button>
          </div>
        </section>
      </ScrollReveal>

      {/* I. FOOTER */}
      <ScrollReveal animation="fade">
        <footer className="bg-white rounded-3xl p-8 border border-slate-200 shadow-sm text-xs text-slate-600 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-6 pb-6 border-b border-slate-100">
            <div className="space-y-3 md:col-span-2">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-slate-950 border border-[#E5AD27] p-1 flex items-center justify-center shrink-0">
                  <img
                    src={branding.logoUrl || BANUARASA_ASSETS.logo}
                    alt="Logo"
                    className="w-full h-full object-contain"
                  />
                </div>
                <div>
                  <h5 className="font-black text-slate-900 text-sm">BANUARASA WEEKEND MARKET</h5>
                  <p className="text-[11px] text-[#123D2B] font-bold">{branding.organizationName || 'Koperasi Berau Melangkah Bersama'}</p>
                </div>
              </div>
              <p className="text-xs text-slate-500 max-w-sm leading-relaxed">
                "{branding.tagline || 'Rasa Lokal, Cerita Global'}" • Koordinasi pusat wisata gastronomi Kabupaten Berau, Kalimantan Timur.
              </p>
            </div>

            <div className="space-y-2">
              <h6 className="font-bold text-slate-900">Navigasi Utama</h6>
              <ul className="space-y-1.5 text-slate-600">
                <li>
                  <button onClick={() => scrollToStandDisplay()} className="hover:text-[#123D2B] transition cursor-pointer">
                    Denah 64 Stand
                  </button>
                </li>
                <li>
                  <button onClick={() => onOpenAuthModal('MEMBER_LOGIN')} className="hover:text-[#123D2B] transition cursor-pointer">
                    Masuk Akun
                  </button>
                </li>
                <li>
                  <button onClick={() => onOpenAuthModal('REGISTER')} className="hover:text-[#123D2B] transition cursor-pointer">
                    Daftar Anggota
                  </button>
                </li>
                <li>
                  <button onClick={() => onOpenAuthModal('MEMBER_LOGIN')} className="hover:text-[#123D2B] transition cursor-pointer">
                    Portal Anggota
                  </button>
                </li>
              </ul>
            </div>

            <div className="space-y-2">
              <h6 className="font-bold text-slate-900">Kontak & Sekretariat</h6>
              <p className="text-slate-600">Jl. Dr. Murjani I, Tanjung Redeb, Kabupaten Berau, Kalimantan Timur.</p>
              <p className="text-slate-600 font-mono">officialbanuarasa@gmail.com</p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 text-slate-400 text-[11px]">
            <p>© {new Date().getFullYear()} Koperasi Berau Melangkah Bersama • Banuarasa Weekend Market. Hak Cipta Dilindungi.</p>
            <p className="font-mono">Ecosystem Koperasi Berau Melangkah Bersama • Banuarasa</p>
          </div>
        </footer>
      </ScrollReveal>

      {/* Progressive Disclosure Editorial Detail Modal */}
      <EditorialDetailModal
        topic={activeEditorial}
        onClose={() => setActiveEditorial(null)}
        onAction={handleEditorialAction}
      />

      {/* Superadmin Carousel Content Manager Modal */}
      <AdminCarouselsManagerModal
        isOpen={isCarouselsModalOpen}
        onClose={() => setIsCarouselsModalOpen(false)}
        initialTab={carouselsInitialTab}
        adminUsername={currentUser?.username || 'SUPER_ADMIN'}
      />
    </div>
  );
};

export default LandingPage;
