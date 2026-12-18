import type { TrashItem } from '../shared/types.ts'
import { fail, type Ctx } from './context.ts'
import { now, pruneLabels, setLabels } from './tasks.ts'

/** Lama task disimpan di Sampah sebelum dibuang permanen. */
export const KEEP = 30 * 86_400_000

type Row = Record<string, string | number | null>
interface Saved { task: Row; subtasks: Row[]; labels: string[]; events: Row[] }

const purge = (ctx: Ctx) => ctx.db.query('DELETE FROM trash WHERE deleted_at <= ?').run(now(ctx) - KEEP)

/** Memindahkan task ke Sampah: isinya disimpan utuh, lalu task dihapus dari daftar. */
export function trashTask(ctx: Ctx, id: number): number {
  const { db } = ctx
  return db.transaction(() => {
    const task = (db.query('SELECT * FROM tasks WHERE id = ?').get(id) as Row | null) ?? fail(404, 'Task tidak ditemukan')
    const saved: Saved = {
      task,
      subtasks: db.query('SELECT title, done, position FROM subtasks WHERE task_id = ? ORDER BY position, id').all(id) as Row[],
      labels: (db.query('SELECT l.name FROM task_labels tl JOIN labels l ON l.id = tl.label_id WHERE tl.task_id = ? ORDER BY l.name').all(id) as { name: string }[]).map((l) => l.name),
      events: db.query('SELECT at, kind, from_status, to_status FROM task_events WHERE task_id = ? ORDER BY id').all(id) as Row[],
    }
    const where = db.query(`SELECT p.name AS project, coalesce(g.name, w.name) AS owner FROM projects p
      LEFT JOIN clients g ON g.id = p.client_id LEFT JOIN workspaces w ON w.id = p.workspace_id WHERE p.id = ?`).get(task.project_id ?? null) as { project: string; owner: string | null } | null
    const place = where ? [where.project, where.owner].filter(Boolean).join(', ') : 'Tanpa proyek'
    const trashId = Number(db.query('INSERT INTO trash (task_id, title, place, deleted_at, data) VALUES (?, ?, ?, ?, ?)').run(id, String(task.title), place, now(ctx), JSON.stringify(saved)).lastInsertRowid)
    db.query("UPDATE proposals SET result_id = NULL WHERE kind = 'task' AND result_id = ?").run(id)
    db.query('DELETE FROM tasks WHERE id = ?').run(id)
    pruneLabels(ctx)
    purge(ctx)
    return trashId
  })()
}

export function listTrash(ctx: Ctx): TrashItem[] {
  purge(ctx)
  const rows = ctx.db.query('SELECT id, task_id, title, place, deleted_at FROM trash ORDER BY deleted_at DESC, id DESC').all() as Omit<TrashItem, 'expires_at'>[]
  return rows.map((r) => ({ ...r, expires_at: r.deleted_at + KEEP }))
}

/**
 * Mengembalikan task dari Sampah. Nomornya dipakai lagi kalau belum terpakai.
 * Yang sudah tidak ada sejak dihapus (proyek, ringkasan meeting, task berulang berikutnya) dikosongkan,
 * jadi task tanpa proyek kembali ke Usulan.
 */
export function restoreTask(ctx: Ctx, trashId: number): number {
  const { db } = ctx
  return db.transaction(() => {
    const r = (db.query('SELECT data FROM trash WHERE id = ?').get(trashId) as { data: string } | null) ?? fail(404, 'Task ini sudah tidak ada di Sampah')
    const { task, subtasks, labels, events } = JSON.parse(r.data) as Saved
    const exists = (table: string, v: unknown) => v != null && !!db.query(`SELECT 1 FROM ${table} WHERE id = ?`).get(v as number)
    const row: Row = { ...task }
    if (exists('tasks', row.id)) delete row.id
    if (!exists('projects', row.project_id)) row.project_id = null
    if (!exists('meetings', row.meeting_id)) row.meeting_id = null
    if (!exists('tasks', row.next_task_id)) row.next_task_id = null
    const cols = (db.query('SELECT name FROM pragma_table_info(?)').all('tasks') as { name: string }[]).map((c) => c.name).filter((c) => c in row)
    const id = Number(db.query(`INSERT INTO tasks (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`).run(...cols.map((c) => row[c] ?? null)).lastInsertRowid)
    const step = db.query('INSERT INTO subtasks (task_id, title, done, position) VALUES (?, ?, ?, ?)')
    for (const s of subtasks) step.run(id, s.title ?? "", s.done ?? 0, s.position ?? 0)
    setLabels(ctx, id, labels)
    const event = db.query('INSERT INTO task_events (task_id, at, kind, from_status, to_status) VALUES (?, ?, ?, ?, ?)')
    for (const e of events) event.run(id, e.at ?? 0, e.kind ?? "status", e.from_status ?? null, e.to_status ?? "todo")
    db.query('DELETE FROM trash WHERE id = ?').run(trashId)
    return id
  })()
}

export const dropTrash = (ctx: Ctx, trashId: number) => ctx.db.query('DELETE FROM trash WHERE id = ?').run(trashId).changes
export const emptyTrash = (ctx: Ctx) => ctx.db.run('DELETE FROM trash').changes
