import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import {
  PACIFIC, pacificDay, planningCategories, planningInput,
  type PlanningEntry, type PlanningInput, type PostSummary,
} from '@the-pocket/shared';
import { readError, useAuth } from './auth';
import { Alert, buttonClass, Card, inputClass, secondaryButtonClass } from './ui';

export const todayPacific = () => pacificDay(new Date());
export const formatDay = (day: string, options: Intl.DateTimeFormatOptions) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { ...options, timeZone: 'UTC' });
export const formatTime = (when: string) =>
  new Date(when).toLocaleTimeString('en-US', { timeZone: PACIFIC, hour: 'numeric', minute: '2-digit' });
export const planningStatus = (entry: PlanningEntry) => entry.status !== 'open' ? entry.status
  : entry.snoozedUntil && Date.parse(entry.snoozedUntil) > Date.now() ? 'Snoozed'
    : entry.kind === 'reminder' && Date.parse(entry.dueAt) < Date.now() ? 'Overdue' : 'Upcoming';
export const announcePlanningChange = () => window.dispatchEvent(new Event('planning-changed'));

export function PlanningForm({ kind, day, entry, onClose, onSaved = onClose }: {
  kind: PlanningInput['kind']; day: string; entry?: PlanningEntry; onClose: () => void; onSaved?: () => void;
}) {
  const { apiFetch, me } = useAuth();
  const event = kind === 'event';
  const [draft, setDraft] = useState<PlanningInput>(() => entry ?? {
    kind, day, title: '', notes: '', category: 'Other', time: null, endDay: null, endTime: null, location: '',
    visibility: 'personal', assigneeId: null, postId: null, eventId: null, notifyMinutes: event ? null : 0,
    recurrence: 'none', repeatUntil: null,
  });
  const [posts, setPosts] = useState<PostSummary[]>([]);
  const [people, setPeople] = useState<{ id: string; name: string }[]>([]);
  const [events, setEvents] = useState<PlanningEntry[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const admin = me?.role === 'admin';
  useEffect(() => {
    const control = new AbortController();
    async function lookup() {
      const paths = ['/api/posts', ...(event ? [] : ['/api/planning?kind=event']), ...(admin ? ['/api/planning/people'] : [])];
      const results = await Promise.all(paths.map((path) => apiFetch(path, { signal: control.signal })));
      for (const response of results) {
        if (!response.ok) throw new Error(await readError(response));
        const result = await response.json();
        if (control.signal.aborted) return;
        if (result.posts) setPosts(result.posts.filter((post: PostSummary) => post.status !== 'archived'));
        if (result.entries) setEvents(result.entries.filter((item: PlanningEntry) => item.status === 'open'));
        if (result.people) setPeople(result.people);
      }
    }
    void lookup().catch(() => { if (!control.signal.aborted) setError('Some related items could not be loaded.'); });
    return () => control.abort();
  }, [apiFetch, admin, event]);

  const change = <K extends keyof PlanningInput>(key: K, value: PlanningInput[K]) =>
    setDraft((current) => ({ ...current, [key]: value }));

  async function save(submit: FormEvent) {
    submit.preventDefault();
    const parsed = planningInput.safeParse(draft);
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? 'Check the planning details.');
    setBusy(true);
    setError('');
    try {
      const response = await apiFetch(entry ? `/api/planning?id=${entry.id}&revision=${entry.revision}` : '/api/planning',
        { method: 'POST', body: parsed.data });
      if (!response.ok) throw new Error(await readError(response));
      announcePlanningChange();
      onSaved();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not save the entry.');
    } finally { setBusy(false); }
  }

  return <Card title={`${entry ? 'Edit' : 'Add'} ${kind}`}>
    <form className="space-y-4" onSubmit={(submit) => void save(submit)}>
      {error && <Alert kind="error">{error}</Alert>}
      <fieldset disabled={busy} className="grid gap-3 sm:grid-cols-2">
        <label className="sm:col-span-2">Title<input autoFocus required maxLength={160} className={inputClass} value={draft.title} onChange={(e) => change('title', e.target.value)} /></label>
        <label className="sm:col-span-2">Notes<textarea className={inputClass} maxLength={3000} value={draft.notes} onChange={(e) => change('notes', e.target.value)} /></label>
        {event && <>
          <label>Category<select className={inputClass} value={draft.category} onChange={(e) => change('category', e.target.value as PlanningInput['category'])}>
            {planningCategories.map((category) => <option key={category}>{category}</option>)}</select></label>
          <label>Location<input className={inputClass} maxLength={200} value={draft.location} onChange={(e) => change('location', e.target.value)} /></label>
        </>}
        <label>{event ? 'Start date' : 'Due date'}<input type="date" required className={inputClass} value={draft.day} onChange={(e) => change('day', e.target.value)} /></label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={draft.time === null} onChange={(e) => setDraft((current) =>
          ({ ...current, time: e.target.checked ? null : '09:00', endTime: e.target.checked ? null : current.endTime }))} /> All day</label>
        {draft.time !== null && <label>{event ? 'Start time' : 'Due time'} (Pacific)
          <input type="time" required className={inputClass} value={draft.time} onChange={(e) => change('time', e.target.value)} /></label>}
        {event && <>
          <label>End date<input type="date" min={draft.day} className={inputClass} value={draft.endDay ?? ''} onChange={(e) => change('endDay', e.target.value || null)} /></label>
          {draft.time !== null && <label>End time (Pacific)<input type="time" className={inputClass} value={draft.endTime ?? ''} onChange={(e) => change('endTime', e.target.value || null)} /></label>}
        </>}
        {admin && <>
          <label>Assignment<select className={inputClass} value={draft.visibility} onChange={(e) => setDraft((current) =>
            ({ ...current, visibility: e.target.value as PlanningInput['visibility'], assigneeId: null }))}>
            <option value="personal">Only me</option><option value="team">Restaurant team</option><option value="assigned">Individual employee</option></select></label>
          {draft.visibility === 'assigned' && <label>Employee<select required className={inputClass} value={draft.assigneeId ?? ''} onChange={(e) => change('assigneeId', e.target.value || null)}>
            <option value="">Choose an employee</option>{people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select></label>}
        </>}
        <label>Related content<select className={inputClass} value={draft.postId ?? ''} onChange={(e) => change('postId', e.target.value || null)}>
          <option value="">None</option>{posts.map((post) => <option value={post.id} key={post.id}>{post.title}</option>)}</select></label>
        {!event && <label>Related event<select className={inputClass} value={draft.eventId ?? ''} onChange={(e) => change('eventId', e.target.value || null)}>
          <option value="">None</option>{events.map((item) => <option value={item.id} key={item.id}>{item.title}</option>)}</select></label>}
        <label>Notify<select className={inputClass} value={draft.notifyMinutes ?? ''} onChange={(e) => change('notifyMinutes', e.target.value ? Number(e.target.value) : null)}>
          <option value="">No notification</option><option value="0">At the scheduled time</option><option value="15">15 minutes before</option>
          <option value="60">1 hour before</option><option value="1440">1 day before</option></select></label>
        {!event && <>
          <label>Repeat<select className={inputClass} value={draft.recurrence} onChange={(e) => setDraft((current) => ({
            ...current, recurrence: e.target.value as PlanningInput['recurrence'], repeatUntil: e.target.value === 'none' ? null : current.repeatUntil,
          }))}><option value="none">Does not repeat</option><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option></select></label>
          {draft.recurrence !== 'none' && <label>Repeat through<input type="date" min={draft.day} className={inputClass} value={draft.repeatUntil ?? ''} onChange={(e) => change('repeatUntil', e.target.value || null)} /></label>}
        </>}
      </fieldset>
      {event ? <p className="text-sm text-studio-muted">Calendar events are for internal planning. Public promotions follow the content approval workflow.</p>
        : draft.recurrence !== 'none' && <p className="text-sm text-studio-muted">Completing this reminder schedules the next occurrence. Cancelling stops the series.</p>}
      <div className="flex flex-wrap gap-2"><button className={buttonClass} disabled={busy}>Save {kind}</button>
        <button type="button" className={secondaryButtonClass} onClick={onClose}>Close</button></div>
    </form>
  </Card>;
}

export function PlanningDetail({ entry, onClose, onEdit }: { entry: PlanningEntry; onClose: () => void; onEdit: () => void }) {
  const { apiFetch } = useAuth();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function act(action: string) {
    if (['cancel', 'delete'].includes(action) && !window.confirm(`${action === 'cancel' ? 'Cancel' : 'Delete'} this ${entry.kind}?`)) return;
    setBusy(true);
    setError('');
    try {
      const response = await apiFetch(`/api/planning/${entry.id}/action`, { method: 'POST', body: { action, revision: entry.revision } });
      if (!response.ok) throw new Error(await readError(response));
      announcePlanningChange();
      onClose();
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not update the entry.'); }
    finally { setBusy(false); }
  }
  return <Card title={entry.title}><div className="space-y-3">
    {error && <Alert kind="error">{error}</Alert>}
    <p className="text-sm capitalize">{entry.kind} · {planningStatus(entry)} · {entry.visibility}</p>
    <p>{formatDay(entry.day, { dateStyle: 'long' })} · {entry.time ? `${formatTime(entry.dueAt)} Pacific` : 'All day'}
      {entry.endDay && ` through ${formatDay(entry.endDay, { dateStyle: 'long' })}`}
      {entry.endTime && ` · ends at ${entry.endTime} Pacific`}</p>
    {entry.location && <p>{entry.location}</p>}
    {entry.notes && <p className="whitespace-pre-wrap break-words">{entry.notes}</p>}
    {entry.snoozedUntil && <p className="text-sm">Snoozed until {formatDay(pacificDay(new Date(entry.snoozedUntil)), { dateStyle: 'medium' })} at {formatTime(entry.snoozedUntil)} Pacific</p>}
    <div className="flex flex-wrap gap-3">
      {entry.postId && <Link className="underline" to={`/posts/${entry.postId}`}>Related content</Link>}
      {entry.eventId && <Link className="underline" to={`/calendar?entry=${entry.eventId}`}>Related event</Link>}
    </div>
    <div className="flex flex-wrap gap-2">
      {entry.status === 'open' && <>
        {entry.editable && <button className={secondaryButtonClass} onClick={onEdit} disabled={busy}>Edit</button>}
        {entry.actionable && entry.kind === 'reminder' && <>
          <button className={buttonClass} onClick={() => void act('complete')} disabled={busy}>Mark complete</button>
          <button className={secondaryButtonClass} onClick={() => void act('snooze')} disabled={busy}>Snooze 1 hour</button>
        </>}
        {entry.editable && <button className={secondaryButtonClass} onClick={() => void act('cancel')} disabled={busy}>Cancel {entry.kind}</button>}
      </>}
      {entry.editable && <button className={secondaryButtonClass} onClick={() => void act('delete')} disabled={busy}>Delete {entry.kind}</button>}
      <button className={secondaryButtonClass} onClick={onClose}>Close</button>
    </div>
  </div></Card>;
}

export function usePlanningDetail(id: string | null) {
  const { apiFetch } = useAuth();
  const [revision, setRevision] = useState(0);
  const key = `${id}:${revision}`;
  const [result, setResult] = useState<{ key: string; entry?: PlanningEntry; error?: string }>();
  useEffect(() => {
    const refresh = () => setRevision((current) => current + 1);
    window.addEventListener('planning-changed', refresh);
    return () => window.removeEventListener('planning-changed', refresh);
  }, []);
  useEffect(() => {
    if (!id) return;
    const control = new AbortController();
    void apiFetch(`/api/planning/${encodeURIComponent(id)}`, { signal: control.signal }).then(async (response) => {
      if (!response.ok) throw new Error(await readError(response));
      const entry = await response.json() as PlanningEntry;
      if (!control.signal.aborted) setResult({ key, entry });
    }).catch((failure: Error) => {
      if (!control.signal.aborted) setResult({ key, error: failure.message });
    });
    return () => control.abort();
  }, [apiFetch, id, key]);
  return id && result?.key === key ? result : undefined;
}
