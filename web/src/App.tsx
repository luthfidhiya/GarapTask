import { ChartBar, CheckSquare, FolderOpen, Gauge, HardDrives, MagnifyingGlass, ListPlus, Plus, ShieldCheck, SignOut, Trash as TrashIcon, X, type Icon } from '@phosphor-icons/react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Bootstrap } from '../../shared/types.ts'
import { APP_NAME, LogoMark, Wordmark } from './brand.tsx'
import { NoticeBar } from './components/Delete.tsx'
import { SearchBox } from './components/SearchBox.tsx'
import { More, MORE_ITEM, SIDE_ITEM as item, Structure, WorkspacePicker } from './components/Sidebar.tsx'
import { TaskDetail } from './components/TaskDetail.tsx'
import { TaskModal } from './components/TaskModal.tsx'
import { WorkspaceModal } from './components/WorkspaceModal.tsx'
import { api, ApiError, AppContext, goBack, Link, navigate, setPageName, showTask, useLocation, type AppState, type Draft, type Notice } from './lib.tsx'
import { Board } from './pages/Board.tsx'
import { Dashboard } from './pages/Dashboard.tsx'
import { ClientPage, SearchPage } from './pages/Lists.tsx'
import { Login } from './pages/Login.tsx'
import { ProjectPage, Projects, WorkspacePage } from './pages/Projects.tsx'
import { Proposals } from './pages/Proposals.tsx'
import { Recap } from './pages/Recap.tsx'
import { Security } from './pages/Security.tsx'
import { Trash } from './pages/Trash.tsx'
import { Backup } from './pages/Backup.tsx'
import { ThemeButton } from './theme.tsx'

const MENU: [string, string, Icon][] = [
  ['/', 'Dashboard', Gauge], ['/task', 'Task', CheckSquare], ['/usulan', 'Usulan', ListPlus], ['/proyek', 'Proyek', FolderOpen], ['/rekap', 'Rekap', ChartBar],
]

/** Tulisan memuat yang baru muncul kalau server lambat, supaya pembukaan biasa tidak berkedip. */
/** Lebar layar tablet ke atas (md). Dipakai untuk bagian yang susunannya berbeda di HP, bukan sekadar ukurannya. */
function useWide() {
  const [wide, set] = useState(() => matchMedia('(min-width: 768px)').matches)
  useEffect(() => {
    const m = matchMedia('(min-width: 768px)')
    const f = () => set(m.matches)
    m.addEventListener('change', f)
    return () => m.removeEventListener('change', f)
  }, [])
  return wide
}

function Slow() {
  const [show, setShow] = useState(false)
  useEffect(() => { const t = setTimeout(() => setShow(true), 600); return () => clearTimeout(t) }, [])
  return <p role="status" className="text-soft">{show && 'Memuat task...'}</p>
}

export function App() {
  const [session, setSession] = useState<boolean | null>(null)
  const [boot, setBoot] = useState<Bootstrap | null>(null)
  const [version, setVersion] = useState(0)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [error, setError] = useState('')
  const [scope, setScope] = useState<number | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [managing, setManaging] = useState(false)
  const url = useLocation()
  const openId = Number(url.searchParams.get('task')) || null
  // Panel yang tampil. Setelah ditutup ia bertahan sebentar supaya sempat bergeser keluar.
  const [panelId, setPanelId] = useState(openId)
  const [leaving, setLeaving] = useState(false)
  // Di HP kotak cari tersembunyi di balik ikon, supaya bagian atas cukup satu baris.
  const wide = useWide()
  const [searching, setSearching] = useState(false)
  useEffect(() => {
    setLeaving(false)
    if (openId) return setPanelId(openId)
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return setPanelId(null)
    setLeaving(true)
    const t = setTimeout(() => { setPanelId(null); setLeaving(false) }, 220)
    return () => clearTimeout(t)
  }, [openId])
  const search = useRef<HTMLInputElement>(null)
  const pageProject = useRef<number | null>(null)

  const report = useCallback((e: unknown) => {
    if (e instanceof ApiError && e.status === 401) { setSession(false); setBoot(null); setDraft(null); return }
    setError(e instanceof Error ? e.message : 'Ada yang gagal')
  }, [])
  const reload = useCallback(() => setVersion((v) => v + 1), [])
  const compose = useCallback((d: Draft = {}) => setDraft({ project_id: pageProject.current, ...d }), [])

  useEffect(() => {
    api<{ ok: boolean }>('GET', '/session').then((r) => setSession(r.ok), (e) => { setSession(false); report(e) })
  }, [])
  useEffect(() => {
    if (!session) return
    let live = true
    api<Bootstrap>('GET', '/bootstrap').then((b) => live && setBoot(b), (e) => live && report(e))
    return () => { live = false }
  }, [session, version])
  // Tab yang dibiarkan terbuka semalaman perlu tanggal dan data baru.
  useEffect(() => {
    const f = () => { if (document.visibilityState === 'visible') reload() }
    document.addEventListener('visibilitychange', f)
    return () => document.removeEventListener('visibilitychange', f)
  }, [])

  const close = useCallback(() => {
    // Simpan isian yang sedang diketik sebelum panel hilang.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    showTask(null)
  }, [])

  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open]')) return
      if (e.key === 'Escape') { if (!e.defaultPrevented) close(); return }
      const el = e.target as HTMLElement
      // Pilihan dan kalender yang terbuka punya pintasannya sendiri.
      if (el.closest('[role=combobox], [role=listbox], [role=dialog]')) return
      if (e.ctrlKey || e.metaKey || e.altKey || el.closest('input:not([type=checkbox]), textarea, select')) return
      if (e.key === 'n') { e.preventDefault(); compose() }
      if (e.key === '/') { e.preventDefault(); setSearching(true); search.current?.focus() }
    }
    addEventListener('keydown', f)
    return () => removeEventListener('keydown', f)
  }, [])

  const run = useCallback<AppState['run']>(async (fn) => {
    try {
      const r = await fn()
      setError('')
      return r
    } catch (e) { report(e) } finally { reload() }
  }, [])
  // Workspace yang baru saja dihapus tidak boleh terus dipakai sebagai saringan.
  const ws = boot?.workspaces.some((w) => w.id === scope) ? scope : null
  // Workspace pemilik halaman yang dibuka, kalau halamannya milik satu workspace.
  const home = useRef<number | undefined>(undefined)
  const pickScope = useCallback((id: number | null) => {
    setScope(id)
    if (id !== null && home.current && home.current !== id) navigate('/proyek')
  }, [])
  const state = useMemo<AppState | null>(
    () => boot && { boot, scope: ws, setScope: pickScope, inScope: (p) => ws === null ? p : `${p}${p.includes('?') ? '&' : '?'}workspace=${ws}`, version, openId, open: showTask, compose, reload, run, report, notify: (text, action, label) => setNotice({ text, action, label }) }, [boot, version, openId, ws])

  // Inbox sudah digabung ke Usulan. Alamat lamanya tetap berlaku.
  // Alamat lama tetap jalan: /inbox kini Usulan, /papan kini Task.
  const path = url.pathname === '/inbox' ? '/usulan' : url.pathname === '/papan' ? '/task' : url.pathname
  // Kotak cari di HP tertutup lagi setelah pindah dari hasil pencarian, dan langsung siap diketik saat dibuka.
  useEffect(() => { if (path !== '/cari') setSearching(false) }, [path])
  useEffect(() => { if (searching) search.current?.focus() }, [searching])
  const num = Number(path.split('/')[2])
  const project = path.startsWith('/proyek/') ? boot?.projects.find((p) => p.id === num) : undefined
  const client = path.startsWith('/client/') ? boot?.clients.find((c) => c.id === num) : undefined
  const workspace = path.startsWith('/workspace/') ? boot?.workspaces.find((w) => w.id === num) : undefined
  home.current = workspace?.id ?? (project ?? client)?.workspace_id
  const name = MENU.find(([href]) => href === path)?.[1] ?? workspace?.name ?? project?.name ?? client?.name ?? (path === '/cari' ? 'pencarian' : path === '/keamanan' ? 'Keamanan' : path === '/sampah' ? 'Sampah' : path === '/backup' ? 'Backup' : '')
  // Saat belum masuk, tab hanya bernama Masuk, apa pun alamatnya.
  const title = session === false ? 'Masuk' : name
  useEffect(() => {
    setPageName(title)
    document.title = title ? `${title} - ${APP_NAME}` : APP_NAME
  }, [title])

  if (session === false) return <Login initialError={error} onDone={(fails) => {
    setError('')
    setSession(true)
    reload()
    if (fails) setNotice({ text: `${fails} percobaan masuk gagal dari IP lain sejak kamu terakhir masuk`, label: 'Lihat', action: () => navigate('/keamanan') })
  }} />
  if (!state || !boot) return (
    <main className="grid min-h-dvh content-start justify-items-start gap-3 bg-ground p-8">
      {error ? <>
        <p role="status">{error}</p>
        <button type="button" className="btn" onClick={() => { setError(''); reload() }}>Coba lagi</button>
      </> : <Slow />}
    </main>
  )

  pageProject.current = project && !project.archived ? project.id : null
  const q = path === '/cari' ? url.searchParams.get('q') ?? '' : ''
  const page =
    path === '/' ? <Dashboard /> :
    path === '/task' ? <Board key={ws} /> :
    path === '/usulan' ? <Proposals /> :
    path === '/proyek' ? <Projects /> :
    path === '/rekap' ? <Recap /> :
    path === '/keamanan' ? <Security /> :
    path === '/sampah' ? <Trash /> :
    path === '/backup' ? <Backup /> :
    path === '/cari' ? <SearchPage q={q} /> :
    workspace ? <WorkspacePage key={workspace.id} workspace={workspace} /> :
    project ? <ProjectPage key={project.id} project={project} /> :
    client ? <ClientPage key={client.id} client={client} /> :
    <><h1>Halaman tidak ada</h1><p className="mt-2"><Link href="/" className="font-semibold text-brand hover:text-brand-deep">Buka Dashboard</Link></p></>

  const current = (href: string) => path === href ? 'page' as const : href === '/proyek' && (workspace || project || client) ? true : undefined
  const badge = (href: string) => href === '/usulan' ? boot.inbox + boot.proposals : 0
  const logout = () => run(() => api('POST', '/logout', {}))
  const searchOpen = searching || path === '/cari'
  const closeSearch = () => { setSearching(false); if (path === '/cari') goBack(() => navigate('/')) }
  const moreActive = path === '/sampah' || path === '/backup' || path === '/keamanan'
  const moreItems = (close: () => void) => <>
    <Link href="/sampah" aria-current={path === '/sampah' ? 'page' : undefined} className={MORE_ITEM} onClick={close}><TrashIcon size={18} aria-hidden /> Sampah</Link>
    <Link href="/backup" aria-current={path === '/backup' ? 'page' : undefined} className={MORE_ITEM} onClick={close}><HardDrives size={18} aria-hidden /> Backup</Link>
    <Link href="/keamanan" aria-current={path === '/keamanan' ? 'page' : undefined} className={MORE_ITEM} onClick={close}><ShieldCheck size={18} aria-hidden /> Keamanan</Link>
    <ThemeButton className={MORE_ITEM} />
    <hr aria-hidden className="mx-2 my-1 border-line" />
    <button type="button" className={MORE_ITEM} onClick={() => { close(); logout() }}><SignOut size={18} aria-hidden /> Keluar</button>
  </>

  return (
    <AppContext value={state}>
      <a href="#isi" className="sr-only z-40 rounded-lg bg-surface px-4 py-2 focus:not-sr-only focus:fixed focus:top-2 focus:left-2">Lewati menu</a>
      <div className={'min-h-dvh overflow-x-clip md:grid md:grid-cols-[216px_minmax(0,1fr)] lg:grid-cols-[240px_minmax(0,1fr)]' + (panelId ? ' xl:grid-cols-[240px_minmax(0,1fr)_min(var(--panel),calc(100vw-680px))]' : '')}>
        <header className="on-side muncul-kiri sticky top-0 hidden h-dvh flex-col bg-side px-3 py-4 text-side-ink md:flex">
          <Link href="/" className="mb-5 flex items-center gap-2.5 rounded-lg px-1 py-1"><LogoMark className="size-8" /><Wordmark /></Link>
          <WorkspacePicker id="ws" className="mb-3 min-h-10 w-full rounded-lg border border-side-soft bg-side-on px-2.5 font-semibold text-side-ink [&_[aria-hidden]]:text-side-soft" />
          <nav aria-label="Utama" className="grid gap-0.5">
            {MENU.map(([href, label, I]) => (
              <Link key={href} href={href} aria-current={current(href)} className={item}>
                <I size={20} aria-hidden weight={current(href) ? 'fill' : 'regular'} /><span className="grow">{label}</span>
                {badge(href) > 0 && <span className="text-sm font-normal tabular-nums text-side-soft">{badge(href)}</span>}
              </Link>
            ))}
          </nav>
          {/* Hanya pohon workspace yang digulir. Menu utama di atas dan Lainnya di bawah selalu terlihat. */}
          <div className="-mx-3 mt-4 min-h-0 grow overflow-y-auto border-t border-side-on px-3 pt-4 pb-2">
            <Structure workspace={workspace} client={client} project={project} onManage={() => setManaging(true)} />
          </div>
          <div className="border-t border-side-on pt-3">
            <More active={moreActive}>{moreItems}</More>
          </div>
        </header>

        <div className="w-full max-w-[1344px] min-w-0 px-4 pt-3 pb-40 sm:px-6 md:pb-12 lg:px-8">
          {wide ? (
            <div className="flex items-center justify-between gap-2 pt-2">
              <SearchBox ref={search} q={q} path={path} />
              <button type="button" className="btn btn-main shrink-0" title="Tekan N" onClick={() => compose()}><Plus size={18} weight="bold" aria-hidden /> Tambah task</button>
            </div>
          ) : searchOpen ? (
            <div className="flex items-center gap-1">
              <SearchBox ref={search} q={q} path={path} />
              <button type="button" className="btn btn-plain size-11 shrink-0 p-0" aria-label="Tutup pencarian" onClick={closeSearch}><X size={20} aria-hidden /></button>
            </div>
          ) : (
            <div className="flex items-center gap-1">
              <Link href="/" aria-label={`${APP_NAME}, buka Dashboard`} className="grid size-11 shrink-0 place-items-center rounded-lg"><LogoMark className="size-9" /></Link>
              <div className="ml-1 min-w-0 grow"><WorkspacePicker id="ws-hp" className="field font-semibold" /></div>
              <button type="button" className="btn btn-plain size-11 shrink-0 p-0" aria-label="Cari" onClick={() => setSearching(true)}><MagnifyingGlass size={22} aria-hidden /></button>
              <More compact active={moreActive}>{moreItems}</More>
            </div>
          )}
          {error && (
            <div role="alert" className="mt-4 flex items-center gap-3 rounded-xl border border-brick bg-brick-wash py-1.5 pr-1.5 pl-4">
              <p className="grow">{error}</p>
              <button type="button" className="btn btn-plain size-11 p-0 md:size-9" aria-label="Tutup pesan" onClick={() => setError('')}><X size={18} aria-hidden /></button>
            </div>
          )}
          {/* Di HP tombol tambah melayang di atas menu bawah, dekat jempol. */}
          {!wide && <button type="button" aria-label="Tambah task" className="fixed right-4 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-10 grid size-14 place-items-center rounded-2xl bg-brand text-on-brand shadow-lg active:bg-brand-deep" onClick={() => compose()}><Plus size={26} weight="bold" aria-hidden /></button>}
          <main id="isi" tabIndex={-1} className="muncul pt-6 outline-none [--urut:2]">{page}</main>
        </div>

        {panelId && <TaskDetail key={panelId} id={panelId} leaving={leaving} onClose={close} />}

        <nav aria-label="Utama" className="on-side fixed inset-x-0 bottom-0 z-10 flex bg-side pb-[env(safe-area-inset-bottom)] text-side-soft md:hidden">
          {MENU.map(([href, label, I]) => (
            <Link key={href} href={href} aria-current={current(href)}
              className="grid min-h-14 relative min-w-0 flex-1 place-items-center content-center gap-0.5 text-[13px] active:bg-side-on aria-[current]:bg-side-on aria-[current]:font-bold aria-[current]:text-side-ink">
              <I size={22} aria-hidden weight={current(href) ? 'fill' : 'regular'} />{label}
              {badge(href) > 0 && <span className="absolute top-1 left-1/2 ml-2 min-w-5 rounded-full bg-surface px-1 text-center text-xs leading-5 font-bold text-ink tabular-nums">{badge(href)}<span className="sr-only"> menunggu</span></span>}
            </Link>
          ))}
        </nav>
      </div>
      <NoticeBar notice={notice} onClose={() => setNotice(null)} />
      {draft && <TaskModal draft={draft} onClose={() => setDraft(null)} />}
      {managing && <WorkspaceModal onClose={() => setManaging(false)} />}
    </AppContext>
  )
}
