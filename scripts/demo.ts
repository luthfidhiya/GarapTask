// Fills an EMPTY database with sample data (in Indonesian, like the UI). Refuses if anything is already there.
import { addDays, todayIn, weekday, weekStart } from '../shared/dates.ts'
import type { Ctx } from '../server/context.ts'
import { openDb } from '../server/db.ts'
import { decide, pending, propose } from '../server/proposals.ts'
import { ensureProject } from '../server/structure.ts'
import { createTask, getTask, moveTask, patchTask } from '../server/tasks.ts'

const db = openDb(process.env.DB_PATH || './data/tasks.db')
const { n } = db.query('SELECT (SELECT count(*) FROM tasks) + (SELECT count(*) FROM projects) + (SELECT count(*) FROM clients) AS n').get() as { n: number }
if (n) {
  console.error(`The database already holds ${n} records. Nothing was changed.`)
  process.exit(1)
}

const real = todayIn(process.env.TZ || 'Asia/Jakarta')
let now = real
let hour = 9
// Jam buatan untuk riwayat status: tanggal `now` pada jam `hour` WIB, tidak pernah melewati saat ini.
const clock = () => Math.min(Date.parse(`${now}T00:00:00+07:00`) + hour * 3_600_000, Date.now())
const ctx: Ctx = { db, today: () => now, now: clock, passwordHash: '', secureCookie: false, trustProxy: false }
const d = (k: number) => addDays(real, k)

db.transaction(() => {
  const P: Record<string, number> = {}
  const [FREELANCE, KANTOR, PRIBADI] = [1, 2, 3]
  const project = (workspace_id: number, client: string | null, name: string, due?: string, notes = '') => {
    P[name] = ensureProject(ctx, { workspace_id, client, name })
    db.query('UPDATE projects SET due_date = ?, notes = ? WHERE id = ?').run(due ?? null, notes, P[name]!)
  }
  project(FREELANCE, 'Client A', 'Website toko', d(12), 'Repo: https://example.com/toko\nStaging: https://example.com/staging\n\nKeputusan:\n- Pembayaran lewat transfer dulu, gateway menyusul\n- Foto produk disiapkan client')
  project(FREELANCE, 'Client A', 'Aplikasi kasir', d(40))
  project(FREELANCE, 'Client B', 'Company profile', d(5), 'Client minta revisi maksimal dua kali.')
  project(KANTOR, 'Client Z', 'Sistem inventaris', d(25))
  project(KANTOR, 'Client Z', 'Laporan')
  project(KANTOR, 'Client Y', 'Absensi karyawan', d(60))
  project(PRIBADI, null, 'Task manager')
  project(PRIBADI, null, 'Belajar')

  const add = (title: string, project: string | null, x: Record<string, unknown> = {}) =>
    createTask(ctx, { title, project_id: project ? P[project] : null, ...x })
  const tick = (id: number, k: number) => getTask(ctx, id).subtasks.slice(0, k).forEach((s) => db.query('UPDATE subtasks SET done = 1 WHERE id = ?').run(s.id))

  // Riwayat selesai: hari selesai, judul, proyek, deadline (relatif terhadap hari selesai).
  const past: [number, string, string | null, number?][] = [
    [-52, 'Pasang ulang laptop', null], [-51, 'Susun format laporan', 'Laporan', 1], [-46, 'Laporan stok bulanan', 'Laporan', 0],
    [-44, 'Survei gudang satu', 'Sistem inventaris', -1], [-43, 'Catat alur barang keluar', 'Sistem inventaris'],
    [-39, 'Baca dokumentasi Hono', 'Belajar'], [-37, 'Rapikan arsip laporan', 'Laporan', 2], [-36, 'Presentasi alur inventaris', 'Sistem inventaris', 0],
    [-32, 'Penawaran website toko', 'Website toko', 1], [-30, 'Daftar kebutuhan kasir', 'Aplikasi kasir', -2],
    [-27, 'Tanda tangan kontrak toko', 'Website toko', 0], [-25, 'Rekap lembur', 'Laporan', 1], [-24, 'Kumpulkan logo dan foto kantor', 'Company profile'],
    [-20, 'Kumpulkan kebutuhan website toko', 'Website toko', 1], [-19, 'Buat sketsa halaman depan', 'Website toko'], [-18, 'Perbaiki laporan bulan lalu', 'Laporan', -2],
    [-17, 'Pilih domain', 'Company profile'], [-16, 'Data barang gudang satu', 'Sistem inventaris', 0],
    [-13, 'Siapkan struktur database toko', 'Website toko', 1], [-12, 'Rancang alur checkout', 'Website toko', -1], [-11, 'Wawancara kasir', 'Aplikasi kasir'],
    [-10, 'Isi halaman tentang kami', 'Company profile', -3], [-9, 'Rapikan kategori barang', 'Sistem inventaris', 0], [-9, 'Baca bab relasi database', 'Belajar'],
    [-6, 'Halaman daftar produk', 'Website toko', 1], [-5, 'Halaman detail produk', 'Website toko', -1], [-5, 'Form input barang masuk', 'Sistem inventaris', 2],
    [-4, 'Perpanjang SIM', null, 3],
    [-3, 'Keranjang belanja', 'Website toko', 0], [-3, 'Kirim contoh warna ke client', 'Company profile'], [-2, 'Pasang login', 'Task manager'],
    [-2, 'Cek stok akhir gudang dua', 'Sistem inventaris', -1], [-1, 'Perbaiki gambar produk pecah', 'Website toko', 0], [0, 'Balas email client', 'Company profile', 0],
  ]
  past.forEach(([day, title, project, due], i) => {
    now = d(day - 4); hour = 9
    const id = add(title, project, { due_date: due === undefined ? null : d(day + due) })
    now = d(day - 1); hour = 10 + (i % 4)
    patchTask(ctx, id, { status: 'doing' })
    // Sebagian sempat dikembalikan ke Todo, lalu dilanjutkan besoknya.
    if (i % 5 === 0) { hour += 2; patchTask(ctx, id, { status: 'todo' }); now = d(day); hour = 9; patchTask(ctx, id, { status: 'doing' }) }
    now = d(day); hour = 11 + (i % 6)
    patchTask(ctx, id, { status: 'done' })
    if (day < 0) db.query('UPDATE tasks SET completed_at = ? WHERE id = ?').run(`${d(day)}T08:00:00.000Z`, id)
  })

  now = d(-8)
  add('Kirim revisi invoice bulan lalu', 'Website toko', { due_date: d(-3), priority: 1, labels: ['uang'] })
  add('Cocokkan data stok dengan gudang', 'Sistem inventaris', { due_date: d(-1), notes: 'Selisih 12 barang di rak C.' })

  now = d(-2); hour = 9
  const friday = addDays(weekStart(real), 4)
  const weekly = add('Laporan mingguan', 'Laporan', { due_date: weekday(real) === 5 ? friday : real, repeat_rule: 'weekly', labels: ['rutin'], subtasks: ['Kumpulkan data penjualan', 'Cek stok akhir', 'Tulis ringkasan', 'Kirim ke atasan'] })
  tick(weekly, 2)
  add('Kirim desain halaman depan', 'Company profile', { due_date: real, priority: 1, labels: ['desain'] })
  const pay = add('Form pembayaran transfer', 'Website toko', { status: 'doing', due_date: d(2), priority: 1, subtasks: ['Form unggah bukti', 'Notifikasi ke admin', 'Uji di HP'], labels: ['fitur'] })
  tick(pay, 1)
  const barcode = add('Cetak barcode barang', 'Sistem inventaris', { status: 'doing', labels: ['fitur'] })
  hour = 14; patchTask(ctx, barcode, { status: 'todo' })
  now = d(-1); hour = 10; patchTask(ctx, barcode, { status: 'doing' })
  now = d(-2); hour = 9
  add('Rapikan README', 'Task manager', { priority: 3 })
  add('Telepon bengkel', null)
  add('Catat ide fitur pengingat', 'Task manager', { labels: ['ide'] })
  const wait = (id: number, waiting_for: string, check: number) => moveTask(ctx, id, { status: 'waiting', before_id: null, waiting_for, check_date: d(check) })
  wait(add('Foto produk untuk katalog', 'Website toko'), 'Client A', 0)
  wait(add('Persetujuan anggaran server', 'Sistem inventaris', { due_date: d(8) }), 'atasan', 3)

  now = d(-11); hour = 9
  add('Tombol bayar tidak muncul di iPhone', 'Website toko', { due_date: d(1), priority: 1, labels: ['bug'] })
  add('Halaman kontak dengan peta', 'Company profile', { due_date: d(3) })
  add('Pindahkan domain ke server baru', 'Company profile', { due_date: d(5), subtasks: ['Backup situs lama', 'Ubah DNS', 'Cek sertifikat'] })
  now = d(-18)
  add('Rancang tampilan struk', 'Aplikasi kasir', { due_date: d(9), labels: ['desain'] })
  add('Wawancara bagian HRD', 'Absensi karyawan', { due_date: d(7), labels: ['meeting'] })
  add('Pilih mesin sidik jari', 'Absensi karyawan')
  add('Coba printer thermal 58 mm', 'Aplikasi kasir', { link: 'https://example.com/printer' })
  add('Rapat evaluasi bulanan', 'Laporan', { due_date: d(6), repeat_rule: 'monthly', labels: ['meeting', 'rutin'] })
  add('Ekspor data barang ke Excel supaya bagian keuangan bisa mengecek tanpa harus masuk ke aplikasi', 'Sistem inventaris', { labels: ['fitur'] })
  now = d(-5)
  add('Selesaikan materi TypeScript', 'Belajar', { priority: 3 })
  add('Bayar listrik', null, { due_date: d(4), repeat_rule: 'monthly', labels: ['uang'] })
  add('Cari kado ulang tahun', null)

  now = real
  const toko = { project_id: P['Website toko'] }
  propose(ctx, 'Meeting awal Client A', [
    { kind: 'meeting', body: { ...toko, title: 'Meeting awal website toko', meeting_date: d(-16), summary: 'Toko butuh katalog, keranjang, dan pembayaran transfer.\nGateway pembayaran dibahas lagi setelah situs jalan.\nFoto produk disiapkan client.' } },
    { kind: 'task', body: { ...toko, title: 'Siapkan halaman konfirmasi pembayaran', due_date: d(6), labels: ['fitur'] } },
  ])
  decide(ctx, pending(ctx).flatMap((b) => b.items.map((x) => x.id)), true)

  const katalog = { new_project: { workspace_id: FREELANCE, client: 'Client B', name: 'Katalog produk' } }
  propose(ctx, 'Meeting Client B', [
    { kind: 'meeting', body: { ...katalog, title: 'Rencana katalog produk', meeting_date: d(-1), summary: 'Client B mau katalog terpisah dari company profile.\nIsi awal 40 produk, data dikirim dalam Excel.\nTarget tayang akhir Januari.' } },
    { kind: 'task', body: { ...katalog, title: 'Buat contoh halaman katalog', due_date: d(8), priority: 1, subtasks: ['Daftar produk', 'Halaman detail'], labels: ['desain'] } },
    { kind: 'task', body: { ...katalog, title: 'Data 40 produk dalam Excel', waiting_for: 'Client B' } },
    { kind: 'task', body: { project_id: P['Company profile'], title: 'Tambah link ke katalog di menu', notes: 'Setelah katalog tayang.' } },
  ])
  const domain = db.query("SELECT id FROM tasks WHERE title = 'Pindahkan domain ke server baru'").get() as { id: number }
  propose(ctx, 'Geser jadwal domain', [{ kind: 'change', task_id: domain.id, body: { due_date: d(9), priority: 1 } }])
})()
console.log('Sample data added:', db.query("SELECT status, count(*) AS n FROM tasks GROUP BY status").all())
db.close()
