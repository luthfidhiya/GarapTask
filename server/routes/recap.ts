import { Hono } from 'hono'
import { addDays, weekStart } from '../../shared/dates.ts'
import type { History, Recap, Task } from '../../shared/types.ts'
import { date, id, scope, type Ctx } from '../context.ts'
import { inWorkspace, listTasks, matching, withProject } from '../tasks.ts'

const WEEKS = 8

/** Banyaknya task selesai (count) dan task masuk (created) per kelompok, terbanyak selesai di atas. */
function countBy<K extends number | null>(done: Task[], created: Task[], key: (t: Task) => K, name: (t: Task) => string) {
  const rows = new Map<K, { id: K; name: string; count: number; created: number }>()
  const row = (t: Task) => rows.get(key(t)) ?? rows.set(key(t), { id: key(t), name: name(t), count: 0, created: 0 }).get(key(t))!
  for (const t of done) row(t).count++
  for (const t of created) row(t).created++
  return [...rows.values()].sort((a, b) => b.count - a.count || b.created - a.created || a.name.localeCompare(b.name))
}

export function buildRecap(ctx: Ctx, day: string, ws: number | null = null): Recap {
  const start = weekStart(day)
  const end = addDays(start, 6)
  const today = ctx.today()
  const only = inWorkspace(ws) + withProject
  // Minggu berjalan dinilai sampai kemarin, karena task hari ini belum telat.
  const cutoff = end < today ? end : addDays(today, -1)
  const done = listTasks(ctx, "t.status = 'done' AND t.completed_date BETWEEN ? AND ?" + only, [start, end], 'ORDER BY t.completed_at')
  const created = listTasks(ctx, 't.created_date BETWEEN ? AND ?' + only, [start, end], 'ORDER BY t.id')
  const totals = ctx.db.query(`
    SELECT count(*) AS total, coalesce(sum(t.status = 'done'), 0) AS done, coalesce(sum(t.status <> 'done'), 0) AS open,
      coalesce(sum(t.status <> 'done' AND t.due_date < ?), 0) AS overdue,
      coalesce(sum(t.status = 'todo'), 0) AS todo, coalesce(sum(t.status = 'doing'), 0) AS doing, coalesce(sum(t.status = 'waiting'), 0) AS waiting
    FROM tasks t LEFT JOIN projects p ON p.id = t.project_id
    WHERE coalesce(p.archived, 0) = 0${only}`).get(today) as Recap['totals']
  const week = ctx.db.query(`
    SELECT coalesce(sum(t.created_date BETWEEN ?1 AND ?2), 0) AS created, coalesce(sum(t.completed_date BETWEEN ?1 AND ?2), 0) AS done
    FROM tasks t LEFT JOIN projects p ON p.id = t.project_id WHERE 1${only}`)
  // Jendela grafik berakhir di minggu ini dan baru bergeser kalau minggu yang dipilih lebih lama dari itu.
  const now = weekStart(today)
  const last = start <= now && start > addDays(now, -7 * WEEKS) ? now : start
  return {
    start, end, totals, done,
    weeks: Array.from({ length: WEEKS }, (_, i) => {
      const from = addDays(last, (i - WEEKS + 1) * 7)
      return { start: from, ...(week.get(from, addDays(from, 6)) as { created: number; done: number }) }
    }),
    perArea: ws === null
      ? countBy(done, created, (t) => t.workspace_id, (t) => t.workspace_name ?? 'Tanpa proyek')
      : countBy(done, created, (t) => t.client_id, (t) => t.client_name ?? 'Tanpa client'),
    perProject: countBy(done, created, (t) => t.project_id, (t) => t.project_name ?? 'Tanpa proyek')
      .map(({ id, ...x }) => ({ project_id: id, ...x })),
    late: done.filter((t) => t.due_date && t.completed_date! > t.due_date),
    // Sudah lewat deadline dan belum selesai sampai minggu itu berakhir.
    stuck: listTasks(ctx,
      't.due_date <= ? AND t.created_date <= ? AND (t.completed_date IS NULL OR t.completed_date > ?) AND coalesce(p.archived, 0) = 0' + only,
      [cutoff, end, end], 'ORDER BY t.due_date, t.priority'),
  }
}

function buildHistory(ctx: Ctx, q: Record<string, string | undefined>): History {
  const where = ["t.status = 'done' AND t.project_id IS NOT NULL"]
  const params: (string | number)[] = []
  if (q.workspace) { where.push('p.workspace_id = ?'); params.push(id(q.workspace)) }
  if (q.client) { where.push('p.client_id = ?'); params.push(id(q.client)) }
  if (q.project) { where.push('t.project_id = ?'); params.push(id(q.project)) }
  const from = date(q.from ?? null, 'Dari'), to = date(q.to ?? null, 'Sampai')
  if (from) { where.push('t.completed_date >= ?'); params.push(from) }
  if (to) { where.push('t.completed_date <= ?'); params.push(to) }
  if (q.q) {
    const found = matching(q.q)
    where.push(found.sql)
    params.push(...found.params)
  }
  const all = where.join(' AND ')
  const months = ctx.db.query(`
    SELECT substr(t.completed_date, 1, 7) AS month, count(*) AS count
    FROM tasks t LEFT JOIN projects p ON p.id = t.project_id WHERE ${all} GROUP BY month ORDER BY month DESC`).all(...params) as History['months']
  const limit = Math.min(q.limit ? id(q.limit) : 100, 10_000)
  return {
    total: months.reduce((n, m) => n + m.count, 0), months,
    tasks: listTasks(ctx, all, params, `ORDER BY t.completed_date DESC, t.completed_at DESC, t.id DESC LIMIT ${limit}`),
  }
}

export function recapRoutes(ctx: Ctx) {
  return new Hono()
    .get('/recap', (c) => c.json(buildRecap(ctx, date(c.req.query('week') ?? null, 'Minggu') ?? ctx.today(), scope(c.req.query('workspace')))))
    .get('/history', (c) => c.json(buildHistory(ctx, c.req.query())))
}
