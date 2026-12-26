'use strict';
/**
 * Reset massal password akun siswa ke NISN (username masing-masing).
 * Langsung ke database SDMS, hash bcrypt paralel per CPU core → cepat untuk 1000+ akun.
 *
 * Cara pakai (di folder backend):
 *   node reset-siswa-password.js --dry-run   # cek jumlah akun tanpa mengubah data
 *   node reset-siswa-password.js             # reset semua akun siswa ke NISN
 *
 * Opsi env: DOTENV_PATH=/path/ke/.env
 */

const fs = require('fs');
const path = require('path');
const os = require('os');
const { Worker, isMainThread, workerData, parentPort } = require('worker_threads');

// ── Mode worker: hash username → password ────────────────────
if (!isMainThread) {
  const bcrypt = require('bcryptjs');
  const items = workerData.items;
  const hasil = [];
  for (const item of items) {
    const hash = bcrypt.hashSync(String(item.username), 10);
    hasil.push({ id: item.id, hash });
  }
  parentPort.postMessage(hasil);
  return;
}

// ── Load .env ────────────────────────────────────────────────
const envCandidates = [
  process.env.DOTENV_PATH,
  path.resolve(__dirname, '.env'),
  path.resolve(__dirname, '../.env'),
].filter(Boolean);
for (const p of envCandidates) {
  if (fs.existsSync(p)) { require('dotenv').config({ path: p }); break; }
}

const mysql = require('mysql2/promise');

const DRY_RUN = process.argv.includes('--dry-run');
const CONCURRENCY = Math.max(1, parseInt(process.env.HASH_WORKERS, 10) || os.cpus().length);
const BATCH_UPDATE = 200;

async function runHashPool(items) {
  const workers = Math.min(CONCURRENCY, items.length);
  const chunks = Array.from({ length: workers }, () => []);
  items.forEach((item, i) => chunks[i % workers].push(item));

  const results = await Promise.all(chunks.map((chunk) => new Promise((resolve, reject) => {
    const w = new Worker(__filename, { workerData: { items: chunk } });
    w.once('message', resolve);
    w.once('error', reject);
    w.once('exit', (code) => { if (code !== 0) reject(new Error(`Worker exit ${code}`)); });
  })));
  return results.flat();
}

async function main() {
  const conn = await mysql.createConnection({
    host:     process.env.DB_HOST     || '127.0.0.1',
    port:     Number(process.env.DB_PORT || 3306),
    user:     process.env.DB_USER     || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME     || 'sdms_master',
  });

  console.log('Terhubung ke database SDMS');

  const [rows] = await conn.query(`
    SELECT id, username, full_name
    FROM users
    WHERE siswa_id IS NOT NULL
      AND username IS NOT NULL AND TRIM(username) <> ''
  `);

  console.log(`Akun siswa ditemukan: ${rows.length}`);

  if (rows.length === 0) {
    await conn.end();
    return;
  }

  // Contoh akun
  console.log('Contoh:');
  rows.slice(0, 5).forEach(r => console.log(`  ${r.username} | ${r.full_name}`));

  if (DRY_RUN) {
    console.log('Mode --dry-run: tidak ada data yang diubah.');
    await conn.end();
    return;
  }

  console.log(`Hash bcrypt paralel dengan ${CONCURRENCY} worker...`);
  const t0 = Date.now();
  const hashed = await runHashPool(rows.map(r => ({ id: r.id, username: r.username.trim() })));
  console.log(`Selesai hash ${hashed.length} akun dalam ${((Date.now() - t0) / 1000).toFixed(1)} detik`);

  // Update massal per batch pakai CASE WHEN
  let updated = 0;
  for (let i = 0; i < hashed.length; i += BATCH_UPDATE) {
    const batch = hashed.slice(i, i + BATCH_UPDATE);
    const caseSql = batch.map(() => 'WHEN ? THEN ?').join(' ');
    const params = [];
    for (const b of batch) params.push(b.id, b.hash);
    const ids = batch.map(b => b.id);

    const [res] = await conn.query(
      `UPDATE users
       SET password = CASE id ${caseSql} END,
           password_changed_at = NOW(),
           refresh_token = NULL
       WHERE id IN (${ids.map(() => '?').join(',')})`,
      [...params, ...ids]
    );
    updated += res.affectedRows || 0;
    process.stdout.write(`\r  Update: ${updated}/${hashed.length}`);
  }

  console.log(`\nSelesai! Password ${updated} akun siswa direset ke NISN masing-masing.`);
  await conn.end();
}

main().catch((e) => { console.error('Error:', e.message); process.exit(1); });
