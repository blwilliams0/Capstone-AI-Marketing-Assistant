import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { addCalendarDays, hospitalityOccasions, marketingOccasions, pacificDay, pacificInstant, POST_STATUS_LABELS,
  type CalendarResponse, type HospitalityOccasion, type MarketingOccasion, type PlanningInput } from '@the-pocket/shared';
import { readError, useAuth } from '../auth';
import { formatDay, formatTime, PlanningDetail, PlanningForm, planningStatus, todayPacific, usePlanningDetail } from '../Planning';
import { Alert, buttonClass, Card, secondaryButtonClass } from '../ui';

const categories = { posts: 'Post', events: 'Event', reminders: 'Reminder', facts: 'Fact expires', federal: 'Federal holiday',
  celebration: 'Celebration', hospitality: 'Marketing occasion' } as const;
const accents = { posts: 'border-studio-slate', events: 'border-studio-taupe', reminders: 'border-studio-muted', facts: 'border-stone-500',
  federal: 'border-studio-slate', celebration: 'border-studio-taupe', hospitality: 'border-studio-muted' };
type Category = keyof typeof categories;
type CalendarItem = { id: string; type: Category; status: string; label?: string; title: string; time?: string; end?: string; notes?: string; location?: string; link?: string };
const asDay = (date: Date) => date.toISOString().slice(0, 10);
const monthAt = (day: string, offset = 0) => new Date(Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1 + offset, 1));
const weekdayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function useRange(from: string, to: string, revision: number) {
  const { apiFetch } = useAuth();
  const key = `${from}/${to}`;
  const [result, setResult] = useState<{ key: string; data?: CalendarResponse; error?: string }>();
  useEffect(() => {
    const control = new AbortController();
    void apiFetch(`/api/calendar?from=${from}&to=${to}`, { signal: control.signal }).then(async (response) => {
      if (!response.ok) throw new Error(await readError(response));
      const data = await response.json() as CalendarResponse;
      if (!control.signal.aborted) setResult({ key, data });
    }).catch((failure: Error) => {
      if (!control.signal.aborted) setResult({ key, error: failure.message });
    });
    return () => control.abort();
  }, [apiFetch, key, from, to, revision]);
  return result?.key === key ? result : undefined;
}

function calendarItems(day: string, data?: CalendarResponse): CalendarItem[] {
  if (!data) return [];
  const matches = (instant: string) => pacificDay(new Date(instant)) === day;
  return [
    ...data.posts.filter((item) => matches(item.scheduledFor)).map((item) => ({
      id: item.itemId, title: item.title, type: 'posts' as const, status: POST_STATUS_LABELS[item.status],
      link: `/posts/${item.itemId}`, time: item.scheduledFor,
    })),
    ...data.facts.filter((item) => matches(item.expiresAt)).map((item) => ({
      id: item.itemId, title: item.title, type: 'facts' as const, status: 'Expires', link: '/knowledge', time: item.expiresAt,
    })),
    ...data.automatic.filter((item) => matches(item.createdAt)).map((item) => ({
      id: item.id, title: item.title, type: 'reminders' as const, label: 'Automatic reminder', status: item.read ? 'Read' : 'Unread',
      link: item.link, time: item.createdAt,
    })),
    ...data.entries.filter((item) => item.day <= day && (item.endDay ?? item.day) >= day).map((item) => ({
      id: item.id, title: item.title, type: item.kind === 'event' ? 'events' as const : 'reminders' as const,
      status: item.kind === 'event' ? `Scheduled · ${item.category}` : planningStatus(item),
      label: item.day < day && item.time ? 'Continuing event' : undefined,
      link: item.kind === 'event' ? `/calendar?entry=${item.id}&day=${day}` : `/reminders?entry=${item.id}`,
      end: (item.endDay ?? item.day) === day && item.endTime ? pacificInstant(day, item.endTime)?.toISOString() : undefined, notes: item.notes, location: item.location,
      time: item.day === day && item.time ? item.dueAt : undefined,
    })),
    ...(data.occasions ?? []).filter((item) => item.day === day).map((item) => ({
      id: item.id, title: item.observed ? `${item.title} (observed)` : item.title, type: item.category,
      status: item.observed ? 'Federal observance' : '', time: undefined,
    })),
  ].sort((first, second) => (first.time ?? '').localeCompare(second.time ?? '') || first.title.localeCompare(second.title));
}

function ItemList({ items, compact = false }: { items: CalendarItem[]; compact?: boolean }) {
  if (!items.length) return compact ? null : <p className="text-sm text-studio-muted">Nothing planned for this date.</p>;
  return <ul className="space-y-1">{items.map((item) => {
    const className = `block min-w-0 border-l-2 px-1.5 py-1 text-xs ${accents[item.type]}`;
    const content = <>
      <span className="block text-studio-muted">{item.time ? `${formatTime(item.time)}${item.end ? '–' + formatTime(item.end) : ''}` : item.label === 'Continuing event' ? item.end ? 'Until ' + formatTime(item.end) : 'Continues' : 'All day'} · {item.label ?? categories[item.type]}</span>
      <span className={`block font-semibold ${compact ? 'truncate' : 'break-words'}`}>{item.title}</span>
      {!compact && item.status && <span className="block text-studio-muted">{item.status}</span>}
      {!compact && item.location && <span className="block break-words text-studio-muted">{item.location}</span>}
      {!compact && item.notes && <span className="block whitespace-pre-wrap break-words text-studio-muted">{item.notes}</span>}
    </>;
    return <li key={`${item.type}:${item.id}`}>{item.link
      ? <Link to={item.link} className={`${className} hover:underline`}>{content}</Link>
      : <div className={className}>{content}</div>}</li>;
  })}</ul>;
}

function occasionPrompt(occasion: MarketingOccasion) {
  return `Help me prepare a marketing plan for ${occasion.title}${occasion.observed ? ' (federally observed)' : ''} on ${occasion.day} Pacific time. Suggest suitable ideas for The Pocket using approved guidance. Treat this date as a planning reference. Ask me to confirm any relevant hours, menu, offers or events before making specific claims.`;
}

export function Calendar() {
  const { me, apiFetch } = useAuth();
  const [params, setParams] = useSearchParams();
  const [today, setToday] = useState(todayPacific);
  const linkedDay = params.get('day');
  const [selected, setSelected] = useState(todayPacific);
  const [month, setMonth] = useState(() => asDay(monthAt(todayPacific())));
  useEffect(() => {
    if (!linkedDay || !/^\d{4}-\d{2}-\d{2}$/.test(linkedDay)) return;
    const date = new Date(linkedDay + 'T00:00:00Z');
    if (Number.isFinite(date.getTime()) && asDay(date) === linkedDay) {
      followsToday.current = false;
      setSelected(linkedDay);
      setMonth(asDay(monthAt(linkedDay)));
    }
  }, [linkedDay]);
  const [revision, setRevision] = useState(0);
  const [hidden, setHidden] = useState<Category[]>([]);
  const [form, setForm] = useState<PlanningInput['kind']>();
  const [editing, setEditing] = useState(false);
  const [occasionDraft, setOccasionDraft] = useState<HospitalityOccasion[]>();
  const [savingOccasions, setSavingOccasions] = useState(false);
  const [occasionError, setOccasionError] = useState('');
  const detail = usePlanningDetail(params.get('entry'));
  const canCreateEvent = me?.capabilities.includes('content.draft');
  const canPlanWithAi = me?.capabilities.includes('assistant.use');
  const canManageOccasions = me?.capabilities.includes('brand.approve');
  const start = monthAt(month);
  start.setUTCDate(1 - start.getUTCDay());
  const end = monthAt(month, 1);
  end.setUTCDate(0);
  end.setUTCDate(end.getUTCDate() + 6 - end.getUTCDay());
  const days = [];
  for (const date = new Date(start); date <= end; date.setUTCDate(date.getUTCDate() + 1)) days.push(asDay(date));
  const current = useRange(asDay(start), asDay(end), revision);
  const followsToday = useRef(true);
  const daily = useRange(selected, selected, revision);
  const showDay = (day: string) => calendarItems(day, current?.data).filter((item) => !hidden.includes(item.type));
  const enabled = current?.data ?? daily?.data;
  const enabledOccasions = enabled?.hospitalityOccasions ?? [];
  const opportunities = marketingOccasions(addCalendarDays(today, 1), addCalendarDays(today, 30), enabledOccasions)
    .filter(({ category }) => !hidden.includes(category));

  async function saveOccasions() {
    if (!occasionDraft || savingOccasions) return;
    setSavingOccasions(true);
    setOccasionError('');
    try {
      const response = await apiFetch('/api/calendar', { method: 'POST', body: { hospitalityOccasions: occasionDraft } });
      if (!response.ok) throw new Error(await readError(response));
      setOccasionDraft(undefined);
      setRevision((current) => current + 1);
    } catch (failure) {
      setOccasionError(failure instanceof Error ? failure.message : 'Could not save marketing occasions.');
    } finally { setSavingOccasions(false); }
  }

  useEffect(() => {
    const refresh = () => {
      const date = todayPacific();
      setToday(date);
      if (followsToday.current) setSelected(date);
      setRevision((value) => value + 1);
    };
    const timer = window.setInterval(refresh, 60_000);
    window.addEventListener('planning-changed', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('planning-changed', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, []);

  function chooseDay(day: string) {
    followsToday.current = day === today;
    setSelected(day);
    if (day.slice(0, 7) !== month.slice(0, 7)) setMonth(asDay(monthAt(day)));
  }
  function openForm(kind: PlanningInput['kind']) {
    setParams({});
    setEditing(false);
    setForm(kind);
  }
  function close() { setParams({}); setForm(undefined); setEditing(false); }

  return <div className="space-y-5">
    <header data-tour="calendar" className="flex flex-wrap items-end justify-between gap-3">
      <div><h1 className="text-4xl font-semibold">Calendar</h1><p className="text-sm text-studio-muted">Marketing plans in Pacific time.</p></div>
      {canCreateEvent && <button className={buttonClass} onClick={() => openForm('event')}>+ Add event</button>}
    </header>
    {params.has('entry') && !detail && <p role="status">Loading entry…</p>}
    {detail?.error && <Alert kind="error">{detail.error}</Alert>}
    {detail?.entry && !editing && <PlanningDetail key={detail.entry.id} entry={detail.entry} onClose={close} onEdit={() => setEditing(true)} />}
    {((form && !params.has('entry')) || (editing && detail?.entry)) && <PlanningForm key={editing ? detail?.entry?.id : `${form}:${selected}`}
      kind={editing ? detail!.entry!.kind : form!} day={selected} entry={editing ? detail?.entry : undefined} onClose={close} onSaved={editing ? () => setEditing(false) : close} />}
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_14rem]">
      <section aria-label="Monthly calendar" className="min-w-0 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button className={secondaryButtonClass} aria-label="Previous month" onClick={() => setMonth(asDay(monthAt(month, -1)))}>←</button>
          <h2 className="font-serif text-xl">{formatDay(month, { month: 'long', year: 'numeric' })}</h2>
          <button className={secondaryButtonClass} aria-label="Next month" onClick={() => setMonth(asDay(monthAt(month, 1)))}>→</button>
          <button className={secondaryButtonClass} onClick={() => chooseDay(today)}>Today</button>
        </div>
        <fieldset className="flex flex-wrap gap-3 text-sm">
          <legend className="sr-only">Calendar categories</legend>
          {(Object.keys(categories) as Category[]).map((type) => <label key={type} className="flex items-center gap-1">
            <input type="checkbox" checked={!hidden.includes(type)} onChange={() =>
              setHidden((current) => current.includes(type) ? current.filter((item) => item !== type) : [...current, type])} />
            {{ posts: 'Posts', events: 'Events', reminders: 'Reminders', facts: 'Fact expirations',
              federal: 'Federal holidays', celebration: 'Celebrations', hospitality: 'Marketing occasions' }[type]}
          </label>)}
        </fieldset>
        {current?.error && <Alert kind="error">{current.error}</Alert>}
        <div className="grid grid-cols-7 gap-px overflow-hidden rounded-md border border-studio-linen bg-studio-linen">
          {weekdayNames.map((name) => <span key={name} className="bg-studio-cream px-1 py-2 text-center text-xs font-semibold">{name}</span>)}
          {days.map((day) => {
            const items = showDay(day);
            return <div key={day} className={`min-w-0 sm:min-h-24 ${day.slice(0, 7) === month.slice(0, 7) ? 'bg-studio-pearl' : 'bg-studio-cream'}`}>
              <button className={`w-full px-1 py-2 text-xs sm:text-left ${day === selected ? 'bg-studio-slate font-bold text-white' : day === today ? 'font-bold underline' : ''}`}
                aria-label={formatDay(day, { dateStyle: 'full' })} aria-pressed={day === selected} aria-current={day === today ? 'date' : undefined} onClick={() => chooseDay(day)}>
                {Number(day.slice(-2))}{items.length > 0 && <span className="ml-1 sm:hidden" aria-label={`${items.length} entries`}>·</span>}
              </button>
              <div className="hidden sm:block"><ItemList items={items.slice(0, 3)} compact />
                {items.length > 3 && <button onClick={() => chooseDay(day)} className="px-1 text-xs underline">+{items.length - 3} more</button>}
              </div>
            </div>;
          })}
        </div>
      </section>
      <aside aria-label="Daily agenda and marketing opportunities" className="min-w-0 space-y-4">
        <Card title={selected === today ? 'Today' : formatDay(selected, { dateStyle: 'full' })}>
          {selected === today && <p className="mb-3 text-sm font-semibold">{formatDay(today, { dateStyle: 'full' })}</p>}
          {daily?.error ? <Alert kind="error">{daily.error}</Alert>
            : daily?.data ? <div className="studio-local-arrival" key={selected}>
              <ItemList items={calendarItems(selected, daily.data).filter(({ type }) => !hidden.includes(type))} />
            </div>
              : <p role="status">Loading plans…</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            {selected !== today && <button className={secondaryButtonClass} onClick={() => chooseDay(today)}>Back to Today</button>}
            {canCreateEvent && <button className={secondaryButtonClass} onClick={() => openForm('event')}>+ Add event</button>}
            <button className={secondaryButtonClass} onClick={() => openForm('reminder')}>+ Add reminder</button>
            {canCreateEvent && <Link className={secondaryButtonClass} to={`/posts?day=${selected}`}>Draft a post</Link>}
          </div>
        </Card>
        <Card title="Upcoming marketing opportunities">
          <p className="mb-2 text-xs text-studio-muted">Next 30 days · Pacific time</p>
          {opportunities.length ? <ul className="max-h-64 space-y-3 overflow-y-auto text-sm">{opportunities.map((occasion) => <li key={`${occasion.id}:${occasion.day}`}>
            <span className="block text-xs text-studio-muted">{formatDay(occasion.day, { month: 'short', day: 'numeric' })} · {occasion.observed ? 'Federal observance' : categories[occasion.category]}</span>
            {canPlanWithAi ? <Link className="font-medium underline" to="/assistant" state={{ draftQuestion: occasionPrompt(occasion) }}>{occasion.title}</Link>
              : <span className="font-medium">{occasion.title}</span>}
          </li>)}</ul> : <p className="text-sm text-studio-muted">No occasions in the selected categories.</p>}
          {canManageOccasions && enabled && <details className="mt-3 border-t border-studio-linen pt-2 text-sm">
            <summary className="cursor-pointer font-semibold">Manage marketing occasions</summary>
            <fieldset className="my-2 space-y-1" disabled={savingOccasions}>
              <legend className="sr-only">Optional hospitality occasions</legend>
              {hospitalityOccasions.map(({ id, title }) => <label key={id} className="flex gap-2">
                <input type="checkbox" checked={(occasionDraft ?? enabledOccasions).includes(id)} onChange={(event) => {
                  const selected = occasionDraft ?? enabledOccasions;
                  setOccasionDraft(event.target.checked ? [...selected, id] : selected.filter((value) => value !== id));
                }} /> {title}
              </label>)}
            </fieldset>
            {occasionError && <Alert kind="error">{occasionError}</Alert>}
            <button className={secondaryButtonClass} disabled={!occasionDraft || savingOccasions} onClick={() => void saveOccasions()}>Save occasions</button>
          </details>}
        </Card>
      </aside>
    </div>
    {!!current?.data?.unscheduled.length && <Card title="Posts without a date">
      <ul className="space-y-1 text-sm">{current.data.unscheduled.map((item) => <li key={item.itemId}>
        <Link to={`/posts/${item.itemId}`} className="underline">{item.title}</Link> · {POST_STATUS_LABELS[item.status]}
      </li>)}</ul>
    </Card>}
  </div>;
}
