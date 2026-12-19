/**
 * Migration: ubah penghasilan_ayah/ibu/wali dari DECIMAL ke VARCHAR(50)
 * agar bisa menyimpan nilai range dari Dapodik (misal "500000-1000000")
 * Jalankan: node migrations/change_penghasilan_to_varchar.js
 *   atau:   cd /var/www/sdms/backend && node migrations/change_penghasilan_to_varchar.js
 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const { masterDB } = require('../src/config/database');

(async () => {
  try {
    await masterDB.authenticate();

    const columns = [
      { table: 'orang_tua', name: 'penghasilan_ayah',  sql: `ALTER TABLE orang_tua MODIFY COLUMN penghasilan_ayah VARCHAR(50) NULL COMMENT 'Penghasilan ayah, bisa angka atau range'` },
      { table: 'orang_tua', name: 'penghasilan_ibu',   sql: `ALTER TABLE orang_tua MODIFY COLUMN penghasilan_ibu VARCHAR(50) NULL COMMENT 'Penghasilan ibu, bisa angka atau range'` },
      { table: 'orang_tua', name: 'penghasilan_wali',  sql: `ALTER TABLE orang_tua MODIFY COLUMN penghasilan_wali VARCHAR(50) NULL COMMENT 'Penghasilan wali, bisa angka atau range'` },
    ];

    for (const col of columns) {
      // Cek apakah kolom sudah ada
      const [results] = await masterDB.query(`
        SELECT DATA_TYPE FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME   = '${col.table}'
          AND COLUMN_NAME  = '${col.name}'
      `);
      if (results.length === 0) {
        // Kolom belum ada — tambahkan sebagai VARCHAR langsung
        await masterDB.query(`ALTER TABLE ${col.table} ADD COLUMN ${col.name} VARCHAR(50) NULL`);
        console.log(`✓ ${col.table}.${col.name} ditambahkan sebagai VARCHAR(50)`);
      } else if (results[0].DATA_TYPE !== 'varchar') {
        await masterDB.query(col.sql);
        console.log(`✓ ${col.table}.${col.name} diubah dari ${results[0].DATA_TYPE} ke VARCHAR(50)`);
      } else {
        console.log(`✓ ${col.table}.${col.name} sudah VARCHAR, dilewati`);
      }
    }

    console.log('\n✅ Migrasi selesai');
    process.exit(0);
  } catch (err) {
    console.error('✗ Migrasi gagal:', err.message);
    process.exit(1);
  }
})();
