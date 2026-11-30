interface DockOrigin {
  art: HTMLElement;
  bounds: DOMRect;
}

export function captureDockOrigin(art: HTMLElement | null): DockOrigin | undefined {
  if (!art || document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches || typeof art.animate !== 'function') return;
  const bounds = art.getBoundingClientRect();
  if (!bounds.width || !bounds.height || bounds.bottom <= 0 || bounds.top >= innerHeight) return;

  const copy = art.cloneNode(true) as HTMLElement;
  const layers = art.querySelectorAll<HTMLElement>('.pipa-glass-wisp, .pipa-glass-light, .pipa-glass-breath');
  copy.querySelectorAll<HTMLElement>('.pipa-glass-wisp, .pipa-glass-light, .pipa-glass-breath').forEach((layer, index) => {
    const style = getComputedStyle(layers[index]!);
    Object.assign(layer.style, {
      animation: 'none', transition: 'none', opacity: style.opacity, transform: style.transform,
    });
  });
  return { art: copy, bounds };
}

export function dockArtwork(origin: DockOrigin, avatar: HTMLImageElement) {
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  if (document.hidden || motion.matches) return;
  const to = avatar.getBoundingClientRect();
  if (!to.width || !to.height) return;

  const { art, bounds } = origin;
  const x = to.left + to.width / 2 - bounds.left - bounds.width / 2;
  const y = to.top + to.height / 2 - bounds.top - bounds.height / 2;
  const scale = 1.5 * to.width / bounds.width;
  Object.assign(art.style, {
    position: 'fixed', zIndex: '45', left: bounds.left + 'px', top: bounds.top + 'px',
    width: bounds.width + 'px', height: bounds.height + 'px', margin: '0',
  });
  art.dataset.pipaDocking = '';
  document.body.append(art);

  const travel = art.animate([
    { transform: 'translate(0, 0) scale(1)', opacity: 1 },
    { transform: `translate(${x}px, ${y}px) scale(${scale})`, opacity: 0 },
  ], { duration: 580, easing: 'cubic-bezier(.24,.08,.23,1)', fill: 'both' });
  const reveal = avatar.animate([
    { opacity: 0 }, { opacity: 0, offset: .55 }, { opacity: 1 },
  ], { duration: 580, fill: 'both' });

  function stopWhenHidden() {
    if (document.hidden || motion.matches) cleanup();
  }

  function cleanup() {
    document.removeEventListener('visibilitychange', stopWhenHidden);
    motion.removeEventListener('change', stopWhenHidden);
    art.remove();
    travel.cancel();
    reveal.cancel();
  }

  document.addEventListener('visibilitychange', stopWhenHidden);
  motion.addEventListener('change', stopWhenHidden);
  void travel.finished.then(cleanup, cleanup);
  return cleanup;
}
