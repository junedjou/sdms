const { Op } = require('sequelize');
const {
  Guru, Siswa, Pegawai, OrangTua, Kelas, Jurusan,
  MataPelajaran, TahunPelajaran, Semester, SiswaKelas, KalenderAkademik,
  User, Role,
} = require('../models');
const { getPagination, hashPassword } = require('../utils/helpers');
const { literal } = require('sequelize');
const { writeAuditLog } = require('../middleware/auditLog');
const { success, created, paginated, notFound, conflict, badRequest } = require('../utils/response');
const { syncEvent } = require('../services/syncService');

// ============================================================
// GURU
// ============================================================
const getGuru = async (req, res) => {
  const { page = 1, limit = 10, search = '', jurusan_id } = req.query;
  const { limit: lim, offset } = getPagination(page, limit);
  const where = { is_active: true };
  if (search) where[Op.or] = [{ nama: { [Op.like]: `%${search}%` } }, { nip: { [Op.like]: `%${search}%` } }];
  if (jurusan_id) where.jurusan_id = jurusan_id;
  const { count, rows } = await Guru.findAndCountAll({
    where, limit: lim, offset,
    include: [
      { association: 'jurusan', attributes: ['id', 'kode', 'nama'] },
      { association: 'user', attributes: ['id', 'username', 'is_active'] },
    ],
    order: [['nama', 'ASC']],
  });
  return paginated(res, rows, { total: count, page: parseInt(page), limit: lim });
};

const getGuruById = async (req, res) => {
  const guru = await Guru.findByPk(req.params.id, {
    include: [
      'jurusan',
      { association: 'user', attributes: ['id', 'username', 'is_active'] },
    ],
  });
  if (!guru) return notFound(res, 'Data guru tidak ditemukan');
  return success(res, guru);
};

const createGuru = async (req, res) => {
  const { nip, niy } = req.body;
  if (nip) {
    const dup = await Guru.findOne({ where: { nip } });
    if (dup) return conflict(res, 'NIP sudah terdaftar');
  }
  if (niy) {
    const dup = await Guru.findOne({ where: { niy } });
    if (dup) return conflict(res, 'NIY sudah terdaftar');
  }
  const guru = await Guru.create(req.body);
  await writeAuditLog({ userId: req.user.id, username: req.user.username, action: 'CREATE', resource: 'guru', resourceId: guru.id, description: `Guru ${guru.nama} dibuat`, newData: req.body });
  await syncEvent('guru.created', guru.toJSON());
  return created(res, guru, 'Data guru berhasil ditambahkan');
};

const updateGuru = async (req, res) => {
  const guru = await Guru.findByPk(req.params.id);
  if (!guru) return notFound(res, 'Data guru tidak ditemukan');
  // Hanya ambil field yang valid, bersihkan nested objects
  const allowed = ['nama', 'nip', 'niy', 'jenis_kelamin', 'status_kepegawaian', 'jurusan_id', 'jabatan', 'mata_pelajaran', 'no_hp', 'email', 'tempat_lahir', 'tanggal_lahir', 'agama', 'alamat', 'foto'];
  const data = {};
  for (const key of allowed) {
    if (req.body[key] !== undefined) {
      data[key] = ['jurusan_id'].includes(key) ? (req.body[key] || null) : req.body[key];
    }
  }
  const oldData = guru.toJSON();
  await guru.update(data);
  await writeAuditLog({ userId: req.user.id, username: req.user.username, action: 'UPDATE', resource: 'guru', resourceId: guru.id, description: `Guru ${guru.nama} diperbarui`, oldData, newData: data });
  await syncEvent('guru.updated', guru.toJSON());
  return success(res, guru, 'Data guru berhasil diperbarui');
};

const deleteGuru = async (req, res) => {
  const guru = await Guru.findByPk(req.params.id);
  if (!guru) return notFound(res, 'Data guru tidak ditemukan');
  await guru.update({ is_active: false }); // soft delete
  await writeAuditLog({ userId: req.user.id, username: req.user.username, action: 'DELETE', resource: 'guru', resourceId: guru.id, description: `Guru ${guru.nama} dinonaktifkan` });
  await syncEvent('guru.deleted', { id: guru.id });
  return success(res, null, 'Data guru berhasil dinonaktifkan');
};

// Kolom siswa yang aman di-SELECT (fallback saat migration belum dijalankan)
// Kolom baru (hp_ortu, nama_ayah, nama_ibu, pernah_dapat_bantuan) di-SELECT juga —
// tapi jika DB belum punya kolom ini, gunakan safeAttrs saja.
const SISWA_SAFE_ATTRS = ['id', 'nisn', 'nis', 'nama', 'jenis_kelamin',
  'kelas_id', 'jurusan_id', 'orang_tua_id', 'tahun_masuk', 'status',
  'tempat_lahir', 'tanggal_lahir', 'agama', 'no_hp', 'email', 'alamat',
  'created_at', 'updated_at'];

const SISWA_FULL_ATTRS = [...SISWA_SAFE_ATTRS,
  'hp_ortu', 'nama_ayah', 'nama_ibu', 'pernah_dapat_bantuan', 'lintang', 'bujur'];

/**
 * findByPk dengan fallback kolom — aman dipakai sebelum & sesudah migration
 */
const findSiswaById = async (id, extraIncludes = []) => {
  try {
    return await Siswa.findByPk(id, {
      attributes: SISWA_FULL_ATTRS,
      include: extraIncludes,
    });
  } catch (e) {
    if (e.original?.code === 'ER_BAD_FIELD_ERROR') {
      return await Siswa.findByPk(id, {
        attributes: SISWA_SAFE_ATTRS,
        include: extraIncludes,
      });
    }
    throw e;
  }
};


const getSiswa = async (req, res) => {
  const { page = 1, limit = 10, search = '', jurusan_id, kelas_id, status = 'Aktif', sortBy = 'kelas', sortOrder = 'ASC' } = req.query;
  const { limit: lim, offset } = getPagination(page, limit);
  const where = {};
  if (status) where.status = status;
  if (search) where[Op.or] = [{ nama: { [Op.like]: `%${search}%` } }, { nisn: { [Op.like]: `%${search}%` } }, { nis: { [Op.like]: `%${search}%` } }];
  if (jurusan_id) where.jurusan_id = jurusan_id;
  if (kelas_id) where.kelas_id = kelas_id;

  const include = [
    { association: 'jurusan', attributes: ['id', 'kode', 'nama'] },
    { association: 'kelas', attributes: ['id', 'nama'] },
    { association: 'user', attributes: ['id', 'username', 'is_active'], required: false },
  ];

  const direction = sortOrder.toUpperCase() === 'DESC' ? 'DESC' : 'ASC';
  const ALLOWED_SORT = ['nama', 'nisn', 'nis', 'tahun_masuk', 'status'];
  const orderField = ALLOWED_SORT.includes(sortBy) ? sortBy : 'nama';

  // Sort by kelas requires join-based ordering: tingkat dulu, lalu nama
  let orderClause;
  if (sortBy === 'kelas') {
    orderClause = [
      [literal('`kelas`.`tingkat`'), direction],
      [literal('`kelas`.`nama`'), direction],
    ];
  } else {
    orderClause = [[orderField, direction]];
  }

  let count, rows;
  try {
    ({ count, rows } = await Siswa.findAndCountAll({
      where, limit: lim, offset, attributes: SISWA_FULL_ATTRS, include, order: orderClause,
      subQuery: false,
    }));
  } catch (e) {
    if (e.original?.code === 'ER_BAD_FIELD_ERROR') {
      ({ count, rows } = await Siswa.findAndCountAll({
        where, limit: lim, offset, attributes: SISWA_SAFE_ATTRS, include, order: orderClause,
        subQuery: false,
      }));
    } else { throw e; }
  }
  return paginated(res, rows, { total: count, page: parseInt(page), limit: lim });
};

const getSiswaById = async (req, res) => {
  const siswa = await findSiswaById(req.params.id, [
    { association: 'jurusan',   attributes: ['id', 'kode', 'nama'] },
    { association: 'kelas',     attributes: ['id', 'nama', 'tingkat'] },
    { association: 'orangTua',  attributes: [
      'id','nama_ayah','no_hp_ayah','pekerjaan_ayah','penghasilan_ayah',
      'nama_ibu','no_hp_ibu','pekerjaan_ibu','penghasilan_ibu',
      'nama_wali','no_hp_wali','pekerjaan_wali','penghasilan_wali','alamat',
    ]},
    {
      association: 'riwayatKelas',
      include: [
        { association: 'kelas',         attributes: ['id', 'nama', 'tingkat'], required: false },
        { association: 'tahunPelajaran', attributes: ['id', 'nama'], required: false },
        { association: 'semester',      attributes: ['id', 'nama'], required: false },
      ],
    },
    { association: 'user', attributes: ['id', 'username', 'is_active', 'last_login_at'] },
  ]);
  if (!siswa) return notFound(res, 'Data siswa tidak ditemukan');
  return success(res, siswa);
};

const createSiswa = async (req, res) => {
  const { nisn, nis } = req.body;
  if (nisn) {
    const dup = await Siswa.findOne({ where: { nisn } });
    if (dup) return conflict(res, 'NISN sudah terdaftar');
  }
  // Buat atau update record orang_tua jika ada data lengkap
  let orangTuaId = null;
  if (req.body.orang_tua) {
    const otData = sanitizeOrangTua(req.body.orang_tua);
    const ot = await OrangTua.create(otData);
    orangTuaId = ot.id;
  }
  // Sanitasi ENUM — string kosong → null agar tidak error Sequelize
  const body = { ...req.body };
  const enumFields = ['jenis_kelamin', 'agama', 'status'];
  for (const f of enumFields) {
    if (body[f] === '') body[f] = null;
  }
  if (body.jurusan_id === '') body.jurusan_id = null;
  if (body.kelas_id   === '') body.kelas_id   = null;
  // Unique fields: string kosong → null
  if (body.nisn === '') body.nisn = null;
  if (body.nis  === '') body.nis  = null;
  // Sinkron shortcut fields dari orang_tua jika tidak dikirim langsung
  if (orangTuaId) {
    const ot = req.body.orang_tua;
    if (!body.nama_ayah && ot.nama_ayah) body.nama_ayah = ot.nama_ayah;
    if (!body.nama_ibu  && ot.nama_ibu)  body.nama_ibu  = ot.nama_ibu;
    if (!body.hp_ortu   && ot.no_hp_ayah) body.hp_ortu  = ot.no_hp_ayah;
  }
  const siswa = await Siswa.create({ ...body, orang_tua_id: orangTuaId });
  await writeAuditLog({ userId: req.user.id, username: req.user.username, action: 'CREATE', resource: 'siswa', resourceId: siswa.id, description: `Siswa ${siswa.nama} dibuat`, newData: req.body });
  await syncEvent('siswa.created', siswa.toJSON());
  return created(res, siswa, 'Data siswa berhasil ditambahkan');
};

/**
 * Sanitasi data orang tua — string kosong → null, angka negatif → null
 */
const sanitizeOrangTua = (ot) => {
  const OT_ALLOWED = [
    'nama_ayah','no_hp_ayah','pekerjaan_ayah','penghasilan_ayah',
    'nama_ibu','no_hp_ibu','pekerjaan_ibu','penghasilan_ibu',
    'nama_wali','no_hp_wali','pekerjaan_wali','penghasilan_wali','alamat',
  ];
  const clean = {};
  for (const key of OT_ALLOWED) {
    if (ot[key] === undefined) continue;
    let val = ot[key];
    if (val === '') val = null;
    // penghasilan disimpan VARCHAR(50) — simpan string apa adanya
    if (['penghasilan_ayah','penghasilan_ibu','penghasilan_wali'].includes(key) && val !== null) {
      val = String(val).trim().substring(0, 50) || null;
    }
    clean[key] = val;
  }
  return clean;
};

const updateSiswa = async (req, res) => {
  const siswa = await findSiswaById(req.params.id);
  if (!siswa) return notFound(res, 'Data siswa tidak ditemukan');

  // Upsert tabel orang_tua jika ada data baru
  if (req.body.orang_tua) {
    const otData = sanitizeOrangTua(req.body.orang_tua);
    if (siswa.orang_tua_id) {
      // Update record yang sudah ada
      await OrangTua.update(otData, { where: { id: siswa.orang_tua_id } });
    } else {
      // Buat record baru dan kaitkan
      const ot = await OrangTua.create(otData);
      req.body.orang_tua_id = ot.id;
    }
    // Sinkron shortcut fields di tabel siswa
    const ot = req.body.orang_tua;
    if (!req.body.nama_ayah && ot.nama_ayah) req.body.nama_ayah = ot.nama_ayah;
    if (!req.body.nama_ibu  && ot.nama_ibu)  req.body.nama_ibu  = ot.nama_ibu;
    if (!req.body.hp_ortu   && ot.no_hp_ayah) req.body.hp_ortu  = ot.no_hp_ayah;
  }

  // Hanya ambil field yang valid untuk tabel siswa
  const allowed = [
    'nama', 'nisn', 'nis', 'jenis_kelamin', 'kelas_id', 'jurusan_id',
    'tahun_masuk', 'status', 'tempat_lahir', 'tanggal_lahir', 'agama',
    'no_hp', 'alamat', 'hp_ortu', 'nama_ayah', 'nama_ibu',
    'pernah_dapat_bantuan', 'email', 'orang_tua_id',
  ];
  const enumFields  = ['jenis_kelamin', 'agama', 'status'];
  const uniqueFields = ['nisn', 'nis'];
  const data = {};
  for (const key of allowed) {
    if (req.body[key] !== undefined) {
      let val = req.body[key];
      if (['jurusan_id', 'kelas_id', ...enumFields].includes(key)) {
        val = val === '' || val === null ? null : val;
      }
      if (uniqueFields.includes(key)) {
        val = val === '' || val === null ? null : val;
      }
      data[key] = val;
    }
  }
  const oldData = siswa.toJSON();
  await siswa.update(data);
  await writeAuditLog({ userId: req.user.id, username: req.user.username, action: 'UPDATE', resource: 'siswa', resourceId: siswa.id, description: `Siswa ${siswa.nama} diperbarui`, oldData, newData: data });
  await syncEvent('siswa.updated', siswa.toJSON());
  return success(res, siswa, 'Data siswa berhasil diperbarui');
};

const deleteSiswa = async (req, res) => {
  const siswa = await findSiswaById(req.params.id);
  if (!siswa) return notFound(res, 'Data siswa tidak ditemukan');
  await siswa.update({ status: 'Keluar' });
  await syncEvent('siswa.deleted', { id: siswa.id });
  return success(res, null, 'Data siswa berhasil dinonaktifkan');
};

// POST /master/siswa/:id/create-user
const createSiswaUser = async (req, res) => {
  const siswa = await findSiswaById(req.params.id);
  if (!siswa) return notFound(res, 'Data siswa tidak ditemukan');
  if (!siswa.nisn) return badRequest(res, 'Siswa belum memiliki NISN. Isi NISN terlebih dahulu');

  // Cek apakah akun sudah pernah dibuat
  const existing = await User.unscoped().findOne({ where: { siswa_id: siswa.id } });
  if (existing) return conflict(res, `Akun login sudah ada (username: ${existing.username})`);

  // Cari role 'siswa'
  const role = await Role.findOne({ where: { name: 'siswa' } });
  if (!role) return badRequest(res, "Role 'siswa' belum ada di sistem. Buat role siswa terlebih dahulu");

  const username = siswa.nisn.trim();
  const email    = `${username}@sdms.local`;
  const password = username; // password default = NISN

  // Pastikan username & email belum dipakai user lain
  const dupUser = await User.unscoped().findOne({ where: { [Op.or]: [{ username }, { email }] } });
  if (dupUser) return conflict(res, `Username ${username} sudah digunakan user lain`);

  const hashed = await hashPassword(password);
  const user = await User.create({
    username,
    email,
    full_name: siswa.nama,
    role_id:   role.id,
    password:  hashed,
    siswa_id:  siswa.id,
    is_active: true,
  });

  await writeAuditLog({
    userId: req.user.id, username: req.user.username,
    action: 'CREATE', resource: 'users', resourceId: user.id,
    description: `Akun siswa dibuat: ${username} (${siswa.nama})`,
  });

  return created(res, {
    username,
    full_name: siswa.nama,
    role: role.label || role.name,
    note: 'Password default: NISN — minta siswa segera ganti password',
  }, 'Akun login siswa berhasil dibuat');
};

// POST /master/siswa/bulk-create-user
// Buat akun login massal untuk banyak siswa sekaligus
const bulkCreateSiswaUser = async (req, res) => {
  const { ids } = req.body;
  if (!Array.isArray(ids) || ids.length === 0) {
    return badRequest(res, 'ids harus berupa array dan tidak boleh kosong');
  }

  // Cari role 'siswa' sekali saja
  const role = await Role.findOne({ where: { name: 'siswa' } });
  if (!role) return badRequest(res, "Role 'siswa' belum ada di sistem. Buat role siswa terlebih dahulu");

  const results = { berhasil: [], gagal: [] };

  for (const id of ids) {
    const siswa = await findSiswaById(id);
    if (!siswa) { results.gagal.push({ id, alasan: 'Siswa tidak ditemukan' }); continue; }
    if (!siswa.nisn) { results.gagal.push({ id, nama: siswa.nama, alasan: 'Belum punya NISN' }); continue; }

    const username = siswa.nisn.trim();
    const email    = `${username}@sdms.local`;
    const password = username; // password default = NISN

    // Cek akun sudah ada (linked ke siswa ini)
    const existBySiswa = await User.unscoped().findOne({ where: { siswa_id: siswa.id } });
    if (existBySiswa) { results.gagal.push({ id, nama: siswa.nama, alasan: `Akun sudah ada (${existBySiswa.username})` }); continue; }

    // Cek username/email bentrok user lain
    const existByLogin = await User.unscoped().findOne({ where: { [Op.or]: [{ username }, { email }] } });
    if (existByLogin) { results.gagal.push({ id, nama: siswa.nama, alasan: `Username ${username} sudah dipakai user lain` }); continue; }

    try {
      const hashed = await hashPassword(password);
      await User.create({
        username, email,
        full_name: siswa.nama,
        role_id:   role.id,
        password:  hashed,
        siswa_id:  siswa.id,
        is_active: true,
      });
      results.berhasil.push({ id, nama: siswa.nama, username });
    } catch (e) {
      results.gagal.push({ id, nama: siswa.nama, alasan: e.message });
    }
  }

  await writeAuditLog({
    userId: req.user.id, username: req.user.username,
    action: 'BULK_CREATE', resource: 'users',
    description: `Bulk create akun siswa: ${results.berhasil.length} berhasil, ${results.gagal.length} gagal`,
  });

  return success(res, results,
    `${results.berhasil.length} akun berhasil dibuat, ${results.gagal.length} gagal`
  );
};

// POST /master/siswa/:id/reset-password
// Reset password akun siswa ke default NISN (username)
const resetSiswaPassword = async (req, res) => {
  const siswa = await findSiswaById(req.params.id);
  if (!siswa) return notFound(res, 'Data siswa tidak ditemukan');

  const userAkun = await User.unscoped().findOne({ where: { siswa_id: siswa.id } });
  if (!userAkun) return notFound(res, 'Siswa ini belum memiliki akun login');

  const newPassword = req.body.new_password || userAkun.username;
  const hashed = await hashPassword(newPassword);
  await userAkun.update({ password: hashed, password_changed_at: new Date() });

  await writeAuditLog({
    userId: req.user.id, username: req.user.username,
    action: 'UPDATE', resource: 'users', resourceId: userAkun.id,
    description: `Password siswa ${siswa.nama} (${userAkun.username}) direset oleh ${req.user.username}`,
  });

  return success(res, { username: userAkun.username }, `Password akun ${userAkun.username} berhasil direset`);
};

// POST /master/siswa/bulk-reset-password
// Reset password massal akun siswa ke default NISN (username)
const bulkResetSiswaPassword = async (req, res) => {
  const { ids } = req.body;
  if (!Array.isArray(ids) || ids.length === 0) {
    return badRequest(res, 'ids harus berupa array dan tidak boleh kosong');
  }

  const newPassword = req.body.new_password; // kosong = reset ke username (NISN) masing-masing
  const results = { berhasil: [], gagal: [] };

  for (const id of ids) {
    const siswa = await findSiswaById(id);
    if (!siswa) { results.gagal.push({ id, alasan: 'Siswa tidak ditemukan' }); continue; }

    const userAkun = await User.unscoped().findOne({ where: { siswa_id: siswa.id } });
    if (!userAkun) { results.gagal.push({ id, nama: siswa.nama, alasan: 'Belum punya akun login' }); continue; }

    try {
      const pwd = newPassword || userAkun.username; // default = NISN
      const hashed = await hashPassword(pwd);
      await userAkun.update({ password: hashed, password_changed_at: new Date() });
      results.berhasil.push({ id, nama: siswa.nama, username: userAkun.username });
    } catch (e) {
      results.gagal.push({ id, nama: siswa.nama, alasan: e.message });
    }
  }

  await writeAuditLog({
    userId: req.user.id, username: req.user.username,
    action: 'BULK_UPDATE', resource: 'users',
    description: `Bulk reset password siswa: ${results.berhasil.length} berhasil, ${results.gagal.length} gagal`,
  });

  return success(res, results,
    `${results.berhasil.length} password berhasil direset, ${results.gagal.length} gagal`
  );
};

// ============================================================
// PEGAWAI
// ============================================================
const getPegawai = async (req, res) => {
  const { page = 1, limit = 10, search = '' } = req.query;
  const { limit: lim, offset } = getPagination(page, limit);
  const where = { is_active: true };
  if (search) where[Op.or] = [{ nama: { [Op.like]: `%${search}%` } }, { nip: { [Op.like]: `%${search}%` } }];
  const { count, rows } = await Pegawai.findAndCountAll({
    where, limit: lim, offset,
    include: [{ association: 'user', attributes: ['id', 'username', 'is_active'] }],
    order: [['nama', 'ASC']],
  });
  return paginated(res, rows, { total: count, page: parseInt(page), limit: lim });
};

const createPegawai = async (req, res) => {
  const pegawai = await Pegawai.create(req.body);
  await writeAuditLog({ userId: req.user.id, username: req.user.username, action: 'CREATE', resource: 'pegawai', resourceId: pegawai.id, description: `Pegawai ${pegawai.nama} dibuat` });
  syncEvent('pegawai.created', pegawai.toJSON());
  return created(res, pegawai, 'Data pegawai berhasil ditambahkan');
};

const updatePegawai = async (req, res) => {
  const pegawai = await Pegawai.findByPk(req.params.id);
  if (!pegawai) return notFound(res, 'Data pegawai tidak ditemukan');
  await pegawai.update(req.body);
  await writeAuditLog({ userId: req.user.id, username: req.user.username, action: 'UPDATE', resource: 'pegawai', resourceId: pegawai.id, description: `Pegawai ${pegawai.nama} diperbarui` });
  syncEvent('pegawai.updated', pegawai.toJSON());
  return success(res, pegawai, 'Data pegawai berhasil diperbarui');
};

const deletePegawai = async (req, res) => {
  const pegawai = await Pegawai.findByPk(req.params.id);
  if (!pegawai) return notFound(res, 'Data pegawai tidak ditemukan');
  await pegawai.update({ is_active: false });
  syncEvent('pegawai.deleted', { id: pegawai.id });
  return success(res, null, 'Data pegawai berhasil dinonaktifkan');
};

// ============================================================
// JURUSAN
// ============================================================
const getJurusan = async (req, res) => {
  const jurusan = await Jurusan.findAll({ where: { is_active: true }, include: [{ association: 'kepalaJurusan', attributes: ['id', 'nama'] }], order: [['nama', 'ASC']] });
  return success(res, jurusan);
};

const createJurusan = async (req, res) => {
  const dup = await Jurusan.findOne({ where: { kode: req.body.kode } });
  if (dup) return conflict(res, 'Kode jurusan sudah ada');
  const jurusan = await Jurusan.create(req.body);
  return created(res, jurusan, 'Jurusan berhasil ditambahkan');
};

const updateJurusan = async (req, res) => {
  const { Op } = require('sequelize');
  const jurusan = await Jurusan.findByPk(req.params.id);
  if (!jurusan) return notFound(res, 'Jurusan tidak ditemukan');

  // Cek duplikat kode jika kode berubah
  if (req.body.kode && req.body.kode !== jurusan.kode) {
    const dup = await Jurusan.findOne({
      where: { kode: req.body.kode, id: { [Op.ne]: jurusan.id } }
    });
    if (dup) return conflict(res, `Kode jurusan '${req.body.kode}' sudah digunakan`);
  }

  const oldKode = jurusan.kode;
  await jurusan.update(req.body);
  await writeAuditLog({
    userId: req.user.id, username: req.user.username,
    action: 'UPDATE', resource: 'jurusan', resourceId: jurusan.id,
    description: `Jurusan ${oldKode} diperbarui${req.body.kode && req.body.kode !== oldKode ? ` (kode: ${oldKode} → ${req.body.kode})` : ''}`,
    newData: req.body,
  });
  return success(res, jurusan, 'Jurusan berhasil diperbarui');
};

// ============================================================
// KELAS
// ============================================================
const getKelas = async (req, res) => {
  const { tahun_pelajaran_id } = req.query;
  const where = { is_active: true };
  if (tahun_pelajaran_id) where.tahun_pelajaran_id = tahun_pelajaran_id;
  const kelas = await Kelas.findAll({
    where,
    include: [
      { association: 'jurusan', attributes: ['id', 'kode', 'nama'] },
      { association: 'waliKelas', attributes: ['id', 'nama'] },
      { association: 'tahunPelajaran', attributes: ['id', 'nama'] },
    ],
    order: [['nama', 'ASC']],
  });
  return success(res, kelas);
};

const createKelas = async (req, res) => {
  const kelas = await Kelas.create(req.body);
  syncEvent('kelas.created', kelas.toJSON());
  return created(res, kelas, 'Kelas berhasil dibuat');
};

// POST /master/kelas/salin-struktur
// Body: { dari_tahun_pelajaran_id, ke_tahun_pelajaran_id, salin_wali_kelas }
const salinStrukturKelas = async (req, res) => {
  const { dari_tahun_pelajaran_id, ke_tahun_pelajaran_id, salin_wali_kelas = true } = req.body;
  if (!dari_tahun_pelajaran_id || !ke_tahun_pelajaran_id)
    return badRequest(res, 'dari_tahun_pelajaran_id dan ke_tahun_pelajaran_id wajib diisi');
  if (dari_tahun_pelajaran_id === ke_tahun_pelajaran_id)
    return badRequest(res, 'Tahun pelajaran asal dan tujuan tidak boleh sama');

  const tpTujuan = await TahunPelajaran.findByPk(ke_tahun_pelajaran_id);
  if (!tpTujuan) return notFound(res, 'Tahun pelajaran tujuan tidak ditemukan');

  // Ambil semua kelas dari TP asal
  const kelasAsal = await Kelas.findAll({
    where: { tahun_pelajaran_id: dari_tahun_pelajaran_id, is_active: true },
  });
  if (kelasAsal.length === 0)
    return badRequest(res, 'Tidak ada kelas aktif di tahun pelajaran asal');

  const results = { dibuat: [], dilewati: [] };

  for (const k of kelasAsal) {
    // Cek apakah kelas dengan nama + tingkat + jurusan + TP tujuan sudah ada
    const existing = await Kelas.findOne({
      where: {
        nama: k.nama,
        tingkat: k.tingkat,
        tahun_pelajaran_id: ke_tahun_pelajaran_id,
      },
    });
    if (existing) {
      results.dilewati.push({ nama: k.nama, alasan: 'Sudah ada di tahun pelajaran tujuan' });
      continue;
    }

    const kelasBaruData = {
      nama:               k.nama,
      tingkat:            k.tingkat,
      jurusan_id:         k.jurusan_id,
      tahun_pelajaran_id: ke_tahun_pelajaran_id,
      kapasitas:          k.kapasitas,
      ruangan:            k.ruangan,
      wali_kelas_id:      salin_wali_kelas ? k.wali_kelas_id : null,
    };

    const kelasBaru = await Kelas.create(kelasBaruData);
    syncEvent('kelas.created', kelasBaru.toJSON());
    results.dibuat.push({ id: kelasBaru.id, nama: kelasBaru.nama, tingkat: kelasBaru.tingkat });
  }

  await writeAuditLog({
    userId: req.user.id, username: req.user.username,
    action: 'BULK_CREATE', resource: 'kelas',
    description: `Salin struktur kelas ke TP ${tpTujuan.nama}: ${results.dibuat.length} dibuat, ${results.dilewati.length} dilewati`,
  });

  return success(res, results, `${results.dibuat.length} kelas berhasil disalin ke ${tpTujuan.nama}`);
};

const updateKelas = async (req, res) => {
  const kelas = await Kelas.findByPk(req.params.id);
  if (!kelas) return notFound(res, 'Kelas tidak ditemukan');
  // Hanya ambil field yang valid, bersihkan nested objects & convert empty string ke null
  const allowed = ['nama', 'tingkat', 'jurusan_id', 'wali_kelas_id', 'tahun_pelajaran_id', 'kapasitas', 'ruangan', 'is_active'];
  const data = {};
  for (const key of allowed) {
    if (req.body[key] !== undefined) {
      // FK fields: empty string → null
      if (['jurusan_id', 'wali_kelas_id', 'tahun_pelajaran_id'].includes(key)) {
        data[key] = req.body[key] || null;
      } else {
        data[key] = req.body[key];
      }
    }
  }
  const oldData = kelas.toJSON();
  await kelas.update(data);
  await writeAuditLog({ userId: req.user.id, username: req.user.username, action: 'UPDATE', resource: 'kelas', resourceId: kelas.id, description: `Kelas ${kelas.nama} diperbarui`, oldData, newData: data });
  syncEvent('kelas.updated', kelas.toJSON());
  return success(res, kelas, 'Kelas berhasil diperbarui');
};

// ============================================================
// MATA PELAJARAN
// ============================================================
const getMapel = async (req, res) => {
  const { jurusan_id } = req.query;
  const where = { is_active: true };
  if (jurusan_id) where[Op.or] = [{ jurusan_id }, { jurusan_id: null }];
  const mapel = await MataPelajaran.findAll({ where, include: [{ association: 'jurusan', attributes: ['id', 'kode', 'nama'] }], order: [['nama', 'ASC']] });
  return success(res, mapel);
};

const createMapel = async (req, res) => {
  const dup = await MataPelajaran.findOne({ where: { kode: req.body.kode } });
  if (dup) return conflict(res, 'Kode mata pelajaran sudah ada');
  // Sanitasi: ubah string kosong ke null untuk field ENUM dan FK
  const data = { ...req.body };
  if (data.kelompok   === '' || data.kelompok   === '--') data.kelompok   = null;
  if (data.jurusan_id === '' || data.jurusan_id === 'Semua') data.jurusan_id = null;
  if (data.jam_per_minggu === '' || data.jam_per_minggu === 0) data.jam_per_minggu = null;
  const mapel = await MataPelajaran.create(data);
  syncEvent('mapel.created', mapel.toJSON());
  return created(res, mapel, 'Mata pelajaran berhasil ditambahkan');
};

const updateMapel = async (req, res) => {
  const mapel = await MataPelajaran.findByPk(req.params.id);
  if (!mapel) return notFound(res, 'Mata pelajaran tidak ditemukan');
  // Sanitasi: ubah string kosong ke null untuk field ENUM dan FK
  const data = { ...req.body };
  if (data.kelompok   === '' || data.kelompok   === '--') data.kelompok   = null;
  if (data.jurusan_id === '' || data.jurusan_id === 'Semua') data.jurusan_id = null;
  if (data.jam_per_minggu === '' || data.jam_per_minggu === 0) data.jam_per_minggu = null;
  await mapel.update(data);
  syncEvent('mapel.updated', mapel.toJSON());
  return success(res, mapel, 'Mata pelajaran berhasil diperbarui');
};

// ============================================================
// TAHUN PELAJARAN & SEMESTER
// ============================================================
const getTahunPelajaran = async (req, res) => {
  const list = await TahunPelajaran.findAll({ include: ['semester'], order: [['nama', 'DESC']] });
  return success(res, list);
};

const createTahunPelajaran = async (req, res) => {
  const dup = await TahunPelajaran.findOne({ where: { nama: req.body.nama } });
  if (dup) return conflict(res, 'Tahun pelajaran sudah ada');
  // Jika is_aktif true, nonaktifkan yang lain
  if (req.body.is_aktif) await TahunPelajaran.update({ is_aktif: false }, { where: {} });
  const tp = await TahunPelajaran.create(req.body);
  return created(res, tp, 'Tahun pelajaran berhasil dibuat');
};

const setTahunAktif = async (req, res) => {
  await TahunPelajaran.update({ is_aktif: false }, { where: {} });
  await TahunPelajaran.update({ is_aktif: true }, { where: { id: req.params.id } });
  return success(res, null, 'Tahun pelajaran aktif berhasil diubah');
};

const getSemester = async (req, res) => {
  const { tahun_pelajaran_id } = req.query;
  const where = tahun_pelajaran_id ? { tahun_pelajaran_id } : {};
  const list = await Semester.findAll({ where, include: ['tahunPelajaran'], order: [['tanggal_mulai', 'ASC']] });
  return success(res, list);
};

const createSemester = async (req, res) => {
  if (req.body.is_aktif) {
    await Semester.update({ is_aktif: false }, { where: { tahun_pelajaran_id: req.body.tahun_pelajaran_id } });
  }
  const semester = await Semester.create(req.body);
  return created(res, semester, 'Semester berhasil dibuat');
};

const updateTahunPelajaran = async (req, res) => {
  const tp = await TahunPelajaran.findByPk(req.params.id);
  if (!tp) return notFound(res, 'Tahun pelajaran tidak ditemukan');
  // Kalau set aktif, nonaktifkan yang lain dulu
  if (req.body.is_aktif) await TahunPelajaran.update({ is_aktif: false }, { where: {} });
  await tp.update(req.body);
  return success(res, tp, 'Tahun pelajaran berhasil diperbarui');
};

const deleteTahunPelajaran = async (req, res) => {
  const tp = await TahunPelajaran.findByPk(req.params.id);
  if (!tp) return notFound(res, 'Tahun pelajaran tidak ditemukan');
  if (tp.is_aktif) return badRequest(res, 'Tidak bisa menghapus tahun pelajaran yang sedang aktif');
  // Cek apakah ada kelas yang menggunakan tahun pelajaran ini
  const kelasCount = await Kelas.count({ where: { tahun_pelajaran_id: tp.id, is_active: true } });
  if (kelasCount > 0) return badRequest(res, `Tidak bisa menghapus — masih ada ${kelasCount} kelas aktif`);
  await tp.destroy();
  return success(res, null, 'Tahun pelajaran berhasil dihapus');
};

const updateSemester = async (req, res) => {
  const sem = await Semester.findByPk(req.params.id);
  if (!sem) return notFound(res, 'Semester tidak ditemukan');
  if (req.body.is_aktif) {
    await Semester.update({ is_aktif: false }, { where: { tahun_pelajaran_id: sem.tahun_pelajaran_id } });
  }
  await sem.update(req.body);
  return success(res, sem, 'Semester berhasil diperbarui');
};

const deleteSemester = async (req, res) => {
  const sem = await Semester.findByPk(req.params.id);
  if (!sem) return notFound(res, 'Semester tidak ditemukan');
  if (sem.is_aktif) return badRequest(res, 'Tidak bisa menghapus semester yang sedang aktif');
  await sem.destroy();
  return success(res, null, 'Semester berhasil dihapus');
};

// ============================================================
// KALENDER AKADEMIK
// ============================================================
const getKalender = async (req, res) => {
  const { tahun_pelajaran_id } = req.query;
  const where = tahun_pelajaran_id ? { tahun_pelajaran_id } : {};
  const list = await KalenderAkademik.findAll({ where, order: [['tanggal_mulai', 'ASC']] });
  return success(res, list);
};

const createKalender = async (req, res) => {
  const item = await KalenderAkademik.create(req.body);
  return created(res, item, 'Kegiatan kalender berhasil ditambahkan');
};

const updateKalender = async (req, res) => {
  const item = await KalenderAkademik.findByPk(req.params.id);
  if (!item) return notFound(res, 'Data kalender tidak ditemukan');
  await item.update(req.body);
  return success(res, item, 'Kalender berhasil diperbarui');
};

const deleteKalender = async (req, res) => {
  const item = await KalenderAkademik.findByPk(req.params.id);
  if (!item) return notFound(res, 'Data kalender tidak ditemukan');
  await item.destroy();
  return success(res, null, 'Kalender berhasil dihapus');
};

// ============================================================
// BULK DELETE
// ============================================================

/**
 * Helper: validasi array ids dari request body
 */
const getIds = (req, res) => {
  const { ids } = req.body;
  if (!Array.isArray(ids) || ids.length === 0) {
    badRequest(res, 'ids harus berupa array dan tidak boleh kosong');
    return null;
  }
  return ids;
};

const bulkDeleteGuru = async (req, res) => {
  const ids = getIds(req, res); if (!ids) return;
  // Hard delete — hapus permanen dari database
  await Guru.destroy({ where: { id: ids } });
  ids.forEach(id => syncEvent('guru.deleted', { id }));
  await writeAuditLog({ userId: req.user.id, username: req.user.username, action: 'BULK_DELETE', resource: 'guru', description: `Bulk delete permanen ${ids.length} guru` });
  return success(res, { deleted: ids.length }, `${ids.length} guru berhasil dihapus permanen`);
};

const bulkDeleteSiswa = async (req, res) => {
  const ids = getIds(req, res); if (!ids) return;
  await Siswa.destroy({ where: { id: ids } });
  ids.forEach(id => syncEvent('siswa.deleted', { id }));
  await writeAuditLog({ userId: req.user.id, username: req.user.username, action: 'BULK_DELETE', resource: 'siswa', description: `Bulk delete permanen ${ids.length} siswa` });
  return success(res, { deleted: ids.length }, `${ids.length} siswa berhasil dihapus permanen`);
};

const bulkDeletePegawai = async (req, res) => {
  const ids = getIds(req, res); if (!ids) return;
  await Pegawai.destroy({ where: { id: ids } });
  ids.forEach(id => syncEvent('pegawai.deleted', { id }));
  await writeAuditLog({ userId: req.user.id, username: req.user.username, action: 'BULK_DELETE', resource: 'pegawai', description: `Bulk delete permanen ${ids.length} pegawai` });
  return success(res, { deleted: ids.length }, `${ids.length} pegawai berhasil dihapus permanen`);
};

const bulkDeleteJurusan = async (req, res) => {
  const ids = getIds(req, res); if (!ids) return;
  await Jurusan.destroy({ where: { id: ids } });
  await writeAuditLog({ userId: req.user.id, username: req.user.username, action: 'BULK_DELETE', resource: 'jurusan', description: `Bulk delete permanen ${ids.length} jurusan` });
  return success(res, { deleted: ids.length }, `${ids.length} jurusan berhasil dihapus permanen`);
};

const bulkDeleteKelas = async (req, res) => {
  const ids = getIds(req, res); if (!ids) return;
  await Kelas.destroy({ where: { id: ids } });
  await writeAuditLog({ userId: req.user.id, username: req.user.username, action: 'BULK_DELETE', resource: 'kelas', description: `Bulk delete permanen ${ids.length} kelas` });
  return success(res, { deleted: ids.length }, `${ids.length} kelas berhasil dihapus permanen`);
};

const bulkDeleteMapel = async (req, res) => {
  const ids = getIds(req, res); if (!ids) return;
  await MataPelajaran.destroy({ where: { id: ids } });
  await writeAuditLog({ userId: req.user.id, username: req.user.username, action: 'BULK_DELETE', resource: 'mapel', description: `Bulk delete permanen ${ids.length} mapel` });
  return success(res, { deleted: ids.length }, `${ids.length} mata pelajaran berhasil dihapus permanen`);
};

// ============================================================
// GURU — AKUN LOGIN
// ============================================================

// POST /master/guru/:id/create-user
const createGuruUser = async (req, res) => {
  const { Op } = require('sequelize');
  const guru = await Guru.findByPk(req.params.id);
  if (!guru) return notFound(res, 'Data guru tidak ditemukan');
  if (!guru.nip && !guru.niy) return badRequest(res, 'Guru belum memiliki NIP/NIY. Isi NIP/NIY terlebih dahulu');

  const existing = await User.unscoped().findOne({ where: { guru_id: guru.id } });
  if (existing) return conflict(res, `Akun login sudah ada (username: ${existing.username})`);

  const role = await Role.findOne({ where: { name: 'guru' } });
  if (!role) return badRequest(res, "Role 'guru' belum ada di sistem");

  const username = (guru.nip || guru.niy).trim();
  const email    = `${username}@sekolah.sch.id`;
  const password = username; // password default = NIP/NIY

  const dupUser = await User.unscoped().findOne({ where: { [Op.or]: [{ username }, { email }] } });
  if (dupUser) return conflict(res, `Username ${username} sudah digunakan user lain`);

  const hashed = await hashPassword(password);
  const user = await User.create({
    username,
    email,
    full_name: guru.nama,
    role_id:   role.id,
    password:  hashed,
    guru_id:   guru.id,
    is_active: true,
  });

  await writeAuditLog({
    userId: req.user.id, username: req.user.username,
    action: 'CREATE', resource: 'users', resourceId: user.id,
    description: `Akun guru dibuat: ${username} (${guru.nama})`,
  });

  return created(res, {
    username,
    full_name: guru.nama,
    role: role.label || role.name,
    note: 'Password default = NIP/NIY — minta guru segera ganti password',
  }, 'Akun login guru berhasil dibuat');
};

// POST /master/guru/bulk-create-user
const bulkCreateGuruUser = async (req, res) => {
  const { Op } = require('sequelize');
  const { ids } = req.body;
  if (!Array.isArray(ids) || ids.length === 0) return badRequest(res, 'ids harus berupa array');

  const role = await Role.findOne({ where: { name: 'guru' } });
  if (!role) return badRequest(res, "Role 'guru' belum ada di sistem");

  const results  = { berhasil: [], gagal: [] };

  for (const id of ids) {
    const guru = await Guru.findByPk(id);
    if (!guru) { results.gagal.push({ id, alasan: 'Guru tidak ditemukan' }); continue; }
    if (!guru.nip && !guru.niy) { results.gagal.push({ id, nama: guru.nama, alasan: 'Belum punya NIP/NIY' }); continue; }

    const username = (guru.nip || guru.niy).trim();
    const email    = `${username}@sekolah.sch.id`;
    const password = username; // password default = NIP/NIY

    const existByGuru = await User.unscoped().findOne({ where: { guru_id: guru.id } });
    if (existByGuru) { results.gagal.push({ id, nama: guru.nama, alasan: `Akun sudah ada (${existByGuru.username})` }); continue; }

    const existByLogin = await User.unscoped().findOne({ where: { [Op.or]: [{ username }, { email }] } });
    if (existByLogin) { results.gagal.push({ id, nama: guru.nama, alasan: `Username ${username} sudah dipakai` }); continue; }

    try {
      const hashed = await hashPassword(password);
      await User.create({ username, email, full_name: guru.nama, role_id: role.id, password: hashed, guru_id: guru.id, is_active: true });
      results.berhasil.push({ id, nama: guru.nama, username });
    } catch (e) {
      results.gagal.push({ id, nama: guru.nama, alasan: e.message });
    }
  }

  await writeAuditLog({
    userId: req.user.id, username: req.user.username,
    action: 'BULK_CREATE', resource: 'users',
    description: `Bulk create akun guru: ${results.berhasil.length} berhasil, ${results.gagal.length} gagal`,
  });

  return success(res, results, `${results.berhasil.length} akun berhasil dibuat, ${results.gagal.length} gagal`);
};

// POST /master/guru/:id/reset-password
const resetGuruPassword = async (req, res) => {
  const guru = await Guru.findByPk(req.params.id);
  if (!guru) return notFound(res, 'Data guru tidak ditemukan');

  const userAkun = await User.unscoped().findOne({ where: { guru_id: guru.id } });
  if (!userAkun) return notFound(res, 'Guru ini belum memiliki akun login');

  // Default reset = NIP/NIY (username), bukan smkn1kras
  const newPassword = req.body.new_password || userAkun.username;
  const hashed = await hashPassword(newPassword);
  await userAkun.update({ password: hashed, password_changed_at: new Date() });

  await writeAuditLog({
    userId: req.user.id, username: req.user.username,
    action: 'UPDATE', resource: 'users', resourceId: userAkun.id,
    description: `Password guru ${guru.nama} (${userAkun.username}) direset oleh ${req.user.username}`,
  });

  return success(res, { username: userAkun.username }, `Password akun ${userAkun.username} berhasil direset`);
};

// POST /master/guru/bulk-reset-password
const bulkResetGuruPassword = async (req, res) => {
  const { ids } = req.body;
  if (!Array.isArray(ids) || ids.length === 0) return badRequest(res, 'ids harus berupa array');

  const newPassword = req.body.new_password; // kosong = reset ke username (NIP) masing-masing
  const results = { berhasil: [], gagal: [] };

  for (const id of ids) {
    const guru = await Guru.findByPk(id);
    if (!guru) { results.gagal.push({ id, alasan: 'Guru tidak ditemukan' }); continue; }

    const userAkun = await User.unscoped().findOne({ where: { guru_id: guru.id } });
    if (!userAkun) { results.gagal.push({ id, nama: guru.nama, alasan: 'Belum punya akun login' }); continue; }

    try {
      const pwd = newPassword || userAkun.username; // default = NIP
      const hashed = await hashPassword(pwd);
      await userAkun.update({ password: hashed, password_changed_at: new Date() });
      results.berhasil.push({ id, nama: guru.nama, username: userAkun.username });
    } catch (e) {
      results.gagal.push({ id, nama: guru.nama, alasan: e.message });
    }
  }

  await writeAuditLog({
    userId: req.user.id, username: req.user.username,
    action: 'BULK_UPDATE', resource: 'users',
    description: `Bulk reset password guru: ${results.berhasil.length} berhasil, ${results.gagal.length} gagal`,
  });

  return success(res, results, `${results.berhasil.length} password berhasil direset, ${results.gagal.length} gagal`);
};

// ============================================================
// PEGAWAI — AKUN LOGIN
// ============================================================

// POST /master/pegawai/:id/create-user
const createPegawaiUser = async (req, res) => {
  const { Op } = require('sequelize');
  const pegawai = await Pegawai.findByPk(req.params.id);
  if (!pegawai) return notFound(res, 'Data pegawai tidak ditemukan');
  if (!pegawai.nip) return badRequest(res, 'Pegawai belum memiliki NIP. Isi NIP terlebih dahulu');

  const existing = await User.unscoped().findOne({ where: { pegawai_id: pegawai.id } });
  if (existing) return conflict(res, `Akun login sudah ada (username: ${existing.username})`);

  const role = await Role.findOne({ where: { name: 'pegawai' } });
  if (!role) return badRequest(res, "Role 'pegawai' belum ada di sistem");

  const username = pegawai.nip.trim();
  const email    = `${username}@sekolah.sch.id`;
  const password = username; // password default = NIP

  const dupUser = await User.unscoped().findOne({ where: { [Op.or]: [{ username }, { email }] } });
  if (dupUser) return conflict(res, `Username ${username} sudah digunakan user lain`);

  const hashed = await hashPassword(password);
  const user = await User.create({
    username,
    email,
    full_name: pegawai.nama,
    role_id:   role.id,
    password:  hashed,
    pegawai_id: pegawai.id,
    is_active: true,
  });

  await writeAuditLog({
    userId: req.user.id, username: req.user.username,
    action: 'CREATE', resource: 'users', resourceId: user.id,
    description: `Akun pegawai dibuat: ${username} (${pegawai.nama})`,
  });

  return created(res, {
    username,
    full_name: pegawai.nama,
    role: role.label || role.name,
    note: 'Password default = NIP — minta pegawai segera ganti password',
  }, 'Akun login pegawai berhasil dibuat');
};

// POST /master/pegawai/bulk-create-user
const bulkCreatePegawaiUser = async (req, res) => {
  const { Op } = require('sequelize');
  const { ids } = req.body;
  if (!Array.isArray(ids) || ids.length === 0) return badRequest(res, 'ids harus berupa array');

  const role = await Role.findOne({ where: { name: 'pegawai' } });
  if (!role) return badRequest(res, "Role 'pegawai' belum ada di sistem");

  const results  = { berhasil: [], gagal: [] };

  for (const id of ids) {
    const pegawai = await Pegawai.findByPk(id);
    if (!pegawai) { results.gagal.push({ id, alasan: 'Pegawai tidak ditemukan' }); continue; }
    if (!pegawai.nip) { results.gagal.push({ id, nama: pegawai.nama, alasan: 'Belum punya NIP' }); continue; }

    const username = pegawai.nip.trim();
    const email    = `${username}@sekolah.sch.id`;
    const password = username; // password default = NIP

    const existByPegawai = await User.unscoped().findOne({ where: { pegawai_id: pegawai.id } });
    if (existByPegawai) { results.gagal.push({ id, nama: pegawai.nama, alasan: `Akun sudah ada (${existByPegawai.username})` }); continue; }

    const existByLogin = await User.unscoped().findOne({ where: { [Op.or]: [{ username }, { email }] } });
    if (existByLogin) { results.gagal.push({ id, nama: pegawai.nama, alasan: `Username ${username} sudah dipakai` }); continue; }

    try {
      const hashed = await hashPassword(password);
      await User.create({ username, email, full_name: pegawai.nama, role_id: role.id, password: hashed, pegawai_id: pegawai.id, is_active: true });
      results.berhasil.push({ id, nama: pegawai.nama, username });
    } catch (e) {
      results.gagal.push({ id, nama: pegawai.nama, alasan: e.message });
    }
  }

  await writeAuditLog({
    userId: req.user.id, username: req.user.username,
    action: 'BULK_CREATE', resource: 'users',
    description: `Bulk create akun pegawai: ${results.berhasil.length} berhasil, ${results.gagal.length} gagal`,
  });

  return success(res, results, `${results.berhasil.length} akun berhasil dibuat, ${results.gagal.length} gagal`);
};

// POST /master/pegawai/:id/reset-password
const resetPegawaiPassword = async (req, res) => {
  const pegawai = await Pegawai.findByPk(req.params.id);
  if (!pegawai) return notFound(res, 'Data pegawai tidak ditemukan');

  const userAkun = await User.unscoped().findOne({ where: { pegawai_id: pegawai.id } });
  if (!userAkun) return notFound(res, 'Pegawai ini belum memiliki akun login');

  // Default reset = NIP (username)
  const newPassword = req.body.new_password || userAkun.username;
  const hashed = await hashPassword(newPassword);
  await userAkun.update({ password: hashed, password_changed_at: new Date() });

  await writeAuditLog({
    userId: req.user.id, username: req.user.username,
    action: 'UPDATE', resource: 'users', resourceId: userAkun.id,
    description: `Password pegawai ${pegawai.nama} (${userAkun.username}) direset oleh ${req.user.username}`,
  });

  return success(res, { username: userAkun.username }, `Password akun ${userAkun.username} berhasil direset`);
};

// POST /master/pegawai/bulk-reset-password
const bulkResetPegawaiPassword = async (req, res) => {
  const { ids } = req.body;
  if (!Array.isArray(ids) || ids.length === 0) return badRequest(res, 'ids harus berupa array');

  const newPassword = req.body.new_password; // kosong = reset ke username (NIP) masing-masing
  const results = { berhasil: [], gagal: [] };

  for (const id of ids) {
    const pegawai = await Pegawai.findByPk(id);
    if (!pegawai) { results.gagal.push({ id, alasan: 'Pegawai tidak ditemukan' }); continue; }

    const userAkun = await User.unscoped().findOne({ where: { pegawai_id: pegawai.id } });
    if (!userAkun) { results.gagal.push({ id, nama: pegawai.nama, alasan: 'Belum punya akun login' }); continue; }

    try {
      const pwd = newPassword || userAkun.username; // default = NIP
      const hashed = await hashPassword(pwd);
      await userAkun.update({ password: hashed, password_changed_at: new Date() });
      results.berhasil.push({ id, nama: pegawai.nama, username: userAkun.username });
    } catch (e) {
      results.gagal.push({ id, nama: pegawai.nama, alasan: e.message });
    }
  }

  await writeAuditLog({
    userId: req.user.id, username: req.user.username,
    action: 'BULK_UPDATE', resource: 'users',
    description: `Bulk reset password pegawai: ${results.berhasil.length} berhasil, ${results.gagal.length} gagal`,
  });

  return success(res, results, `${results.berhasil.length} password berhasil direset, ${results.gagal.length} gagal`);
};

// ============================================================
// NAIK KELAS MASSAL
// POST /master/siswa/naik-kelas
// Body: { mapping: [{ dari_kelas_id, ke_kelas_id }, ...] }
// ============================================================
const naikKelasMassal = async (req, res) => {
  const { mapping } = req.body;
  if (!Array.isArray(mapping) || mapping.length === 0)
    return badRequest(res, 'mapping harus berupa array [{ dari_kelas_id, ke_kelas_id }]');

  const results = { berhasil: [], gagal: [], total_siswa: 0 };

  for (const item of mapping) {
    const { dari_kelas_id, ke_kelas_id } = item;
    if (!dari_kelas_id || !ke_kelas_id) {
      results.gagal.push({ dari_kelas_id, ke_kelas_id, alasan: 'dari_kelas_id dan ke_kelas_id wajib diisi' });
      continue;
    }

    const kelasAsal   = await Kelas.findByPk(dari_kelas_id);
    const kelasTujuan = await Kelas.findByPk(ke_kelas_id);
    if (!kelasAsal)   { results.gagal.push({ dari_kelas_id, ke_kelas_id, alasan: 'Kelas asal tidak ditemukan' }); continue; }
    if (!kelasTujuan) { results.gagal.push({ dari_kelas_id, ke_kelas_id, alasan: 'Kelas tujuan tidak ditemukan' }); continue; }

    // Ambil semua siswa aktif di kelas asal
    const siswaDiKelas = await Siswa.findAll({ where: { kelas_id: dari_kelas_id, status: 'Aktif' } });
    if (siswaDiKelas.length === 0) {
      results.gagal.push({ dari: kelasAsal.nama, ke: kelasTujuan.nama, alasan: 'Tidak ada siswa aktif di kelas ini' });
      continue;
    }

    const ids = siswaDiKelas.map(s => s.id);

    // Update kelas_id semua siswa ke kelas tujuan
    await Siswa.update({ kelas_id: ke_kelas_id }, { where: { id: ids } });

    // Nonaktifkan siswa_kelas lama, buat entri baru
    await SiswaKelas.update({ is_aktif: false }, { where: { siswa_id: ids, is_aktif: true } });

    results.berhasil.push({ dari: kelasAsal.nama, ke: kelasTujuan.nama, jumlah: siswaDiKelas.length });
    results.total_siswa += siswaDiKelas.length;
  }

  await writeAuditLog({
    userId: req.user.id, username: req.user.username,
    action: 'BULK_UPDATE', resource: 'siswa',
    description: `Naik kelas massal: ${results.total_siswa} siswa dari ${results.berhasil.length} kelas`,
  });

  return success(res, results, `${results.total_siswa} siswa berhasil dinaikkan kelas`);
};

// ============================================================
// BULK LULUSKAN SISWA
// POST /master/siswa/bulk-luluskan
// Body: { ids: [...] }
// ============================================================
const bulkLuluskanSiswa = async (req, res) => {
  const { ids } = req.body;
  if (!Array.isArray(ids) || ids.length === 0) return badRequest(res, 'ids harus berupa array');

  const results = { berhasil: [], gagal: [] };

  for (const id of ids) {
    const siswa = await Siswa.findByPk(id);
    if (!siswa) { results.gagal.push({ id, alasan: 'Siswa tidak ditemukan' }); continue; }
    if (siswa.status === 'Lulus') { results.gagal.push({ id, nama: siswa.nama, alasan: 'Sudah berstatus Lulus' }); continue; }

    try {
      // 1. Ubah status siswa jadi Lulus, kosongkan kelas_id
      await siswa.update({ status: 'Lulus', kelas_id: null });

      // 2. Nonaktifkan semua penempatan kelas (siswa_kelas)
      await SiswaKelas.update(
        { is_aktif: false },
        { where: { siswa_id: id, is_aktif: true } }
      );

      results.berhasil.push({ id, nama: siswa.nama, nisn: siswa.nisn });
    } catch (e) {
      results.gagal.push({ id, nama: siswa.nama, alasan: e.message });
    }
  }

  await writeAuditLog({
    userId: req.user.id, username: req.user.username,
    action: 'BULK_UPDATE', resource: 'siswa',
    description: `Bulk luluskan siswa: ${results.berhasil.length} berhasil, ${results.gagal.length} gagal`,
  });

  return success(res, results, `${results.berhasil.length} siswa berhasil diluluskan, ${results.gagal.length} gagal`);
};

module.exports = {
  // Guru
  getGuru, getGuruById, createGuru, updateGuru, deleteGuru, bulkDeleteGuru,
  createGuruUser, bulkCreateGuruUser, resetGuruPassword, bulkResetGuruPassword,
  // Siswa
  getSiswa, getSiswaById, createSiswa, updateSiswa, deleteSiswa, bulkDeleteSiswa, createSiswaUser, bulkCreateSiswaUser, resetSiswaPassword, bulkResetSiswaPassword,
  bulkLuluskanSiswa,
  naikKelasMassal,
  // Pegawai
  getPegawai, createPegawai, updatePegawai, deletePegawai, bulkDeletePegawai,
  createPegawaiUser, bulkCreatePegawaiUser, resetPegawaiPassword, bulkResetPegawaiPassword,
  // Jurusan
  getJurusan, createJurusan, updateJurusan, bulkDeleteJurusan,
  // Kelas
  getKelas, createKelas, updateKelas, bulkDeleteKelas, salinStrukturKelas,
  // Mapel
  getMapel, createMapel, updateMapel, bulkDeleteMapel,
  // Tahun Pelajaran & Semester
  getTahunPelajaran, createTahunPelajaran, updateTahunPelajaran, deleteTahunPelajaran, setTahunAktif,
  getSemester, createSemester, updateSemester, deleteSemester,
  // Kalender
  getKalender, createKalender, updateKalender, deleteKalender,
};
