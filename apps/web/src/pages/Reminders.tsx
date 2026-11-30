import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import type { NotificationsResponse, PlanningEntry } from '@the-pocket/shared';
import { readError, useAuth } from '../auth';
import { Alert, buttonClass, Card, secondaryButtonClass } from '../ui';

import { formatDay, formatTime, PlanningDetail, PlanningForm, planningStatus, todayPacific, usePlanningDetail } from '../Planning';
import { NotificationSettings } from '../NotificationSettings';

export function Reminders() {
  const { apiFetch } = useAuth();
  const [params, setParams] = useSearchParams();
  const [form, setForm] = useState(false);
  const [editing, setEditing] = useState(false);
  const [entries, setEntries] = useState<PlanningEntry[]>();
  const detail = usePlanningDetail(params.get('entry'));
  const [data, setData] = useState<NotificationsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await apiFetch('/api/notifications');
    if (res.ok) {
      setData((await res.json()) as NotificationsResponse);
      window.dispatchEvent(new Event('reminders-changed'));
    }
    else setError(await readError(res));
  }, [apiFetch]);

  useEffect(() => {
    const control = new AbortController();
    function refresh() {
      void load().catch(() => { if (!control.signal.aborted) setError('Could not load notifications.'); });
      void apiFetch('/api/planning?kind=reminder', { signal: control.signal }).then(async (response) => {
        if (!response.ok) throw new Error(await readError(response));
        const result = await response.json() as { entries: PlanningEntry[] };
        if (!control.signal.aborted) setEntries(result.entries);
      }).catch((failure: Error) => { if (!control.signal.aborted) setError(failure.message); });
    }
    refresh();
    window.addEventListener('planning-changed', refresh);
    return () => { control.abort(); window.removeEventListener('planning-changed', refresh); };
  }, [apiFetch, load]);

  function close() { setParams({}); setForm(false); setEditing(false); }

  const markRead = async (id: string) => {
    await apiFetch(`/api/notifications/${id}/read`, { method: 'POST', body: {} });
    await load();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 data-tour="reminders" className="text-2xl font-semibold">Reminders</h1>
          <p className="text-sm text-stone-600">Posts due or overdue, approvals waiting, and facts about to expire. Checked automatically every few minutes.</p>
        </div>
        {data && data.unread > 0 && (
          <button
            className={secondaryButtonClass}
            onClick={async () => {
              await apiFetch('/api/notifications/read-all', { method: 'POST', body: {} });
              await load();
            }}
          >
            Mark all as read
          </button>
        )}
      </div>
      {error && <Alert kind="error">{error}</Alert>}
      <button className={buttonClass} onClick={() => { setParams({}); setEditing(false); setForm(true); }}>+ Add reminder</button>
      {params.has('entry') && !detail && <p role="status">Loading entry…</p>}
      {detail?.error && <Alert kind="error">{detail.error}</Alert>}
      {detail?.entry?.kind === 'reminder' && !editing && <PlanningDetail key={detail.entry.id} entry={detail.entry} onClose={close} onEdit={() => setEditing(true)} />}
      {(form || (editing && detail?.entry?.kind === 'reminder')) && <PlanningForm key={editing ? detail?.entry?.id : 'new'}
        kind="reminder" day={todayPacific()} entry={editing ? detail?.entry : undefined} onClose={close} onSaved={editing ? () => setEditing(false) : close} />}
      <Card title="Manual reminders">
        {!entries && <p role="status">Loading reminders…</p>}
        {entries?.length === 0 && <p className="text-sm text-studio-muted">Add a reminder for a deadline or a task.</p>}
        {entries && ['Overdue', 'Upcoming', 'Snoozed', 'complete', 'cancelled'].map((status) => {
          const group = entries.filter((entry) => planningStatus(entry) === status);
          if (!group.length) return null;
          return <section className="mb-4 space-y-1 last:mb-0" key={status}>
            <h3 className="text-sm font-semibold capitalize">{status === 'complete' ? 'Completed' : status}</h3>
            <ul className="space-y-2">{group.map((entry) => <li key={entry.id}>
              <Link to={`?entry=${entry.id}`} onClick={() => { setForm(false); setEditing(false); }} className="font-semibold underline">{entry.title}</Link>
              <p className="text-sm text-studio-muted">{formatDay(entry.day, { dateStyle: 'medium' })} · {entry.time ? `${formatTime(entry.dueAt)} Pacific` : 'All day'}</p>
            </li>)}</ul>
          </section>;
        })}
      </Card>
      <NotificationSettings />
      <Card title="In-app notifications">
        {data === null && !error && <p className="text-sm text-stone-500">Loading…</p>}
        {data?.notifications.length === 0 && <p className="text-sm text-stone-500">Nothing needs your attention.</p>}
        <ul className="divide-y divide-stone-200">
          {data?.notifications.map((n) => (
            <li key={n.id} className={`flex items-start justify-between gap-3 py-3 ${n.read ? 'opacity-60' : ''}`}>
              <div>
                <Link to={n.link} className="font-medium underline" onClick={() => void markRead(n.id)}>
                  {n.title}
                </Link>
                <p className="text-sm text-stone-600">{n.body}</p>
                <p className="text-xs text-stone-500">{new Date(n.createdAt).toLocaleString()}</p>
              </div>
              {!n.read && (
                <button className="shrink-0 text-xs text-stone-600 underline" onClick={() => void markRead(n.id)}>
                  Mark read
                </button>
              )}
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
