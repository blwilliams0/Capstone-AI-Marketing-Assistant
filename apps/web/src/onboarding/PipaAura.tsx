import { useEffect, useRef } from 'react';

type AuraForm = 'orb' | 'finish';

export function PipaAura({ form }: { form: AuraForm }) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = root.current;
    if (!element) return;
    let visible = true;
    function sync() { if (element) element.dataset.paused = String(document.hidden || !visible); }
    const observer = typeof IntersectionObserver === 'undefined' ? undefined : new IntersectionObserver(([entry]) => {
      visible = Boolean(entry?.isIntersecting);
      sync();
    });
    observer?.observe(element);
    document.addEventListener('visibilitychange', sync);
    sync();
    return () => {
      observer?.disconnect();
      document.removeEventListener('visibilitychange', sync);
    };
  }, []);

  return <div ref={root} aria-hidden="true" className={`pipa-aura pipa-aura--${form}`}>
    <span className="pipa-orb" />
  </div>;
}
