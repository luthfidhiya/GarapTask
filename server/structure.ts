import type { Bootstrap, Client, NewProject, Project, Workspace } from '../shared/types.ts'
import { date, fail, id, oneOf, text, type Body, type Ctx } from './context.ts'

/** Workspace, client, dan proyek beserta hitungan tasknya. */
export function bootstrap({ db, today }: Ctx): Bootstrap {
  const n = (sql: string) => (db.query(sql).get() as { n: number }).n
  return {
    today: today(),
    workspaces: db.query('SELECT id, name FROM workspaces ORDER BY position, id').all() as Workspace[],
    clients: db.query('SELECT id, workspace_id, name FROM clients ORDER BY name COLLATE NOCASE').all() as Client[],
    projects: db.query(`
      SELECT p.*, count(t.id) AS total,
        coalesce(sum(t.status = 'done'), 0) AS done,
        coalesce(sum(t.status <> 'done' AND t.due_date < ?), 0) AS overdue,
        coalesce(sum(t.status = 'waiting'), 0) AS waiting
      FROM projects p LEFT JOIN tasks t ON t.project_id = p.id
      GROUP BY p.id ORDER BY p.name COLLATE NOCASE`).all(today()) as Project[],
    labels: (db.query('SELECT name FROM labels ORDER BY name').all() as { name: string }[]).map((l) => l.name),
    inbox: n("SELECT count(*) AS n FROM tasks WHERE project_id IS NULL AND status <> 'done'"),
    proposals: n("SELECT count(*) AS n FROM proposals WHERE state = 'pending'"),
  }
}

export function workspaceId({ db }: Ctx, v: unknown): number {
  const w = Number(v)
  return db.query('SELECT 1 FROM workspaces WHERE id = ?').get(w) ? w : fail(400, 'Pilih workspace dulu')
}

export function readNewProject(ctx: Ctx, v: unknown): NewProject {
  if (typeof v !== 'object' || v === null) return fail(400, 'Proyek baru tidak terbaca')
  const b = v as Body
  return {
    workspace_id: workspaceId(ctx, b.workspace_id),
    client: b.client ? text(b.client, 'Nama client', 100, true) : null,
    name: text(b.name, 'Nama proyek', 100, true),
  }
}

export function findProject({ db }: Ctx, p: NewProject): number | null {
  const r = db.query(`
    SELECT p.id FROM projects p LEFT JOIN clients c ON c.id = p.client_id
    WHERE p.workspace_id = ?1 AND lower(p.name) = lower(?2) AND coalesce(lower(c.name), '') = coalesce(lower(?3), '')
    ORDER BY p.archived, p.id`).get(p.workspace_id, p.name, p.client) as { id: number } | null
  return r?.id ?? null
}

/** Memakai proyek dan client yang sudah ada kalau namanya sama. */
export function ensureProject(ctx: Ctx, p: NewProject): number {
  const found = findProject(ctx, p)
  if (found) return found
  let client_id: number | null = null
  if (p.client) {
    const c = ctx.db.query('SELECT id FROM clients WHERE workspace_id = ? AND lower(name) = lower(?)').get(p.workspace_id, p.client) as { id: number } | null
    client_id = c?.id ?? createClient(ctx, { name: p.client, workspace_id: p.workspace_id })
  }
  return createProject(ctx, { name: p.name, workspace_id: p.workspace_id, client_id })
}

export function createClient(ctx: Ctx, b: Body): number {
  const x = ctx.db.query('INSERT INTO clients (name, workspace_id) VALUES (?, ?)').run(text(b.name, 'Nama client', 100, true), workspaceId(ctx, b.workspace_id))
  return Number(x.lastInsertRowid)
}

function readProject(ctx: Ctx, b: Body) {
  const f: Record<string, string | number | null> = {}
  if ('name' in b) f.name = text(b.name, 'Nama proyek', 100, true)
  if ('notes' in b) f.notes = text(b.notes, 'Catatan', 50_000)
  if ('due_date' in b) f.due_date = date(b.due_date, 'Deadline')
  if ('archived' in b) f.archived = oneOf(b.archived, [true, false], 'Arsip') ? 1 : 0
  if ('workspace_id' in b) f.workspace_id = workspaceId(ctx, b.workspace_id)
  if ('client_id' in b) {
    f.client_id = b.client_id === null ? null : Number(b.client_id)
    if (f.client_id !== null) {
      const c = ctx.db.query('SELECT workspace_id FROM clients WHERE id = ?').get(f.client_id) as { workspace_id: number } | null
      if (!c) return fail(400, 'Client tidak ditemukan')
      f.workspace_id = c.workspace_id
    }
  } else if ('workspace_id' in f) f.client_id = null
  return f
}

export function createProject(ctx: Ctx, b: Body): number {
  const f = readProject(ctx, { name: '', ...b })
  if (!f.workspace_id) fail(400, 'Pilih workspace dulu')
  const k = Object.keys(f)
  const x = ctx.db.query(`INSERT INTO projects (${k.join(', ')}) VALUES (${k.map(() => '?').join(', ')})`).run(...Object.values(f))
  return Number(x.lastInsertRowid)
}

export function patchProject(ctx: Ctx, p: number, b: Body) {
  const f = readProject(ctx, b)
  const k = Object.keys(f)
  if (!k.length) fail(400, 'Tidak ada yang diubah')
  const x = ctx.db.query(`UPDATE projects SET ${k.map((n) => `${n} = ?`).join(', ')} WHERE id = ?`).run(...Object.values(f), p)
  if (!x.changes) fail(404, 'Proyek tidak ditemukan')
}

export const projectId = ({ db }: Ctx, v: unknown): number => {
  const p = id(v)
  return db.query('SELECT 1 FROM projects WHERE id = ?').get(p) ? p : fail(400, 'Proyek tidak ditemukan')
}
