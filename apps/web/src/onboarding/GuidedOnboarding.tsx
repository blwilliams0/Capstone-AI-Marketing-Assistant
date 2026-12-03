import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router';
import type { MeResponse } from '@the-pocket/shared';
import { useAuth } from '../auth';
import { ResponsibleUse } from '../advisor/ResponsibleUse';
import { NotificationSettings } from '../NotificationSettings';
import { AdvisorPreferences } from '../visual/AdvisorMemory';
import { Alert, buttonClass, secondaryButtonClass, type PreferenceSaveHandle } from '../ui';
import { PipaAura } from './PipaAura';
import { PipaGlass, PipaHandoff } from './pipa-orb/PipaGlass';
import { readProgress, saveProgress, steps, tourEvent, type Progress, type TourStep } from './tour';

const opening = "Welcome to The Pocket's Marketing Studio.";
const introduction = 'My name is P.I.P.A.';
const description = 'Pocket Intelligence and Planning Assistant';
const total = opening.length + introduction.length + description.length;
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function Modal({ title, cancel, children }: { title: string; cancel: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => { element?.close(); };
  }, []);
  return <dialog ref={dialog} data-studio-guidance="dialog" aria-labelledby={title} onCancel={(event) => { event.preventDefault(); cancel(); }}
    className="editorial-frame pipa-modal mx-auto my-auto max-h-[90dvh] w-[min(calc(100%-2rem),39rem)] overflow-auto p-5 text-studio-ink sm:p-8">
    {children}
  </dialog>;
}

function Welcome({ skip, begin }: { skip: () => void; begin: () => void }) {
  const [shown, setShown] = useState(() => reducedMotion() ? total : 0);
  const [leaving, setLeaving] = useState(false);
  const startButton = useRef<HTMLButtonElement>(null);
  const revealedByUser = useRef(false);
  useEffect(() => {
    if (shown >= total) return;
    const timer = window.setTimeout(() => setShown((count) => Math.min(total, count + 2)), 38);
    return () => window.clearTimeout(timer);
  }, [shown]);
  useEffect(() => {
    if (shown === total && revealedByUser.current) startButton.current?.focus();
  }, [shown]);
  useEffect(() => {
    const query = matchMedia('(prefers-reduced-motion: reduce)');
    const reveal = () => { if (query.matches) setShown(total); };
    query.addEventListener('change', reveal);
    return () => query.removeEventListener('change', reveal);
  }, []);
  return <Modal title="pipa-welcome-heading" cancel={skip}>
    <div className="text-center">
      <h2 id="pipa-welcome-heading" className="min-h-[4.4rem] font-serif text-3xl leading-tight sm:text-5xl">
        <span className="sr-only">{opening}</span><span aria-hidden="true">{opening.slice(0, shown)}</span>
      </h2>
      <PipaHandoff active={leaving} onDone={begin}>
        <PipaGlass mode="welcome" introducing={shown > opening.length && shown < opening.length + introduction.length} />
      </PipaHandoff>
      <p className="min-h-9 font-serif text-3xl text-studio-midnight"><span className="sr-only">{introduction}</span><span aria-hidden="true">{introduction.slice(0, Math.max(0, shown - opening.length))}</span></p>
      <p className="mt-1 text-xs font-semibold text-studio-muted"><span className="sr-only">{description}</span><span aria-hidden="true">{description.slice(0, Math.max(0, shown - opening.length - introduction.length))}</span></p>
    </div>
    <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
      {shown < total ? <button type="button" className={secondaryButtonClass} onClick={() => { revealedByUser.current = true; setShown(total); }}>Show full introduction</button>
        : <button ref={startButton} type="button" className={buttonClass} disabled={leaving} onClick={() => reducedMotion() ? begin() : setLeaving(true)}>Let me show you around</button>}
      <button type="button" className="min-h-10 px-3 text-sm underline underline-offset-4" onClick={skip}>Skip</button>
    </div>
  </Modal>;
}

type Highlight = { left: number; top: number; width: number; height: number };

function TourPanel({ step, index, count, back, next, skip, exit, show, onRoute }: {
  step: TourStep; index: number; count: number; back: () => void; next: () => void; skip: () => void; exit: () => void;
  show: () => void; onRoute: boolean;
}) {
  const [highlight, setHighlight] = useState<Highlight>();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const workspace = document.getElementById('workspace');
    if (!workspace || !onRoute) return;
    let frame = 0;
    let target: HTMLElement | undefined;
    const observer = new ResizeObserver(update);
    function update() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const candidate = workspace?.querySelector<HTMLElement>(`[data-tour="${step.target ?? step.id}"]`);
        if (candidate && candidate !== target) {
          observer.disconnect();
          observer.observe(candidate);
          target = candidate;
          candidate.scrollIntoView({ block: 'center', behavior: reducedMotion() ? 'instant' : 'smooth' });
        }
        const rect = candidate?.getBoundingClientRect();
        if (!rect?.width || rect.bottom < 0 || rect.top > innerHeight) return setHighlight(undefined);
        const top = Math.max(rect.top, 3);
        const bottom = Math.min(rect.bottom, innerHeight - 3);
        setHighlight({ top, left: Math.max(3, rect.left), width: Math.min(rect.width, innerWidth - 6), height: Math.max(0, bottom - top) });
      });
    }
    const mutation = new MutationObserver(update);
    mutation.observe(workspace, { childList: true, subtree: true });
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    update();
    return () => {
      mutation.disconnect(); observer.disconnect(); cancelAnimationFrame(frame);
      window.removeEventListener('scroll', update); window.removeEventListener('resize', update);
    };
  }, [step, onRoute]);

  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, [step]);
  const active = onRoute ? highlight : undefined;
  const below = !active || active.top < innerHeight * .5;

  return <div onKeyDown={(event) => { if (event.key === 'Escape') exit(); }}>
    {active && <div className="pipa-spotlight" aria-hidden="true" style={active} />}
    <div className="pipa-marker" aria-hidden="true" style={active ? {
      left: Math.min(innerWidth - 30, Math.max(25, active.left + active.width - 8)),
      top: Math.min(innerHeight - 32, Math.max(28, active.top + 12)),
    } : { left: innerWidth - 42, top: 46 }}><PipaAura form="orb" /></div>
    <aside data-studio-guidance="tour" aria-labelledby="pipa-tour-heading" className={`editorial-frame fixed inset-x-3 z-50 max-h-[min(42dvh,22rem)] overflow-auto p-4 shadow-xl sm:left-auto sm:right-5 sm:w-92 ${below ? 'bottom-3' : 'top-3'}`}>
      <div className="flex items-center justify-between gap-3">
        <span className="font-mono text-xs text-studio-muted">Step {index + 1} / {count}</span>
        <button type="button" className="min-h-9 px-2 text-xs underline underline-offset-4" onClick={exit}>Exit tour</button>
      </div>
      <h2 tabIndex={-1} ref={heading} id="pipa-tour-heading" className="font-serif text-2xl leading-tight">{step.title}</h2>
      <p className="mt-1 text-sm text-studio-muted">{step.text}</p>
      {!onRoute && <button type="button" className="mt-2 text-sm underline" onClick={show}>Show this step</button>}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" className={secondaryButtonClass} disabled={!index} onClick={back}>Back</button>
        <button type="button" className={buttonClass} onClick={next}>{index === count - 1 ? 'Personalize' : 'Next'}</button>
        <button type="button" className="ml-auto min-h-10 px-2 text-sm underline" onClick={skip}>Skip tour</button>
      </div>
    </aside>
  </div>;
}

export function GuidedOnboarding({ me }: { me: MeResponse }) {
  const { apiFetch } = useAuth();
  const [progress, setProgress] = useState<Progress | undefined>(() => __MOCK_AUTH__ ? readProgress(me) : undefined);
  const entry = useRef<Promise<Progress | undefined> | undefined>(undefined);
  const saveQueue = useRef(Promise.resolve());
  const [active, setActive] = useState(false);
  const [personalizing, setPersonalizing] = useState(false);
  const [offerMarketingSetup, setOfferMarketingSetup] = useState(false);
  const navigation = useNavigate();
  const location = useLocation();
  const available = steps.filter((step) => !step.needs || me.capabilities.includes(step.needs));
  const index = Math.max(0, available.findIndex((step) => step.id === progress?.step));
  const current = available[index]!;

  useEffect(() => {
    const previous = readProgress(me);
    if (__MOCK_AUTH__) {
      if (previous.state === 'welcome') saveProgress(me, { state: 'paused', step: 'today' });
      return;
    }
    let currentEntry = true;
    entry.current ??= apiFetch('/api/onboarding', {
      method: 'POST', body: { action: 'enter', previous: previous.state !== 'welcome' ? previous : undefined },
    }).then(async (response) => response.ok ? await response.json() as Progress : undefined).catch(() => undefined);
    void entry.current.then((registered) => {
      if (!currentEntry) return;
      const next = registered ?? (previous.state !== 'welcome' ? previous : undefined);
      if (!next) return;
      saveProgress(me, next.state === 'welcome' ? { state: 'paused', step: 'today' } : next);
      setProgress(next);
      window.dispatchEvent(new Event('studio-onboarding-updated'));
    });
    return () => { currentEntry = false; };
  }, [me, apiFetch]);

  function persist(next: Progress) {
    const saved = readProgress(me);
    if (saved.state === 'done' && next.state !== 'done') return;
    saveProgress(me, next);
    if (!__MOCK_AUTH__) {
      saveQueue.current = saveQueue.current.then(async () => {
        await apiFetch('/api/onboarding', { method: 'POST', body: { action: 'save', progress: next } });
      }).catch(() => {});
    }
  }

  useEffect(() => {
    function receive(event: Event) {
      if ((event as CustomEvent).detail === 'replay') {
        setPersonalizing(false); setActive(false); setProgress({ state: 'welcome' });
      } else {
        const stored = readProgress(me);
        const step = available.find((item) => item.id === stored.step) ?? available[0]!;
        const resumed = { state: 'paused' as const, step: step.id };
        setProgress(resumed); setActive(true);
        navigation(step.route);
      }
    }
    window.addEventListener(tourEvent, receive);
    return () => window.removeEventListener(tourEvent, receive);
  }, [available, me, navigation]);

  function go(step: TourStep) {
    const next = { state: 'paused' as const, step: step.id };
    persist(next); setProgress(next); setActive(true);
    const route = location.pathname + location.search + location.hash;
    if (route !== step.route) navigation(step.route);
  }

  function complete() {
    const next = { state: 'done' as const };
    persist(next); setProgress(next); setActive(false); setPersonalizing(false);
    window.dispatchEvent(new Event('studio-onboarding-updated'));
  }

  if (offerMarketingSetup) return <Modal title="pipa-marketing-setup-offer" cancel={() => setOfferMarketingSetup(false)}>
    <div className="flex items-center justify-between gap-3"><h2 id="pipa-marketing-setup-offer" className="font-serif text-3xl">Let’s get to know The Pocket</h2><PipaAura form="orb" /></div>
    <p className="mt-2 text-sm text-studio-muted">Tell Pipa about your team’s marketing priorities. You can also start or resume later from Brand Studio.</p>
    <div className="mt-4 flex flex-wrap gap-2"><button type="button" className={buttonClass} onClick={() => {
      setOfferMarketingSetup(false); navigation('/knowledge?setup=1');
    }}>Start marketing setup</button><button type="button" className={secondaryButtonClass} onClick={() => setOfferMarketingSetup(false)}>Maybe later</button></div>
  </Modal>;
  if (!progress) return null;
  if (progress.state === 'welcome') return <Welcome skip={complete} begin={() => go(available[0]!)} />;
  if (personalizing) return <Personalization advisor={me.capabilities.includes('assistant.use')} complete={() => {
    const firstCompletion = readProgress(me).state !== 'done';
    complete();
    if (firstCompletion && me.capabilities.includes('brand.approve')) setOfferMarketingSetup(true);
  }} />;
  if (!active || progress.state === 'done') return null;
  const route = location.pathname + location.search + location.hash;
  return <TourPanel step={current} index={index} count={available.length} onRoute={current.route === route} show={() => go(current)}
    back={() => { if (index) go(available[index - 1]!); }} next={() => {
      if (index < available.length - 1) go(available[index + 1]!);
      else setPersonalizing(true);
    }} skip={complete} exit={() => { setActive(false); window.dispatchEvent(new Event('studio-onboarding-updated')); document.getElementById('workspace')?.focus({ preventScroll: true }); }} />;
}

function Personalization({ advisor, complete }: { advisor: boolean; complete: () => void }) {
  const notifications = useRef<PreferenceSaveHandle>(null);
  const preferences = useRef<PreferenceSaveHandle>(null);
  const responsibleUse = useRef<PreferenceSaveHandle>(null);
  const saving = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  async function finish() {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setError(false);
    try {
      const result = await Promise.all([notifications.current?.saveChanges(), preferences.current?.saveChanges(), responsibleUse.current?.saveChanges()]);
      if (result.includes(false)) setError(true);
      else complete();
    } finally { saving.current = false; setBusy(false); }
  }
  function skip() { if (!saving.current) complete(); }

  return <Modal title="pipa-personalization" cancel={skip}>
    <div className="flex items-center justify-between gap-3"><h2 id="pipa-personalization" className="font-serif text-4xl leading-tight">Make this workspace yours</h2><PipaAura form="finish" /></div>
    <p className="my-3 text-sm text-studio-muted">These choices are optional. Finish to save the settings you change. You can review these choices anytime in Settings.</p>
    <div className="space-y-3">
      <NotificationSettings saveRef={notifications} />
      {advisor && <><AdvisorPreferences saveRef={preferences} /><ResponsibleUse saveRef={responsibleUse} /></>}
    </div>
    {error && <Alert kind="error">Some changes could not be saved. Check the settings above, then try again or skip.</Alert>}
    <div className="mt-4 flex flex-wrap items-center gap-3">
      <button type="button" className={buttonClass} disabled={busy} onClick={() => void finish()}>{busy ? 'Saving preferences…' : "Let's get cookin'"}</button>
      <button type="button" className="min-h-10 text-sm underline disabled:opacity-50" disabled={busy} onClick={skip}>Skip personalization</button>
    </div>
  </Modal>;
}
