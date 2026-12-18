import { Database } from 'bun:sqlite'
import { copyFileSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { BackupFile } from '../shared/types.ts'
import { fail, type Ctx } from './context.ts'
import { openDb, schemaVersion } from './db.ts'

/** Nama file yang boleh disentuh lewat API. Mencegah keluar dari folder backup. */
const NAME = /^tasks-[0-9A-Za-z-]+\.db$/
/** Batas ukuran file yang diunggah. */
export const MAX_UPLOAD = 200 * 1024 * 1024
/** Data login tidak ikut dipulihkan: sesi yang sedang dipakai tetap berlaku, dan catatan keamanan tidak mundur. */
const KEEP_CURRENT = new Set(['sessions', 'logins', 'login_blocks', 'api_tokens'])

const dir = (ctx: Ctx) => {
  if (!ctx.backupDir) fail(404, 'Backup tidak tersedia di server ini')
  mkdirSync(ctx.backupDir!, { recursive: true })
  return ctx.backupDir!
}
const stamp = () => new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')
/** Nama baru yang belum dipakai. Dua backup di detik yang sama mendapat nomor -2, -3, dan seterusnya. */
const freshName = (ctx: Ctx, note: string) => {
  const base = `tasks-${stamp()}${note ? '-' + note : ''}`
  const taken = new Set(readdirSync(dir(ctx)))
  let name = `${base}.db`
  for (let n = 2; taken.has(name); n++) name = `${base}-${n}.db`
  return name
}
const pathOf = (ctx: Ctx, name: string) => {
  if (!NAME.test(name)) fail(404, 'Backup tidak ditemukan')
  const p = join(dir(ctx), name)
  try { statSync(p) } catch { fail(404, 'Backup tidak ditemukan') }
  return p
}
const info = (ctx: Ctx, name: string): BackupFile => {
  const st = statSync(join(dir(ctx), name))
  return { name, size: st.size, created_at: st.mtimeMs }
}

export function listBackups(ctx: Ctx): BackupFile[] {
  return readdirSync(dir(ctx)).filter((n) => NAME.test(n)).map((n) => info(ctx, n)).sort((a, b) => b.created_at - a.created_at)
}

/** Salinan utuh database saat ini, diperiksa sebelum dianggap jadi. `note` masuk ke nama file. */
export function makeBackup(ctx: Ctx, note = ''): BackupFile {
  const name = freshName(ctx, note)
  const target = join(dir(ctx), name)
  ctx.db.query('VACUUM INTO ?').run(target)
  if (check(target) !== 'ok') { rmSync(target, { force: true }); fail(422, 'Backup gagal diperiksa. Coba lagi.') }
  return info(ctx, name)
}

export const backupFile = (ctx: Ctx, name: string) => pathOf(ctx, name)
export const deleteBackup = (ctx: Ctx, name: string) => rmSync(pathOf(ctx, name))

/** Memeriksa file database tanpa mengubahnya. Mengembalikan 'ok' atau alasan penolakan. */
function check(path: string): string {
  let db: Database | null = null
  try {
    db = new Database(path, { readonly: true })
    const version = (db.query('PRAGMA user_version').get() as { user_version: number }).user_version
    if (!db.query("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'tasks'").get() || version < 1) return 'File ini bukan backup GarapTask'
    if (version > schemaVersion()) return 'Backup ini dari versi aplikasi yang lebih baru. Perbarui aplikasi dulu.'
    const { quick_check } = db.query('PRAGMA quick_check').get() as { quick_check: string }
    return quick_check === 'ok' ? 'ok' : 'File backup rusak'
  } catch {
    return 'File ini bukan database SQLite'
  } finally {
    db?.close()
  }
}

/** Menyimpan file unggahan ke folder backup setelah diperiksa. Belum memulihkan apa pun. */
export function saveUpload(ctx: Ctx, bytes: Uint8Array): BackupFile {
  if (bytes.byteLength > MAX_UPLOAD) fail(413, 'File terlalu besar. Batasnya 200 MB.')
  if (new TextDecoder().decode(bytes.subarray(0, 15)) !== 'SQLite format 3') fail(422, 'File ini bukan database SQLite')
  const name = freshName(ctx, 'unggahan')
  const target = join(dir(ctx), name)
  writeFileSync(target, bytes)
  const why = check(target)
  if (why !== 'ok') { rmSync(target, { force: true }); fail(422, why) }
  return info(ctx, name)
}

/**
 * Mengganti semua data dengan isi backup. Sebelumnya keadaan sekarang dibackup dulu,
 * jadi pemulihan yang salah pilih masih bisa dibatalkan dengan memulihkan backup itu.
 * Backup lama dinaikkan ke susunan terbaru di salinan sementara, lalu datanya disalin tabel per tabel.
 */
export function restoreBackup(ctx: Ctx, name: string): BackupFile {
  const source = pathOf(ctx, name)
  const why = check(source)
  if (why !== 'ok') fail(422, why)
  const temp = join(dir(ctx), `.pulihkan-${process.pid}-${Date.now()}.db`)
  copyFileSync(source, temp)
  try {
    openDb(temp).close()
    const safety = makeBackup(ctx, 'sebelum-pulihkan')
    const { db } = ctx
    const columns = (schema: string, table: string) =>
      (db.query(`SELECT name FROM pragma_table_info(?, ?)`).all(table, schema) as { name: string }[]).map((c) => c.name)
    db.run('PRAGMA foreign_keys = OFF')
    db.query('ATTACH ? AS src').run(temp)
    try {
      db.transaction(() => {
        const tables = (db.query("SELECT name FROM main.sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all() as { name: string }[])
          .map((t) => t.name).filter((t) => !KEEP_CURRENT.has(t))
        for (const t of tables) {
          db.run(`DELETE FROM main."${t}"`)
          const from = new Set(columns('src', t))
          const cols = columns('main', t).filter((c) => from.has(c)).map((c) => `"${c}"`).join(', ')
          if (cols) db.run(`INSERT INTO main."${t}" (${cols}) SELECT ${cols} FROM src."${t}"`)
        }
        if ((db.query('PRAGMA foreign_key_check').all() as unknown[]).length) fail(422, 'Isi backup tidak utuh, pemulihan dibatalkan')
      })()
    } finally {
      db.run('DETACH src')
      db.run('PRAGMA foreign_keys = ON')
    }
    return safety
  } finally {
    rmSync(temp, { force: true })
    rmSync(temp + '-wal', { force: true })
    rmSync(temp + '-shm', { force: true })
  }
}
