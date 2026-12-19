/**
 * Migration: tambah lintang/bujur ke siswa, pekerjaan_wali/penghasilan_wali ke orang_tua
 * Jalankan: node migrations/add_lintang_bujur_and_wali_fields.js
 *   atau:   cd /var/www/sdms/backend && node migrations/add_lintang_bujur_and_wali_fields.js
 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const { masterDB } = require('../src/config/database');

(async () => {
  try {
    await masterDB.authenticate();

    const columns = [
      {
        name: 'lintang',
        table: 'siswa',
        sql: `ALTER TABLE siswa ADD COLUMN lintang DECIMAL(10,7) NULL COMMENT 'Koordinat lintang (latitude) rumah siswa' AFTER pernah_dapat_bantuan`,
      },
      {
        name: 'bujur',
        table: 'siswa',
        sql: `ALTER TABLE siswa ADD COLUMN bujur DECIMAL(10,7) NULL COMMENT 'Koordinat bujur (longitude) rumah siswa' AFTER lintang`,
      },
      {
        name: 'pekerjaan_wali',
        table: 'orang_tua',
        sql: `ALTER TABLE orang_tua ADD COLUMN pekerjaan_wali VARCHAR(100) NULL AFTER no_hp_wali`,
      },
      {
        name: 'penghasilan_wali',
        table: 'orang_tua',
        sql: `ALTER TABLE orang_tua ADD COLUMN penghasilan_wali DECIMAL(15,2) NULL AFTER pekerjaan_wali`,
      },
    ];

    for (const col of columns) {
      const [results] = await masterDB.query(`
        SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME   = '${col.table}'
          AND COLUMN_NAME  = '${col.name}'
      `);
      if (results.length > 0) {
        console.log(`✓ ${col.table}.${col.name} sudah ada, dilewati`);
        continue;
      }
      await masterDB.query(col.sql);
      console.log(`✓ ${col.table}.${col.name} berhasil ditambahkan`);
    }

    console.log('\n✅ Migrasi selesai');
    process.exit(0);
  } catch (err) {
    console.error('✗ Migrasi gagal:', err.message);
    process.exit(1);
  }
})();
