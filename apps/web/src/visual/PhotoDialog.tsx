import { useEffect, useId, useRef, type ReactNode } from 'react';
import { secondaryButtonClass } from '../ui';

export function PhotoDialog({ open, title, wide = false, close, children }: {
  open: boolean; title: string; wide?: boolean; close: () => void; children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  useEffect(() => {
    const element = dialog.current;
    if (!element || !open) return;
    element.showModal();
    return () => element.close();
  }, [open]);

  return <dialog ref={dialog} aria-labelledby={heading}
    onCancel={(event) => { event.preventDefault(); close(); }}
    className={`editorial-frame pipa-modal m-auto max-h-[89dvh] w-[calc(100%-1rem)] overflow-auto overscroll-contain text-studio-ink ${wide ? 'max-w-5xl' : 'max-w-lg'}`}>
    <header className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-studio-ivory bg-studio-linen px-4 py-2 sm:px-5">
      <h2 id={heading} className="font-serif text-3xl">{title}</h2>
      <button type="button" className={secondaryButtonClass} onClick={close}>Close</button>
    </header>
    <div className="p-3 sm:p-5">{children}</div>
  </dialog>;
}
