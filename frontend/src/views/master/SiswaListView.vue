<template>
  <div class="space-y-5 animate-fade-in">
    <div class="page-header">
      <div>
        <h1 class="page-title">Data Siswa</h1>
        <p class="page-subtitle">Kelola data peserta didik sekolah</p>
      </div>
      <div class="flex items-center gap-2 flex-wrap justify-end">
        <div class="flex items-center gap-1.5">
          <button @click="doExport" :disabled="exporting" class="btn-secondary btn-sm gap-1.5">
            <ArrowDownTrayIcon class="w-3.5 h-3.5" />
            <span class="hidden sm:inline">{{ exporting ? 'Exporting...' : 'Export' }}</span>
          </button>
          <button v-if="authStore.hasPermission('siswa:create')" @click="showImport = true" class="btn-secondary btn-sm gap-1.5">
            <ArrowUpTrayIcon class="w-3.5 h-3.5" />
            <span class="hidden sm:inline">Import</span>
          </button>
          <button v-if="authStore.hasPermission('siswa:create')" @click="showImportDapodik = true" class="btn-secondary btn-sm gap-1.5">
            <ArrowUpTrayIcon class="w-3.5 h-3.5" />
            <span class="hidden sm:inline">Import Dapodik</span>
          </button>
        </div>
        <button v-if="authStore.hasPermission('siswa:create')" @click="openForm()" class="btn-primary">
          <PlusIcon class="w-4 h-4" /> <span class="hidden sm:inline">Tambah</span> Siswa
        </button>
      </div>
    </div>

    <!-- Filter -->
    <div class="card p-4">
      <div class="flex flex-col sm:flex-row gap-3">
        <div class="relative flex-1">
          <MagnifyingGlassIcon class="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input v-model="search" @input="debouncedFetch" type="search" placeholder="Cari nama, NISN, NIS..." class="form-input pl-9" />
        </div>
        <select v-model="filterKelas" @change="onFilterChange" class="form-input w-full sm:w-44">
          <option value="">Semua Kelas</option>
          <option v-for="k in kelasList" :key="k.id" :value="k.id">{{ k.nama }}</option>
        </select>
        <select v-model="filterJurusan" @change="onFilterChange" class="form-input w-full sm:w-44">
          <option value="">Semua Jurusan</option>
          <option v-for="j in masterStore.jurusan" :key="j.id" :value="j.id">{{ j.nama }}</option>
        </select>
        <select v-model="filterStatus" @change="onFilterChange" class="form-input w-full sm:w-36">
          <option value="Aktif">Aktif</option>
          <option value="">Semua Status</option>
          <option v-for="s in ['Lulus','Pindah','Keluar','Meninggal']" :key="s" :value="s">{{ s }}</option>
        </select>
      </div>
      <!-- Active filters -->
      <div v-if="filterKelas || filterJurusan || filterStatus !== 'Aktif'" class="flex flex-wrap items-center gap-2 mt-3 pt-3 border-t border-slate-100">
        <span class="text-xs text-slate-400">Filter aktif:</span>
        <button v-if="filterKelas" @click="clearFilter('kelas')"
          class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-primary-50 text-primary-700 text-xs font-medium hover:bg-primary-100 transition-colors">
          {{ kelasList.find(k => k.id === filterKelas)?.nama || 'Kelas' }}
          <XMarkIcon class="w-3 h-3" />
        </button>
        <button v-if="filterJurusan" @click="clearFilter('jurusan')"
          class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 text-xs font-medium hover:bg-blue-100 transition-colors">
          {{ masterStore.jurusan.find(j => j.id === filterJurusan)?.kode || 'Jurusan' }}
          <XMarkIcon class="w-3 h-3" />
        </button>
        <button v-if="filterStatus !== 'Aktif'" @click="clearFilter('status')"
          class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 text-xs font-medium hover:bg-emerald-100 transition-colors">
          {{ filterStatus || 'Semua Status' }}
          <XMarkIcon class="w-3 h-3" />
        </button>
        <button @click="clearAllFilters" class="text-xs text-slate-400 hover:text-red-500 transition-colors ml-1">
          Reset semua
        </button>
      </div>
    </div>

    <!-- Table -->
    <div class="card overflow-hidden">
      <div v-if="loading" class="p-8 flex justify-center">
        <div class="w-8 h-8 border-3 border-gray-200 border-t-primary-600 rounded-full animate-spin" />
      </div>
      <template v-else-if="items.length">
        <div class="table-wrapper border-0">
          <table class="table">
            <thead>
              <tr>
                <th class="w-10">
                  <input type="checkbox" class="rounded border-slate-300 text-primary-600 focus:ring-primary-500 cursor-pointer"
                    :checked="isAllSelected" :indeterminate="isPartialSelected" @change="toggleAll" />
                </th>
                <th>
                  <button @click="toggleSort('nama')" class="flex items-center gap-1 hover:text-primary-600 transition-colors font-semibold">
                    Nama
                    <span class="flex flex-col leading-none">
                      <svg class="w-2.5 h-2.5" :class="sortBy === 'nama' && sortOrder === 'ASC' ? 'text-primary-600' : 'text-gray-300'" viewBox="0 0 10 6" fill="currentColor"><path d="M5 0L10 6H0z"/></svg>
                      <svg class="w-2.5 h-2.5" :class="sortBy === 'nama' && sortOrder === 'DESC' ? 'text-primary-600' : 'text-gray-300'" viewBox="0 0 10 6" fill="currentColor"><path d="M5 6L0 0H10z"/></svg>
                    </span>
                  </button>
                </th>
                <th>NISN / NIS</th>
                <th>
                  <button @click="toggleSort('kelas')" class="flex items-center gap-1 hover:text-primary-600 transition-colors font-semibold">
                    Kelas
                    <span class="flex flex-col leading-none">
                      <svg class="w-2.5 h-2.5" :class="sortBy === 'kelas' && sortOrder === 'ASC' ? 'text-primary-600' : 'text-gray-300'" viewBox="0 0 10 6" fill="currentColor"><path d="M5 0L10 6H0z"/></svg>
                      <svg class="w-2.5 h-2.5" :class="sortBy === 'kelas' && sortOrder === 'DESC' ? 'text-primary-600' : 'text-gray-300'" viewBox="0 0 10 6" fill="currentColor"><path d="M5 6L0 0H10z"/></svg>
                    </span>
                  </button>
                </th>
                <th>Jurusan</th>
                <th>JK</th>
                <th>Tahun Masuk</th>
                <th>Status</th>
                <th class="text-right">Aksi</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="item in items" :key="item.id" :class="isSelected(item.id) ? 'bg-primary-50/50' : ''">
                <td>
                  <input type="checkbox" class="rounded border-slate-300 text-primary-600 focus:ring-primary-500 cursor-pointer"
                    :checked="isSelected(item.id)" @change="toggleOne(item.id)" />
                </td>
                <td>
                  <div class="flex items-center gap-3">
                    <div class="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white flex-shrink-0"
                         :class="item.jenis_kelamin === 'P' ? 'bg-pink-500' : 'bg-blue-500'">
                      {{ getInitials(item.nama) }}
                    </div>
                    <p class="font-medium text-gray-900">{{ item.nama }}</p>
                  </div>
                </td>
                <td class="font-mono text-xs text-gray-600">
                  <p>{{ item.nisn || '—' }}</p>
                  <p class="text-gray-400">{{ item.nis || '—' }}</p>
                </td>
                <td>
                  <span v-if="item.kelas" class="badge-indigo text-xs">{{ item.kelas.nama }}</span>
                  <span v-else class="text-gray-400 text-xs">—</span>
                </td>
                <td>
                  <span v-if="item.jurusan" class="badge-blue text-xs">{{ item.jurusan.kode }}</span>
                  <span v-else class="text-gray-400 text-xs">—</span>
                </td>
                <td>{{ item.jenis_kelamin === 'L' ? '♂ L' : '♀ P' }}</td>
                <td class="text-gray-600">{{ item.tahun_masuk || '—' }}</td>
                <td>
                  <div class="flex items-center gap-1.5">
                    <span class="badge" :class="statusClass(item.status)">{{ item.status }}</span>
                    <span v-if="item.user"
                      :title="item.user.is_active ? `Sudah punya akun (${item.user.username})` : `Akun nonaktif (${item.user.username})`"
                      class="cursor-default">
                      <CheckCircleIcon class="w-4 h-4"
                        :class="item.user.is_active ? 'text-emerald-500' : 'text-gray-300'" />
                    </span>
                  </div>
                </td>
                <td class="text-right">
                  <div class="flex items-center justify-end gap-1">
                    <!-- Tombol Detail — semua yang punya siswa:view bisa lihat -->
                    <button @click="openDetail(item)" class="btn-ghost btn-sm p-1.5 text-indigo-500 hover:bg-indigo-50" title="Lihat Detail">
                      <EyeIcon class="w-4 h-4" />
                    </button>
                    <button v-if="authStore.hasPermission('siswa:update')" @click="openCreateUser(item)"
                      :title="item.user ? `Akun sudah ada (${item.user.username})` : 'Buat Akun Login'"
                      :disabled="!!item.user"
                      :class="item.user
                        ? 'btn-ghost btn-sm p-1.5 text-gray-300 cursor-not-allowed'
                        : 'btn-ghost btn-sm p-1.5 text-emerald-600 hover:bg-emerald-50'">
                      <UserPlusIcon class="w-4 h-4" />
                    </button>
                    <button v-if="authStore.hasPermission('siswa:update')"
                      @click="openResetPassword(item)"
                      :title="item.user ? `Reset password (${item.user.username})` : 'Reset Password'"
                      :class="item.user
                        ? 'btn-ghost btn-sm p-1.5 text-amber-500 hover:bg-amber-50'
                        : 'btn-ghost btn-sm p-1.5 text-gray-300 cursor-not-allowed'"
                      :disabled="!item.user && item.user !== undefined">
                      <KeyIcon class="w-4 h-4" />
                    </button>
                    <button v-if="authStore.hasPermission('siswa:update')" @click="openForm(item)" class="btn-ghost btn-sm p-1.5">
                      <PencilSquareIcon class="w-4 h-4" />
                    </button>
                    <button v-if="authStore.hasPermission('siswa:delete')" @click="confirmDelete(item)" class="btn-ghost btn-sm p-1.5 text-red-500 hover:bg-red-50">
                      <TrashIcon class="w-4 h-4" />
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="px-4 py-3 border-t border-gray-50">
          <BasePagination
            :current-page="page" :total-pages="totalPages"
            :total="total" :limit="limit"
            @change="(p) => { page = p; fetchData(); }"
            @limit-change="(l) => { limit = l; page = 1; fetchData(); }"
          />
        </div>
      </template>
      <BaseEmpty v-else :title="search ? 'Siswa tidak ditemukan' : 'Belum ada data siswa'" :icon="search ? 'search' : 'inbox'" />
    </div>

    <!-- ── Bulk Action Bar ── -->
    <Transition
      enter-active-class="transition-all duration-300 ease-out"
      enter-from-class="opacity-0 translate-y-4"
      enter-to-class="opacity-100 translate-y-0"
      leave-active-class="transition-all duration-200 ease-in"
      leave-from-class="opacity-100 translate-y-0"
      leave-to-class="opacity-0 translate-y-4">
      <div v-if="selected.length > 0"
        class="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-3 px-5 py-3 bg-gray-900 text-white rounded-2xl shadow-2xl ring-1 ring-white/10">
        <!-- Count badge -->
        <div class="flex items-center gap-2 pr-3 border-r border-white/20">
          <span class="w-6 h-6 rounded-full bg-primary-500 flex items-center justify-center text-xs font-bold">
            {{ selected.length }}
          </span>
          <span class="text-sm font-medium">siswa dipilih</span>
        </div>
        <!-- Buat Akun Massal -->
        <button
          v-if="authStore.hasPermission('siswa:update')"
          @click="openBulkCreateUser"
          class="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-sm font-medium transition-colors">
          <UserGroupIcon class="w-4 h-4" />
          Buat Akun
        </button>
        <!-- Reset Password Massal -->
        <button
          v-if="authStore.hasPermission('siswa:update')"
          @click="openBulkResetPassword"
          class="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-sm font-medium transition-colors">
          <KeyIcon class="w-4 h-4" />
          Reset Password
        </button>
        <!-- Hapus Massal -->
        <button
          v-if="authStore.hasPermission('siswa:delete')"
          @click="openBulkConfirm"
          :disabled="bulkDeleting"
          class="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-sm font-medium transition-colors disabled:opacity-60">
          <TrashIcon class="w-4 h-4" />
          {{ bulkDeleting ? 'Menghapus...' : 'Hapus' }}
        </button>
        <!-- Luluskan Massal -->
        <button
          v-if="authStore.hasPermission('siswa:update')"
          @click="openBulkLuluskan"
          :disabled="bulkLuluskan.loading"
          class="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-sm font-medium transition-colors disabled:opacity-60">
          <AcademicCapIcon class="w-4 h-4" />
          {{ bulkLuluskan.loading ? 'Memproses...' : 'Luluskan' }}
        </button>
        <!-- Batal -->
        <button @click="clearSelected" class="p-1.5 rounded-lg hover:bg-white/10 transition-colors" title="Batalkan seleksi">
          <XMarkIcon class="w-4 h-4" />
        </button>
      </div>
    </Transition>

    <ImportExcelModal v-model="showImport" title="Siswa" :import-fn="importFn"
      @download-template="doTemplate" @imported="handleImported" />

    <!-- Modal Import Dapodik -->
    <ImportExcelModal v-model="showImportDapodik" title="Siswa dari Dapodik" :import-fn="importDapodikFn"
      :panduan="dapodikPanduan" :show-template="false" @imported="handleImported" />

    <!-- Konfirmasi Hapus Massal -->
    <BaseConfirm v-model="showBulkConfirm"
      title="Hapus Massal Siswa"
      :message="`Hapus permanen ${selected.length} siswa yang dipilih? Tindakan ini tidak bisa dibatalkan.`"
      confirm-label="Ya, Hapus Semua" :danger-mode="true" :loading="bulkDeleting"
      @confirm="executeBulkDelete" />

    <!-- ── Form Modal (Tambah / Edit Siswa) ── -->
    <SiswaFormModal
      v-if="showForm"
      v-model="showForm"
      :edit-data="editItem"
      :kelas-list="kelasList"
      :jurusan-list="masterStore.jurusan"
      :saving="formLoading"
      @close="showForm = false"
      @submit="handleFormSubmit"
    />

    <!-- Konfirmasi hapus 1 siswa -->
    <BaseConfirm v-model="showConfirm" title="Nonaktifkan Siswa"
      :message="`Nonaktifkan siswa ${deleteTarget?.nama}?`"
      confirm-label="Ya" :danger-mode="true" :loading="formLoading" @confirm="executeDelete" />

    <!-- ── Modal Reset Password 1 Siswa ── -->
    <BaseModal v-model="showResetPassword" title="Reset Password Siswa" size="sm">
      <div class="space-y-4">
        <div class="flex items-start gap-3 p-4 bg-amber-50 rounded-xl border border-amber-100">
          <KeyIcon class="w-5 h-5 text-amber-600 mt-0.5 flex-shrink-0" />
          <div class="text-sm text-amber-800">
            <p class="font-semibold mb-1">Reset password untuk:</p>
            <p class="font-medium">{{ resetPasswordTarget?.nama }}</p>
            <p v-if="resetPasswordTarget?.user" class="text-xs mt-1">
              Username: <span class="font-mono font-semibold">{{ resetPasswordTarget?.user?.username }}</span>
            </p>
            <p v-else class="text-xs mt-1 text-amber-600">⚠ Siswa ini belum memiliki akun login</p>
          </div>
        </div>
        <div v-if="resetPasswordTarget?.user" class="form-group">
          <label class="form-label">Password Baru <span class="text-gray-400 text-xs">(kosong = NISN)</span></label>
          <input v-model="resetPasswordValue" type="text" class="form-input font-mono"
            placeholder="NISN" />
        </div>
      </div>
      <template #footer>
        <button class="btn-secondary" @click="showResetPassword = false">Tutup</button>
        <button v-if="resetPasswordTarget?.user"
          class="btn-primary bg-amber-600 hover:bg-amber-700 focus:ring-amber-500"
          :disabled="resettingPassword" @click="executeResetPassword">
          <span v-if="resettingPassword" class="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
          <KeyIcon v-else class="w-4 h-4" />
          Reset Password
        </button>
      </template>
    </BaseModal>

    <!-- ── Modal Reset Password Massal ── -->
    <BaseModal v-model="showBulkResetPassword" title="Reset Password Massal" size="md">
      <div v-if="!bulkResetResult" class="space-y-4">
        <div class="flex items-start gap-3 p-4 bg-amber-50 rounded-xl border border-amber-100">
          <KeyIcon class="w-5 h-5 text-amber-600 mt-0.5 flex-shrink-0" />
          <div class="text-sm text-amber-800">
            <p class="font-semibold mb-1">Reset password untuk <span class="text-amber-900">{{ selected.length }} siswa</span></p>
            <ul class="space-y-0.5 text-amber-700">
              <li>• Hanya siswa yang sudah punya akun yang direset</li>
              <li>• Siswa tanpa akun akan dilewati otomatis</li>
            </ul>
          </div>
        </div>
        <div class="form-group">
          <label class="form-label">Password Baru <span class="text-gray-400 text-xs">(kosong = NISN masing-masing)</span></label>
          <input v-model="bulkResetPasswordValue" type="text" class="form-input font-mono"
            placeholder="NISN" />
        </div>
        <div v-if="bulkResettingPassword" class="flex flex-col items-center gap-3 py-4">
          <div class="w-10 h-10 border-4 border-amber-100 border-t-amber-600 rounded-full animate-spin" />
          <p class="text-sm text-gray-500">Sedang mereset password...</p>
        </div>
      </div>
      <!-- Hasil -->
      <div v-else class="space-y-4">
        <div class="grid grid-cols-2 gap-3">
          <div class="p-4 bg-emerald-50 rounded-xl border border-emerald-100 text-center">
            <p class="text-2xl font-bold text-emerald-700">{{ bulkResetResult.berhasil.length }}</p>
            <p class="text-xs text-emerald-600 mt-0.5">Password berhasil direset</p>
          </div>
          <div class="p-4 rounded-xl border text-center" :class="bulkResetResult.gagal.length ? 'bg-red-50 border-red-100' : 'bg-gray-50 border-gray-100'">
            <p class="text-2xl font-bold" :class="bulkResetResult.gagal.length ? 'text-red-600' : 'text-gray-400'">
              {{ bulkResetResult.gagal.length }}
            </p>
            <p class="text-xs mt-0.5" :class="bulkResetResult.gagal.length ? 'text-red-500' : 'text-gray-400'">Dilewati / Gagal</p>
          </div>
        </div>
        <div v-if="bulkResetResult.berhasil.length" class="space-y-1">
          <p class="text-xs font-semibold text-gray-500 uppercase tracking-wider">Berhasil direset</p>
          <div class="max-h-36 overflow-y-auto space-y-1 pr-1">
            <div v-for="r in bulkResetResult.berhasil" :key="r.id"
              class="flex items-center justify-between px-3 py-1.5 bg-emerald-50 rounded-lg text-sm">
              <span class="text-gray-800 truncate">{{ r.nama }}</span>
              <span class="font-mono text-xs text-emerald-700 flex-shrink-0 ml-2">{{ r.username }}</span>
            </div>
          </div>
        </div>
        <div v-if="bulkResetResult.gagal.length" class="space-y-1">
          <p class="text-xs font-semibold text-gray-500 uppercase tracking-wider">Dilewati / Gagal</p>
          <div class="max-h-36 overflow-y-auto space-y-1 pr-1">
            <div v-for="r in bulkResetResult.gagal" :key="r.id"
              class="flex items-center justify-between px-3 py-1.5 bg-red-50 rounded-lg text-sm">
              <span class="text-gray-800 truncate">{{ r.nama || r.id }}</span>
              <span class="text-xs text-red-500 flex-shrink-0 ml-2">{{ r.alasan }}</span>
            </div>
          </div>
        </div>
      </div>
      <template #footer>
        <button class="btn-secondary" @click="closeBulkResetPassword">
          {{ bulkResetResult ? 'Tutup' : 'Batal' }}
        </button>
        <button v-if="!bulkResetResult"
          class="btn-primary bg-amber-600 hover:bg-amber-700 focus:ring-amber-500"
          :disabled="bulkResettingPassword" @click="executeBulkResetPassword">
          <span v-if="bulkResettingPassword" class="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
          <KeyIcon v-else class="w-4 h-4" />
          Reset {{ selected.length }} Password
        </button>
      </template>
    </BaseModal>

    <!-- ── Modal Buat Akun 1 Siswa ── -->
    <BaseModal v-model="showCreateUserConfirm" title="Buat Akun Login Siswa" size="sm">
      <div class="space-y-4">
        <div class="flex items-start gap-3 p-4 bg-emerald-50 rounded-xl border border-emerald-100">
          <KeyIcon class="w-5 h-5 text-emerald-600 mt-0.5 flex-shrink-0" />
          <div class="text-sm text-emerald-800">
            <p class="font-semibold mb-1">Akun akan dibuat dengan:</p>
            <ul class="space-y-1">
              <li>• <span class="font-medium">Username:</span> {{ createUserTarget?.nisn || '—' }}</li>
              <li>• <span class="font-medium">Password default:</span> NISN</li>
            </ul>
          </div>
        </div>
        <div v-if="!createUserTarget?.nisn" class="flex items-start gap-2 p-3 bg-amber-50 rounded-lg border border-amber-200 text-sm text-amber-800">
          <span class="font-semibold">⚠</span>
          <span>Siswa ini belum memiliki NISN. Isi NISN terlebih dahulu.</span>
        </div>
        <p class="text-sm text-gray-600">
          Buat akun login untuk <span class="font-semibold">{{ createUserTarget?.nama }}</span>?
          Siswa login menggunakan NISN dan password default, lalu disarankan segera ganti password.
        </p>
      </div>
      <template #footer>
        <button class="btn-secondary" @click="showCreateUserConfirm = false">Batal</button>
        <button class="btn-primary bg-emerald-600 hover:bg-emerald-700 focus:ring-emerald-500"
          :disabled="creatingUser || !createUserTarget?.nisn" @click="executeCreateUser">
          <span v-if="creatingUser" class="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
          <UserPlusIcon v-else class="w-4 h-4" />
          Buat Akun
        </button>
      </template>
    </BaseModal>

    <!-- ── Modal Buat Akun Massal ── -->
    <BaseModal v-model="showBulkCreateUser" title="Buat Akun Login Massal" size="md">
      <!-- Sebelum proses -->
      <div v-if="!bulkCreateResult" class="space-y-4">
        <div class="flex items-start gap-3 p-4 bg-emerald-50 rounded-xl border border-emerald-100">
          <UserGroupIcon class="w-5 h-5 text-emerald-600 mt-0.5 flex-shrink-0" />
          <div class="text-sm text-emerald-800">
            <p class="font-semibold mb-1">Akan dibuatkan akun untuk <span class="text-emerald-900">{{ selected.length }} siswa</span></p>
            <ul class="space-y-0.5 text-emerald-700">
              <li>• Username = NISN masing-masing siswa</li>
              <li>• Password default: <span class="font-mono font-semibold">NISN</span></li>
              <li>• Siswa tanpa NISN akan dilewati otomatis</li>
              <li>• Akun yang sudah ada tidak akan ditimpa</li>
            </ul>
          </div>
        </div>
        <!-- Loading -->
        <div v-if="bulkCreatingUser" class="flex flex-col items-center gap-3 py-4">
          <div class="w-10 h-10 border-4 border-emerald-100 border-t-emerald-600 rounded-full animate-spin" />
          <p class="text-sm text-gray-500">Sedang membuat akun...</p>
        </div>
      </div>
      <!-- Hasil proses -->
      <div v-else class="space-y-4">
        <!-- Ringkasan -->
        <div class="grid grid-cols-2 gap-3">
          <div class="p-4 bg-emerald-50 rounded-xl border border-emerald-100 text-center">
            <p class="text-2xl font-bold text-emerald-700">{{ bulkCreateResult.berhasil.length }}</p>
            <p class="text-xs text-emerald-600 mt-0.5">Akun berhasil dibuat</p>
          </div>
          <div class="p-4 rounded-xl border text-center" :class="bulkCreateResult.gagal.length ? 'bg-red-50 border-red-100' : 'bg-gray-50 border-gray-100'">
            <p class="text-2xl font-bold" :class="bulkCreateResult.gagal.length ? 'text-red-600' : 'text-gray-400'">
              {{ bulkCreateResult.gagal.length }}
            </p>
            <p class="text-xs mt-0.5" :class="bulkCreateResult.gagal.length ? 'text-red-500' : 'text-gray-400'">Dilewati / Gagal</p>
          </div>
        </div>
        <!-- List berhasil -->
        <div v-if="bulkCreateResult.berhasil.length" class="space-y-1">
          <p class="text-xs font-semibold text-gray-500 uppercase tracking-wider">Berhasil dibuat</p>
          <div class="max-h-36 overflow-y-auto space-y-1 pr-1">
            <div v-for="r in bulkCreateResult.berhasil" :key="r.id"
              class="flex items-center justify-between px-3 py-1.5 bg-emerald-50 rounded-lg text-sm">
              <span class="text-gray-800 truncate">{{ r.nama }}</span>
              <span class="font-mono text-xs text-emerald-700 flex-shrink-0 ml-2">{{ r.username }}</span>
            </div>
          </div>
        </div>
        <!-- List gagal -->
        <div v-if="bulkCreateResult.gagal.length" class="space-y-1">
          <p class="text-xs font-semibold text-gray-500 uppercase tracking-wider">Dilewati / Gagal</p>
          <div class="max-h-36 overflow-y-auto space-y-1 pr-1">
            <div v-for="r in bulkCreateResult.gagal" :key="r.id"
              class="flex items-center justify-between px-3 py-1.5 bg-red-50 rounded-lg text-sm">
              <span class="text-gray-800 truncate">{{ r.nama || r.id }}</span>
              <span class="text-xs text-red-500 flex-shrink-0 ml-2">{{ r.alasan }}</span>
            </div>
          </div>
        </div>
      </div>
      <template #footer>
        <button class="btn-secondary" @click="closeBulkCreateUser">
          {{ bulkCreateResult ? 'Tutup' : 'Batal' }}
        </button>
        <button v-if="!bulkCreateResult"
          class="btn-primary bg-emerald-600 hover:bg-emerald-700 focus:ring-emerald-500"
          :disabled="bulkCreatingUser" @click="executeBulkCreateUser">
          <span v-if="bulkCreatingUser" class="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
          <UserGroupIcon v-else class="w-4 h-4" />
          Buat {{ selected.length }} Akun
        </button>
      </template>
    </BaseModal>

    <!-- ── Modal Detail Siswa ── -->
    <SiswaDetailModal
      v-if="showDetail"
      v-model="showDetail"
      :siswa-id="detailId"
      @close="showDetail = false"
    />

    <!-- ── Modal Luluskan Massal ── -->
    <BaseModal v-model="bulkLuluskan.show" title="Luluskan Siswa Massal" size="md">
      <!-- Sebelum proses -->
      <div v-if="!bulkLuluskan.result" class="space-y-4">
        <div class="flex items-start gap-3 p-4 bg-sky-50 rounded-xl border border-sky-100">
          <AcademicCapIcon class="w-5 h-5 text-sky-600 mt-0.5 flex-shrink-0" />
          <div class="text-sm text-sky-800">
            <p class="font-semibold mb-1">Luluskan <span class="text-sky-900">{{ selected.length }} siswa</span> yang dipilih?</p>
            <ul class="space-y-0.5 text-sky-700">
              <li>• Status siswa akan diubah menjadi <span class="font-semibold">Lulus</span></li>
              <li>• Siswa akan dikeluarkan dari kelas aktifnya</li>
              <li>• Siswa yang sudah berstatus Lulus akan dilewati</li>
              <li>• Akun login siswa tidak akan dihapus</li>
            </ul>
          </div>
        </div>
        <div class="p-3 bg-amber-50 rounded-lg border border-amber-200 text-sm text-amber-800 flex items-start gap-2">
          <span class="font-bold flex-shrink-0">⚠</span>
          <span>Pastikan kamu sudah memfilter dan memilih hanya siswa <strong>Kelas 12</strong> yang akan diluluskan.</span>
        </div>
        <div v-if="bulkLuluskan.loading" class="flex flex-col items-center gap-3 py-4">
          <div class="w-10 h-10 border-4 border-sky-100 border-t-sky-600 rounded-full animate-spin" />
          <p class="text-sm text-gray-500">Sedang memproses kelulusan...</p>
        </div>
      </div>
      <!-- Hasil -->
      <div v-else class="space-y-4">
        <div class="grid grid-cols-2 gap-3">
          <div class="p-4 bg-emerald-50 rounded-xl border border-emerald-100 text-center">
            <p class="text-2xl font-bold text-emerald-700">{{ bulkLuluskan.result.berhasil.length }}</p>
            <p class="text-xs text-emerald-600 mt-0.5">Siswa berhasil diluluskan</p>
          </div>
          <div class="p-4 rounded-xl border text-center" :class="bulkLuluskan.result.gagal.length ? 'bg-red-50 border-red-100' : 'bg-gray-50 border-gray-100'">
            <p class="text-2xl font-bold" :class="bulkLuluskan.result.gagal.length ? 'text-red-600' : 'text-gray-400'">
              {{ bulkLuluskan.result.gagal.length }}
            </p>
            <p class="text-xs mt-0.5" :class="bulkLuluskan.result.gagal.length ? 'text-red-500' : 'text-gray-400'">Dilewati / Gagal</p>
          </div>
        </div>
        <div v-if="bulkLuluskan.result.berhasil.length" class="space-y-1">
          <p class="text-xs font-semibold text-gray-500 uppercase tracking-wider">Berhasil diluluskan</p>
          <div class="max-h-36 overflow-y-auto space-y-1 pr-1">
            <div v-for="r in bulkLuluskan.result.berhasil" :key="r.id"
              class="flex items-center justify-between px-3 py-1.5 bg-emerald-50 rounded-lg text-sm">
              <span class="text-gray-800 truncate">{{ r.nama }}</span>
              <span class="font-mono text-xs text-emerald-700 flex-shrink-0 ml-2">{{ r.nisn || '—' }}</span>
            </div>
          </div>
        </div>
        <div v-if="bulkLuluskan.result.gagal.length" class="space-y-1">
          <p class="text-xs font-semibold text-gray-500 uppercase tracking-wider">Dilewati / Gagal</p>
          <div class="max-h-36 overflow-y-auto space-y-1 pr-1">
            <div v-for="r in bulkLuluskan.result.gagal" :key="r.id"
              class="flex items-center justify-between px-3 py-1.5 bg-red-50 rounded-lg text-sm">
              <span class="text-gray-800 truncate">{{ r.nama || r.id }}</span>
              <span class="text-xs text-red-500 flex-shrink-0 ml-2">{{ r.alasan }}</span>
            </div>
          </div>
        </div>
      </div>
      <template #footer>
        <button class="btn-secondary" @click="closeBulkLuluskan">
          {{ bulkLuluskan.result ? 'Tutup' : 'Batal' }}
        </button>
        <button v-if="!bulkLuluskan.result"
          class="btn-primary bg-sky-600 hover:bg-sky-700 focus:ring-sky-500"
          :disabled="bulkLuluskan.loading" @click="executeBulkLuluskan">
          <span v-if="bulkLuluskan.loading" class="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
          <AcademicCapIcon v-else class="w-4 h-4" />
          Luluskan {{ selected.length }} Siswa
        </button>
      </template>
    </BaseModal>

  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue';
import { masterService } from '@/services/api';
import { useAuthStore } from '@/stores/auth.store';
import { useMasterStore } from '@/stores/master.store';
import { useUIStore } from '@/stores/ui.store';
import { notify } from '@/utils/toast';
import { debounce, getInitials } from '@/utils/helpers';
import { useExcelIO } from '@/composables/useExcelIO';
import { useBulkDelete } from '@/composables/useBulkDelete';
import BaseModal from '@/components/common/BaseModal.vue';
import BaseConfirm from '@/components/common/BaseConfirm.vue';
import BasePagination from '@/components/common/BasePagination.vue';
import BaseEmpty from '@/components/common/BaseEmpty.vue';
import ImportExcelModal from '@/components/common/ImportExcelModal.vue';
import SiswaDetailModal from '@/components/master/SiswaDetailModal.vue';
import SiswaFormModal from '@/components/master/SiswaFormModal.vue';
import {
  PlusIcon, PencilSquareIcon, TrashIcon, MagnifyingGlassIcon,
  ArrowDownTrayIcon, ArrowUpTrayIcon, XMarkIcon,
  UserPlusIcon, UserGroupIcon, KeyIcon, CheckCircleIcon, EyeIcon,
  AcademicCapIcon,
} from '@heroicons/vue/24/outline';

const authStore = useAuthStore();
const masterStore = useMasterStore();
const uiStore = useUIStore();
uiStore.setBreadcrumbs([{ label: 'Master Data' }, { label: 'Data Siswa' }]);

// ── State Detail Modal ───────────────────────────────────────
const showDetail = ref(false);
const detailId   = ref(null);
const openDetail = (item) => { detailId.value = item.id; showDetail.value = true; };

// ── State ────────────────────────────────────────────────────
const items = ref([]); const loading = ref(true);
const page = ref(1); const limit = ref(10); const total = ref(0);
const totalPages = computed(() => Math.ceil(total.value / limit.value));
const search = ref(''); const filterJurusan = ref(''); const filterKelas = ref(''); const filterStatus = ref('Aktif');
const sortBy = ref('kelas'); const sortOrder = ref('ASC');

const toggleSort = (field) => {
  if (sortBy.value === field) {
    sortOrder.value = sortOrder.value === 'ASC' ? 'DESC' : 'ASC';
  } else {
    sortBy.value = field;
    sortOrder.value = 'ASC';
  }
  page.value = 1;
  fetchData();
};
const showForm = ref(false); const editItem = ref(null);
const showConfirm = ref(false); const deleteTarget = ref(null); const formLoading = ref(false);

// ── Excel IO ─────────────────────────────────────────────────
const { showImport, doTemplate, importFn, handleImported } = useExcelIO({
  templateFn: masterService.siswaTemplate,
  importFn:   masterService.siswaImport,
  label:      'siswa',
  onImported: () => fetchData(),
});

// ── Import Dapodik ────────────────────────────────────────────
const showImportDapodik = ref(false);
const importDapodikFn   = masterService.siswaImportDapodik;
const dapodikPanduan = [
  'Upload file Excel hasil download dari Dapodik (menu Peserta Didik → Export Excel)',
  'Kolom akan dipetakan otomatis — tidak perlu mengubah format file',
  'Siswa yang NISN-nya sudah terdaftar akan dilewati',
  'Kelas dan Jurusan dicocokkan dengan data master sekolah',
];

// Export dengan filter aktif
const exporting = ref(false);
const doExport = async () => {
  exporting.value = true;
  try {
    const res = await masterService.siswaExport({
      status:     filterStatus.value  || undefined,
      kelas_id:   filterKelas.value   || undefined,
      jurusan_id: filterJurusan.value || undefined,
      search:     search.value        || undefined,
    });
    const blob = new Blob([res.data], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href     = url;
    a.download = `data_siswa_${Date.now()}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
  } catch { notify.error('Gagal export data siswa'); }
  finally { exporting.value = false; }
};

// ── Bulk Delete ───────────────────────────────────────────────
const { selected, isAllSelected, isPartialSelected, isSelected, toggleAll, toggleOne,
  clearSelected, openBulkConfirm, executeBulkDelete, bulkDeleting, showBulkConfirm,
} = useBulkDelete({
  items,
  deleteFn: masterService.siswaBulkDelete,
  onDeleted: (count) => { notify.success(`${count} siswa berhasil dihapus`); fetchData(); },
});

const statusClass = (s) => ({ Aktif: 'badge-green', Lulus: 'badge-blue', Pindah: 'badge-yellow', Keluar: 'badge-red', Meninggal: 'badge-gray' }[s] || 'badge-gray');

// ── Kelas list ────────────────────────────────────────────────
const kelasList = ref([]);
const loadKelas = async () => {
  try {
    const res = await masterService.kelasList({ limit: 200 });
    kelasList.value = res.data.data || [];
  } catch { /* silent */ }
};

// ── Form CRUD ─────────────────────────────────────────────────
const emptyForm = () => ({
  nama: '', nisn: '', nis: '', jenis_kelamin: '', kelas_id: '', jurusan_id: '',
  tahun_masuk: '', status: 'Aktif', tempat_lahir: '', tanggal_lahir: '',
  agama: '', no_hp: '', alamat: '', hp_ortu: '', nama_ayah: '', nama_ibu: '',
  pernah_dapat_bantuan: '',
});
const form = ref(emptyForm());

const fetchData = async () => {
  loading.value = true;
  try {
    const res = await masterService.siswaList({
      page: page.value, limit: limit.value, search: search.value,
      jurusan_id: filterJurusan.value || undefined,
      kelas_id: filterKelas.value || undefined,
      status: filterStatus.value || undefined,
      sortBy: sortBy.value,
      sortOrder: sortOrder.value,
    });
    items.value = res.data.data || []; total.value = res.data.meta?.total || 0;
  } catch { notify.error('Gagal memuat data siswa'); } finally { loading.value = false; }
};

const onFilterChange = () => { page.value = 1; fetchData(); };
const clearFilter = (type) => {
  if (type === 'kelas') filterKelas.value = '';
  else if (type === 'jurusan') filterJurusan.value = '';
  else if (type === 'status') filterStatus.value = 'Aktif';
  onFilterChange();
};
const clearAllFilters = () => { search.value = ''; filterJurusan.value = ''; filterKelas.value = ''; filterStatus.value = 'Aktif'; page.value = 1; fetchData(); };
const debouncedFetch = debounce(() => { page.value = 1; fetchData(); });

const openForm = (item = null) => {
  editItem.value = item;
  showForm.value = true;
};

// handleFormSubmit — dipanggil oleh SiswaFormModal saat submit
const handleFormSubmit = async (payload) => {
  formLoading.value = true;
  try {
    if (editItem.value) {
      await masterService.siswaUpdate(editItem.value.id, payload);
      notify.success('Data siswa berhasil diperbarui');
    } else {
      await masterService.siswaCreate(payload);
      notify.success('Siswa berhasil ditambahkan');
    }
    showForm.value = false;
    fetchData();
  } catch (err) {
    const msg     = err.response?.data?.message || err.response?.data?.error || err.message || 'Gagal menyimpan';
    const details = err.response?.data?.errors;
    if (details?.length) {
      notify.error(`${msg}: ${details.map(e => e.message).join(', ')}`);
    } else {
      notify.error(msg);
    }
  } finally {
    formLoading.value = false;
  }
};

const confirmDelete = (item) => { deleteTarget.value = item; showConfirm.value = true; };
const executeDelete = async () => {
  formLoading.value = true;
  try {
    await masterService.siswaDelete(deleteTarget.value.id);
    notify.success('Siswa dinonaktifkan'); showConfirm.value = false; fetchData();
  } catch { notify.error('Gagal menghapus'); } finally { formLoading.value = false; }
};

// ── Buat Akun Login (1 siswa) ─────────────────────────────────
const showCreateUserConfirm = ref(false);
const createUserTarget = ref(null);
const creatingUser = ref(false);

const openCreateUser = (item) => { createUserTarget.value = item; showCreateUserConfirm.value = true; };
const executeCreateUser = async () => {
  creatingUser.value = true;
  try {
    const res = await masterService.siswaCreateUser(createUserTarget.value.id);
    const data = res.data.data;
    notify.success(`Akun berhasil dibuat — username: ${data.username}`);
    showCreateUserConfirm.value = false;
  } catch (err) {
    notify.error(err.response?.data?.message || 'Gagal membuat akun');
  } finally { creatingUser.value = false; }
};

// ── Buat Akun Login Massal ────────────────────────────────────
const showBulkCreateUser = ref(false);
const bulkCreatingUser = ref(false);
const bulkCreateResult = ref(null);

const openBulkCreateUser = () => {
  bulkCreateResult.value = null;
  showBulkCreateUser.value = true;
};

const closeBulkCreateUser = () => {
  showBulkCreateUser.value = false;
  bulkCreateResult.value = null;
};

const executeBulkCreateUser = async () => {
  bulkCreatingUser.value = true;
  try {
    const res = await masterService.siswaBulkCreateUser({ ids: selected.value });
    bulkCreateResult.value = res.data.data;
    const { berhasil, gagal } = bulkCreateResult.value;
    if (berhasil.length) notify.success(`${berhasil.length} akun berhasil dibuat`);
    if (gagal.length) notify.warning?.(`${gagal.length} siswa dilewati`);
    clearSelected();
  } catch (err) {
    notify.error(err.response?.data?.message || 'Gagal membuat akun massal');
  } finally { bulkCreatingUser.value = false; }
};

// ── Reset Password (1 siswa) ──────────────────────────────────
const showResetPassword   = ref(false);
const resetPasswordTarget = ref(null);
const resetPasswordValue  = ref('');
const resettingPassword   = ref(false);

const openResetPassword = (item) => {
  resetPasswordTarget.value = item;
  resetPasswordValue.value  = '';
  showResetPassword.value   = true;
};
const executeResetPassword = async () => {
  resettingPassword.value = true;
  try {
    const pw = resetPasswordValue.value.trim() || resetPasswordTarget.value.user?.username || resetPasswordTarget.value.nisn;
    await masterService.siswaResetPassword(resetPasswordTarget.value.id, { new_password: pw });
    notify.success(`Password ${resetPasswordTarget.value.user?.username} berhasil direset`);
    showResetPassword.value = false;
  } catch (err) {
    notify.error(err.response?.data?.message || 'Gagal reset password');
  } finally { resettingPassword.value = false; }
};

// ── Reset Password Massal ─────────────────────────────────────
const showBulkResetPassword  = ref(false);
const bulkResettingPassword  = ref(false);
const bulkResetResult        = ref(null);
const bulkResetPasswordValue = ref('');

const openBulkResetPassword = () => {
  bulkResetResult.value        = null;
  bulkResetPasswordValue.value = '';
  showBulkResetPassword.value  = true;
};
const closeBulkResetPassword = () => {
  showBulkResetPassword.value = false;
  bulkResetResult.value       = null;
};
const executeBulkResetPassword = async () => {
  bulkResettingPassword.value = true;
  try {
    const pw = bulkResetPasswordValue.value.trim(); // kosong = backend pakai NISN masing-masing
    const res = await masterService.siswaBulkResetPassword({ ids: selected.value, new_password: pw });
    bulkResetResult.value = res.data.data;
    const { berhasil, gagal } = bulkResetResult.value;
    if (berhasil.length) notify.success(`${berhasil.length} password berhasil direset`);
    clearSelected();
  } catch (err) {
    notify.error(err.response?.data?.message || 'Gagal reset password massal');
  } finally { bulkResettingPassword.value = false; }
};

// ── Luluskan Massal ───────────────────────────────────────────
const bulkLuluskan = ref({ show: false, loading: false, result: null });

const openBulkLuluskan = () => {
  bulkLuluskan.value.result = null;
  bulkLuluskan.value.show = true;
};

const closeBulkLuluskan = () => {
  const hadResult = !!bulkLuluskan.value.result;
  bulkLuluskan.value = { show: false, loading: false, result: null };
  if (hadResult) { clearSelected(); fetchData(); }
};

const executeBulkLuluskan = async () => {
  bulkLuluskan.value.loading = true;
  try {
    const res = await masterService.siswaBulkLuluskan({ ids: selected.value });
    bulkLuluskan.value.result = res.data.data;
    const { berhasil, gagal } = bulkLuluskan.value.result;
    if (berhasil.length) notify.success(`${berhasil.length} siswa berhasil diluluskan`);
    if (gagal.length) notify.warning?.(`${gagal.length} siswa dilewati`);
  } catch (err) {
    notify.error(err.response?.data?.message || 'Gagal memproses kelulusan');
  } finally { bulkLuluskan.value.loading = false; }
};

onMounted(() => { fetchData(); loadKelas(); masterStore.fetchJurusan(); });
</script>
