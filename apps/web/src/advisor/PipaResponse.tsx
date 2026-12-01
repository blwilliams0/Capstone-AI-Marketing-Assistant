import { useEffect, useState, type ReactNode } from 'react';

/** Presents an already complete response. Animation never controls access to its contents. */
export function PipaResponse({ children, fresh, identity = true, onPresent }: {
  children: ReactNode; fresh?: boolean; identity?: boolean; onPresent?: () => void;
}) {
  const [reveal, setReveal] = useState(() => Boolean(fresh && !window.matchMedia('(prefers-reduced-motion: reduce)').matches));
  const [skipFocused, setSkipFocused] = useState(false);
  useEffect(() => {
    if (fresh) onPresent?.();
  }, [fresh, onPresent]);
  useEffect(() => {
    if (!reveal) return;
    const timer = window.setTimeout(() => setReveal(false), 1050);
    return () => window.clearTimeout(timer);
  }, [reveal]);

  return <div className="pipa-response min-w-0" data-revealing={reveal || undefined}>
    {identity && <p className="mb-2 flex min-h-6 items-center gap-2 text-base font-semibold text-studio-olive">
      <img src={`${import.meta.env.BASE_URL}brand/pipa-orb/avatar.webp`} alt="" width="22" height="22" />
      Pipa says...
    </p>}
    <div className="pipa-response-content space-y-3">
      {(reveal || skipFocused) && <button type="button" className="pipa-reveal-skip text-xs underline underline-offset-2"
        onFocus={() => setSkipFocused(true)} onBlur={() => setSkipFocused(false)} onClick={() => setReveal(false)} aria-disabled={!reveal}>
        {reveal ? 'Show full response' : 'Full response shown'}
      </button>}
      {children}
    </div>
  </div>;
}
