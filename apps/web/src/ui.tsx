import { useId, type ReactNode } from 'react';

/** Allows a parent workflow to submit only changes made in an existing preference form. */
export interface PreferenceSaveHandle { saveChanges(): Promise<boolean> }

export const inputClass = 'mt-1 block w-full rounded-md border border-studio-taupe bg-studio-pearl px-3 py-2 text-studio-ink';
export const buttonClass =
  'min-h-10 rounded-full bg-studio-olive px-4 py-2 font-semibold text-white hover:bg-studio-black-olive disabled:cursor-not-allowed disabled:bg-studio-linen disabled:text-studio-muted';
export const secondaryButtonClass =
  'min-h-10 rounded-full border border-studio-taupe bg-studio-pearl px-4 py-2 text-sm font-semibold text-studio-ink disabled:cursor-not-allowed hover:bg-stone-100 disabled:bg-studio-linen disabled:text-studio-muted';

export function StudioIdentity({ sidebar = false }: { sidebar?: boolean }) {
  return (
    <div className="inline-grid leading-none">
      <span className="font-serif text-[1.15rem] tracking-[0.19em]">THE</span>
      <span className="font-serif text-[2.9rem] tracking-[0.04em]">POCKET</span>
      <span className={`mt-1.5 text-[0.63rem] font-bold tracking-[0.19em] ${sidebar ? 'text-studio-ivory' : 'text-studio-muted'}`}>MARKETING STUDIO</span>
    </div>
  );
}

/** Centered single-column page used before sign-in completes. */
export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-screen place-items-center bg-studio-midnight px-5 py-10 text-studio-ink">
      <div className="w-full max-w-lg editorial-frame p-6 shadow-xl sm:p-9">
        <header className="mb-7"><StudioIdentity /></header>
        {children}
      </div>
    </div>
  );
}

export function InstallGuidance({ expanded = false }: { expanded?: boolean }) {
  return <details open={expanded || undefined} className="mt-3 text-sm">
    <summary className="cursor-pointer underline underline-offset-4">Install the studio</summary>
    <p className="mt-2">On iPhone, open in Safari, tap Share, then Add to Home Screen.</p>
    <p className="mt-2">On compatible Android and desktop browsers, look for Install or Add to Home screen in the browser menu.</p>
  </details>;
}

export function Card({ title, children, tour, featured, className = '' }: { title?: string; children: ReactNode; tour?: string; featured?: boolean; className?: string }) {
  const heading = useId();
  return (
    <section aria-labelledby={title ? heading : undefined} data-tour={tour} className={`${featured ? 'editorial-frame' : 'rounded-lg border border-studio-linen bg-studio-pearl'} p-4 text-studio-ink sm:p-5 ${className}`}>
      {title && <h2 id={heading} className="mb-4 font-serif text-[1.65rem] leading-tight">{title}</h2>}
      {children}
    </section>
  );
}

export function Alert({ kind, children }: { kind: 'error' | 'success' | 'info'; children: ReactNode }) {
  const styles = {
    error: 'border-red-200 bg-red-50 text-red-800',
    success: 'border-green-200 bg-green-50 text-green-800',
    info: 'border-stone-200 bg-stone-50 text-stone-700',
  }[kind];
  return (
    <div role={kind === 'error' ? 'alert' : 'status'} className={`rounded-md border px-3 py-2 text-sm ${styles}`}>
      {children}
    </div>
  );
}
