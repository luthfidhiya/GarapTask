import { ArrowLeft, CaretRight } from '@phosphor-icons/react'
import { Fragment, type ReactNode } from 'react'
import { goBack, Link, navigate, previousPage, useApp } from '../lib.tsx'

export interface Crumb { label: string; href: string }

/** Kepala halaman yang bukan halaman menu: tombol kembali, jalur lokasi, judul, dan aksi. */
export function PageHead({ title, here = title, crumbs, children }: { title: string; /** Sebutan halaman ini di ujung jalur. */ here?: string; crumbs: Crumb[]; children?: ReactNode }) {
  const parent = crumbs.at(-1) ?? { label: 'Dashboard', href: '/' }
  const backLabel = `Kembali ke ${previousPage() ?? parent.label}`
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-1">
        <button type="button" title={backLabel} className="btn btn-plain -ml-2.5 size-11 p-0 hover:bg-line md:-ml-2 md:size-9" onClick={() => goBack(() => navigate(parent.href))}>
          <ArrowLeft size={20} aria-hidden /><span className="sr-only">{backLabel}</span>
        </button>
        <nav aria-label="Lokasi" className="flex flex-wrap items-center gap-x-1.5 font-medium text-soft">
          {crumbs.map((c, i) => (
            <Fragment key={c.label + i}>
              {i > 0 && <CaretRight size={13} aria-hidden />}
              <Link href={c.href} className="inline-flex min-h-11 items-center hover:text-brand md:min-h-9">{c.label}</Link>
            </Fragment>
          ))}
          {/* Di HP jalurnya jadi beberapa baris, padahal judulnya persis di bawah. */}
          {crumbs.length > 0 && <CaretRight size={13} aria-hidden className="max-sm:hidden" />}
          <span aria-current="page" className="max-sm:sr-only font-semibold wrap-anywhere text-ink">{here}</span>
        </nav>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <h1 className="wrap-anywhere">{title}</h1>
        {children && <div className="flex flex-wrap gap-2">{children}</div>}
      </div>
    </>
  )
}

/** Jalur dari Proyek sampai workspace dan client kalau ada. */
export function useTrail(workspaceId?: number, clientId?: number | null): Crumb[] {
  const { boot } = useApp()
  const w = boot.workspaces.find((x) => x.id === workspaceId)
  const c = boot.clients.find((x) => x.id === clientId)
  return [
    { label: 'Proyek', href: '/proyek' },
    ...(w ? [{ label: w.name, href: `/workspace/${w.id}` }] : []),
    ...(c ? [{ label: c.name, href: `/client/${c.id}` }] : []),
  ]
}
