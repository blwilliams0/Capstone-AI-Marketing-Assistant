import { useEffect, useRef, useState, type ReactNode, type CSSProperties } from 'react';
import { PipaAura } from '../PipaAura';
import { assetUrl, type LayeredArtwork } from './artwork';
import { frameAt } from './motion';
import { observeArtwork } from './visibility';

const alignmentMs = 220;
const loadDeadlineMs = 2300;
const glideMs = 475;
type Phase = 'idle' | 'align' | 'frames' | 'orb' | 'glide' | 'fallback';

export function PipaTransition({ art, active, onDone, children, reduced }: {
  art: LayeredArtwork;
  active: boolean;
  onDone: () => void;
  children: ReactNode;
  reduced?: boolean;
}) {
  const [phase, setPhase] = useState<Phase>('idle');
  const [orbVisible, showOrb] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const finish = useRef(onDone);
  useEffect(() => { finish.current = onDone; }, [onDone]);

  useEffect(() => {
    if (!active) return;
    const stage = host.current;
    const live = stage?.querySelector<HTMLElement>('.pipa-layered');
    const surface = canvas.current;
    if (!stage || !surface || !live) { finish.current(); return; }

    const preference = matchMedia('(prefers-reduced-motion: reduce)');
    if (reduced ?? preference.matches) { finish.current(); return; }
    const bounds = stage.getBoundingClientRect();
    if (bounds.bottom <= 0 || bounds.top >= innerHeight) stage.scrollIntoView({ block: 'nearest', behavior: 'instant' });

    const atlas = art.transition;
    const context = surface.getContext('2d', { alpha: true });
    const images: HTMLImageElement[] = [];
    const animations: Animation[] = [];
    let alive = true, complete = false, visible = false, frame = 0;
    let elapsed = 0, lastTimestamp: number | undefined, lastFrame = -1;
    let timeAtOrb: number | undefined, timeAtGlide: number | undefined;
    let playing = false, fallback = false, fallbackTimer = 0, loadingTimer = 0;

    function end() {
      if (!alive || complete) return;
      complete = true;
      cancelAnimationFrame(frame);
      finish.current();
    }

    function minimal() {
      if (!alive || complete || fallback) return;
      fallback = true;
      playing = false;
      cancelAnimationFrame(frame);
      clearTimeout(loadingTimer);
      showOrb(true);
      setPhase('fallback');
      fallbackTimer = window.setTimeout(end, 140);
    }

    function wake() {
      if (!alive || complete || !visible || !playing || frame) return;
      frame = requestAnimationFrame(paint);
    }

    function paint(timestamp: number) {
      frame = 0;
      if (!visible || !alive || complete || !playing || !context) return;
      if (lastTimestamp !== undefined) elapsed += timestamp - lastTimestamp;
      lastTimestamp = timestamp;
      const cell = frameAt(elapsed, atlas);

      if (cell) {
        if (cell.frame !== lastFrame) {
          lastFrame = cell.frame;
          context.clearRect(0, 0, atlas.width, atlas.height);
          context.drawImage(images[cell.sheet]!, cell.x, cell.y, atlas.width, atlas.height, 0, 0, atlas.width, atlas.height);
        }
        if (cell.frame >= atlas.orbFrame && timeAtOrb === undefined) {
          showOrb(true);
          timeAtOrb = elapsed;
        }
      } else if (timeAtOrb === undefined) {
        showOrb(true);
        timeAtOrb = elapsed;
        setPhase('orb');
      } else if (timeAtGlide === undefined) {
        context.clearRect(0, 0, atlas.width, atlas.height);
        timeAtGlide = elapsed;
        setPhase('glide');
      } else if (elapsed - timeAtGlide >= glideMs + 45) {
        end();
        return;
      }
      wake();
    }

    const stopWatching = observeArtwork(stage, value => {
      visible = value;
      if (value) {
        animations.forEach(animation => { if (animation.playState === 'paused') animation.play(); });
        wake();
      } else {
        animations.forEach(animation => { if (animation.playState === 'running') animation.pause(); });
        cancelAnimationFrame(frame);
        frame = 0;
        lastTimestamp = undefined;
      }
    });

    function onPreference() { if (reduced ?? preference.matches) end(); }
    preference.addEventListener('change', onPreference);
    setPhase('align');

    if (context && live.querySelector('.pipa-layered-motion') && typeof live.animate === 'function') {
      const captured = [...live.querySelectorAll<HTMLElement>('[data-pipa-settle]')].map(node => {
        const style = getComputedStyle(node);
        return { node, transform: style.transform, opacity: style.opacity };
      });
      live.dataset.settled = 'true';
      for (const { node, transform, opacity } of captured) {
        const neutral = getComputedStyle(node);
        const animation = node.animate(
          [{ transform, opacity }, { transform: neutral.transform, opacity: neutral.opacity }],
          { duration: alignmentMs, easing: 'ease-in-out', fill: 'both' },
        );
        animations.push(animation);
        if (!visible) animation.pause();
      }

      const decoded = atlas.sheets.map(sheet => {
        const image = new Image();
        images.push(image);
        image.src = assetUrl(sheet.path);
        return image.decode().then(() => {
          if (image.naturalWidth !== atlas.width * sheet.columns || image.naturalHeight !== atlas.height * sheet.rows) {
            throw new Error('Unexpected P.I.P.A. animation sheet dimensions');
          }
        });
      });

      loadingTimer = window.setTimeout(minimal, loadDeadlineMs);
      void Promise.all(decoded).then(() => {
        clearTimeout(loadingTimer);
        return Promise.all(animations.map(animation => animation.finished));
      }).then(() => {
        if (!alive || complete || fallback) return;
        // Draw the neutral frame before revealing the prepared sequence.
        context.drawImage(images[0]!, 0, 0, atlas.width, atlas.height, 0, 0, atlas.width, atlas.height);
        lastFrame = 0;
        setPhase('frames');
        playing = true;
        wake();
      }).catch(minimal);
    } else minimal();

    return () => {
      alive = false;
      cancelAnimationFrame(frame);
      clearTimeout(loadingTimer);
      clearTimeout(fallbackTimer);
      stopWatching();
      preference.removeEventListener('change', onPreference);
      animations.forEach(animation => animation.cancel());
      images.forEach(image => image.removeAttribute('src'));
      surface.width = 0;
      surface.height = 0;
      delete live.dataset.settled;
    };
  }, [active, art, reduced]);

  const position = {
    '--tour-orb-x': `${art.orbAnchor[0] / art.width * 100}%`,
    '--tour-orb-y': `${art.orbAnchor[1] / art.height * 100}%`,
  } as CSSProperties;

  return <div className="pipa-transition" ref={host} data-stage={phase} style={position}>
    {children}
    {active && <canvas ref={canvas} width={art.transition.width} height={art.transition.height}
      aria-hidden="true" className="pipa-transition-film" />}
    {orbVisible && <div className="pipa-transition-orb" aria-hidden="true"><PipaAura form="orb" /></div>}
  </div>;
}
