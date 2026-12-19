import { Database } from 'bun:sqlite'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'

// Tambah migrasi baru di akhir daftar. Jangan ubah yang sudah pernah dijalankan.
const MIGRATIONS = [`
  CREATE TABLE groups (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    position INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE projects (
    id INTEGER PRIMARY KEY,
    group_id INTEGER REFERENCES groups(id) ON DELETE SET NULL,
    name TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    due_date TEXT,
    archived INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE tasks (
    id INTEGER PRIMARY KEY,
    project_id INTEGER REFERENCES projects(id) ON DELETE RESTRICT,
    title TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    link TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo','doing','waiting','done')),
    priority INTEGER NOT NULL DEFAULT 2 CHECK (priority BETWEEN 1 AND 3),
    due_date TEXT,
    planned_date TEXT,
    waiting_for TEXT NOT NULL DEFAULT '',
    check_date TEXT,
    position INTEGER NOT NULL DEFAULT 0,
    repeat_rule TEXT CHECK (repeat_rule IN ('daily','weekly','monthly')),
    repeat_day INTEGER,
    next_task_id INTEGER REFERENCES tasks(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL,
    created_date TEXT NOT NULL,
    touched INTEGER NOT NULL DEFAULT 0,
    completed_at TEXT,
    completed_date TEXT,
    CHECK (repeat_rule IS NULL OR due_date IS NOT NULL)
  );
  CREATE INDEX tasks_project ON tasks(project_id);
  CREATE INDEX tasks_status ON tasks(status, position);
  CREATE INDEX tasks_next ON tasks(next_task_id);
  CREATE TABLE subtasks (
    id INTEGER PRIMARY KEY,
    task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    done INTEGER NOT NULL DEFAULT 0,
    position INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX subtasks_task ON subtasks(task_id);
  CREATE TABLE labels (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE);
  CREATE TABLE task_labels (
    task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
    label_id INTEGER NOT NULL REFERENCES labels(id) ON DELETE CASCADE,
    PRIMARY KEY (task_id, label_id)
  );
  CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, expires_at INTEGER NOT NULL);
`, `
  CREATE TABLE workspaces (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    position INTEGER NOT NULL DEFAULT 0
  );
  INSERT INTO workspaces (id, name, position) VALUES (1, 'Freelance', 1), (2, 'Kantor', 2), (3, 'Pribadi', 3);
  ALTER TABLE groups RENAME TO clients;
  ALTER TABLE projects RENAME COLUMN group_id TO client_id;
  ALTER TABLE clients ADD COLUMN workspace_id INTEGER REFERENCES workspaces(id) ON DELETE RESTRICT;
  -- Proyek tanpa client tetap punya workspace. Kalau ada client, nilainya selalu sama dengan milik client.
  ALTER TABLE projects ADD COLUMN workspace_id INTEGER REFERENCES workspaces(id) ON DELETE RESTRICT;
  UPDATE clients SET workspace_id = 1;
  UPDATE projects SET workspace_id = 1;
  CREATE TABLE meetings (
    id INTEGER PRIMARY KEY,
    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE RESTRICT,
    title TEXT NOT NULL,
    meeting_date TEXT NOT NULL,
    summary TEXT NOT NULL DEFAULT ''
  );
  CREATE INDEX meetings_project ON meetings(project_id);
  ALTER TABLE tasks ADD COLUMN meeting_id INTEGER REFERENCES meetings(id) ON DELETE SET NULL;
  CREATE INDEX tasks_meeting ON tasks(meeting_id);
  CREATE TABLE proposal_batches (id INTEGER PRIMARY KEY, title TEXT NOT NULL, created_at TEXT NOT NULL);
  CREATE TABLE proposals (
    id INTEGER PRIMARY KEY,
    batch_id INTEGER NOT NULL REFERENCES proposal_batches(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('meeting','task','change')),
    task_id INTEGER REFERENCES tasks(id) ON DELETE CASCADE,
    payload TEXT NOT NULL,
    state TEXT NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','accepted','rejected')),
    result_id INTEGER
  );
  CREATE INDEX proposals_batch ON proposals(batch_id);
  CREATE INDEX proposals_task ON proposals(task_id);
  CREATE TABLE api_tokens (token_hash TEXT PRIMARY KEY, created_at TEXT NOT NULL);
`, `
  -- Waktu dalam milidetik. Sesi lama tetap berlaku, tapi perangkatnya tidak diketahui.
  ALTER TABLE sessions ADD COLUMN created_at INTEGER;
  ALTER TABLE sessions ADD COLUMN seen_at INTEGER;
  ALTER TABLE sessions ADD COLUMN ip TEXT NOT NULL DEFAULT '';
  ALTER TABLE sessions ADD COLUMN agent TEXT NOT NULL DEFAULT '';
  CREATE TABLE logins (id INTEGER PRIMARY KEY, at INTEGER NOT NULL, ip TEXT NOT NULL, agent TEXT NOT NULL, ok INTEGER NOT NULL);
  CREATE INDEX logins_at ON logins(at);
  CREATE TABLE login_blocks (ip TEXT PRIMARY KEY, fails INTEGER NOT NULL, last_at INTEGER NOT NULL, until INTEGER NOT NULL);
`, `
  -- Riwayat status. Tiap baris: mulai saat at, task berstatus to_status. from_status kosong berarti tidak diketahui.
  -- kind: created (dibuat), status (pindah status), since (sudah berstatus itu saat riwayat mulai dicatat).
  CREATE TABLE task_events (
    id INTEGER PRIMARY KEY,
    task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
    at INTEGER NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('created','status','since')),
    from_status TEXT,
    to_status TEXT NOT NULL
  );
  CREATE INDEX task_events_task ON task_events(task_id, id);
  -- Yang pasti diketahui dari data lama: kapan dibuat dan kapan selesai. Waktu mulai Doing tidak pernah dicatat, jadi tidak dikarang.
  INSERT INTO task_events (task_id, at, kind, to_status)
    SELECT id, CAST(strftime('%s', created_at) AS INTEGER) * 1000, 'created', 'todo' FROM tasks ORDER BY id;
  INSERT INTO task_events (task_id, at, kind, to_status)
    SELECT id, CAST(strftime('%s', completed_at) AS INTEGER) * 1000, 'since', 'done' FROM tasks WHERE status = 'done' AND completed_at IS NOT NULL ORDER BY id;
  INSERT INTO task_events (task_id, at, kind, to_status)
    SELECT id, CAST(strftime('%s', 'now') AS INTEGER) * 1000, 'since', status FROM tasks WHERE status IN ('doing', 'waiting') ORDER BY id;
  -- Fitur "Kerjakan hari ini" dihapus: pemilik langsung memindahkan task ke Doing.
  ALTER TABLE tasks DROP COLUMN planned_date;
`, `
  -- Sampah: task yang dihapus disimpan utuh (isi, langkah, label, riwayat) selama 30 hari, lalu dibuang.
  -- Task-nya sendiri benar-benar keluar dari tabel tasks, jadi tidak ada daftar lain yang perlu menyaringnya.
  CREATE TABLE trash (
    id INTEGER PRIMARY KEY,
    task_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    place TEXT NOT NULL,
    deleted_at INTEGER NOT NULL,
    data TEXT NOT NULL
  );
  CREATE INDEX trash_deleted ON trash(deleted_at);
`, `
  -- Pemakaian terakhir token MCP (milidetik), supaya token yang bocor ketahuan dari halaman Keamanan.
  ALTER TABLE api_tokens ADD COLUMN used_at INTEGER;
  ALTER TABLE api_tokens ADD COLUMN ip TEXT NOT NULL DEFAULT '';
  ALTER TABLE api_tokens ADD COLUMN agent TEXT NOT NULL DEFAULT '';
`]

/** Versi susunan database yang dipahami aplikasi ini. */
export const schemaVersion = () => MIGRATIONS.length

export function openDb(path: string): Database {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
  const db = new Database(path, { create: true, strict: true })
  db.run('PRAGMA journal_mode = WAL')
  db.run('PRAGMA foreign_keys = ON')
  db.run('PRAGMA busy_timeout = 5000')
  const { user_version } = db.query('PRAGMA user_version').get() as { user_version: number }
  for (let v = user_version; v < MIGRATIONS.length; v++) {
    db.transaction(() => {
      db.run(MIGRATIONS[v]!)
      db.run(`PRAGMA user_version = ${v + 1}`)
    })()
  }
  return db
}
