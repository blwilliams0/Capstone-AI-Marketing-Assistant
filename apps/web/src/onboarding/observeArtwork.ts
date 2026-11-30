export function observeArtwork(element: HTMLElement, onVisibility?: (visible: boolean) => void) {
  let onscreen = typeof IntersectionObserver === 'undefined';
  function sync() {
    const visible = onscreen && !document.hidden;
    element.dataset.paused = String(!visible);
    onVisibility?.(visible);
  }
  const observer = typeof IntersectionObserver === 'undefined' ? undefined : new IntersectionObserver(([entry]) => {
    onscreen = Boolean(entry?.isIntersecting);
    sync();
  });
  observer?.observe(element);
  document.addEventListener('visibilitychange', sync);
  sync();
  return () => {
    observer?.disconnect();
    document.removeEventListener('visibilitychange', sync);
  };
}
