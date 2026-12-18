import { Hono } from 'hono'
import type { Meeting } from '../../shared/types.ts'
import { fail, id, text, type Body, type Ctx } from '../context.ts'
import { bootstrap, createClient, createProject, patchProject, workspaceId } from '../structure.ts'

export function projectRoutes(ctx: Ctx) {
  const { db } = ctx
  const r = new Hono()
  const has = (sql: string, x: number) => !!db.query(sql).get(x)

  r.get('/bootstrap', (c) => c.json(bootstrap(ctx)))

  r.post('/workspaces', async (c) => {
    const name = text((await c.req.json<Body>()).name, 'Nama workspace', 100, true)
    const x = db.query('INSERT INTO workspaces (name, position) VALUES (?, (SELECT coalesce(max(position), 0) + 1 FROM workspaces))').run(name)
    return c.json({ id: Number(x.lastInsertRowid) }, 201)
  })
  r.patch('/workspaces/:id', async (c) => {
    const w = id(c.req.param('id'))
    const b = await c.req.json<Body>()
    if (!has('SELECT 1 FROM workspaces WHERE id = ?', w)) fail(404, 'Workspace tidak ditemukan')
    db.transaction(() => {
      if ('name' in b) db.query('UPDATE workspaces SET name = ? WHERE id = ?').run(text(b.name, 'Nama workspace', 100, true), w)
      if ('index' in b) {
        const ids = (db.query('SELECT id FROM workspaces WHERE id <> ? ORDER BY position, id').all(w) as { id: number }[]).map((x) => x.id)
        ids.splice(Math.max(0, Number(b.index) || 0), 0, w)
        ids.forEach((x, i) => db.query('UPDATE workspaces SET position = ? WHERE id = ?').run(i + 1, x))
      }
    })()
    return c.json({ ok: true })
  })
  r.delete('/workspaces/:id', (c) => {
    const w = id(c.req.param('id'))
    if (has('SELECT 1 FROM clients WHERE workspace_id = ?', w) || has('SELECT 1 FROM projects WHERE workspace_id = ?', w)) {
      fail(409, 'Workspace ini masih punya client atau proyek. Pindahkan dulu isinya.')
    }
    if ((db.query('SELECT count(*) AS n FROM workspaces').get() as { n: number }).n <= 1) fail(409, 'Harus ada minimal satu workspace')
    db.query('DELETE FROM workspaces WHERE id = ?').run(w)
    return c.json({ ok: true })
  })

  r.post('/clients', async (c) => c.json({ id: createClient(ctx, await c.req.json<Body>()) }, 201))
  r.patch('/clients/:id', async (c) => {
    const g = id(c.req.param('id'))
    const b = await c.req.json<Body>()
    if (!has('SELECT 1 FROM clients WHERE id = ?', g)) fail(404, 'Client tidak ditemukan')
    db.transaction(() => {
      if ('name' in b) db.query('UPDATE clients SET name = ? WHERE id = ?').run(text(b.name, 'Nama client', 100, true), g)
      if ('workspace_id' in b) {
        const w = workspaceId(ctx, b.workspace_id)
        db.query('UPDATE clients SET workspace_id = ? WHERE id = ?').run(w, g)
        db.query('UPDATE projects SET workspace_id = ? WHERE client_id = ?').run(w, g)
      }
    })()
    return c.json({ ok: true })
  })
  r.delete('/clients/:id', (c) => {
    db.query('DELETE FROM clients WHERE id = ?').run(id(c.req.param('id')))
    return c.json({ ok: true })
  })

  r.post('/projects', async (c) => c.json({ id: createProject(ctx, await c.req.json<Body>()) }, 201))
  r.patch('/projects/:id', async (c) => {
    patchProject(ctx, id(c.req.param('id')), await c.req.json<Body>())
    return c.json({ ok: true })
  })
  r.delete('/projects/:id', (c) => {
    const p = id(c.req.param('id'))
    if (has('SELECT 1 FROM tasks WHERE project_id = ?', p)) fail(409, 'Proyek ini masih punya task. Arsipkan saja, atau hapus tasknya dulu.')
    if (has('SELECT 1 FROM meetings WHERE project_id = ?', p)) fail(409, 'Proyek ini masih punya ringkasan meeting. Arsipkan saja, atau hapus ringkasannya dulu.')
    db.query('DELETE FROM projects WHERE id = ?').run(p)
    return c.json({ ok: true })
  })

  r.get('/projects/:id/meetings', (c) => {
    const rows = db.query(`
      SELECT m.*, (SELECT json_group_array(json_object('id', t.id, 'title', t.title, 'done', t.status = 'done'))
        FROM tasks t WHERE t.meeting_id = m.id) AS tasks
      FROM meetings m WHERE m.project_id = ? ORDER BY m.meeting_date DESC, m.id DESC`).all(id(c.req.param('id'))) as (Omit<Meeting, 'tasks'> & { tasks: string })[]
    return c.json(rows.map((m): Meeting => ({ ...m, tasks: JSON.parse(m.tasks) })))
  })
  r.delete('/meetings/:id', (c) => {
    const m = id(c.req.param('id'))
    // Nomor baris bisa dipakai ulang, jadi usulannya tidak boleh terus menunjuk ke nomor ini.
    db.query("UPDATE proposals SET result_id = NULL WHERE kind = 'meeting' AND result_id = ?").run(m)
    db.query('DELETE FROM meetings WHERE id = ?').run(m)
    return c.json({ ok: true })
  })
  return r
}
