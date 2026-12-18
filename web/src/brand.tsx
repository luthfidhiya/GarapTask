/** Nama aplikasi. Judul tab awal di web/index.html perlu disamakan kalau ini diganti. */
export const APP_NAME = 'GarapTask'
/**
 * Logo di dalam aplikasi, tanpa kotak, hanya beda ukuran. Satu sumber: web/public/icon.svg,
 * file yang sama dengan ikon tab, jadi kalau logo diubah cukup file itu.
 */
export const LogoMark = ({ className = 'size-8' }: { className?: string }) =>
  <img src="/icon.svg" alt="" className={'shrink-0 ' + className} />

/** Nama dengan dua ketebalan, menyambung: "Garap" tebal, "Task" tipis dan lebih redup. `soft` mengikuti latarnya. */
export const Wordmark = ({ className = 'text-xl', soft = 'text-side-soft' }: { className?: string; soft?: string }) => (
  <span className={'leading-none tracking-tight ' + className}>
    <span className="sr-only">{APP_NAME}</span>
    <span aria-hidden><b className="font-extrabold">Garap</b><span className={'font-normal ' + soft}>Task</span></span>
  </span>
)
