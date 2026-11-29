import fs from 'node:fs';
import path from 'node:path';

const VERCEL_HOBBY_MAX_FUNCTIONS = 12;
const API_DIR = path.join(process.cwd(), 'api');

function findServerlessFunctions(dir: string, baseDir = dir): string[] {
  if (!fs.existsSync(dir)) return [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const functions: string[] = [];

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    // Ignore files or directories starting with '_' (Vercel convention for helpers)
    if (entry.name.startsWith('_')) continue;

    if (entry.isDirectory()) {
      functions.push(...findServerlessFunctions(fullPath, baseDir));
    } else if (entry.isFile()) {
      const isTsOrJs = /\.(ts|js|mjs)$/.test(entry.name) && !entry.name.endsWith('.d.ts');
      if (isTsOrJs) {
        const relative = path.relative(baseDir, fullPath).replace(/\\/g, '/');
        functions.push(`api/${relative}`);
      }
    }
  }

  return functions;
}

function main() {
  console.log('='.repeat(70));
  console.log('AUDIT SERVERLESS FUNCTION VERCEL HOBBY - KOPERASI BERAU MELANGKAH BERSAMA');
  console.log('='.repeat(70));

  const functions = findServerlessFunctions(API_DIR);
  const count = functions.length;

  console.log(`\nDitemukan ${count} Serverless Function di direktori api/:`);
  functions.forEach((fn, idx) => {
    console.log(`  ${idx + 1}. ${fn}`);
  });

  console.log('\nAnalisis Limitasi Vercel Hobby:');
  console.log(`  - Batas Maksimum Vercel Hobby : ${VERCEL_HOBBY_MAX_FUNCTIONS} functions`);
  console.log(`  - Jumlah Fungsi Saat Ini       : ${count} function(s)`);
  console.log(`  - Utilisasi Quota              : ${((count / VERCEL_HOBBY_MAX_FUNCTIONS) * 100).toFixed(1)}%`);

  if (count <= VERCEL_HOBBY_MAX_FUNCTIONS) {
    console.log('\n[PASS] Memenuhi syarat Vercel Hobby (Jumlah fungsi <= 12). Deployment aman!\n');
    process.exit(0);
  } else {
    console.error(
      `\n[FAIL] Melebihi limit Vercel Hobby (${count} > ${VERCEL_HOBBY_MAX_FUNCTIONS})! Deployment akan ditolak.\n`
    );
    process.exit(1);
  }
}

main();
