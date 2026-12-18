import { Hono } from 'hono'
import { fail, id, oneOf, scope, text, type Body, type Ctx } from '../context.ts'
import { createTask, getTask, listTasks, matching, moveTask, patchTask, pruneLabels } from '../tasks.ts'
import { buildToday } from '../today.ts'
import { dropTrash, emptyTrash, listTrash, restoreTask, trashTask } from '../trash.ts'
import { addDays, diffDays, isDate } from '../../shared/dates.ts'

export function taskRoutes(ctx: Ctx) {
  const { db } = ctx
  const r = new Hono()

  r.get('/today', (c) => c.json(buildToday(ctx, scope(c.req.query('workspace')))))

  r.get('/tasks', (c) => {
    const q = c.req.query()
    const where: string[] = []
    const params: (string | number)[] = []
    if (q.inbox) where.push('t.project_id IS NULL')
    if (q.project) { where.push('t.project_id = ?'); params.push(id(q.project)) }
    if (q.client) { where.push('p.client_id = ?'); params.push(id(q.client)) }
    if (q.workspace) { where.push('p.workspace_id = ?'); params.push(id(q.workspace)) }
    if (q.label) {
      where.push('EXISTS (SELECT 1 FROM task_labels x JOIN labels l ON l.id = x.label_id WHERE x.task_id = t.id AND l.name = ?)')
      params.push(q.label)
    }
    const found = q.q ? matching(q.q) : null
    if (found) {
      where.push(found.sql)
      params.push(...found.params)
    } else if (!q.project) where.push('coalesce(p.archived, 0) = 0')
    // Kalender: task berproyek yang deadline-nya di rentang tanggal, termasuk yang sudah selesai.
    if (q.due_from || q.due_to) {
      if (!isDate(q.due_from) || !isDate(q.due_to) || q.due_to < q.due_from || diffDays(q.due_to, q.due_from) > 62) fail(400, 'Rentang tanggal kalender tidak valid')
      where.push('t.project_id IS NOT NULL', 't.due_date BETWEEN ? AND ?')
      params.push(q.due_from!, q.due_to!)
    }
    // Menu Task (papan dan daftar) hanya memuat task yang sudah punya proyek, dan yang selesai dua minggu terakhir.
    if (q.board) {
      where.push('t.project_id IS NOT NULL')
      where.push("(t.status <> 'done' OR t.completed_date >= ?)")
      params.push(addDays(ctx.today(), -14))
    }
    const order = q.due_from
      ? "ORDER BY t.due_date, t.status = 'done', t.priority, t.position, t.id"
      : q.board
      ? "ORDER BY CASE WHEN t.status = 'done' THEN t.completed_at END DESC, t.position, t.id"
      : `ORDER BY ${found ? `${found.inTitle} DESC, ` : ''}t.status = 'done', t.completed_at DESC, t.priority, t.due_date IS NULL, t.due_date, t.id`
    // Yang cocok di judulnya tampil lebih dulu.
    if (found && !q.board && !q.due_from) params.push(...found.params)
    return c.json(listTasks(ctx, where.join(' AND ') || '1', params, order))
  })

  r.post('/tasks', async (c) => c.json(getTask(ctx, createTask(ctx, await c.req.json<Body>())), 201))
  r.get('/tasks/:id', (c) => c.json(getTask(ctx, id(c.req.param('id')))))
  r.patch('/tasks/:id', async (c) => {
    const t = id(c.req.param('id'))
    patchTask(ctx, t, await c.req.json<Body>())
    return c.json(getTask(ctx, t))
  })
  r.post('/tasks/:id/move', async (c) => {
    const t = id(c.req.param('id'))
    moveTask(ctx, t, await c.req.json<Body>())
    return c.json(getTask(ctx, t))
  })
  // Hapus memindahkan ke Sampah. Dari Sampah task bisa dikembalikan selama 30 hari.
  r.delete('/tasks/:id', (c) => {
    return c.json({ trash_id: trashTask(ctx, id(c.req.param('id'))) })
  })
  r.get('/trash', (c) => c.json(listTrash(ctx)))
  r.post('/trash/:id/restore', (c) => c.json({ id: restoreTask(ctx, id(c.req.param('id'))) }))
  r.delete('/trash/:id', (c) => c.json({ ok: dropTrash(ctx, id(c.req.param('id'))) > 0 }))
  r.delete('/trash', (c) => c.json({ removed: emptyTrash(ctx) }))

  r.post('/tasks/:id/subtasks', async (c) => {
    const t = getTask(ctx, id(c.req.param('id')))
    const title = text((await c.req.json<Body>()).title, 'Langkah', 300, true)
    db.query('INSERT INTO subtasks (task_id, title, position) VALUES (?, ?, (SELECT coalesce(max(position), 0) + 1 FROM subtasks WHERE task_id = ?))').run(t.id, title, t.id)
    touch(t.id)
    return c.json(getTask(ctx, t.id), 201)
  })
  const touch = (taskId: number) => db.query('UPDATE tasks SET touched = 1 WHERE id = ?').run(taskId)
  const parentOf = (sub: number) =>
    (db.query('SELECT task_id FROM subtasks WHERE id = ?').get(sub) as { task_id: number } | null)?.task_id ?? fail(404, 'Langkah tidak ditemukan')
  r.patch('/subtasks/:id', async (c) => {
    const s = id(c.req.param('id'))
    const parent = parentOf(s)
    const b = await c.req.json<Body>()
    if ('title' in b) db.query('UPDATE subtasks SET title = ? WHERE id = ?').run(text(b.title, 'Langkah', 300, true), s)
    if ('done' in b) db.query('UPDATE subtasks SET done = ? WHERE id = ?').run(oneOf(b.done, [true, false], 'Nilai') ? 1 : 0, s)
    touch(parent)
    return c.json(getTask(ctx, parent))
  })
  r.delete('/subtasks/:id', (c) => {
    const s = id(c.req.param('id'))
    const parent = parentOf(s)
    db.query('DELETE FROM subtasks WHERE id = ?').run(s)
    touch(parent)
    return c.json(getTask(ctx, parent))
  })
  return r
}
