import type { Task, TodayView } from '../shared/types.ts'
import { addDays, weekStart } from '../shared/dates.ts'
import type { Ctx } from './context.ts'
import { inWorkspace, listTasks, withProject } from './tasks.ts'

/** Isi Dashboard dan tab kerja di Rekap. Hanya task yang sudah punya proyek. Tiap task masuk ke satu bagian saja, yaitu bagian pertama yang cocok, kecuali upcoming. */
export function buildToday(ctx: Ctx, ws: number | null = null): TodayView {
  const today = ctx.today()
  const only = inWorkspace(ws) + withProject
  const v: TodayView = { overdue: [], check: [], due: [], doing: [], done: [], elsewhere: [], upcoming: [], week: { now: 0, last: 0 } }
  const section = (t: Task): Task[] | null => {
    if (t.due_date && t.due_date < today) return v.overdue
    if (t.status === 'waiting' && t.check_date && t.check_date <= today) return v.check
    if (t.due_date === today) return v.due
    if (t.status === 'doing') return v.doing
    return null
  }
  for (const t of listTasks(ctx, "t.status <> 'done' AND coalesce(p.archived, 0) = 0" + only)) section(t)?.push(t)
  v.done = listTasks(ctx, "t.status = 'done' AND t.completed_date = ?" + only, [today], 'ORDER BY t.completed_at DESC')
  v.upcoming = listTasks(ctx, "t.status <> 'done' AND t.due_date BETWEEN ? AND ? AND coalesce(p.archived, 0) = 0" + only,
    [addDays(today, 1), addDays(today, 7)], 'ORDER BY t.due_date, t.priority, t.id')
  const monday = weekStart(today)
  v.week = ctx.db.query(`
    SELECT coalesce(sum(t.completed_date >= ?1), 0) AS now, coalesce(sum(t.completed_date < ?1), 0) AS last
    FROM tasks t LEFT JOIN projects p ON p.id = t.project_id
    WHERE t.status = 'done' AND t.completed_date >= ?2${only}`).get(monday, addDays(monday, -7)) as TodayView['week']
  if (ws !== null) {
    v.elsewhere = ctx.db.query(`
      SELECT p.workspace_id AS id, w.name AS name, count(*) AS count
      FROM tasks t LEFT JOIN projects p ON p.id = t.project_id LEFT JOIN workspaces w ON w.id = p.workspace_id
      WHERE t.status <> 'done' AND t.due_date < ? AND coalesce(p.archived, 0) = 0 AND t.project_id IS NOT NULL AND p.workspace_id IS NOT ?
      GROUP BY p.workspace_id ORDER BY w.position`).all(today, ws) as TodayView['elsewhere']
  }
  return v
}
