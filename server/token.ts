import { createHash, randomBytes } from 'node:crypto'
import type { Ctx } from './context.ts'

type Db = Pick<Ctx, 'db'>
const hash = (t: string) => createHash('sha256').update(t).digest('hex')

/** Hanya satu token yang berlaku. Membuat yang baru mematikan yang lama. */
export function newToken({ db }: Db): string {
  const token = 'tm_' + randomBytes(32).toString('base64url')
  db.transaction(() => {
    db.run('DELETE FROM api_tokens')
    db.query('INSERT INTO api_tokens VALUES (?, ?)').run(hash(token), new Date().toISOString())
  })()
  return token
}
export const revokeToken = ({ db }: Db) => db.run('DELETE FROM api_tokens').changes
export const validToken = ({ db }: Db, header: string | undefined) => {
  const token = header?.match(/^Bearer (\S+)$/i)?.[1]
  return !!token && !!db.query('SELECT 1 FROM api_tokens WHERE token_hash = ?').get(hash(token))
}
