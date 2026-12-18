import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { HTTPException } from 'hono/http-exception'
import { authRoutes } from './auth.ts'
import { MAX_UPLOAD } from './backup.ts'
import { fail, type Ctx } from './context.ts'
import { mcpRoutes } from './mcp.ts'
import { projectRoutes } from './routes/projects.ts'
import { proposalRoutes } from './routes/proposals.ts'
import { recapRoutes } from './routes/recap.ts'
import { backupRoutes } from './routes/backups.ts'
import { taskRoutes } from './routes/tasks.ts'

/** Batas kiriman biasa. Unggahan backup punya batasnya sendiri, MAX_UPLOAD. */
export const MAX_BODY = 1024 * 1024

export function createApp(ctx: Ctx) {
  const app = new Hono()
  app.onError((e, c) => {
    if (e instanceof HTTPException) return c.json({ error: e.message }, e.status)
    if (e instanceof SyntaxError) return c.json({ error: 'Data yang dikirim tidak terbaca' }, 400)
    console.error(e)
    return c.json({ error: 'Server gagal memproses. Cek log server.' }, 500)
  })
  app.use('*', async (c, next) => {
    await next()
    c.header('X-Content-Type-Options', 'nosniff')
    c.header('X-Frame-Options', 'DENY')
    // Browser selalu memakai HTTPS untuk alamat ini selama setahun.
    if (ctx.secureCookie) c.header('Strict-Transport-Security', 'max-age=31536000')
    c.header('Referrer-Policy', 'same-origin')
    c.header('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'")
  })
  // Server menerima kiriman sampai sebesar unggahan backup. Selain alamat unggah, batasnya 1 MB,
  // jadi login dan API lain tidak bisa dibanjiri kiriman besar.
  const small = bodyLimit({ maxSize: MAX_BODY, onError: () => fail(413, 'Data yang dikirim terlalu besar') })
  const upload = bodyLimit({ maxSize: MAX_UPLOAD, onError: () => fail(413, 'File terlalu besar. Batasnya 200 MB.') })
  app.use('*', (c, next) => (c.req.method === 'PUT' && c.req.path === '/api/backups/upload' ? upload : small)(c, next))
  app.use('/api/*', async (c, next) => {
    if (['POST', 'PATCH'].includes(c.req.method)) {
      if (!c.req.header('content-type')?.startsWith('application/json')) fail(415, 'Permintaan harus berupa JSON')
      const b = await c.req.json()
      if (typeof b !== 'object' || b === null || Array.isArray(b)) fail(400, 'Data yang dikirim tidak terbaca')
    }
    c.header('Cache-Control', 'no-store')
    await next()
  })
  app.route('/', mcpRoutes(ctx))
  app.get('/api/health', (c) => c.json({ ok: true }))
  const auth = authRoutes(ctx)
  app.route('/api', auth.routes)
  app.use('/api/*', auth.guard)
  app.route('/api', auth.security)
  app.route('/api', taskRoutes(ctx))
  app.route('/api', projectRoutes(ctx))
  app.route('/api', recapRoutes(ctx))
  app.route('/api', proposalRoutes(ctx))
  app.route('/api', backupRoutes(ctx))
  app.all('/api/*', () => fail(404, 'Alamat API tidak ada'))
  return app
}
