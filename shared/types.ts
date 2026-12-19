export type Status = 'todo' | 'doing' | 'waiting' | 'done'
export type Repeat = 'daily' | 'weekly' | 'monthly'

export interface Workspace { id: number; name: string }
export interface Client { id: number; workspace_id: number; name: string }

export interface Project {
  id: number; workspace_id: number; client_id: number | null; name: string; notes: string
  due_date: string | null; archived: number
  total: number; done: number; overdue: number; waiting: number
}

export interface Task {
  id: number; project_id: number | null; title: string; notes: string; link: string
  status: Status; priority: 1 | 2 | 3
  due_date: string | null
  waiting_for: string; check_date: string | null
  repeat_rule: Repeat | null; position: number
  created_at: string; completed_at: string | null; completed_date: string | null
  project_name: string | null; client_id: number | null; client_name: string | null
  workspace_id: number | null; workspace_name: string | null
  meeting_id: number | null; meeting_title: string | null
  sub_total: number; sub_done: number; labels: string[]
  /** Lama berstatus Doing, dijumlah dari semua kali masuk Doing, dalam milidetik. */
  worked_ms: number
}

export interface Subtask { id: number; task_id: number; title: string; done: number }
/** Mulai saat `at` (milidetik), task berstatus `to_status`. `since`: sudah berstatus itu saat riwayat mulai dicatat. */
export interface TaskEvent { at: number; kind: 'created' | 'status' | 'since'; from_status: Status | null; to_status: Status }
export interface TaskDetail extends Task { subtasks: Subtask[]; events: TaskEvent[] }
/** Task di Sampah. `expires_at`: saat dibuang permanen. */
export interface TrashItem { id: number; task_id: number; title: string; place: string; deleted_at: number; expires_at: number }
export interface BackupFile { name: string; size: number; created_at: number }

export interface Bootstrap {
  today: string; workspaces: Workspace[]; clients: Client[]; projects: Project[]; labels: string[]
  /** Task belum selesai yang tidak punya proyek, dan usulan yang menunggu diterima. */
  inbox: number; proposals: number
}

export interface TodayView {
  overdue: Task[]; check: Task[]; due: Task[]
  doing: Task[]; done: Task[]
  /** Yang telat di luar workspace yang sedang dilihat. id null berarti tanpa proyek. */
  elsewhere: { id: number | null; name: string; count: number }[]
  /** Jatuh tempo besok sampai tujuh hari lagi. Task yang sama bisa juga ada di bagian lain. */
  upcoming: Task[]
  /** Banyaknya task selesai minggu ini dan minggu lalu. */
  week: { now: number; last: number }
}

export interface Meeting { id: number; project_id: number; title: string; meeting_date: string; summary: string; tasks: { id: number; title: string; done: number }[] }

/** Proyek yang belum ada. Dibuat saat usulannya diterima. */
export interface NewProject { workspace_id: number; client: string | null; name: string }
interface Target { project_id: number | null; new_project: NewProject | null }
export interface MeetingDraft extends Target { title: string; meeting_date: string; summary: string }
export interface TaskDraft extends Target {
  title: string; notes: string; priority: 1 | 2 | 3; due_date: string | null
  labels: string[]; subtasks: string[]; waiting_for: string
}
export interface TaskChange {
  title?: string; notes?: string; status?: Status; priority?: 1 | 2 | 3
  due_date?: string | null; project_id?: number | null; waiting_for?: string; check_date?: string | null
}
export type Proposal =
  | { id: number; kind: 'meeting'; payload: MeetingDraft }
  | { id: number; kind: 'task'; payload: TaskDraft }
  | { id: number; kind: 'change'; payload: TaskChange; task: Task }
export interface ProposalBatch { id: number; title: string; created_at: string; items: Proposal[] }

/** Riwayat task selesai. `total` dan `months` menghitung semuanya, `tasks` hanya yang dimuat. */
export interface History { total: number; months: { month: string; count: number }[]; tasks: Task[] }

export interface Recap {
  start: string; end: string
  /** Keadaan sekarang, tidak tergantung minggu yang dilihat. */
  totals: { total: number; done: number; open: number; overdue: number; todo: number; doing: number; waiting: number }
  weeks: { start: string; created: number; done: number }[]
  /** count: selesai di minggu itu, created: masuk di minggu itu. */
  perArea: { id: number | null; name: string; count: number; created: number }[]
  perProject: { project_id: number | null; name: string; count: number; created: number }[]
  done: Task[]; late: Task[]; stuck: Task[]
}

/** Waktu dalam milidetik. `seen_at` kosong untuk sesi yang dibuat sebelum ada catatan perangkat. */
export interface Security {
  /** IP yang terbaca untuk permintaan ini. */
  ip: string
  /** Ada proxy di depan, tapi TRUST_PROXY belum dinyalakan. */
  proxy_unread: boolean
  sessions: { id: number; current: boolean; created_at: number | null; seen_at: number | null; ip: string; agent: string }[]
  blocks: { ip: string; fails: number; until: number }[]
  logins: { id: number; at: number; ip: string; agent: string; ok: number }[]
  week_fails: number
  /** Token MCP yang aktif. `created_at` berupa ISO, `used_at` kosong kalau belum pernah dipakai. */
  mcp: { created_at: string; used_at: number | null; ip: string; agent: string } | null
}
