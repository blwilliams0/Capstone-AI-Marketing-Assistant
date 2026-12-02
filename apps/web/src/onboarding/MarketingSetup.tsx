import { useEffect, useRef, useState } from 'react';
import type { KnowledgeItemView } from '@the-pocket/shared';
import { readError, useAuth } from '../auth';
import { Alert, buttonClass, inputClass, secondaryButtonClass } from '../ui';
import { PipaAura } from './PipaAura';

const topics = [
  ['Marketing priorities', 'What would you most like your marketing to accomplish right now?', 'Our current priorities are',
    ['Encourage return visits', 'Attract visitors', 'Grow private-event inquiries', 'Improve social media consistency', 'Strengthen awareness', 'Reduce marketing workload']],
  ['Customer audiences', 'Which guests would you like to reach more often?', 'We would like to reach',
    ['Local guests', 'Visitors', 'First-time guests', 'Returning guests', 'Gatherings and special occasions']],
  ['Staff capacity', 'How much time can your team realistically dedicate to marketing each week?', 'Our weekly marketing capacity is',
    ['Less than one hour', '1–3 hours', '3–5 hours', 'Varies according to operations']],
  ['Channel responsibilities', 'Who currently looks after your marketing channels?', 'Our current channel ownership is',
    ['One designated marketing lead', 'Shared responsibilities', 'Outside support', 'Different people for different channels', 'Still deciding']],
  ['Content frequency', 'How often would you ideally like to share new content?', 'Our preferred publishing rhythm is',
    ['Approximately once weekly', 'Approximately twice weekly', 'Additional content when meaningful', 'Flexible according to capacity']],
  ['Performance information', 'What information do you currently track that could help us understand how marketing is performing?', 'We currently track',
    ['Reservations', 'Returning guests', 'Referrals', 'Event inquiries and bookings', 'Social engagement', 'Staff time and marketing costs', 'Not currently tracked']],
  ['Campaigns and opportunities', 'Are there any upcoming experiences or opportunities you would like us to focus on?', 'Upcoming opportunities to explore include',
    ['Seasonal culinary discovery', 'Wine and beverages', 'Hospitality and staff stories', 'Private events', 'Holidays', 'Local relationships', 'Other opportunities']],
] as const;

interface Answer { body: string; selected: string[] }
type Progress = { index: number; answers: Record<string, Answer> };
const emptyProgress = (): Progress => ({ index: 0, answers: {} });
const setupKey = (workspace: string, user: string) => `pocket.marketing.setup.v2.${workspace}.${user}`;
const titleOf = (topic: string) => `Marketing setup: ${topic}`;

function readProgress(key: string): Progress {
  try {
    const stored = JSON.parse(localStorage.getItem(key) ?? 'null') as Progress | null;
    if (stored && Number.isInteger(stored.index) && stored.index >= 0 && stored.index <= topics.length && stored.answers) {
      const answers = Object.fromEntries(Object.entries(stored.answers).filter(([topic, value]) => topics.some(([name]) => topic === name)
        && value && typeof value.body === 'string' && Array.isArray(value.selected) && value.selected.every(item => typeof item === 'string')));
      return { index: stored.index, answers };
    }
  } catch { /* Setup remains available when browser storage is disabled. */ }
  return emptyProgress();
}

export function hasMarketingSetupDraft(workspace: string, user: string) {
  const progress = readProgress(setupKey(workspace, user));
  return progress.index > 0 || Object.keys(progress.answers).length > 0;
}

export function MarketingSetup({ records, close, onSaved }: { records: KnowledgeItemView[]; close: () => void; onSaved: () => void }) {
  const { me, apiFetch } = useAuth();
  const key = setupKey(me!.restaurantId, me!.userId);
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [progress, setProgress] = useState(() => readProgress(key));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [storageFailed, setStorageFailed] = useState(false);
  const done = progress.index === topics.length;
  const [topic, question, premise, options] = topics[Math.min(progress.index, topics.length - 1)]!;
  const current = progress.answers[topic] ?? { body: '', selected: [] };
  const historic = records.find(item => item.kind === 'strategy' && !item.retired && item.title === titleOf(topic));
  const existing = historic?.pending.at(-1) ?? historic?.current;
  const answers = Object.entries(progress.answers).filter(([, answer]) => answer.body.trim());

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => { element?.close(); };
  }, []);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, [progress.index]);

  function update(next: Progress) {
    setProgress(next);
    try { localStorage.setItem(key, JSON.stringify(next)); setStorageFailed(false); }
    catch { setStorageFailed(true); }
  }

  function answer(value: Answer) { update({ ...progress, answers: { ...progress.answers, [topic]: value } }); }
  const template = (selected: string[]) => selected.length
    ? selected[0] === 'Not currently tracked' ? 'We do not currently track marketing performance consistently.'
      : `${premise} ${selected.join('; ')}.` : '';

  function select(option: string) {
    const selected = current.selected.includes(option) ? current.selected.filter(value => value !== option)
      : topic === 'Staff capacity' || option === 'Not currently tracked' ? [option]
        : [...current.selected.filter(value => value !== 'Not currently tracked'), option];
    answer({ selected, body: current.body.trim() && current.body !== template(current.selected) ? current.body : template(selected) });
  }

  function skip() {
    const next = { ...progress.answers };
    delete next[topic];
    update({ index: progress.index + 1, answers: next });
  }

  async function submit() {
    if (busy) return;
    setBusy(true);
    setError('');
    let remaining = { ...progress.answers };
    try {
      const response = await apiFetch('/api/knowledge');
      if (!response.ok) throw new Error(await readError(response));
      const { items } = await response.json() as { items: KnowledgeItemView[] };
      for (const [name, value] of answers) {
        const title = titleOf(name);
        const item = items.find(record => !record.retired && record.kind === 'strategy' && record.title === title);
        if (item?.current?.body.trim() !== value.body.trim() && !item?.pending.some(version => version.body.trim() === value.body.trim())) {
          const result = await apiFetch(item ? `/api/knowledge/${item.id}/versions` : '/api/knowledge', { method: 'POST', body: {
            ...(item ? {} : { title, kind: 'strategy' }), body: value.body.trim(), sourceNote: 'Administrator marketing setup.',
          } });
          if (!result.ok) throw new Error(await readError(result));
        }
        const next = { ...remaining };
        delete next[name];
        remaining = next;
        update({ index: topics.length, answers: remaining });
      }
      update(emptyProgress());
      onSaved();
      close();
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Some answers could not be saved. Try again to save the remaining drafts.'); }
    finally { setBusy(false); }
  }

  return <dialog ref={dialog} aria-labelledby="marketing-setup-title" onCancel={event => { event.preventDefault(); if (!busy) close(); }}
    className="editorial-frame pipa-modal mx-auto my-auto max-h-[90dvh] w-[min(calc(100%-2rem),39rem)] overflow-auto p-5 text-studio-ink sm:p-7">
    <div className="flex items-center justify-between gap-3">
      <div><h2 className="font-serif text-3xl" id="marketing-setup-title">Let’s get to know The Pocket</h2>
        <p className="mt-1 text-sm text-studio-muted">Tell Pipa a little about your team’s marketing. Skip anything you are still deciding.</p></div>
      <PipaAura form="orb" />
    </div>
    <div className="mt-4 border-t border-studio-linen pt-4">
      <p className="text-xs font-semibold text-studio-muted">{done ? 'Review' : `Question ${progress.index + 1} of ${topics.length}`}</p>
      {done ? <>
        <h3 ref={heading} tabIndex={-1} className="font-serif text-2xl">Review your answers</h3>
        <p className="mb-2 text-sm text-studio-muted">Saving shares these answers as pending proposals for management.</p>
        {answers.length ? <ul className="space-y-2 text-sm">{answers.map(([name, value]) => <li key={name} className="rounded border border-studio-linen p-2">
          <strong>{name}</strong><p className="whitespace-pre-wrap break-words">{value.body}</p>
          <button type="button" className="underline" disabled={busy} onClick={() => update({ ...progress, index: topics.findIndex(([label]) => label === name) })}>Edit answer</button>
        </li>)}</ul> : <p className="text-sm">You skipped all questions. You can return any time.</p>}
      </> : <>
        <h3 ref={heading} tabIndex={-1} className="mb-2 font-serif text-2xl leading-tight">{question}</h3>
        {progress.index === 1 && <p className="mb-2 text-sm text-studio-muted">Where guests live, whether they have visited before, and why they are visiting are separate questions.</p>}
        <fieldset className="flex flex-wrap gap-2"><legend className="mb-1 text-xs text-studio-muted">{topic === 'Staff capacity' ? 'Choose the closest estimate' : 'Select any that fit'}</legend>
          {options.map(option => <button key={option} type="button" aria-pressed={current.selected.includes(option)} className={current.selected.includes(option) ? buttonClass : secondaryButtonClass} onClick={() => select(option)}>{option}</button>)}
          <button type="button" className={secondaryButtonClass} onClick={() => answer({ selected: [], body: 'Still to be confirmed by management.' })}>Not sure yet</button>
        </fieldset>
        {existing && <details className="mt-3 text-sm"><summary className="cursor-pointer underline">{existing.status === 'proposed' ? 'Read the existing proposal' : 'Read the approved answer'}</summary>
          <p className="whitespace-pre-wrap break-words">{existing.body}</p>
          <button type="button" className="underline" onClick={() => answer({ selected: [], body: existing.body })}>Use existing wording</button>
        </details>}
        <label className="mt-3 block text-sm font-semibold">Your answer<textarea className={inputClass} rows={3} maxLength={4500} placeholder="Write your own answer or edit the suggested wording" value={current.body} onChange={event => answer({ ...current, body: event.target.value })} /></label>
      </>}
    </div>
    {error && <Alert kind="error">{error}</Alert>}
    {storageFailed && <Alert kind="error">This browser could not store an unfinished draft. Finish here to save proposals.</Alert>}
    <div className="mt-4 flex flex-wrap gap-2">
      <button type="button" className={secondaryButtonClass} disabled={busy || progress.index === 0} onClick={() => update({ ...progress, index: progress.index - 1 })}>Back</button>
      {done ? <button type="button" className={buttonClass} disabled={busy} onClick={() => void submit()}>{busy ? 'Saving…' : answers.length ? 'Save answers as proposals' : 'Finish'}</button> : <>
        <button type="button" className={buttonClass} disabled={!current.body.trim()} onClick={() => update({ ...progress, index: progress.index + 1 })}>Continue</button>
        <button type="button" className={secondaryButtonClass} onClick={skip}>Skip</button>
      </>}
      <button type="button" className="min-h-10 px-2 text-sm underline" disabled={busy || storageFailed} onClick={close}>Save and finish later</button>
    </div>
  </dialog>;
}
