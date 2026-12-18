import type { Repeat, Status, Subtask, Task, TaskDetail, TaskEvent } from '../shared/types.ts'
import { date, fail, oneOf, text, type Body, type Ctx } from './context.ts'
import { nextDue } from './recurrence.ts'

const STATUSES = ['todo', 'doing', 'waiting', 'done'] as const
const REPEATS = [null, 'daily', 'weekly', 'monthly'] as const

type Row = Omit<Task, 'labels' | 'worked_ms'> & { labels: string; repeat_day: number | null; next_task_id: number | null }
type Param = string | number | null

const SELECT = `
  SELECT t.*, p.name AS project_name, p.client_id, g.name AS client_name,
    p.workspace_id, w.name AS workspace_name, m.title AS meeting_title,
    (SELECT count(*) FROM subtasks s WHERE s.task_id = t.id) AS sub_total,
    (SELECT count(*) FROM subtasks s WHERE s.task_id = t.id AND s.done = 1) AS sub_done,
    (SELECT json_group_array(l.name) FROM task_labels tl JOIN labels l ON l.id = tl.label_id
      WHERE tl.task_id = t.id) AS labels
  FROM tasks t
  LEFT JOIN projects p ON p.id = t.project_id
  LEFT JOIN clients g ON g.id = p.client_id
  LEFT JOIN workspaces w ON w.id = p.workspace_id
  LEFT JOIN meetings m ON m.id = t.meeting_id`

export const ORDER_URGENT = 'ORDER BY t.priority, t.due_date IS NULL, t.due_date, t.id'

/** Syarat tambahan saat satu workspace dipilih. */
export const inWorkspace = (ws: number | null) => (ws === null ? '' : ` AND p.workspace_id = ${ws}`)
/** Task tanpa proyek masih menunggu di Usulan, jadi belum ikut Dashboard, Rekap, dan menu Task. */
export const withProject = ' AND t.project_id IS NOT NULL'

/** Semua kata harus ada, urutannya bebas, di judul, catatan, proyek, client, label, atau langkah. Perlu alias t dan p. */
export function matching(q: string): { sql: string; params: string[]; inTitle: string } {
  const words = q.split(/\s+/).filter(Boolean)
  const all = `(t.title || char(10) || t.notes || char(10) || coalesce(p.name, '') || char(10)
    || coalesce((SELECT name FROM clients WHERE id = p.client_id), '') || char(10)
    || coalesce((SELECT group_concat(l.name, char(10)) FROM task_labels x JOIN labels l ON l.id = x.label_id WHERE x.task_id = t.id), '') || char(10)
    || coalesce((SELECT group_concat(s.title, char(10)) FROM subtasks s WHERE s.task_id = t.id), ''))`
  const each = (where: string) => words.map(() => `instr(lower(${where}), lower(?)) > 0`).join(' AND ') || '1'
  return { sql: `(${each(all)})`, params: words, inTitle: `(${each('t.title')})` }
}

export const now = (ctx: Ctx) => ctx.now?.() ?? Date.now()

/** Mencatat bahwa mulai sekarang task berstatus `to`. */
function record(ctx: Ctx, id: number, kind: TaskEvent['kind'], from: Status | null, to: Status) {
  ctx.db.query('INSERT INTO task_events (task_id, at, kind, from_status, to_status) VALUES (?, ?, ?, ?, ?)').run(id, now(ctx), kind, from, to)
}

/** Lama berstatus Doing per task: dari tiap kali masuk Doing sampai status berikutnya, atau sampai sekarang. */
function worked(ctx: Ctx, ids: number[]): Map<number, number> {
  const total = new Map<number, number>()
  if (!ids.length) return total
  const rows = ctx.db.query(`SELECT task_id, at, to_status FROM task_events WHERE task_id IN (${ids.map(() => '?').join(',')}) ORDER BY task_id, id`)
    .all(...ids) as { task_id: number; at: number; to_status: Status }[]
  const end = now(ctx)
  rows.forEach((e, i) => {
    if (e.to_status !== 'doing') return
    const next = rows[i + 1]?.task_id === e.task_id ? rows[i + 1]!.at : end
    total.set(e.task_id, (total.get(e.task_id) ?? 0) + Math.max(0, next - e.at))
  })
  return total
}

export function listTasks(ctx: Ctx, where: string, params: Param[] = [], order = ORDER_URGENT): Task[] {
  const rows = ctx.db.query(`${SELECT} WHERE ${where} ${order}`).all(...params) as Row[]
  const w = worked(ctx, rows.map((r) => r.id))
  return rows.map((r) => ({ ...r, labels: JSON.parse(r.labels) as string[], worked_ms: w.get(r.id) ?? 0 }))
}

function row(ctx: Ctx, id: number): Row {
  return (ctx.db.query(`${SELECT} WHERE t.id = ?`).get(id) as Row | null) ?? fail(404, 'Task tidak ditemukan')
}

export function getTask(ctx: Ctx, id: number): TaskDetail {
  const r = row(ctx, id)
  const subtasks = ctx.db.query('SELECT id, task_id, title, done FROM subtasks WHERE task_id = ? ORDER BY position, id').all(id) as Subtask[]
  const events = ctx.db.query('SELECT at, kind, from_status, to_status FROM task_events WHERE task_id = ? ORDER BY id').all(id) as TaskEvent[]
  return { ...r, labels: JSON.parse(r.labels), subtasks, events, worked_ms: worked(ctx, [id]).get(id) ?? 0 }
}

/** Hanya kolom yang dikirim yang masuk hasil. */
export function readFields(ctx: Ctx, b: Body): Record<string, Param> {
  const f: Record<string, Param> = {}
  if ('title' in b) f.title = text(b.title, 'Judul', 300, true)
  if ('notes' in b) f.notes = text(b.notes, 'Catatan', 20_000)
  if ('link' in b) {
    f.link = text(b.link, 'Link', 2000)
    if (f.link && !/^https?:\/\//i.test(f.link)) fail(400, 'Link harus diawali http:// atau https://')
  }
  if ('priority' in b) f.priority = oneOf(b.priority, [1, 2, 3], 'Prioritas')
  if ('due_date' in b) f.due_date = date(b.due_date, 'Deadline')
  if ('waiting_for' in b) f.waiting_for = text(b.waiting_for, 'Menunggu siapa', 200)
  if ('check_date' in b) f.check_date = date(b.check_date, 'Tanggal cek')
  if ('repeat_rule' in b) f.repeat_rule = oneOf(b.repeat_rule, REPEATS, 'Pengulangan')
  if ('project_id' in b) {
    f.project_id = b.project_id === null ? null : Number(b.project_id)
    if (f.project_id !== null && !ctx.db.query('SELECT 1 FROM projects WHERE id = ?').get(f.project_id)) {
      fail(400, 'Proyek tidak ditemukan')
    }
  }
  return f
}

function update({ db }: Ctx, id: number, f: Record<string, Param>) {
  const keys = Object.keys(f)
  if (!keys.length) return
  db.query(`UPDATE tasks SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).run(...Object.values(f), id)
}

function insert(ctx: Ctx, f: Record<string, Param>): number {
  const { db, today } = ctx
  const all: Record<string, Param> = {
    ...f, created_at: new Date().toISOString(), created_date: today(),
    position: (db.query("SELECT coalesce(max(position), 0) + 1 AS p FROM tasks WHERE status = 'todo'").get() as { p: number }).p,
  }
  const keys = Object.keys(all)
  const r = db.query(`INSERT INTO tasks (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`).run(...Object.values(all))
  const id = Number(r.lastInsertRowid)
  record(ctx, id, 'created', null, 'todo')
  return id
}

export function readList(v: unknown, label: string, count: number, max: number): string[] {
  if (!Array.isArray(v)) return fail(400, `${label} harus berupa daftar`)
  if (v.length > count) fail(400, `${label} maksimal ${count}`)
  return v.map((x) => text(x, label, max, true))
}
export const readLabels = (v: unknown) => readList(v, 'Label', 20, 40)
export const readSteps = (v: unknown) => readList(v, 'Langkah', 100, 300)

export function setLabels({ db }: Ctx, id: number, v: unknown) {
  const names = readLabels(v)
  db.query('DELETE FROM task_labels WHERE task_id = ?').run(id)
  for (const n of names) {
    db.query('INSERT OR IGNORE INTO labels (name) VALUES (?)').run(n)
    db.query('INSERT OR IGNORE INTO task_labels SELECT ?, id FROM labels WHERE name = ?').run(id, n)
  }
  pruneLabels({ db })
}

export const pruneLabels = ({ db }: Pick<Ctx, 'db'>) =>
  db.run('DELETE FROM labels WHERE id NOT IN (SELECT label_id FROM task_labels)')

export function createTask(ctx: Ctx, b: Body): number {
  return ctx.db.transaction(() => {
    const f = readFields(ctx, { title: '', ...b })
    checkRepeat(f.repeat_rule ?? null, f.due_date ?? null)
    if (f.repeat_rule) f.repeat_day = Number(String(f.due_date).slice(8))
    const id = insert(ctx, f)
    if ('labels' in b) setLabels(ctx, id, b.labels)
    if ('subtasks' in b) addSubtasks(ctx, id, b.subtasks)
    if (b.status !== undefined && b.status !== 'todo') moveTask(ctx, id, { status: b.status, before_id: null })
    return id
  })()
}

function addSubtasks({ db }: Ctx, id: number, v: unknown) {
  const q = db.query('INSERT INTO subtasks (task_id, title, position) VALUES (?, ?, ?)')
  readSteps(v).forEach((x, i) => q.run(id, x, i + 1))
}

function checkRepeat(rule: Param, due: Param) {
  if (rule && !due) fail(400, 'Task berulang perlu deadline')
}

export function patchTask(ctx: Ctx, id: number, b: Body) {
  ctx.db.transaction(() => {
    const old = row(ctx, id)
    const f = readFields(ctx, b)
    const due = 'due_date' in f ? f.due_date! : old.due_date
    const rule = 'repeat_rule' in f ? f.repeat_rule! : old.repeat_rule
    checkRepeat(rule, due)
    if ('due_date' in f || 'repeat_rule' in f) f.repeat_day = rule ? Number(String(due).slice(8)) : null
    update(ctx, id, { ...f, touched: 1 })
    if ('labels' in b) setLabels(ctx, id, b.labels)
    if ('status' in b) setStatus(ctx, id, oneOf(b.status, STATUSES, 'Status'))
  })()
}

function setStatus(ctx: Ctx, id: number, status: Status) {
  const t = row(ctx, id)
  if (t.status === status) return
  const f: Record<string, Param> = { status, touched: 1 }
  if (t.status === 'waiting') Object.assign(f, { waiting_for: '', check_date: null })
  if (status === 'done') Object.assign(f, { completed_at: new Date().toISOString(), completed_date: ctx.today() })
  if (t.status === 'done') Object.assign(f, { completed_at: null, completed_date: null })
  update(ctx, id, f)
  record(ctx, id, 'status', t.status, status)
  if (status === 'done' && t.repeat_rule && !t.next_task_id) spawnNext(ctx, t, t.repeat_rule)
  // Centang dibatalkan: buang task berikutnya kalau belum pernah disentuh.
  if (t.status === 'done' && t.next_task_id) {
    ctx.db.query('DELETE FROM tasks WHERE id = ? AND touched = 0').run(t.next_task_id)
  }
}

function spawnNext(ctx: Ctx, t: Row, rule: Repeat) {
  const day = t.repeat_day ?? Number(t.due_date!.slice(8))
  const next = insert(ctx, {
    project_id: t.project_id, title: t.title, notes: t.notes, link: t.link, priority: t.priority,
    due_date: nextDue(t.due_date!, rule, day, ctx.today()), repeat_rule: rule, repeat_day: day,
  })
  ctx.db.query('INSERT INTO subtasks (task_id, title, position) SELECT ?, title, position FROM subtasks WHERE task_id = ?').run(next, t.id)
  ctx.db.query('INSERT INTO task_labels SELECT ?, label_id FROM task_labels WHERE task_id = ?').run(next, t.id)
  update(ctx, t.id, { next_task_id: next })
}

/** Pindah kolom dan/atau urutan. `before_id` null berarti paling bawah. */
export function moveTask(ctx: Ctx, id: number, b: Body) {
  ctx.db.transaction(() => {
    const status = oneOf(b.status, STATUSES, 'Status')
    setStatus(ctx, id, status)
    if (status === 'waiting') {
      const { waiting_for, check_date } = b
      update(ctx, id, readFields(ctx, {
        ...(waiting_for !== undefined && { waiting_for }), ...(check_date !== undefined && { check_date }),
      }))
    }
    const ids = (ctx.db.query('SELECT id FROM tasks WHERE status = ? AND id <> ? ORDER BY position, id').all(status, id) as { id: number }[]).map((r) => r.id)
    const at = b.before_id == null ? -1 : ids.indexOf(Number(b.before_id))
    ids.splice(at < 0 ? ids.length : at, 0, id)
    const q = ctx.db.query('UPDATE tasks SET position = ? WHERE id = ?')
    ids.forEach((x, i) => q.run(i + 1, x))
  })()
}
