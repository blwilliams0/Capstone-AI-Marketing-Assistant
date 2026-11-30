import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { PipaAura } from '../PipaAura';
import { observeArtwork } from '../observeArtwork';
import layers from './layers.json';
import './orb.css';

const motionQuery = '(prefers-reduced-motion: reduce)';
const handoffDuration = 1220;
const [width, height] = layers.size as [number, number];
const anchor = {
  '--pipa-anchor-x': `${layers.center[0]! / width * 100}%`,
  '--pipa-anchor-y': `${layers.center[1]! / height * 100}%`,
} as CSSProperties;

export function orbAsset(name: string) {
  return `${import.meta.env.BASE_URL}brand/pipa-orb/${name}.webp`;
}

function GlassImage({ image, asset, onError }: {
  image: (string | number)[];
  asset: (name: string) => string;
  onError?: () => void;
}) {
  const [name, x, y, w, h] = image as [string, number, number, number, number];
  return <img src={asset(name)} alt="" draggable={false} onError={onError}
    style={{ left: `${x / width * 100}%`, top: `${y / height * 100}%`, width: `${w / width * 100}%`, height: `${h / height * 100}%` }} />;
}

export function PipaGlass({ mode, introducing = false, staticOnly = false, asset = orbAsset }: {
  mode: 'welcome' | 'advisor';
  introducing?: boolean;
  staticOnly?: boolean;
  asset?: typeof orbAsset;
}) {
  const host = useRef<HTMLDivElement>(null);
  const animationLayers = useRef<HTMLDivElement>(null);
  const [reduced, setReduced] = useState(() => matchMedia(motionQuery).matches);
  const [ready, setReady] = useState(false);
  const [missingStill, setMissingStill] = useState(false);
  const animate = !reduced && !staticOnly;

  useEffect(() => {
    const preference = matchMedia(motionQuery);
    const update = () => setReduced(preference.matches);
    preference.addEventListener('change', update);
    return () => preference.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    const element = host.current;
    if (element) return observeArtwork(element);
  }, []);

  useEffect(() => {
    const images = animationLayers.current?.querySelectorAll('img');
    if (!animate || !images) return;
    // Keep the complete still visible if any individual layer is unavailable.
    let current = true;
    void Promise.all([...images].map(image => image.decode())).then(
      () => { if (current) setReady(true); },
      () => { if (current) setReady(false); },
    );
    return () => { current = false; };
  }, [animate, asset]);

  return <div ref={host} aria-hidden="true" className={`pipa-glass pipa-glass--${mode}`} style={anchor}
    data-introducing={introducing} data-live={animate && ready} data-paused="true">
    <div className="pipa-glass-still">
      {missingStill ? <div className="pipa-glass-placeholder"><PipaAura form="orb" /></div>
        : <GlassImage image={layers.still} asset={asset} onError={() => setMissingStill(true)} />}
    </div>
    {animate && <div ref={animationLayers} className="pipa-glass-layers">
      {layers.wisps.filter(wisp => wisp.depth === 'back').map(wisp =>
        <div key={wisp.image[0]} className="pipa-glass-wisp" data-wisp={wisp.image[0]}><GlassImage image={wisp.image} asset={asset} /></div>)}
      <div className="pipa-glass-breath">
        <GlassImage image={layers.core} asset={asset} />
        {layers.lights.map(light => <div key={light[0]} className="pipa-glass-light" data-light={light[0]}>
          <GlassImage image={light} asset={asset} />
        </div>)}
      </div>
      {layers.wisps.filter(wisp => wisp.depth === 'front').map(wisp =>
        <div key={wisp.image[0]} className="pipa-glass-wisp" data-wisp={wisp.image[0]}><GlassImage image={wisp.image} asset={asset} /></div>)}
    </div>}
  </div>;
}

export function PipaHandoff({ active, onDone, children }: { active: boolean; onDone: () => void; children: ReactNode }) {
  const finish = useRef(onDone);
  const host = useRef<HTMLDivElement>(null);
  const [geometry, setGeometry] = useState<CSSProperties>();

  useLayoutEffect(() => { finish.current = onDone; }, [onDone]);

  useLayoutEffect(() => {
    if (!active) return;
    const element = host.current;
    const preference = matchMedia(motionQuery);
    if (!element || preference.matches || document.hidden) {
      finish.current();
      return;
    }
    const bounds = element.getBoundingClientRect();
    const marker = element.querySelector<HTMLElement>('.pipa-handoff-marker');
    if (!bounds.width || !marker?.offsetWidth) { finish.current(); return; }
    if (bounds.bottom <= 0 || bounds.top >= innerHeight) element.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    // Fit the illuminated glass rim to the actual approved orbit marker at any viewport width.
    setGeometry({
      '--pipa-handoff-scale': marker.offsetWidth / (bounds.width * 249 / 620),
      '--pipa-handoff-duration': `${handoffDuration}ms`,
    } as CSSProperties);

    function complete() {
      if (completed) return;
      completed = true;
      finish.current();
    }
    let completed = false;
    function bypass() { if (preference.matches || document.hidden) complete(); }
    function ended(event: AnimationEvent) { if (event.animationName === 'pipa-orb-glide') complete(); }
    // A CSS failure or cancelled animation must never strand onboarding.
    const watchdog = window.setTimeout(complete, handoffDuration + 180);
    element.addEventListener('animationend', ended);
    preference.addEventListener('change', bypass);
    document.addEventListener('visibilitychange', bypass);
    return () => {
      clearTimeout(watchdog);
      element.removeEventListener('animationend', ended);
      preference.removeEventListener('change', bypass);
      document.removeEventListener('visibilitychange', bypass);
    };
  }, [active]);

  return <div ref={host} className="pipa-handoff" style={{ ...anchor, ...geometry }} data-handoff={active && Boolean(geometry)}>
    <div className="pipa-handoff-art">{children}</div>
    {active && <div className="pipa-handoff-marker"><PipaAura form="orb" /></div>}
  </div>;
}
