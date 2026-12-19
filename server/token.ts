import { createHash, randomBytes } from 'node:crypto'
import type { Security } from '../shared/types.ts'
import type { Ctx } from './context.ts'

type Db = Pick<Ctx, 'db'>
const hash = (t: string) => createHash('sha256').update(t).digest('hex')
/** Pemakaian dari IP dan program yang sama cukup dicatat sekali per menit. */
const RECORD_EVERY = 60_000

/** Hanya satu token yang berlaku. Membuat yang baru mematikan yang lama. */
export function newToken({ db }: Db): string {
  const token = 'tm_' + randomBytes(32).toString('base64url')
  db.transaction(() => {
    db.run('DELETE FROM api_tokens')
    db.query('INSERT INTO api_tokens (token_hash, created_at) VALUES (?, ?)').run(hash(token), new Date().toISOString())
  })()
  return token
}
export const revokeToken = ({ db }: Db) => db.run('DELETE FROM api_tokens').changes

/** Memeriksa header Authorization. Kalau benar, waktu, IP, dan program pemakainya dicatat. */
export function useToken(ctx: Pick<Ctx, 'db' | 'now'>, header: string | undefined, from: { ip: string; agent: string }): boolean {
  const token = header?.match(/^Bearer (\S+)$/i)?.[1]
  if (!token) return false
  const h = hash(token)
  if (!ctx.db.query('SELECT 1 FROM api_tokens WHERE token_hash = ?').get(h)) return false
  const at = ctx.now?.() ?? Date.now()
  ctx.db.query('UPDATE api_tokens SET used_at = ?, ip = ?, agent = ? WHERE token_hash = ? AND (used_at IS NULL OR used_at <= ? OR ip <> ? OR agent <> ?)')
    .run(at, from.ip, from.agent, h, at - RECORD_EVERY, from.ip, from.agent)
  return true
}

/** Token yang aktif tanpa nilai rahasianya, atau null kalau tidak ada. */
export const tokenInfo = ({ db }: Db) =>
  db.query('SELECT created_at, used_at, ip, agent FROM api_tokens').get() as Security['mcp']
