import { Stand, StandCategory, StandConfig } from '../types';

/**
 * KONFIGURASI TUNGGAL 64 STAND BANUARASA WEEKEND MARKET
 * Aturan Baku (TIDAK BOLEH DIUBAH):
 * - Kategori 1: Stand A sampai J = 10 lokasi (Tarif default: Rp50.000)
 * - Kategori 2: Stand 1 sampai 43 = 43 lokasi (Tarif default: Rp50.000)
 * - Kategori 3: Stand 44 sampai 54 = 11 lokasi (Tarif default: Rp35.000)
 * TOTAL = 64 LOKASI.
 * Dilarang menambahkan huruf K, nomor 55-65, atau menjadikan 76 stand.
 */

export const TOTAL_STANDS_COUNT = 64;

export const CATEGORY_1_CODES = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'] as const;
export const CATEGORY_2_CODES: readonly string[] = Array.from({ length: 43 }, (_, i) => String(i + 1));
export const CATEGORY_3_CODES: readonly string[] = Array.from({ length: 11 }, (_, i) => String(i + 44));

export const ALL_64_STAND_CODES: readonly string[] = [
  ...CATEGORY_1_CODES,
  ...CATEGORY_2_CODES,
  ...CATEGORY_3_CODES,
];

const CATEGORY_1_SET = new Set<string>(CATEGORY_1_CODES);
const CATEGORY_2_SET = new Set<string>(CATEGORY_2_CODES);
const CATEGORY_3_SET = new Set<string>(CATEGORY_3_CODES);
const ALL_64_STAND_SET = new Set<string>(ALL_64_STAND_CODES);

export const DEFAULT_STAND_CONFIG: StandConfig = {
  kategori_1_price: 50000,
  kategori_2_price: 50000,
  kategori_3_price: 35000,
  kategori_1_label: 'Kategori 1 (A sampai J)',
  kategori_2_label: 'Kategori 2 (1 sampai 43)',
  kategori_3_label: 'Kategori 3 (44 sampai 54)',
  updated_at: '2026-08-01T00:00:00.000Z',
  updated_by: 'SYSTEM',
};

export const OCCUPIED_REGISTRATION_STATUSES = [
  'RESERVED',
  'WAITING_PAYMENT',
  'PAYMENT_VERIFICATION',
  'CONFIRMED',
] as const;

export function isStandOccupiedStatus(status?: string | null): boolean {
  const clean = String(status ?? '').trim().toUpperCase();
  return (OCCUPIED_REGISTRATION_STATUSES as readonly string[]).includes(clean);
}

/**
 * Menormalisasi input kode stand (trim & uppercase) tanpa mengubah angka berawalan nol
 * atau menerima karakter tidak sah.
 */
export function normalizeStandCode(standCode: string | number | null | undefined): string {
  return String(standCode ?? '').trim().toUpperCase();
}

/**
 * Memvalidasi apakah kode stand termasuk dalam 64 lokasi resmi (A-J, 1-43, 44-54).
 * Menolak 'K', '0', '01', '55'..'65', '76', 'A-01', string kosong, dsb.
 */
export function isValidStandCode(standCode: string | number | null | undefined): boolean {
  const code = normalizeStandCode(standCode);
  return ALL_64_STAND_SET.has(code);
}

/**
 * Memastikan kode stand valid atau melempar Error eksplisit (dilarang fallback diam-diam).
 */
export function assertValidStandCode(standCode: string | number | null | undefined): string {
  const code = normalizeStandCode(standCode);
  if (!ALL_64_STAND_SET.has(code)) {
    throw new Error(
      `Kode stand "${String(standCode ?? '')}" tidak valid. Hanya 64 lokasi resmi Banuarasa (A-J, 1-43, 44-54) yang diperbolehkan.`
    );
  }
  return code;
}

/**
 * Mengembalikan kategori stand resmi. Menolak kode tidak dikenal (tanpa fallback ke KATEGORI_2).
 */
export function getStandCategory(standCode: string | number): StandCategory {
  const code = assertValidStandCode(standCode);
  if (CATEGORY_1_SET.has(code)) return 'KATEGORI_1';
  if (CATEGORY_2_SET.has(code)) return 'KATEGORI_2';
  if (CATEGORY_3_SET.has(code)) return 'KATEGORI_3';
  throw new Error(`Kode stand "${code}" tidak memiliki kategori yang valid.`);
}

/**
 * Memvalidasi dan menormalkan konfigurasi tarif 3 kategori stand.
 */
export function validateStandConfig(
  input: Partial<StandConfig> | null | undefined
): { valid: boolean; error?: string; normalized?: StandConfig } {
  const raw = input || {};
  const p1 = raw.kategori_1_price ?? DEFAULT_STAND_CONFIG.kategori_1_price;
  const p2 = raw.kategori_2_price ?? DEFAULT_STAND_CONFIG.kategori_2_price;
  const p3 = raw.kategori_3_price ?? DEFAULT_STAND_CONFIG.kategori_3_price;

  if (!Number.isFinite(p1) || p1 < 0 || !Number.isFinite(p2) || p2 < 0 || !Number.isFinite(p3) || p3 < 0) {
    return {
      valid: false,
      error: 'Tarif stand harus berupa angka valid minimal Rp0.',
    };
  }

  return {
    valid: true,
    normalized: {
      kategori_1_price: Math.round(Number(p1)),
      kategori_2_price: Math.round(Number(p2)),
      kategori_3_price: Math.round(Number(p3)),
      kategori_1_label: raw.kategori_1_label || DEFAULT_STAND_CONFIG.kategori_1_label,
      kategori_2_label: raw.kategori_2_label || DEFAULT_STAND_CONFIG.kategori_2_label,
      kategori_3_label: raw.kategori_3_label || DEFAULT_STAND_CONFIG.kategori_3_label,
      updated_at: raw.updated_at || new Date().toISOString(),
      updated_by: raw.updated_by || 'ADMIN',
    },
  };
}

/**
 * Mengembalikan tarif deterministik berdasarkan kode stand dan konfigurasi aktif.
 * DILARANG menggunakan fallback Rp50.000 untuk kode stand yang tidak valid — langsung menolak.
 */
export function getStandPrice(
  standCode: string | number,
  standConfig?: Partial<StandConfig> | null
): number {
  const category = getStandCategory(standCode);
  const cfg = validateStandConfig(standConfig).normalized || DEFAULT_STAND_CONFIG;

  if (category === 'KATEGORI_1') return cfg.kategori_1_price;
  if (category === 'KATEGORI_2') return cfg.kategori_2_price;
  if (category === 'KATEGORI_3') return cfg.kategori_3_price;

  throw new Error(`Kategori stand tidak dikenali untuk kode "${String(standCode)}".`);
}

/**
 * Menghasilkan tepat 64 objek Stand resmi Banuarasa Weekend Market tanpa duplikasi.
 */
export function generateAll64Stands(standConfig?: Partial<StandConfig> | null): Stand[] {
  const cfg = validateStandConfig(standConfig).normalized || DEFAULT_STAND_CONFIG;
  const stands: Stand[] = [];

  // Category 1: A to J (10 lokasi, default Rp50.000 / Event)
  CATEGORY_1_CODES.forEach((code) => {
    stands.push({
      stand_id: `STD-${code}`,
      stand_code: code,
      stand_category: 'KATEGORI_1',
      participation_price: cfg.kategori_1_price,
      status: 'ACTIVE',
      zone_name: cfg.kategori_1_label || 'Kategori 1 (A sampai J)',
    });
  });

  // Category 2: 1 to 43 (43 lokasi, default Rp50.000 / Event)
  CATEGORY_2_CODES.forEach((code) => {
    stands.push({
      stand_id: `STD-${code.padStart(2, '0')}`,
      stand_code: code,
      stand_category: 'KATEGORI_2',
      participation_price: cfg.kategori_2_price,
      status: 'ACTIVE',
      zone_name: cfg.kategori_2_label || 'Kategori 2 (1 sampai 43)',
    });
  });

  // Category 3: 44 to 54 (11 lokasi, default Rp35.000 / Event)
  CATEGORY_3_CODES.forEach((code) => {
    stands.push({
      stand_id: `STD-${code}`,
      stand_code: code,
      stand_category: 'KATEGORI_3',
      participation_price: cfg.kategori_3_price,
      status: 'ACTIVE',
      zone_name: cfg.kategori_3_label || 'Kategori 3 (44 sampai 54)',
    });
  });

  if (stands.length !== TOTAL_STANDS_COUNT) {
    throw new Error(`Konfigurasi stand korup: total stand harus ${TOTAL_STANDS_COUNT}, ditemukan ${stands.length}.`);
  }

  return stands;
}
