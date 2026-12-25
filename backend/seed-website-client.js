'use strict';

/**
 * Seed: Daftarkan Website SMKN 1 Kras sebagai ApiClient di SDMS
 *
 * Jalankan di server SDMS:
 *   node backend/seed-website-client.js
 *
 * Script ini mendaftarkan Website sebagai target webhook SDMS sehingga
 * setiap perubahan siswa di SDMS langsung di-push ke website secara real-time.
 */

const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const { masterDB } = require('./src/config/database');
const ApiClient    = require('./src/models/ApiClient');

async function seedWebsiteClient() {
  try {
    await masterDB.authenticate();
    console.log('✅ Database terhubung');

    const WEBSITE_URL  = 'https://smkn1kras.sch.id';
    const SDMS_SECRET  = '01d9fac33c615f683675e4eca706ae826179e924f0061cba759de08a8f22a2c0';
    const WEBHOOK_URL  = `${WEBSITE_URL}/admin/siswa/api/webhook/sdms`;
    const SLUG         = 'website-smkn1kras';

    const existing = await ApiClient.findOne({ where: { slug: SLUG } });

    if (existing) {
      await existing.update({
        webhook_url: WEBHOOK_URL,
        api_secret:  SDMS_SECRET,
        status:      'active',
        events:      ['siswa.created', 'siswa.updated', 'siswa.deleted', 'bulk.sync'],
      });
      console.log(`✅ ApiClient "${SLUG}" sudah ada — diupdate.`);
    } else {
      const client = await ApiClient.create({
        name:        'Website SMKN 1 Kras',
        slug:        SLUG,
        description: 'Website resmi smkn1kras.sch.id — menerima push data siswa dari SDMS',
        webhook_url: WEBHOOK_URL,
        api_secret:  SDMS_SECRET,
        events:      ['siswa.created', 'siswa.updated', 'siswa.deleted', 'bulk.sync'],
        status:      'active',
      });
      console.log(`✅ ApiClient "${SLUG}" berhasil didaftarkan.`);
      console.log(`   Webhook URL : ${WEBHOOK_URL}`);
      console.log(`   API Secret  : ${client.api_secret}`);
    }

    console.log('\n📋 Langkah selanjutnya:');
    console.log('   1. Restart SDMS: pm2 restart sdms-backend');
    console.log('   2. Test: edit salah satu data siswa di SDMS');
    console.log('   3. Cek log website: pm2 logs smkn1kras --lines 20');

    process.exit(0);
  } catch (err) {
    console.error('❌ Error:', err.message);
    process.exit(1);
  }
}

seedWebsiteClient();
