import fs from 'fs';
import path from 'path';

const VERCEL_HOBBY_LIMIT = 12;
const API_DIR = path.resolve(process.cwd(), 'api');

function getFilesRecursively(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    // Ignore hidden files and private folders (starting with _)
    if (entry.name.startsWith('_') || entry.name.startsWith('.')) continue;

    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...getFilesRecursively(fullPath));
    } else if (
      entry.isFile() &&
      /\.(ts|js|mjs|mts)$/.test(entry.name) &&
      !entry.name.endsWith('.d.ts')
    ) {
      files.push(fullPath);
    }
  }

  return files;
}

export function auditServerlessFunctions() {
  console.log('='.repeat(65));
  console.log('AUDIT SERVERLESS FUNCTIONS - VERCEL HOBBY PLAN COMPLIANCE');
  console.log('='.repeat(65));

  const functionFiles = getFilesRecursively(API_DIR);
  const count = functionFiles.length;

  console.log(`Direktori API     : ${API_DIR}`);
  console.log(`Batas Vercel Hobby: ${VERCEL_HOBBY_LIMIT} Serverless Functions`);
  console.log(`Fungsi Terdeteksi : ${count} Serverless Function(s)\n`);

  console.log('Daftar Serverless Function aktif:');
  functionFiles.forEach((file, idx) => {
    const relPath = path.relative(process.cwd(), file);
    console.log(`  ${idx + 1}. /${relPath}`);
  });

  console.log('\nStatus Kepatuhan:');
  if (count === 0) {
    console.error('❌ PERINGATAN: Tidak ada Serverless Function yang ditemukan di folder api/');
    process.exit(1);
  } else if (count > VERCEL_HOBBY_LIMIT) {
    console.error(`❌ GAGAL: Jumlah serverless function (${count}) MELEBIHI batas Vercel Hobby (${VERCEL_HOBBY_LIMIT})!`);
    console.error('Vercel deployment akan ditolak dengan pesan:');
    console.error('"No more than 12 Serverless Functions can be added to a Deployment on the Hobby plan."');
    process.exit(1);
  } else {
    console.log(`✅ LULUS: ${count} function (<= ${VERCEL_HOBBY_LIMIT}).`);
    if (count === 1) {
      console.log('🏆 STATUS OPTIMAL: Arsitektur Single Dispatcher api/[...path].ts aktif sempurna!');
    }
  }
  console.log('='.repeat(65));
}

// Run directly if invoked as CLI
if (process.argv[1]?.includes('check-serverless-count')) {
  auditServerlessFunctions();
}
