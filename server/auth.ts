import { createHash, randomBytes } from 'node:crypto'
import { Hono, type Context, type MiddlewareHandler } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import type { Security } from '../shared/types.ts'
import { fail, id, type Body, type Ctx } from './context.ts'
import { revokeToken, tokenInfo } from './token.ts'

const COOKIE = 'sesi'
const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
/** Sesi habis kalau tidak dipakai selama ini. Tiap kali dipakai, hitungannya mulai lagi. */
const IDLE = 30 * DAY
/** Batas mutlak sejak masuk, walaupun dipakai terus. */
const ABSOLUTE = 90 * DAY

/** Banyaknya salah berturut-turut dari satu IP, dan lama blokirnya. Setelah yang terakhir, tiap 4 kali salah diblokir 24 jam lagi. */
const STEPS: [number, number][] = [[8, 15 * MINUTE], [12, HOUR], [16, DAY]]
/** Hitungan satu IP dilupakan setelah sekian lama tanpa percobaan. */
const FORGET = 7 * DAY
/** Batas gabungan semua IP, untuk serangan yang berganti-ganti alamat. */
const ALL_WINDOW = 15 * MINUTE
const ALL_MAX = 50
const KEEP_FAILS = 2000

function blockFor(fails: number): number {
  const step = STEPS.find(([n]) => n === fails)
  if (step) return step[1]
  const [most, longest] = STEPS.at(-1)!
  return fails > most && (fails - most) % 4 === 0 ? longest : 0
}

/** Satu pelanggan IPv6 biasanya memegang satu blok /64, jadi seluruh blok itu dihitung satu. */
export function ipKey(raw: string): string {
  const ip = raw.toLowerCase().replace(/^::ffff:(?=\d+\.)/, '')
  if (!ip.includes(':')) return ip.slice(0, 60)
  const [head = '', tail] = ip.split('%')[0]!.split('::')
  const a = head ? head.split(':') : []
  const b = tail ? tail.split(':') : []
  const full = tail === undefined ? a : [...a, ...Array<string>(Math.max(0, 8 - a.length - b.length)).fill('0'), ...b]
  return full.slice(0, 4).map((x) => x.replace(/^0+(?=.)/, '')).join(':').slice(0, 40) + '::/64'
}

/** IP pengirim. Di belakang proxy, yang dipakai alamat paling belakang di X-Forwarded-For, yaitu yang ditulis proxy sendiri. */
export function clientIp(ctx: Pick<Ctx, 'trustProxy'>, c: Context): string {
  if (ctx.trustProxy) {
    const fwd = c.req.header('x-forwarded-for')?.split(',').at(-1)?.trim()
    if (fwd) return ipKey(fwd)
  }
  return ipKey((c.env as Bun.Server<unknown> | undefined)?.requestIP?.(c.req.raw)?.address ?? 'lokal')
}
export const userAgent = (c: Context) => (c.req.header('user-agent') ?? '').slice(0, 300)

const wait = (ms: number) => ms > HOUR ? `${Math.ceil(ms / HOUR)} jam` : `${Math.max(1, Math.ceil(ms / MINUTE))} menit`

export function authRoutes(ctx: Ctx) {
  const { db } = ctx
  // Hash password ikut dihitung, jadi ganti password otomatis mengakhiri semua sesi.
  const hash = (token: string) => createHash('sha256').update(token + ctx.passwordHash).digest('hex')
  const ip = (c: Context) => clientIp(ctx, c)
  const agent = userAgent

  const keep = (c: Context, token: string, ms: number) =>
    setCookie(c, COOKIE, token, { httpOnly: true, secure: ctx.secureCookie, sameSite: 'Lax', path: '/', maxAge: Math.floor(ms / 1000) })

  function session(c: Context): number | null {
    const token = getCookie(c, COOKIE)
    if (!token) return null
    const now = Date.now()
    const s = db.query('SELECT rowid AS id, seen_at, created_at FROM sessions WHERE token_hash = ? AND expires_at > ?').get(hash(token), now) as { id: number; seen_at: number | null; created_at: number | null } | null
    if (!s) return null
    // Cukup dicatat tiap beberapa menit, supaya tidak menulis ke database di setiap permintaan.
    // Sekalian masa berlakunya diperpanjang, tapi tidak melewati batas mutlak.
    if ((s.seen_at ?? 0) < now - 10 * MINUTE) {
      const until = Math.min(now + IDLE, (s.created_at ?? now) + ABSOLUTE)
      db.query('UPDATE sessions SET seen_at = ?, expires_at = ?, ip = ?, agent = ? WHERE rowid = ?').run(now, until, ip(c), agent(c), s.id)
      keep(c, token, until - now)
    }
    return s.id
  }

  /** Menolak kalau diblokir. Kalau tidak, percobaan ini langsung dihitung gagal sampai terbukti benar, supaya permintaan serentak tidak lolos dari batas. */
  const attempt = db.transaction((key: string, ua: string, now: number) => {
    const old = db.query('SELECT fails, last_at, until FROM login_blocks WHERE ip = ?').get(key) as { fails: number; last_at: number; until: number } | null
    if (old && old.until > now) fail(429, `Terlalu banyak percobaan. Coba lagi ${wait(old.until - now)} lagi.`)
    const { n } = db.query('SELECT count(*) AS n FROM logins WHERE ok = 0 AND at > ?').get(now - ALL_WINDOW) as { n: number }
    // IP yang pernah berhasil masuk tidak ikut tertahan, supaya penyerang tidak bisa mengunci pemiliknya.
    const known = () => !!db.query('SELECT 1 FROM logins WHERE ok = 1 AND ip = ? AND at > ?').get(key, now - IDLE)
    if (n >= ALL_MAX && !known()) fail(429, 'Sedang banyak percobaan masuk yang gagal. Coba lagi 15 menit lagi.')
    const fails = (old && old.last_at > now - FORGET ? old.fails : 0) + 1
    db.query('INSERT OR REPLACE INTO login_blocks VALUES (?, ?, ?, ?)').run(key, fails, now, now + blockFor(fails))
    const log = Number(db.query('INSERT INTO logins (at, ip, agent, ok) VALUES (?, ?, ?, 0)').run(now, key, ua).lastInsertRowid)
    return { fails, log }
  })

  const routes = new Hono()
  routes.get('/session', (c) => c.json({ ok: session(c) !== null }))
  routes.post('/login', async (c) => {
    const { password } = await c.req.json<Body>()
    const key = ip(c)
    const now = Date.now()
    const { fails, log } = attempt(key, agent(c), now)
    const ok = typeof password === 'string' && password.length > 0 && password.length <= 200 &&
      (await Bun.password.verify(password, ctx.passwordHash))
    if (!ok) {
      const block = blockFor(fails)
      if (block) fail(401, `Password salah. Percobaan dari perangkat ini ditahan ${wait(block)}.`)
      const next = STEPS.find(([n]) => n > fails)?.[0] ?? fails + 4 - (fails - STEPS.at(-1)![0]) % 4
      fail(401, next - fails <= 3 ? `Password salah. Sisa ${next - fails} percobaan sebelum ditahan.` : 'Password salah')
    }
    const token = randomBytes(32).toString('base64url')
    const alarm = db.transaction(() => {
      const last = (db.query('SELECT max(at) AS at FROM logins WHERE ok = 1').get() as { at: number | null }).at ?? 0
      const { n } = db.query('SELECT count(*) AS n FROM logins WHERE ok = 0 AND at > ? AND ip <> ?').get(last, key) as { n: number }
      db.query('UPDATE logins SET ok = 1 WHERE id = ?').run(log)
      db.query('DELETE FROM login_blocks WHERE ip = ? OR last_at < ?').run(key, now - FORGET)
      db.query('DELETE FROM logins WHERE at < ?').run(now - 90 * DAY)
      db.query('DELETE FROM sessions WHERE expires_at <= ?').run(now)
      db.query('INSERT INTO sessions (token_hash, expires_at, created_at, seen_at, ip, agent) VALUES (?, ?, ?, ?, ?, ?)').run(hash(token), now + IDLE, now, now, key, agent(c))
      return n
    })()
    keep(c, token, IDLE)
    return c.json({ ok: true, fails: alarm })
  })
  routes.post('/logout', (c) => {
    const token = getCookie(c, COOKIE)
    if (token) db.query('DELETE FROM sessions WHERE token_hash = ?').run(hash(token))
    deleteCookie(c, COOKIE, { path: '/', secure: ctx.secureCookie })
    return c.json({ ok: true })
  })

  const guard: MiddlewareHandler = async (c, next) => {
    if (session(c) === null) fail(401, 'Sesi habis. Masuk lagi.')
    await next()
  }

  /** Di belakang guard: perangkat yang masih masuk, IP yang ditahan, dan riwayat masuk. */
  const security = new Hono()
  security.get('/security', (c) => {
    const now = Date.now()
    db.query('DELETE FROM logins WHERE ok = 0 AND id <= (SELECT id FROM logins WHERE ok = 0 ORDER BY id DESC LIMIT 1 OFFSET ?)').run(KEEP_FAILS)
    const me = session(c)
    const sessions = db.query('SELECT rowid AS id, created_at, seen_at, ip, agent FROM sessions WHERE expires_at > ? ORDER BY seen_at DESC').all(now) as Omit<Security['sessions'][number], 'current'>[]
    return c.json({
      ip: ip(c),
      proxy_unread: !ctx.trustProxy && !!(c.req.header('x-forwarded-for') ?? c.req.header('cf-connecting-ip')),
      sessions: sessions.map((s) => ({ ...s, current: s.id === me })),
      blocks: db.query('SELECT ip, fails, until FROM login_blocks WHERE until > ? ORDER BY until DESC LIMIT 100').all(now) as Security['blocks'],
      logins: db.query('SELECT id, at, ip, agent, ok FROM logins ORDER BY id DESC LIMIT 100').all() as Security['logins'],
      week_fails: (db.query('SELECT count(*) AS n FROM logins WHERE ok = 0 AND at > ?').get(now - 7 * DAY) as { n: number }).n,
      mcp: tokenInfo(ctx),
    } satisfies Security)
  })
  security.post('/mcp-token/revoke', (c) => {
    revokeToken(ctx)
    return c.json({ ok: true })
  })
  security.post('/sessions/clear', (c) => {
    db.query('DELETE FROM sessions WHERE rowid <> ?').run(session(c))
    return c.json({ ok: true })
  })
  security.delete('/sessions/:id', (c) => {
    db.query('DELETE FROM sessions WHERE rowid = ?').run(id(c.req.param('id')))
    return c.json({ ok: true })
  })
  security.post('/unblock', async (c) => {
    db.query('DELETE FROM login_blocks WHERE ip = ?').run(String((await c.req.json<Body>()).ip))
    return c.json({ ok: true })
  })
  return { routes, guard, security }
}
