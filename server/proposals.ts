import type { MeetingDraft, NewProject, Proposal, ProposalBatch, TaskChange, TaskDraft } from '../shared/types.ts'
import { date, fail, oneOf, text, type Body, type Ctx } from './context.ts'
import { ensureProject, findProject, projectId, readNewProject } from './structure.ts'
import { createTask, getTask, listTasks, patchTask, readFields, readLabels, readSteps } from './tasks.ts'

type Kind = Proposal['kind']
interface Row { id: number; batch_id: number; kind: Kind; task_id: number | null; payload: string; state: string; result_id: number | null }

const CHANGES = ['title', 'notes', 'status', 'priority', 'due_date', 'project_id', 'waiting_for', 'check_date'] as const

/** Proyek tujuan: yang sudah ada, atau yang dibuat saat diterima. */
function readTarget(ctx: Ctx, b: Body): { project_id: number | null; new_project: NewProject | null } {
  if (b.project_id != null) return { project_id: projectId(ctx, b.project_id), new_project: null }
  if (b.new_project == null) return { project_id: null, new_project: null }
  const p = readNewProject(ctx, b.new_project)
  const found = findProject(ctx, p)
  return found ? { project_id: found, new_project: null } : { project_id: null, new_project: p }
}

function readPayload(ctx: Ctx, kind: Kind, b: Body): MeetingDraft | TaskDraft | TaskChange {
  if (kind === 'meeting') {
    const target = readTarget(ctx, b)
    if (!target.project_id && !target.new_project) fail(400, 'Ringkasan meeting perlu proyek')
    return {
      ...target, title: text(b.title, 'Judul meeting', 200, true), summary: text(b.summary, 'Ringkasan', 20_000, true),
      meeting_date: date(b.meeting_date, 'Tanggal meeting') ?? ctx.today(),
    }
  }
  if (kind === 'task') {
    const { title, notes, priority, due_date, waiting_for } = readFields(ctx, {
      title: b.title ?? '', notes: b.notes ?? '', priority: b.priority ?? 2, due_date: b.due_date ?? null, waiting_for: b.waiting_for ?? '',
    })
    return {
      ...readTarget(ctx, b), title, notes, priority, due_date, waiting_for,
      labels: readLabels(b.labels ?? []), subtasks: readSteps(b.subtasks ?? []),
    } as TaskDraft
  }
  const sent = Object.fromEntries(CHANGES.filter((k) => k in b).map((k) => [k, b[k]]))
  const f: Body = readFields(ctx, sent)
  if ('status' in sent) f.status = oneOf(sent.status, ['todo', 'doing', 'waiting', 'done'], 'Status')
  if (!Object.keys(f).length) fail(400, 'Tidak ada yang diubah')
  return f as TaskChange
}

export function propose(ctx: Ctx, title: string, items: { kind: Kind; task_id?: number; body: Body }[]): { batch_id: number; count: number } {
  return ctx.db.transaction(() => {
    const batch_id = Number(ctx.db.query('INSERT INTO proposal_batches (title, created_at) VALUES (?, ?)')
      .run(text(title, 'Judul usulan', 200, true), new Date().toISOString()).lastInsertRowid)
    const q = ctx.db.query('INSERT INTO proposals (batch_id, kind, task_id, payload) VALUES (?, ?, ?, ?)')
    for (const { kind, task_id, body } of items) {
      if (task_id !== undefined) getTask(ctx, task_id)
      q.run(batch_id, kind, task_id ?? null, JSON.stringify(readPayload(ctx, kind, body)))
    }
    return { batch_id, count: items.length }
  })()
}

export function pending(ctx: Ctx): ProposalBatch[] {
  const rows = ctx.db.query("SELECT * FROM proposals WHERE state = 'pending' ORDER BY id").all() as Row[]
  const batches = ctx.db.query('SELECT * FROM proposal_batches ORDER BY id DESC').all() as Omit<ProposalBatch, 'items'>[]
  const tasks = new Map(listTasks(ctx, "t.id IN (SELECT task_id FROM proposals WHERE state = 'pending')").map((t) => [t.id, t]))
  const own = Map.groupBy(rows, (r) => r.batch_id)
  return batches.filter((b) => own.has(b.id)).map((b) => ({
    ...b,
    items: own.get(b.id)!.map((r) => ({
      id: r.id, kind: r.kind, payload: JSON.parse(r.payload), ...(r.kind === 'change' && { task: tasks.get(r.task_id!) }),
    }) as Proposal),
  }))
}

function waiting({ db }: Ctx, id: number): Row {
  const r = db.query('SELECT * FROM proposals WHERE id = ?').get(id) as Row | null
  if (!r) return fail(404, 'Usulan tidak ditemukan')
  return r.state === 'pending' ? r : fail(409, 'Usulan ini sudah diputuskan')
}

export function editProposal(ctx: Ctx, id: number, b: Body) {
  const r = waiting(ctx, id)
  const old = JSON.parse(r.payload) as Body
  // Memilih proyek lain menggantikan rencana proyek baru.
  if ('project_id' in b && r.kind !== 'change') old.new_project = null
  ctx.db.query('UPDATE proposals SET payload = ? WHERE id = ?').run(JSON.stringify(readPayload(ctx, r.kind, { ...old, ...b })), id)
}

function accept(ctx: Ctx, id: number) {
  const r = waiting(ctx, id)
  const { db } = ctx
  // Dibaca ulang karena proyek atau workspace bisa berubah sejak diusulkan.
  const p = readPayload(ctx, r.kind, JSON.parse(r.payload))
  let result: number
  if (r.kind === 'change') {
    result = r.task_id!
    patchTask(ctx, result, { ...p })
  } else {
    const target = p as MeetingDraft | TaskDraft
    const project_id = target.new_project ? ensureProject(ctx, target.new_project) : target.project_id
    if (r.kind === 'meeting') {
      const m = p as MeetingDraft
      result = Number(db.query('INSERT INTO meetings (project_id, title, meeting_date, summary) VALUES (?, ?, ?, ?)')
        .run(project_id, m.title, m.meeting_date, m.summary).lastInsertRowid)
      db.query("UPDATE tasks SET meeting_id = ? WHERE id IN (SELECT result_id FROM proposals WHERE batch_id = ? AND kind = 'task' AND state = 'accepted')").run(result, r.batch_id)
    } else {
      const { new_project: _, ...t } = p as TaskDraft
      result = createTask(ctx, { ...t, project_id, status: t.waiting_for ? 'waiting' : 'todo' })
      db.query(`UPDATE tasks SET meeting_id = (SELECT m.id FROM proposals x JOIN meetings m ON m.id = x.result_id
        WHERE x.batch_id = ? AND x.kind = 'meeting' AND x.state = 'accepted') WHERE id = ?`).run(r.batch_id, result)
    }
  }
  db.query("UPDATE proposals SET state = 'accepted', result_id = ? WHERE id = ?").run(result, id)
}

/** Semua diterima atau tidak sama sekali. */
export function decide(ctx: Ctx, ids: number[], ok: boolean) {
  ctx.db.transaction(() => {
    for (const id of ids) {
      if (ok) accept(ctx, id)
      else ctx.db.query("UPDATE proposals SET state = 'rejected' WHERE id = ?").run(waiting(ctx, id).id)
    }
  })()
}
