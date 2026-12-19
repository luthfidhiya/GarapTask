import { beforeAll, beforeEach, expect, test } from 'bun:test'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { ipKey } from '../server/auth.ts'
import { createApp } from '../server/app.ts'
import { openDb } from '../server/db.ts'
import { newToken, revokeToken } from '../server/token.ts'
import type { Bootstrap, Meeting, ProposalBatch, Recap, Task, TaskDetail, TodayView, History, Security, TrashItem, BackupFile } from '../shared/types.ts'

let passwordHash: string
let today: string
let app: ReturnType<typeof createApp>
let cookie: string
let db: ReturnType<typeof openDb>

beforeAll(async () => { passwordHash = await Bun.password.hash('rahasia-sekali', { algorithm: 'bcrypt', cost: 4 }) })

const send = (method: string, path: string, body?: unknown, withCookie = true) =>
  app.request('/api' + path, {
    method,
    headers: { ...(withCookie && { cookie }), ...(body !== undefined && { 'content-type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
async function ok<T = TaskDetail>(method: string, path: string, body?: unknown): Promise<T> {
  const r = await send(method, path, body)
  if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${await r.text()}`)
  return r.json() as Promise<T>
}
const add = (b: object) => ok('POST', '/tasks', b)
const all = () => ok<Task[]>('GET', '/tasks')

beforeEach(async () => {
  today = '2026-12-17'
  cookie = ''
  db = openDb(':memory:')
  app = createApp({ db, today: () => today, passwordHash, secureCookie: false, trustProxy: false })
  const r = await send('POST', '/login', { password: 'rahasia-sekali' }, false)
  cookie = r.headers.get('set-cookie')!.split(';')[0]!
})

test('API menolak tanpa sesi dan setelah keluar', async () => {
  for (const p of ['/today', '/tasks', '/tasks/1', '/bootstrap', '/recap', '/history', '/ngawur']) {
    expect((await send('GET', p, undefined, false)).status).toBe(401)
  }
  expect((await send('POST', '/tasks', { title: 'x' }, false)).status).toBe(401)
  await ok('POST', '/logout', {})
  expect((await send('GET', '/today')).status).toBe(401)
})

test('login dibatasi bertingkat, tercatat, dan bisa dilepas', async () => {
  const bad = () => send('POST', '/login', { password: 'salah' }, false)
  const good = () => send('POST', '/login', { password: 'rahasia-sekali' }, false)
  const left = () => (db.query('SELECT until - last_at AS ms FROM login_blocks').get() as { ms: number }).ms / 60_000
  const skip = () => db.query('UPDATE login_blocks SET until = 0').run()
  // Serentak pun tidak lolos dari batas.
  const codes = (await Promise.all(Array.from({ length: 12 }, bad))).map((r) => r.status).sort()
  expect(codes).toEqual([...Array(8).fill(401), ...Array(4).fill(429)])
  expect(left()).toBe(15)
  expect((await good()).status).toBe(429)
  skip()
  for (let i = 0; i < 4; i++) expect((await bad()).status).toBe(401)
  expect(left()).toBe(60)
  skip()
  for (let i = 0; i < 4; i++) await bad()
  expect(left()).toBe(1440)
  // Tetap berlaku setelah aplikasi dinyalakan ulang.
  app = createApp({ db, today: () => today, passwordHash, secureCookie: false, trustProxy: false })
  expect((await good()).status).toBe(429)
  const s = await ok<Security>('GET', '/security')
  expect(s.week_fails).toBe(16)
  expect(s.blocks).toMatchObject([{ ip: 'lokal', fails: 16 }])
  await ok('POST', '/unblock', { ip: 'lokal' })
  expect((await good()).status).toBe(200)
  expect(db.query('SELECT * FROM login_blocks').all()).toHaveLength(0)
})

test('batas gabungan menahan IP baru, tapi tidak IP pemilik', async () => {
  app = createApp({ db, today: () => today, passwordHash, secureCookie: true, trustProxy: true })
  const from = (ip: string, password: string) => app.request('/api/login', { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': ip }, body: JSON.stringify({ password }) })
  expect((await from('10.0.0.1', 'rahasia-sekali')).status).toBe(200)
  for (let i = 0; i < 50; i++) expect((await from(`20.0.0.${i}`, 'x')).status).toBe(401)
  expect((await from('30.0.0.1', 'rahasia-sekali')).status).toBe(429)
  const r = await from('10.0.0.1', 'rahasia-sekali')
  expect(await r.json()).toEqual({ ok: true, fails: 50 })
  expect(r.headers.get('strict-transport-security')).toContain('max-age')
  // Alamat yang dikarang pengunjung ada di depan, yang dari proxy paling belakang.
  await from('1.1.1.1, 10.0.0.1', 'x')
  expect((db.query('SELECT ip FROM logins ORDER BY id DESC').get() as { ip: string }).ip).toBe('10.0.0.1')
})

test('IP disamakan bentuknya', () => {
  expect(ipKey('::ffff:192.168.1.5')).toBe('192.168.1.5')
  expect(ipKey('2001:db8:1:2:aaaa::1')).toBe('2001:db8:1:2::/64')
  expect(ipKey('2001:0db8:1:2:b:c:d:e')).toBe('2001:db8:1:2::/64')
  expect(ipKey('2001:db8::1')).toBe('2001:db8:0:0::/64')
  expect(ipKey('::1')).toBe('0:0:0:0::/64')
})

test('perangkat lain bisa dikeluarkan', async () => {
  const enter = async () => (await send('POST', '/login', { password: 'rahasia-sekali' }, false)).headers.get('set-cookie')!.split(';')[0]!
  const [b, c] = [await enter(), await enter()]
  const status = async (x: string) => (await app.request('/api/bootstrap', { headers: { cookie: x } })).status
  const { sessions } = await ok<Security>('GET', '/security')
  expect(sessions).toHaveLength(3)
  expect(sessions.filter((x) => x.current)).toHaveLength(1)
  await ok('DELETE', `/sessions/${Math.max(...sessions.map((x) => x.id))}`)
  expect([await status(b), await status(c)]).toEqual([200, 401])
  await ok('POST', '/sessions/clear', {})
  expect([await status(b), await status(cookie)]).toEqual([401, 200])
  expect((await app.request('/api/security')).status).toBe(401)
})

test('masukan salah ditolak', async () => {
  const bad = [{}, { title: ' ' }, { title: 'a', link: 'javascript:alert(1)' }, { title: 'a', due_date: '2026-02-30' },
    { title: 'a', priority: 9 }, { title: 'a', project_id: 99 }, { title: 'a', repeat_rule: 'daily' }]
  for (const b of bad) expect((await send('POST', '/tasks', b)).status).toBe(400)
  expect((await app.request('/api/tasks', { method: 'POST', headers: { cookie }, body: '{"title":"a"}' })).status).toBe(415)
  expect(await all()).toHaveLength(0)
})

test('task berulang dibuat sekali, checklist kosong lagi', async () => {
  const t = await add({ title: 'Laporan', due_date: '2026-12-14', repeat_rule: 'weekly', labels: ['rutin'] })
  const s = await ok('POST', `/tasks/${t.id}/subtasks`, { title: 'Kumpulkan data' })
  await ok('PATCH', `/subtasks/${s.subtasks[0]!.id}`, { done: true })
  await ok('PATCH', `/tasks/${t.id}`, { status: 'done' })
  await ok('PATCH', `/tasks/${t.id}`, { status: 'done' })
  const next = (await all()).filter((x) => x.status === 'todo')
  expect(next).toHaveLength(1)
  expect(next[0]).toMatchObject({ due_date: '2026-12-21', sub_total: 1, sub_done: 0, labels: ['rutin'] })

  // Salah centang: task berikutnya yang belum disentuh ikut dibuang.
  await ok('PATCH', `/tasks/${t.id}`, { status: 'todo' })
  expect(await all()).toHaveLength(1)

  // Kalau sudah disentuh, dibiarkan dan tidak dibuat dobel.
  await ok('PATCH', `/tasks/${t.id}`, { status: 'done' })
  const n = (await all()).find((x) => x.status === 'todo')!
  await ok('PATCH', `/tasks/${n.id}`, { notes: 'penting' })
  await ok('PATCH', `/tasks/${t.id}`, { status: 'todo' })
  await ok('PATCH', `/tasks/${t.id}`, { status: 'done' })
  expect(await all()).toHaveLength(2)
})

test('deadline tidak bisa dihapus dari task berulang', async () => {
  const t = await add({ title: 'a', due_date: today, repeat_rule: 'monthly' })
  expect((await send('PATCH', `/tasks/${t.id}`, { due_date: null })).status).toBe(400)
  await ok('PATCH', `/tasks/${t.id}`, { due_date: null, repeat_rule: null })
})

test('Dashboard: tiap task satu kali di bagian yang benar', async () => {
  const P = await ok<{ id: number }>('POST', '/projects', { name: 'Kerja', workspace_id: 1 })
  await add({ project_id: P.id, title: 'telat', due_date: '2026-12-15' })
  await add({ project_id: P.id, title: 'jatuh tempo', due_date: today })
  await add({ project_id: P.id, title: 'tanpa tanggal' })
  await add({ project_id: P.id, title: 'nanti', due_date: '2026-12-30' })
  const w = await add({ project_id: P.id, title: 'cek' })
  await ok('POST', `/tasks/${w.id}/move`, { status: 'waiting', waiting_for: 'Budi', check_date: today })
  const w2 = await add({ project_id: P.id, title: 'cek nanti' })
  await ok('POST', `/tasks/${w2.id}/move`, { status: 'waiting', check_date: '2026-12-18' })
  const d = await add({ project_id: P.id, title: 'jalan' })
  await ok('PATCH', `/tasks/${d.id}`, { status: 'doing' })
  const v = await ok<TodayView>('GET', '/today')
  const { week, ...lists } = v
  expect(week).toEqual({ now: 0, last: 0 })
  const titles = Object.fromEntries(Object.entries(lists).map(([k, ts]) => [k, (ts as Task[]).map((t) => t.title)]))
  expect(titles).toEqual({
    overdue: ['telat'], check: ['cek'], due: ['jatuh tempo'], doing: ['jalan'], done: [], elsewhere: [], upcoming: [],
  })
  // Tujuh hari ke depan: besok sampai hari ketujuh, urut tanggal, tanpa yang selesai.
  await add({ project_id: P.id, title: 'hari ketujuh', due_date: '2026-12-24' })
  await add({ project_id: P.id, title: 'hari kedelapan', due_date: '2026-12-25' })
  const tomorrow = await add({ project_id: P.id, title: 'besok', due_date: '2026-12-18' })
  expect((await ok<TodayView>('GET', '/today')).upcoming.map((t) => t.title)).toEqual(['besok', 'hari ketujuh'])
  await ok('PATCH', `/tasks/${tomorrow.id}`, { status: 'done' })
  const after = await ok<TodayView>('GET', '/today')
  expect(after.upcoming.map((t) => t.title)).toEqual(['hari ketujuh'])
  expect(after.week).toEqual({ now: 1, last: 0 })
  // Keluar dari Menunggu menghapus catatan tunggunya.
  expect(await ok('PATCH', `/tasks/${w.id}`, { status: 'todo' })).toMatchObject({ waiting_for: '', check_date: null })
})

test('urutan papan', async () => {
  const p = await ok<{ id: number }>('POST', '/projects', { name: 'Papan', workspace_id: 1 })
  const [a, b, c] = [await add({ project_id: p.id, title: 'a' }), await add({ project_id: p.id, title: 'b' }), await add({ project_id: p.id, title: 'c' })]
  await ok('POST', `/tasks/${c.id}/move`, { status: 'todo', before_id: a.id })
  await ok('POST', `/tasks/${a.id}/move`, { status: 'todo', before_id: null })
  const board = await ok<Task[]>('GET', '/tasks?board=1')
  expect(board.map((t) => t.title)).toEqual(['c', 'b', 'a'])
  expect(b.id).toBeGreaterThan(0)
})

test('rekap memakai Senin sampai Minggu', async () => {
  const p = await ok<{ id: number }>('POST', '/projects', { name: 'Rekap', workspace_id: 1 })
  const finish = async (title: string, day: string, due: string | null) => {
    const t = await add({ title, due_date: due, project_id: p.id })
    const keep = today
    today = day
    await ok('PATCH', `/tasks/${t.id}`, { status: 'done' })
    today = keep
  }
  today = '2026-12-01'
  await finish('minggu lalu', '2026-12-13', null)
  await finish('senin', '2026-12-14', '2026-12-10')
  await finish('minggu', '2026-12-20', '2026-12-20')
  await finish('depan', '2026-12-21', null)
  await add({ title: 'tertunda', due_date: '2026-12-16', project_id: p.id })
  await add({ title: 'tanpa proyek', due_date: '2026-12-16' })
  today = '2026-12-22'
  const r = await ok<Recap>('GET', '/recap?week=2026-12-17')
  expect(r.weeks.at(-1)!.start).toBe('2026-12-21')
  expect((await ok<Recap>('GET', '/recap?week=2026-11-02')).weeks.at(-1)!.start).toBe('2026-12-21')
  expect((await ok<Recap>('GET', '/recap?week=2026-10-28')).weeks.at(-1)!.start).toBe('2026-10-26')
  expect(r).toMatchObject({ start: '2026-12-14', end: '2026-12-20', perProject: [{ name: 'Rekap', count: 2 }] })
  expect(r.done.map((t) => t.title)).toEqual(['senin', 'minggu'])
  expect(r.late.map((t) => t.title)).toEqual(['senin'])
  expect(r.stuck.map((t) => t.title)).toEqual(['tertunda'])
})

test('client, proyek, label, dan pencarian', async () => {
  const g = await ok<{ id: number }>('POST', '/clients', { name: 'Client A', workspace_id: 1 })
  const p1 = await ok<{ id: number }>('POST', '/projects', { name: 'Proyek A', client_id: g.id })
  const p2 = await ok<{ id: number }>('POST', '/projects', { name: 'Proyek B', client_id: g.id })
  const t = await add({ title: 'satu', project_id: p1.id, labels: ['Bug', 'bug'] })
  await add({ title: 'dua', project_id: p2.id, notes: 'soal 100% server' })
  await add({ title: 'inbox' })
  expect(t.labels).toEqual(['Bug'])
  expect(await ok<Task[]>('GET', `/tasks?client=${g.id}`)).toHaveLength(2)
  expect(await ok<Task[]>('GET', '/tasks?label=bug')).toHaveLength(1)
  expect(await ok<Task[]>('GET', '/tasks?q=' + encodeURIComponent('100% SERVER'))).toHaveLength(1)
  expect((await send('DELETE', `/projects/${p1.id}`)).status).toBe(409)
  await ok('PATCH', `/projects/${p1.id}`, { archived: true })
  expect(await ok<Task[]>('GET', `/tasks?client=${g.id}`)).toHaveLength(1)
  await ok('DELETE', `/clients/${g.id}`)
  expect((await all()).map((x) => x.title).sort()).toEqual(['dua', 'inbox'])
})

test('tambah task lengkap dalam satu permintaan', async () => {
  const t = await add({ title: 'a', status: 'doing', subtasks: ['satu', 'dua'], labels: ['x'] })
  expect(t).toMatchObject({ status: 'doing', sub_total: 2, labels: ['x'] })
  expect(t.subtasks.map((s) => s.title)).toEqual(['satu', 'dua'])
  // Satu langkah salah membatalkan seluruh task.
  expect((await send('POST', '/tasks', { title: 'b', subtasks: ['ok', ' '] })).status).toBe(400)
  expect(await all()).toHaveLength(1)
})

test('riwayat selesai per bulan, dengan filter dan batas muat', async () => {
  const c = await ok<{ id: number }>('POST', '/clients', { name: 'Client A', workspace_id: 1 })
  const p = await ok<{ id: number }>('POST', '/projects', { name: 'Toko', client_id: c.id })
  const keep = today
  const finish = async (title: string, day: string, project_id: number | null) => {
    const t = await add({ title, project_id })
    today = day
    await ok('PATCH', `/tasks/${t.id}`, { status: 'done' })
    today = keep
  }
  await finish('Lama', '2026-10-30', p.id)
  await finish('Baru', '2026-12-02', p.id)
  await finish('SIM', '2026-12-01', null)
  await add({ title: 'Belum selesai', project_id: p.id })
  await ok('PATCH', `/projects/${p.id}`, { archived: true })
  const h = await ok<History>('GET', '/history')
  // SIM tanpa proyek tidak ikut, karena masih menunggu di Usulan.
  expect(h.months).toEqual([{ month: '2026-12', count: 1 }, { month: '2026-10', count: 1 }])
  expect(h.tasks.map((t) => t.title)).toEqual(['Baru', 'Lama'])
  expect((await ok<History>('GET', '/history?from=2026-12-01&to=2026-12-31')).tasks.map((t) => t.title)).toEqual(['Baru'])
  expect((await ok<History>('GET', '/history?to=2026-11-30')).tasks.map((t) => t.title)).toEqual(['Lama'])
  const one = await ok<History>('GET', `/history?client=${c.id}&workspace=1&limit=1`)
  expect([one.total, one.tasks.map((t) => t.title)]).toEqual([2, ['Baru']])
  expect((await ok<History>('GET', `/history?project=${p.id}&q=LAMA`)).tasks.map((t) => t.title)).toEqual(['Lama'])
})

test('task tanpa proyek hanya di Usulan sampai diberi proyek', async () => {
  const p = await ok<{ id: number }>('POST', '/projects', { name: 'Urusan', workspace_id: 3 })
  const t = await add({ title: 'SIM', due_date: '2026-12-10' })
  const board = async () => (await ok<Task[]>('GET', '/tasks?board=1')).map((x) => x.title)
  expect(await board()).toEqual([])
  const late = async () => (await ok<TodayView>('GET', '/today')).overdue.map((x) => x.title)
  expect(await late()).toEqual([])
  expect((await ok<Recap>('GET', '/recap')).totals.total).toBe(0)
  expect((await ok<Bootstrap>('GET', '/bootstrap')).inbox).toBe(1)
  await ok('PATCH', `/tasks/${t.id}`, { project_id: p.id })
  expect(await board()).toEqual(['SIM'])
  expect(await late()).toEqual(['SIM'])
  expect((await ok<Bootstrap>('GET', '/bootstrap')).inbox).toBe(0)
})

test('workspace memisahkan halaman dan rekap', async () => {
  const c = await ok<{ id: number }>('POST', '/clients', { name: 'Client A', workspace_id: 1 })
  const a = await ok<{ id: number }>('POST', '/projects', { name: 'Toko', client_id: c.id })
  const k = await ok<{ id: number }>('POST', '/projects', { name: 'Laporan', workspace_id: 2 })
  await add({ title: 'telat freelance', project_id: a.id, due_date: '2026-12-10' })
  await add({ title: 'kantor', project_id: k.id, due_date: today })
  await add({ title: 'telat inbox', due_date: '2026-12-10' })
  const v = await ok<TodayView>('GET', '/today?workspace=2')
  expect(v.due.map((t) => t.title)).toEqual(['kantor'])
  expect(v.overdue).toHaveLength(0)
  expect(v.elsewhere).toEqual([{ id: 1, name: 'Freelance', count: 1 }])
  expect(await ok<Task[]>('GET', '/tasks?board=1&workspace=1')).toHaveLength(1)
  expect((await ok<Recap>('GET', '/recap?workspace=2')).totals).toMatchObject({ total: 1, done: 0, open: 1, overdue: 0 })
  const r = await ok<Recap>('GET', '/recap')
  expect(r.totals).toMatchObject({ total: 2, done: 0, open: 2, overdue: 1 })
  expect(r.totals.todo + r.totals.doing + r.totals.waiting).toBe(r.totals.open)
  expect(r.weeks).toHaveLength(8)
  expect(r.weeks.at(-1)).toEqual({ start: '2026-12-14', created: 2, done: 0 })

  // Memindahkan client ikut membawa proyeknya.
  await ok('PATCH', `/clients/${c.id}`, { workspace_id: 3 })
  expect((await ok<Bootstrap>('GET', '/bootstrap')).projects.find((p) => p.id === a.id)).toMatchObject({ workspace_id: 3, client_id: c.id })
  expect((await send('DELETE', '/workspaces/3')).status).toBe(409)
  await ok('DELETE', '/workspaces/1')
  expect((await send('POST', '/projects', { name: 'tanpa workspace' })).status).toBe(400)
})

async function connect(token: string) {
  const client = new Client({ name: 'tes', version: '1' })
  await client.connect(new StreamableHTTPClientTransport(new URL('http://lokal/mcp'), {
    requestInit: { headers: { authorization: `Bearer ${token}` } },
    fetch: async (url, init) => app.request(String(url), init as RequestInit),
  }))
  return async (name: string, args: Record<string, unknown> = {}) => {
    const r = await client.callTool({ name, arguments: args }) as { isError?: boolean; content: { text: string }[] }
    return r.isError ? { error: r.content[0]!.text } : JSON.parse(r.content[0]!.text)
  }
}

test('MCP butuh token yang masih berlaku', async () => {
  expect((await app.request('/mcp', { method: 'POST', headers: { cookie } })).status).toBe(401)
  const token = newToken({ db })
  await connect(token)
  // Token MCP tidak membuka API aplikasi.
  expect((await app.request('/api/tasks', { headers: { authorization: `Bearer ${token}` } })).status).toBe(401)
  newToken({ db })
  await expect(connect(token)).rejects.toThrow()
  const last = newToken({ db })
  revokeToken({ db })
  await expect(connect(last)).rejects.toThrow()
})

test('pemakaian token MCP tercatat di Keamanan dan token bisa dicabut dari sana', async () => {
  let clock = Date.parse('2026-12-17T08:00:00Z')
  app = createApp({ db, today: () => today, now: () => clock, passwordHash, secureCookie: false, trustProxy: true })
  const mcp = (token: string, ip: string, agent = 'claude-code/2.1.0 (cli)') => app.request('/mcp', {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'x-forwarded-for': ip, 'user-agent': agent, 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }),
  })
  const info = async () => (await ok<Security>('GET', '/security')).mcp
  expect(await info()).toBeNull()

  const token = newToken({ db })
  expect(await info()).toMatchObject({ used_at: null, ip: '', agent: '' })
  expect((await mcp(token, '10.0.0.1')).status).toBe(200)
  expect(await info()).toMatchObject({ used_at: clock, ip: '10.0.0.1', agent: 'claude-code/2.1.0 (cli)' })

  // Dari tempat yang sama, cukup dicatat sekali per menit.
  const first = clock
  clock += 30_000
  await mcp(token, '10.0.0.1')
  expect((await info())!.used_at).toBe(first)
  // IP lain langsung tercatat, supaya pemakai asing tidak tersembunyi.
  await mcp(token, '1.1.1.1, 20.0.0.2')
  expect(await info()).toMatchObject({ used_at: clock, ip: '20.0.0.2' })
  clock += 61_000
  await mcp(token, '20.0.0.2')
  expect((await info())!.used_at).toBe(clock)

  // Token salah tidak mengubah catatan.
  const before = await info()
  expect((await mcp('tm_salah', '30.0.0.3')).status).toBe(401)
  expect(await info()).toEqual(before)

  await ok('POST', '/mcp-token/revoke', {})
  expect(await info()).toBeNull()
  expect((await mcp(token, '10.0.0.1')).status).toBe(401)
  // Mencabut butuh sesi login, bukan token MCP.
  expect((await app.request('/api/mcp-token/revoke', { method: 'POST', headers: { authorization: `Bearer ${newToken({ db })}`, 'content-type': 'application/json' }, body: '{}' })).status).toBe(401)
})

test('hasil meeting lewat MCP menunggu diterima', async () => {
  const call = await connect(newToken({ db }))
  const np = { workspace: 'kantor', client: 'Client Z', project: 'Gudang' }
  expect(await call('propose_tasks', { title: 'x', tasks: [{ title: 'a', new_project: { ...np, workspace: 'Ngawur' } }] })).toHaveProperty('error')
  expect(await call('propose_tasks', {
    title: 'Meeting Z', meeting: { title: 'Kickoff', date: '2026-12-16', summary: 'Mulai Januari', new_project: np },
    tasks: [{ title: 'Kirim penawaran', due_date: '2026-12-20', subtasks: ['Hitung biaya'], new_project: np }, { title: 'Akses server', waiting_for: 'Budi', new_project: np }, { title: 'Tidak perlu' }],
  })).toMatchObject({ count: 4 })
  expect(await all()).toHaveLength(0)
  expect((await ok<Bootstrap>('GET', '/bootstrap'))).toMatchObject({ proposals: 4, projects: [] })

  const [b] = await ok<ProposalBatch[]>('GET', '/proposals')
  const [meeting, t1, t2, t3] = b!.items
  await ok('PATCH', `/proposals/${t1!.id}`, { title: 'Kirim penawaran harga' })
  await ok('POST', '/proposals/decide', { ids: [t1!.id], accept: true })
  await ok('POST', '/proposals/decide', { ids: [meeting!.id, t2!.id], accept: true })
  await ok('POST', '/proposals/decide', { ids: [t3!.id], accept: false })
  expect((await send('POST', '/proposals/decide', { ids: [t1!.id], accept: true })).status).toBe(409)

  const boot = await ok<Bootstrap>('GET', '/bootstrap')
  expect(boot).toMatchObject({ proposals: 0, clients: [{ name: 'Client Z', workspace_id: 2 }], projects: [{ name: 'Gudang', total: 2 }] })
  const ts = await all()
  expect(ts.find((t) => t.title === 'Kirim penawaran harga')).toMatchObject({ meeting_title: 'Kickoff', sub_total: 1, due_date: '2026-12-20' })
  expect(ts.find((t) => t.title === 'Akses server')).toMatchObject({ meeting_title: 'Kickoff', status: 'waiting', waiting_for: 'Budi' })
  expect((await ok<Meeting[]>('GET', `/projects/${boot.projects[0]!.id}/meetings`))[0]).toMatchObject({ meeting_date: '2026-12-16', tasks: [{}, {}] })
})

test('perubahan lewat MCP juga menunggu diterima', async () => {
  const call = await connect(newToken({ db }))
  const t = await add({ title: 'a', due_date: today })
  expect((await call('find_tasks')).count).toBe(1)
  expect(await call('propose_changes', { title: 'x', changes: [{ task_id: 99, status: 'done' }] })).toHaveProperty('error')
  await call('propose_changes', { title: 'x', changes: [{ task_id: t.id, due_date: '2026-12-25', status: 'doing' }] })
  expect((await all())[0]).toMatchObject({ status: 'todo', due_date: today })
  const [b] = await ok<ProposalBatch[]>('GET', '/proposals')
  expect(b!.items[0]).toMatchObject({ kind: 'change', task: { due_date: today }, payload: { due_date: '2026-12-25' } })
  await ok('POST', '/proposals/decide', { ids: [b!.items[0]!.id], accept: true })
  expect((await all())[0]).toMatchObject({ status: 'doing', due_date: '2026-12-25' })
})

test('cari: kata bebas urutan, di proyek, client, label, dan langkah, judul lebih dulu', async () => {
  const c = await ok<{ id: number }>('POST', '/clients', { name: 'Sumber Rejeki', workspace_id: 1 })
  const p = await ok<{ id: number }>('POST', '/projects', { name: 'Aplikasi Gudang', client_id: c.id })
  await add({ title: 'Cetak nota', project_id: p.id, priority: 1, labels: ['penting'], subtasks: ['Pilih kertas'] })
  await add({ title: 'Denah gudang', priority: 3 })
  const find = async (q: string) => (await ok<Task[]>('GET', '/tasks?q=' + encodeURIComponent(q))).map((t) => t.title)
  for (const q of ['nota cetak', 'sumber nota', 'PENTING', 'kertas', 'aplikasi  gudang']) expect(await find(q)).toEqual(['Cetak nota'])
  expect(await find('gudang')).toEqual(['Denah gudang', 'Cetak nota'])
  expect(await find('nota denah')).toEqual([])
})

test('lama dikerjakan hanya dihitung saat Doing, dan riwayat status tercatat', async () => {
  let clock = 1_000_000
  app = createApp({ db, today: () => today, now: () => clock, passwordHash, secureCookie: false, trustProxy: false })
  const P = await ok<{ id: number }>('POST', '/projects', { name: 'Jam', workspace_id: 1 })
  const t = await add({ project_id: P.id, title: 'ukur' })
  const min = 60_000
  clock += 5 * min
  await ok('POST', `/tasks/${t.id}/move`, { status: 'doing' })
  clock += 30 * min
  await ok('PATCH', `/tasks/${t.id}`, { status: 'todo' })
  clock += 120 * min
  expect((await ok('GET', `/tasks/${t.id}`)).worked_ms).toBe(30 * min)
  await ok('PATCH', `/tasks/${t.id}`, { status: 'doing' })
  clock += 10 * min
  // Masih Doing: dihitung sampai sekarang, juga di daftar.
  expect((await ok('GET', `/tasks/${t.id}`)).worked_ms).toBe(40 * min)
  expect((await all()).find((x) => x.id === t.id)!.worked_ms).toBe(40 * min)
  await ok('PATCH', `/tasks/${t.id}`, { status: 'done' })
  clock += 60 * min
  const d = await ok('GET', `/tasks/${t.id}`)
  expect(d.worked_ms).toBe(40 * min)
  expect(d.events.map((e) => [e.kind, e.from_status, e.to_status])).toEqual([
    ['created', null, 'todo'], ['status', 'todo', 'doing'], ['status', 'doing', 'todo'], ['status', 'todo', 'doing'], ['status', 'doing', 'done'],
  ])
  expect(d.events[1]!.at).toBe(1_000_000 + 5 * min)
  // Status yang sama tidak menambah riwayat.
  await ok('PATCH', `/tasks/${t.id}`, { title: 'ukur lagi' })
  expect((await ok('GET', `/tasks/${t.id}`)).events).toHaveLength(5)
})

test('sesi diperpanjang saat dipakai, tapi tidak lewat 90 hari sejak masuk', async () => {
  const day = 86_400_000
  const row = () => db.query('SELECT expires_at, created_at FROM sessions').get() as { expires_at: number; created_at: number }
  const set = (created: number, expires: number) => db.query('UPDATE sessions SET created_at = ?, expires_at = ?, seen_at = 0').run(created, expires)
  // Masuk 20 hari lalu, tinggal 10 hari: dipakai sekarang, jadi 30 hari lagi.
  set(Date.now() - 20 * day, Date.now() + 10 * day)
  const r = await send('GET', '/today')
  expect(r.status).toBe(200)
  expect(row().expires_at - Date.now()).toBeGreaterThan(29.9 * day)
  expect(r.headers.get('set-cookie')).toMatch(/Max-Age=25\d{5}/)
  // Masuk 80 hari lalu: perpanjangan berhenti di hari ke-90.
  set(Date.now() - 80 * day, Date.now() + day)
  await ok('GET', '/today')
  expect(Math.round((row().expires_at - row().created_at) / day)).toBe(90)
  // Lewat masa berlaku: harus masuk lagi.
  set(Date.now() - 91 * day, Date.now() - 1)
  expect((await send('GET', '/today')).status).toBe(401)
})

test('hapus masuk Sampah, bisa dipulihkan utuh, dan dibuang setelah 30 hari', async () => {
  let clock = Date.now()
  app = createApp({ db, today: () => today, now: () => clock, passwordHash, secureCookie: false, trustProxy: false })
  const P = await ok<{ id: number }>('POST', '/projects', { name: 'Buang', workspace_id: 1 })
  const t = await add({ project_id: P.id, title: 'dibuang', notes: 'isi', labels: ['a', 'b'], subtasks: ['satu', 'dua'] })
  await ok('PATCH', `/subtasks/${t.subtasks[0]!.id}`, { done: true })
  await ok('PATCH', `/tasks/${t.id}`, { status: 'doing' })
  await ok('DELETE', `/tasks/${t.id}`)
  expect((await all()).some((x) => x.id === t.id)).toBe(false)
  expect((await send('GET', `/tasks/${t.id}`)).status).toBe(404)
  const [item] = await ok<TrashItem[]>('GET', '/trash')
  expect(item).toMatchObject({ task_id: t.id, title: 'dibuang', place: 'Buang, Freelance' })
  // Dipulihkan dengan nomor, isi, langkah, label, dan riwayat yang sama.
  const { id } = await ok<{ id: number }>('POST', `/trash/${item!.id}/restore`, {})
  expect(id).toBe(t.id)
  const back = await ok('GET', `/tasks/${id}`)
  expect(back).toMatchObject({ title: 'dibuang', notes: 'isi', status: 'doing', project_id: P.id, labels: ['a', 'b'], sub_done: 1, sub_total: 2 })
  expect(back.events.map((e) => e.to_status)).toEqual(['todo', 'doing'])
  expect(await ok<TrashItem[]>('GET', '/trash')).toEqual([])
  // Proyeknya sudah dihapus: kembali tanpa proyek, jadi menunggu di Usulan.
  await ok('DELETE', `/tasks/${id}`)
  await ok('DELETE', `/projects/${P.id}`)
  const [again] = await ok<TrashItem[]>('GET', '/trash')
  expect((await ok('GET', `/tasks/${(await ok<{ id: number }>('POST', `/trash/${again!.id}/restore`, {})).id}`)).project_id).toBeNull()
  // Lewat 30 hari: hilang sendiri. Hapus satu dan kosongkan juga bisa.
  await ok('DELETE', `/tasks/${id}`)
  clock += 30 * 86_400_000 + 1
  expect(await ok<TrashItem[]>('GET', '/trash')).toEqual([])
  const x = await add({ title: 'x' }), y = await add({ title: 'y' })
  await ok('DELETE', `/tasks/${x.id}`); await ok('DELETE', `/tasks/${y.id}`)
  const two = await ok<TrashItem[]>('GET', '/trash')
  await ok('DELETE', `/trash/${two[0]!.id}`)
  expect(await ok<TrashItem[]>('GET', '/trash')).toHaveLength(1)
  expect(await ok<{ removed: number }>('DELETE', '/trash')).toEqual({ removed: 1 })
})

test('MCP get_task ikut membawa lama dikerjakan dan riwayat status', async () => {
  let clock = 5_000_000
  app = createApp({ db, today: () => today, now: () => clock, passwordHash, secureCookie: false, trustProxy: false })
  const t = await add({ title: 'diukur' })
  await ok('PATCH', `/tasks/${t.id}`, { status: 'doing' })
  clock += 90 * 60_000
  const call = await connect(newToken({ db }))
  const r = await call('get_task', { id: t.id })
  expect(r.worked_minutes).toBe(90)
  expect(r.history.map((h: { kind: string; to: string }) => `${h.kind}:${h.to}`)).toEqual(['created:todo', 'status:doing'])
})

test('backup manual: buat, pulihkan, unggah, dan tetap masuk', async () => {
  const { mkdtempSync, rmSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const backupDir = mkdtempSync(join(tmpdir(), 'garap-backup-'))
  try {
    app = createApp({ db, today: () => today, passwordHash, secureCookie: false, trustProxy: false, backupDir })
    const a = await add({ title: 'Simpan saya' })
    const first = await ok<BackupFile>('POST', '/backups', {})
    expect(first.name).toMatch(/^tasks-.*\.db$/)
    await add({ title: 'Ditambah setelah backup' })
    await ok('DELETE', `/tasks/${a.id}`)

    const { safety } = await ok<{ safety: BackupFile }>('POST', `/backups/${first.name}/restore`, {})
    expect(safety.name).toContain('sebelum-pulihkan')
    expect((await all()).map((t) => t.title)).toEqual(['Simpan saya'])
    expect((await ok<TrashItem[]>('GET', '/trash')).length).toBe(0)
    // Sesi login tidak ikut diganti, jadi cookie lama masih berlaku.
    expect((await send('GET', '/bootstrap')).status).toBe(200)

    // Unduh lalu unggah lagi, kemudian pulihkan dari unggahan itu.
    const file = await send('GET', `/backups/${safety.name}`)
    expect(file.headers.get('content-disposition')).toContain('attachment')
    const bytes = await file.arrayBuffer()
    const up = await app.request('/api/backups/upload', { method: 'PUT', headers: { cookie, 'content-type': 'application/octet-stream' }, body: bytes })
    expect(up.status).toBe(201)
    const uploaded = (await up.json()) as BackupFile
    expect(uploaded.name).toContain('unggahan')
    await ok('POST', `/backups/${uploaded.name}/restore`, {})
    expect((await all()).map((t) => t.title).sort()).toEqual(['Ditambah setelah backup'])

    const junk = await app.request('/api/backups/upload', { method: 'PUT', headers: { cookie, 'content-type': 'application/octet-stream' }, body: 'bukan database' })
    expect(junk.status).toBe(422)
    expect((await send('GET', '/backups/..%2Ftasks.db')).status).toBe(404)
    expect((await send('POST', '/backups/tasks-tidak-ada.db/restore', {})).status).toBe(404)

    const names = (await ok<BackupFile[]>('GET', '/backups')).map((b) => b.name)
    expect(names).toContain(first.name)
    await ok('DELETE', `/backups/${first.name}`)
    expect((await ok<BackupFile[]>('GET', '/backups')).map((b) => b.name)).not.toContain(first.name)
    expect((await app.request('/api/backups', { headers: {} })).status).toBe(401)
  } finally {
    rmSync(backupDir, { recursive: true, force: true })
  }
})

test('kalender: task berproyek menurut rentang deadline, termasuk yang selesai', async () => {
  const p = await ok<{ id: number }>('POST', '/projects', { name: 'Kalender', workspace_id: 1 })
  await add({ title: 'Awal bulan', project_id: p.id, due_date: '2026-12-01' })
  const done = await add({ title: 'Selesai', project_id: p.id, due_date: '2026-12-10' })
  await ok('PATCH', `/tasks/${done.id}`, { status: 'done' })
  await add({ title: 'Bulan depan', project_id: p.id, due_date: '2027-01-05' })
  await add({ title: 'Tanpa proyek', due_date: '2026-12-05' })
  const got = await ok<Task[]>('GET', '/tasks?due_from=2026-11-30&due_to=2027-01-03')
  expect(got.map((t) => t.title)).toEqual(['Awal bulan', 'Selesai'])
  expect((await send('GET', '/tasks?due_from=2026-12-10&due_to=2026-12-01')).status).toBe(400)
  expect((await send('GET', '/tasks?due_from=2026-01-01&due_to=2026-12-31')).status).toBe(400)
})

test('batas kiriman: 1 MB untuk API biasa, unggah backup boleh lebih besar', async () => {
  const { mkdtempSync, rmSync, readFileSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const dir = mkdtempSync(join(tmpdir(), 'garap-batas-'))
  try {
    app = createApp({ db, today: () => today, passwordHash, secureCookie: false, trustProxy: false, backupDir: join(dir, 'backups') })
    const big = await send('POST', '/tasks', { title: 'Besar', notes: 'x'.repeat(1_100_000) })
    expect(big.status).toBe(413)
    // Database sungguhan dengan isi 2 MB, lebih besar dari batas API biasa.
    const file = join(dir, 'besar.db')
    const other = openDb(file)
    other.run('CREATE TABLE isi (b BLOB)')
    other.query('INSERT INTO isi VALUES (?)').run(new Uint8Array(2_000_000))
    other.close()
    const bytes = readFileSync(file)
    expect(bytes.byteLength).toBeGreaterThan(1024 * 1024)
    const up = await app.request('/api/backups/upload', { method: 'PUT', headers: { cookie, 'content-type': 'application/octet-stream' }, body: bytes })
    expect(up.status).toBe(201)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
