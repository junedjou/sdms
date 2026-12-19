const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const { masterDB } = require('../src/config/database');

(async () => {
  // Cek kolom siswa
  const [siswaCols] = await masterDB.query(`
    SELECT COLUMN_NAME, DATA_TYPE FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'siswa'
    AND COLUMN_NAME IN ('lintang','bujur','nama_ayah','nama_ibu')
  `);
  console.log('=== Kolom siswa ===');
  siswaCols.forEach(c => console.log(` ${c.COLUMN_NAME}: ${c.DATA_TYPE}`));

  // Cek kolom orang_tua
  const [otCols] = await masterDB.query(`
    SELECT COLUMN_NAME, DATA_TYPE FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orang_tua'
  `);
  console.log('\n=== Kolom orang_tua ===');
  otCols.forEach(c => console.log(` ${c.COLUMN_NAME}: ${c.DATA_TYPE}`));

  // Cek sample data orang_tua
  const [otData] = await masterDB.query(`SELECT * FROM orang_tua LIMIT 3`);
  console.log('\n=== Sample orang_tua ===');
  otData.forEach(r => console.log(JSON.stringify(r)));

  // Cek sample siswa lintang/bujur
  const [siswaData] = await masterDB.query(`SELECT id, nama, lintang, bujur FROM siswa LIMIT 3`);
  console.log('\n=== Sample siswa lintang/bujur ===');
  siswaData.forEach(r => console.log(JSON.stringify(r)));

  process.exit(0);
})().catch(e => { console.error(e.message); process.exit(1); });
