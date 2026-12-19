import { CheckCircle, Desktop, Plugs, Prohibit, ShieldCheck, Warning, XCircle } from '@phosphor-icons/react'
import { useState } from 'react'
import type { Security as Data } from '../../../shared/types.ts'
import { Empty, Folder, Peek } from '../components/TaskList.tsx'
import { api, Load, useApp, useData } from '../lib.tsx'

const format = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
const when = (ms: number) => format.format(ms)

/** Sebutan singkat dari user agent. Hanya perkiraan, karena isinya ditentukan pengirim. */
function device(ua: string) {
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : ''
  const system = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iPhone atau iPad' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : ''
  return [browser, system].filter(Boolean).join(' di ') || 'Perangkat tidak dikenal'
}

/** Nama program agent AI, misalnya "claude-code/2.1.0" dari "claude-code/2.1.0 (cli)". */
const program = (ua: string) => ua.split(' ')[0] || 'Program tidak dikenal'

const ROW = 'flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line px-5 py-2.5 first:border-t-0'

export function Security() {
  const { run, notify } = useApp()
  const data = useData<Data>('/security')
  const [ask, setAsk] = useState(false)
  const [askRevoke, setAskRevoke] = useState(false)
  return (
    <div className="max-w-3xl">
      <h1>Keamanan</h1>
      <Load from={data} what="catatan masuk">{(s) => {
        const others = s.sessions.filter((x) => !x.current).length
        return <>
          <p className="mt-2 text-soft">
            {s.week_fails ? <><b className="text-ink">{s.week_fails} percobaan gagal</b> dalam 7 hari terakhir.</> : 'Tidak ada percobaan gagal dalam 7 hari terakhir.'} IP kamu terbaca sebagai <span className="wrap-anywhere">{s.ip}</span>.
          </p>
          {s.proxy_unread && <p role="alert" className="mt-4 flex items-start gap-2 rounded-xl border border-brick bg-brick-wash px-4 py-3"><Warning size={20} aria-hidden className="mt-0.5 shrink-0 text-brick" /> IP pengunjung belum terbaca, jadi semua orang dihitung satu IP. Isi TRUST_PROXY=1 di file .env server, lalu nyalakan ulang aplikasinya.</p>}

          <Folder title="Perangkat yang masih masuk" icon={Desktop} count={s.sessions.length}>
            <ul>{s.sessions.map((x) => (
              <li key={x.id} className={ROW}>
                <span className="grid min-w-0 grow gap-0.5">
                  <span className="font-medium">{x.agent ? device(x.agent) : 'Perangkat tidak dikenal'}{x.current && <span className="ml-2 text-sm font-semibold text-brand">Perangkat ini</span>}</span>
                  <span className="text-sm wrap-anywhere text-soft">{x.seen_at ? `Terakhir dipakai ${when(x.seen_at)}, IP ${x.ip}` : 'Masuk sebelum pencatatan ada'}</span>
                </span>
                {!x.current && <button type="button" className="btn" onClick={() => run(() => api('DELETE', `/sessions/${x.id}`))}>Keluarkan</button>}
              </li>
            ))}</ul>
            {others > 0 && (
              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line px-5 py-2.5">
                {ask ? <>
                  <p className="grow">Keluarkan {others} perangkat lain? Mereka perlu memasukkan password lagi.</p>
                  <button type="button" className="btn" onClick={() => setAsk(false)}>Batal</button>
                  <button type="button" className="btn btn-danger" onClick={async () => {
                    setAsk(false)
                    if (await run(() => api('POST', '/sessions/clear', {}))) notify(`${others} perangkat lain dikeluarkan`)
                  }}>Keluarkan semua</button>
                </> : <button type="button" className="btn" onClick={() => setAsk(true)}>Keluarkan semua yang lain</button>}
              </div>
            )}
          </Folder>

          <Folder title="Token agent AI (MCP)" icon={Plugs}>
            {s.mcp ? <>
              <div className={ROW}>
                <span className="grid min-w-0 grow gap-0.5">
                  <span className="font-medium wrap-anywhere">{s.mcp.used_at ? `Terakhir dipakai ${when(s.mcp.used_at)}` : 'Belum pernah dipakai'}</span>
                  <span className="text-sm wrap-anywhere text-soft">
                    {s.mcp.used_at && <>{program(s.mcp.agent)}, IP {s.mcp.ip}. </>}Dibuat {when(Date.parse(s.mcp.created_at))}.
                  </span>
                </span>
                {!askRevoke && <button type="button" className="btn" onClick={() => setAskRevoke(true)}>Cabut</button>}
              </div>
              {askRevoke && (
                <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line px-5 py-2.5">
                  <p className="grow">Cabut token? Agent AI langsung tidak bisa terhubung. Token baru dibuat lewat bun run mcp-token di server.</p>
                  <button type="button" className="btn" onClick={() => setAskRevoke(false)}>Batal</button>
                  <button type="button" className="btn btn-danger" onClick={async () => {
                    setAskRevoke(false)
                    if (await run(() => api('POST', '/mcp-token/revoke', {}))) notify('Token MCP dicabut')
                  }}>Cabut token</button>
                </div>
              )}
            </> : <Empty><p>Tidak ada token aktif, jadi agent AI tidak bisa terhubung. Token dibuat lewat bun run mcp-token di server.</p></Empty>}
          </Folder>
          {s.mcp?.used_at && <p className="mt-3 text-sm text-soft">Kalau waktu atau IP di atas bukan dari kamu, cabut tokennya.</p>}

          {s.blocks.length > 0 && (
            <Folder title="IP yang sedang ditahan" icon={Prohibit} count={s.blocks.length}>
              <Peek items={s.blocks} size={5}>{(xs) => <ul>{xs.map((x) => (
                <li key={x.ip} className={ROW}>
                  <span className="grid min-w-0 grow gap-0.5"><span className="font-medium wrap-anywhere">{x.ip}</span><span className="text-sm text-soft">{x.fails} kali salah, ditahan sampai {when(x.until)}</span></span>
                  <button type="button" className="btn" onClick={() => run(() => api('POST', '/unblock', { ip: x.ip }))}>Lepaskan</button>
                </li>
              ))}</ul>}</Peek>
            </Folder>
          )}

          <Folder title="Riwayat masuk" icon={ShieldCheck}>
            {s.logins.length ? <Peek items={s.logins} size={10}>{(xs) => <ul>{xs.map((x) => (
              <li key={x.id} className={ROW}>
                <span className={'inline-flex w-24 items-center gap-1.5 font-medium ' + (x.ok ? '' : 'text-brick')}>{x.ok ? <CheckCircle size={18} aria-hidden className="text-brand" /> : <XCircle size={18} aria-hidden />}{x.ok ? 'Berhasil' : 'Gagal'}</span>
                <span className="min-w-0 grow basis-48 wrap-anywhere">{device(x.agent)} <span className="text-sm text-soft">IP {x.ip}</span></span>
                <span className="text-sm text-soft">{when(x.at)}</span>
              </li>
            ))}</ul>}</Peek> : <Empty><p>Belum ada catatan. Percobaan masuk berikutnya tercatat di sini.</p></Empty>}
          </Folder>
          <p className="mt-3 text-sm text-soft">Salah password 8 kali dari satu IP ditahan 15 menit, 12 kali 1 jam, dan 16 kali 24 jam. Catatan disimpan 90 hari.</p>
        </>
      }}</Load>
    </div>
  )
}
