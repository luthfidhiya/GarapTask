// Writes a checked snapshot of the database to the backups folder next to it and prints its path.
import { Database } from 'bun:sqlite'
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'

const source = process.env.DB_PATH || './data/tasks.db'
const dir = join(dirname(source), 'backups')
mkdirSync(dir, { recursive: true })
const target = join(dir, `tasks-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.db`)
const db = new Database(source, { readwrite: true, create: false })
db.query('VACUUM INTO ?').run(target)
db.close()
const copy = new Database(target, { readonly: true })
const { integrity_check } = copy.query('PRAGMA integrity_check').get() as { integrity_check: string }
copy.close()
if (integrity_check !== 'ok') {
  console.error(`Backup failed the integrity check: ${integrity_check}`)
  process.exit(1)
}
console.log(target)
