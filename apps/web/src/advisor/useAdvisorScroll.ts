import { useLayoutEffect, useRef, useState, type RefObject } from 'react';

const READ_MARGIN = 12;
const behavior = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';

export function useAdvisorScroll(list: RefObject<HTMLDivElement | null>, options: {
  key: string; latest?: string; attempt?: string; carryingStart: boolean; detailsReady: boolean;
  positions: Map<string, number>; positioned: Set<string>;
}) {
  const { key, latest, attempt, carryingStart, detailsReady, positions, positioned } = options;
  const placed = useRef<{ key: string; anchor?: string; manual?: boolean; hydrated?: boolean }>(undefined);
  const [showJump, setShowJump] = useState(false);

  function findTurn(port: HTMLDivElement, id?: string) {
    return id ? port.querySelector<HTMLDivElement>(`[data-advisor-turn="${CSS.escape(id)}"]`) : null;
  }

  useLayoutEffect(() => {
    const port = list.current;
    if (!port) return;
    const newest = findTurn(port, latest);
    const submitted = attempt && !positioned.has(attempt) ? findTurn(port, attempt) : undefined;
    const open = placed.current?.key !== key && newest;
    const prior = placed.current;
    const retained = submitted || (prior && prior.anchor === latest && (prior.key === key || carryingStart) ? newest : undefined);
    for (const previous of port.querySelectorAll<HTMLElement>('[data-reading-anchor]')) {
      if (previous !== retained) delete previous.dataset.readingAnchor;
    }
    if (submitted && attempt) {
      placed.current = { key, anchor: attempt };
      positioned.add(attempt);
      submitted.dataset.readingAnchor = 'true';
      port.scrollTo({ top: port.scrollTop + submitted.getBoundingClientRect().top - port.getBoundingClientRect().top - READ_MARGIN, behavior: behavior() });
    } else if (open) {
      const anchor = carryingStart && placed.current?.anchor === latest ? latest : undefined;
      placed.current = { key, anchor, manual: anchor ? prior?.manual : undefined };
      if (!anchor) {
        const restored = positions.get(key);
        port.scrollTop = restored ?? (port.scrollTop + newest.getBoundingClientRect().top - port.getBoundingClientRect().top - READ_MARGIN);
      } else if (!prior?.manual) {
        // The first saved conversation inserts its controls above the existing question.
        // Compensate for that layout change once, before paint, while the submission owns the anchor.
        port.scrollTop += newest.getBoundingClientRect().top - port.getBoundingClientRect().top - READ_MARGIN;
      }
    }
    // Only the latest locally submitted turn gets extra room. Its DOM key survives the server receipt.
    const anchor = placed.current?.key === key && placed.current.anchor === latest ? newest : undefined;
    if (anchor) anchor.dataset.readingAnchor = 'true';
    if (anchor && carryingStart && detailsReady && placed.current && !placed.current.manual && !placed.current.hydrated) {
      placed.current.hydrated = true;
      port.scrollTo({ top: port.scrollTop + anchor.getBoundingClientRect().top - port.getBoundingClientRect().top - READ_MARGIN, behavior: 'instant' });
    }
    const content = newest && newest.firstElementChild;
    function measure() {
      setShowJump(Boolean(content && port && content.getBoundingClientRect().bottom > port.getBoundingClientRect().bottom + 16));
    }
    function save() {
      if (port && placed.current?.key === key) positions.set(key, port.scrollTop);
      measure();
    }
    const observer = new ResizeObserver(measure);
    observer.observe(port);
    if (content) observer.observe(content);
    port.addEventListener('scroll', save, { passive: true });
    measure();
    return () => { observer.disconnect(); port.removeEventListener('scroll', save); };
  }, [list, key, latest, attempt, carryingStart, detailsReady, positions, positioned]);

  function jump() {
    const port = list.current;
    if (!port) return;
    const content = findTurn(port, latest);
    if (!content?.firstElementChild) return;
    const viewport = port.getBoundingClientRect();
    const bounds = content.firstElementChild.getBoundingClientRect();
    const offset = bounds.top > viewport.bottom ? bounds.top - viewport.top - READ_MARGIN : bounds.bottom - viewport.bottom + READ_MARGIN;
    if (placed.current) placed.current.manual = true;
    port.scrollTo({ top: port.scrollTop + offset, behavior: behavior() });
  }

  function yieldScroll() {
    const port = list.current;
    if (placed.current) placed.current.manual = true;
    if (port) port.scrollTo({ top: port.scrollTop, behavior: 'instant' });
  }

  return { showJump, jump, yieldScroll };
}
