import { useId } from 'react';

export function PipaAura({ form = 'human' }: { form?: 'human' | 'leaving' | 'orb' | 'finish' }) {
  const id = useId();
  return <div aria-hidden="true" className={`pipa-aura pipa-aura--${form}`}>
    <svg viewBox="0 0 180 154" fill="none" className="pipa-body" focusable="false">
      <defs>
        <radialGradient id={`glow-${id}`}>
          <stop stopColor="#FCF8EF" /><stop offset=".48" stopColor="#D6C7AA" stopOpacity=".75" /><stop offset="1" stopColor="#4D6278" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`light-${id}`} x1="61" y1="26" x2="112" y2="140" gradientUnits="userSpaceOnUse">
          <stop stopColor="#D6C7AA" /><stop offset=".27" stopColor="#4D6278" /><stop offset=".62" stopColor="#405B70" /><stop offset="1" stopColor="#515C3C" stopOpacity=".22" />
        </linearGradient>
      </defs>
      <ellipse cx="90" cy="78" rx="84" ry="72" fill={`url(#glow-${id})`} />
      <g className="pipa-silhouette" fill={`url(#light-${id})`}>
        <ellipse cx="88" cy="42" rx="15" ry="19" />
        <path d="M88 59c-16 1-25 7-30 19-5 10-10 19-10 31 0 10 9 10 12 1l9-19c3 14-3 21-6 35-2 9 4 14 12 10l12-10 13 10c9 3 13-3 10-11-4-12-6-23-5-38 1-16-7-26-17-28Z" />
        <path className="pipa-wave" d="M103 70c9 6 13 14 18 13 5-2 5-14 6-23 1-7 3-16 8-15 7 1 8 13 8 21-1 14-2 23-11 30-9 6-21 0-29-5Z" />
      </g>
    </svg>
    <span className="pipa-orb" />
  </div>;
}
