import { useEffect, useId, useRef } from 'react';

type AuraForm = 'human' | 'idle' | 'leaving' | 'orb' | 'finish';

export function PipaAura({ form = 'human' }: { form?: AuraForm }) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const ref = (name: string) => `url(#${id}-${name})`;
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

  const wave = form === 'human' || form === 'leaving';
  const bust = form !== 'orb' && form !== 'finish';
  return <div ref={root} aria-hidden="true" className={`pipa-aura pipa-aura--${form}`}>
    {bust && <svg viewBox="0 0 420 282" fill="none" className="pipa-body" focusable="false">
      <defs>
        <linearGradient id={`${id}-glass`} x1="126" y1="65" x2="283" y2="249" gradientUnits="userSpaceOnUse">
          <stop stopColor="#D6C7AA" stopOpacity=".75" /><stop offset=".24" stopColor="#4D6278" stopOpacity=".81" />
          <stop offset=".52" stopColor="#354B60" /><stop offset=".78" stopColor="#515C3C" stopOpacity=".87" /><stop offset="1" stopColor="#D6C7AA" stopOpacity=".45" />
        </linearGradient>
        <radialGradient id={`${id}-face`} cx=".34" cy=".28" r=".79">
          <stop stopColor="#738C96" /><stop offset=".37" stopColor="#405B70" stopOpacity=".97" />
          <stop offset=".72" stopColor="#344A4B" stopOpacity=".95" /><stop offset="1" stopColor="#A3A783" stopOpacity=".69" />
        </radialGradient>
        <linearGradient id={`${id}-edge`} x1="0" y1=".15" x2="1" y2=".9">
          <stop stopColor="#FCF8EF" stopOpacity=".12" /><stop offset=".24" stopColor="#FCF8EF" stopOpacity=".94" />
          <stop offset=".51" stopColor="#D6C7AA" stopOpacity=".23" /><stop offset=".77" stopColor="#FCF8EF" stopOpacity=".89" /><stop offset="1" stopColor="#D6C7AA" stopOpacity=".13" />
        </linearGradient>
        <linearGradient id={`${id}-blue`} x2="1" y2=".48">
          <stop stopColor="#4D6278" stopOpacity="0" /><stop offset=".29" stopColor="#4D6278" stopOpacity=".54" />
          <stop offset=".61" stopColor="#9AB0BA" stopOpacity=".54" /><stop offset="1" stopColor="#405B70" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={`${id}-olive`} x2="1" y2=".72">
          <stop stopColor="#515C3C" stopOpacity="0" /><stop offset=".48" stopColor="#ABAF86" stopOpacity=".59" />
          <stop offset=".74" stopColor="#D6C7AA" stopOpacity=".62" /><stop offset="1" stopColor="#515C3C" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={`${id}-fade`} x2="0" y2="1"><stop offset=".58" stopColor="white" /><stop offset=".99" stopColor="black" /></linearGradient>
        <mask id={`${id}-mask`}><rect width="420" height="282" fill={ref('fade')} /></mask>
        <filter id={`${id}-diffuse`} x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="5.5" /></filter>
        <filter id={`${id}-rim`} x="-15%" y="-15%" width="130%" height="130%"><feGaussianBlur stdDeviation="1.2" /></filter>
        <path id={`${id}-head`} d="M211 43c-26 0-43 15-47 38-3 17 1 37 9 50 7 12 20 25 32 29 7 2 15 1 21-2 16-9 29-27 32-45 3-17 3-36-6-50-8-13-23-20-41-20Z" />
        <clipPath id={`${id}-head-clip`}><use href={`#${id}-head`} /></clipPath>
      </defs>
      <g mask={ref('mask')}>
        <g className="pipa-wisp pipa-wisp--olive">
          <path d="M24 177C66 107 162 135 138 78 114 19 244 3 286 48 336 100 240 128 282 163c33 27 83 6 130-1-42 26-117 48-153 15-53-49 54-85 17-118-41-37-148-20-118 27 30 49-70 32-134 91Z" fill={ref('olive')} filter={ref('diffuse')} />
          <path d="M24 177C83 108 163 130 144 78 126 34 240 12 280 51c42 40-45 77-11 114 24 27 84 15 131 1" stroke={ref('edge')} strokeWidth="1" opacity=".53" />
        </g>
        <g className="pipa-wisp pipa-wisp--blue">
          <path d="M0 197c39-53 127-61 139-99 18-53-88-29-73-63 18 31 112 10 110 62-3 55-122 72-132 107-6 20 64 21 99 34C57 254 9 237 0 197Zm239-147c51-21 73 17 115 22 35 5 47-7 66-17-22 39-76 31-109 20-35-12-48-21-72-25Z" fill={ref('blue')} filter={ref('diffuse')} />
          <path d="M6 224c5-41 110-49 135-111m117-64c42-14 65 21 100 23 24 2 43-6 54-13" stroke={ref('edge')} opacity=".48" />
        </g>
        <g className="pipa-shoulders">
          <path d="M189 135c5 29 0 42-14 53-11 7-25 10-43 14-45 9-62 38-66 80h285c-4-39-29-67-62-76-23-6-38-8-50-17-15-12-18-31-15-55Z" fill={ref('glass')} />
          <path d="M190 139c11 19 3 40-10 53-15 16-37 12-60 25-20 12-27 19-38 47m143-129c-2 29 3 43 19 55 16 11 35 12 53 21 25 12 34 28 40 48" stroke={ref('edge')} strokeWidth="2.6" filter={ref('rim')} />
          <path d="M107 235c23-16 49-15 73-11 22 4 28 15 43 11 23-6 52-17 85-3-33-4-52 13-76 18-30 7-46-14-68-15-15-1-33 0-57 0Z" fill={ref('olive')} />
          <path d="M198 160c2 31-10 44-36 53 25 2 41-9 46-26 8 14 19 29 38 28-20-10-25-35-26-53Z" fill={ref('blue')} opacity=".72" />
        </g>
        {wave && <g className="pipa-arm">
          <path d="M283 207c12-3 26-15 34-24 10-10 16-28 17-48l13 1c2 23-3 45-12 60-9 14-29 26-46 28Z" fill={ref('glass')} stroke={ref('edge')} strokeWidth="1.4" />
          <g className="pipa-hand">
            <path d="M334 141c1-8-1-13-4-18l-12-12c-2-3 1-6 4-4l10 8-3-25c-1-5 4-6 5-1l4 16-1-24c0-5 5-5 6 0l2 23 2-20c1-5 5-4 5 0l-1 22 5-13c2-4 6-3 5 2l-4 20c-2 11-7 14-9 25Z" fill={ref('glass')} stroke={ref('edge')} strokeWidth="1.2" />
            <path d="M335 119c5-3 11-3 16-1m-12 13c4-3 7-4 11-4" stroke="#FCF8EF" opacity=".32" />
          </g>
        </g>}
        <g className="pipa-head">
          <use href={`#${id}-head`} fill={ref('face')} stroke={ref('edge')} strokeWidth="1.7" />
          <g clipPath={ref('head-clip')}>
            <path className="pipa-internal" d="M147 87c40 6 64-52 111-45 28 5 4 34-18 44-24 11-16 25 3 26 37 3 22 34-9 45-31 12-50-26-74-23Z" fill={ref('olive')} opacity=".48" />
            <path d="M161 104c21 19 69 11 74-12 4-11 18-15 26-10 2-15-6-18-18-14-23 7-30 32-47 32-13 0-19-4-35-8Z" fill={ref('blue')} opacity=".77" />
            <path d="M172 69c16-23 44-27 69-14m-70 60c10 25 25 37 37 39m26-10c15-13 20-30 21-49" stroke={ref('edge')} strokeWidth="2.8" filter={ref('rim')} />
            <path d="M206 100c3 8 8 12 9 19 0 5-3 7-7 8m-25-7c4 8 9 12 15 14m30-5c7-3 12-8 16-15" stroke="#D6C7AA" opacity=".19" strokeWidth="2" filter={ref('rim')} />
          </g>
        </g>
        <path className="pipa-wisp pipa-wisp--foreground" d="M19 246c65 25 104-59 184-19 66 33 151 7 199-32-29 63-131 88-195 61-77-32-124 46-188-10Z" fill={ref('blue')} opacity=".66" filter={ref('diffuse')} />
        <path d="M40 256c63 7 106-49 166-24 62 25 126 13 175-18" stroke={ref('edge')} opacity=".62" filter={ref('rim')} />
      </g>
    </svg>}
    {form !== 'idle' && <span className="pipa-orb" />}
  </div>;
}
