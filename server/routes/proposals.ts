import { Hono } from 'hono'
import { fail, id, oneOf, type Body, type Ctx } from '../context.ts'
import { decide, editProposal, pending } from '../proposals.ts'

export function proposalRoutes(ctx: Ctx) {
  const r = new Hono()
  r.get('/proposals', (c) => c.json(pending(ctx)))
  r.patch('/proposals/:id', async (c) => {
    editProposal(ctx, id(c.req.param('id')), await c.req.json<Body>())
    return c.json({ ok: true })
  })
  r.post('/proposals/decide', async (c) => {
    const b = await c.req.json<Body>()
    if (!Array.isArray(b.ids) || !b.ids.length) return fail(400, 'Pilih usulan dulu')
    decide(ctx, b.ids.map(id), oneOf(b.accept, [true, false], 'Keputusan'))
    return c.json({ ok: true })
  })
  return r
}
