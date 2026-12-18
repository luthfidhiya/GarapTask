import { Hono } from 'hono'
import { fail, type Ctx } from '../context.ts'
import { MAX_UPLOAD, backupFile, deleteBackup, listBackups, makeBackup, restoreBackup, saveUpload } from '../backup.ts'

export function backupRoutes(ctx: Ctx) {
  const r = new Hono()
  r.get('/backups', (c) => c.json(listBackups(ctx)))
  r.post('/backups', (c) => c.json(makeBackup(ctx), 201))
  // Unggahan memakai PUT dengan isi mentah, jadi tidak lewat pemeriksaan JSON. Browser lain situs tetap tidak bisa mengirimnya tanpa izin CORS.
  r.put('/backups/upload', async (c) => {
    if (c.req.header('content-type') !== 'application/octet-stream') fail(415, 'Kirim file sebagai application/octet-stream')
    if (Number(c.req.header('content-length') ?? 0) > MAX_UPLOAD) fail(413, 'File terlalu besar. Batasnya 200 MB.')
    return c.json(saveUpload(ctx, new Uint8Array(await c.req.arrayBuffer())), 201)
  })
  r.get('/backups/:name', (c) => {
    const name = c.req.param('name')
    return new Response(Bun.file(backupFile(ctx, name)), {
      headers: {
        'Content-Type': 'application/vnd.sqlite3',
        'Content-Disposition': `attachment; filename="${name}"`,
        'Cache-Control': 'no-store',
      },
    })
  })
  r.delete('/backups/:name', (c) => { deleteBackup(ctx, c.req.param('name')); return c.json({ ok: true }) })
  r.post('/backups/:name/restore', (c) => c.json({ safety: restoreBackup(ctx, c.req.param('name')) }))
  return r
}
