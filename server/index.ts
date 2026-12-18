import { dirname, join, resolve, sep } from 'node:path'
import { todayIn } from '../shared/dates.ts'
import { createApp } from './app.ts'
import { MAX_UPLOAD } from './backup.ts'
import { openDb } from './db.ts'

const env = process.env
const passwordHash = Buffer.from(env.APP_PASSWORD_HASH ?? '', 'base64').toString()
if (!passwordHash.startsWith('$')) {
  console.error('APP_PASSWORD_HASH is not set. Create it with: bun run hash-password')
  process.exit(1)
}
const timeZone = env.TZ || 'Asia/Jakarta'
const dbPath = env.DB_PATH || './data/tasks.db'
const app = createApp({
  db: openDb(dbPath),
  backupDir: join(dirname(dbPath), 'backups'),
  today: () => todayIn(timeZone),
  passwordHash,
  secureCookie: env.COOKIE_SECURE ? env.COOKIE_SECURE === '1' : env.NODE_ENV === 'production',
  trustProxy: env.TRUST_PROXY === '1',
})

const dist = resolve(import.meta.dir, '../web/dist')
app.get('*', async (c) => {
  const path = resolve(join(dist, c.req.path))
  if (path.startsWith(dist + sep)) {
    const file = Bun.file(path)
    if (await file.exists()) {
      const cache = c.req.path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache'
      return new Response(file, { headers: { 'Cache-Control': cache } })
    }
  }
  const index = Bun.file(join(dist, 'index.html'))
  if (!(await index.exists())) return c.text('The web app has not been built. Run: bun run build', 404)
  return new Response(index, { headers: { 'Cache-Control': 'no-cache' } })
})

const server = Bun.serve({ port: Number(env.PORT || 3000), hostname: env.HOST || '127.0.0.1', fetch: app.fetch, maxRequestBodySize: MAX_UPLOAD + 1024 * 1024 })
console.log(`Listening on ${server.url}`)
const stop = () => server.stop().then(() => process.exit(0))
process.on('SIGTERM', stop)
process.on('SIGINT', stop)
