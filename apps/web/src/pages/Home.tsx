import { useAdvisorSubmissions } from '../advisor/submissions';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { addCalendarDays, pacificDay, APPROVAL_EVENT_LABELS, POST_STATUS_LABELS, type ActivityEntry, type CalendarResponse, type NotificationsResponse, type PostSummary } from '@the-pocket/shared';
import { Composer, StudioIcon, usePhotoAdviceAvailable } from '../advisor/Composer';
import { useAuth } from '../auth';
import { Alert, Card, secondaryButtonClass } from '../ui';

export const CAPABILITY_LABELS: Record<string, string> = {
  'knowledge.view': 'Read approved marketing material',
  'knowledge.propose': 'Suggest new brand rules, facts and documents',
  'interview.conduct': 'Run brand interviews with management',
  'assistant.use': 'Ask the marketing assistant',
  'analytics.view': 'See marketing reports',
  'content.view': 'See posts and their approval history',
  'content.draft': 'Draft marketing content',
  'approval.request': 'Submit drafts for review',
  'data.import': 'Import sales and reservation reports',
  'post.approve': "Approve other people's marketing posts",
  'post.record': 'Record approved posts as posted',
  'brand.approve': 'Approve brand rules and facts',
  'channel.connect': 'Connect social media accounts',
  'users.invite': 'Invite staff',
  'users.manage': 'Change or remove staff access',
  'data.export': 'Export data',
  'analytics.view_sensitive': 'See sensitive reports',
  'audit.view': 'See the activity history',
};

type OverviewData = {
  reminders: NotificationsResponse;
  posts: PostSummary[];
  calendar: CalendarResponse;
  activity: ActivityEntry[];
  activityMetrics?: { created?: number; published?: number };
};

const formatDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, {
  timeZone: 'America/Los_Angeles', month: 'short', day: 'numeric',
});

export function Home() {
  const { me, apiFetch } = useAuth();
  const navigate = useNavigate();
  const { active, navigation, send } = useAdvisorSubmissions();
  const photoAdvice = usePhotoAdviceAvailable();
  const [draft] = useState(() => {
    const current = navigation.drafts.get('overview') ?? { text: '' };
    navigation.drafts.set('overview', current);
    return current;
  });
  const [question, setQuestion] = useState(draft.text);
  const [state, setState] = useState<{ data?: OverviewData; error?: boolean }>({});
  const [attempt, setAttempt] = useState(0);
  const canRead = me?.capabilities.includes('content.view') ?? false;
  const canReport = me?.capabilities.includes('analytics.view') ?? false;
  const today = pacificDay(new Date());

  useEffect(() => {
    let current = true;
    async function get<T>(path: string): Promise<T> {
      const response = await apiFetch(path);
      if (!response.ok) throw new Error('Overview request failed');
      return response.json() as Promise<T>;
    }
    const from = today;
    const to = addCalendarDays(today, 30);
    async function load() {
      try {
        const [reminders, posts, calendar, activity, metrics] = await Promise.all([
          get<NotificationsResponse>('/api/notifications'),
          canRead ? get<{ posts: PostSummary[] }>('/api/posts') : { posts: [] },
          canRead ? get<CalendarResponse>(`/api/calendar?from=${from}&to=${to}`) : { posts: [], facts: [], unscheduled: [], entries: [], automatic: [] },
          canRead ? get<{ activity: ActivityEntry[] }>('/api/activity?limit=5') : { activity: [] },
          canReport ? get<{ activity: OverviewData['activityMetrics'] }>(`/api/performance?from=${addCalendarDays(today, -29)}&through=${today}`).catch(() => undefined) : undefined,
        ]);
        if (current) setState({ data: { reminders, posts: posts.posts, calendar, activity: activity.activity, activityMetrics: metrics?.activity } });
      } catch {
        if (current) setState({ error: true });
      }
    }
    void load();
    return () => { current = false; };
  }, [apiFetch, canRead, canReport, today, attempt]);

  if (!me) return null;
  const can = (capability: string) => me.capabilities.includes(capability);
  const data = state.data;
  const unread = data?.reminders.notifications.filter((notification) => !notification.read).slice(0, 5) ?? [];
  const upcoming = data?.calendar.posts.filter((post) => post.status !== 'posted' && post.status !== 'archived' && Date.parse(post.scheduledFor) >= Date.now())
    .sort((left, right) => left.scheduledFor.localeCompare(right.scheduledFor)).slice(0, 5) ?? [];
  const todaysPlans = [
    ...(data?.calendar.occasions ?? []).filter((item) => item.day === today).map((item) => ({ key: item.id, label: item.observed ? `${item.title} (observed)` : item.title, to: '/calendar' })),
    ...(data?.calendar.entries ?? []).filter((item) => item.day <= today && (item.endDay ?? item.day) >= today)
      .map((item) => ({ key: item.id, label: item.title, to: item.kind === 'event' ? `/calendar?entry=${item.id}` : `/reminders?entry=${item.id}` })),
    ...(data?.calendar.posts ?? []).filter((item) => pacificDay(new Date(item.scheduledFor)) === today)
      .map((item) => ({ key: item.itemId, label: item.title, to: `/posts/${item.itemId}` })),
  ].slice(0, 4);
  const opportunities = data?.calendar.occasions?.filter((item) => item.day > today && !item.observed).slice(0, 4) ?? [];
  const facts = data?.calendar.facts.slice(0, 5) ?? [];
  const counts = [
    { label: 'Pending approvals', status: 'in_review', to: '/posts?filter=review' },
    { label: 'Unsubmitted drafts', status: 'draft', to: '/posts?filter=work' },
    { label: 'Approved without source blockers', status: 'approved', to: can('post.record') ? '/ready' : '/posts?filter=ready' },
  ];

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-studio-ivory pb-5" data-tour="overview">
        <div>
          <p className="mb-2 text-[0.66rem] font-bold uppercase tracking-[0.21em] text-studio-muted">At a Glance</p>
          <h1 className="text-5xl leading-[0.96] text-studio-ink sm:text-7xl">Hi, {me.name?.trim().split(/\s+/)[0] || 'there'}!</h1>
        </div>
        {can('content.draft') && <Link data-tour="quick-capture" to="/visual?capture=1" className={`${secondaryButtonClass} inline-flex items-center gap-2`}><StudioIcon name="photo" />Quick Capture</Link>}
      </header>
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.8fr)_minmax(17rem,1fr)]">
        {can('assistant.use') && <Composer home value={question} draft={draft} onChange={(value) => { draft.text = value; setQuestion(value); }} pending={Boolean(active)}
          attachmentTools={photoAdvice && can('content.draft')}
          onSend={(input) => {
            if (!send({ ...input, structuredReview: true })) return false;
            navigate('/assistant', { state: { startedFromOverview: true } });
            return true;
          }} />}
        <Card title="Today" tour="today" featured className="overview-today">
          <time dateTime={today} className="block text-xs uppercase tracking-widest text-studio-muted">{new Date(today + 'T00:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'long', month: 'long', day: 'numeric' })}</time>
          {todaysPlans.length > 0 && <ul className="mt-3 space-y-2 text-sm">{todaysPlans.map(({ key, label, to }) => <li className="border-l-2 border-studio-olive pl-2" key={key}><Link className="font-semibold hover:underline" to={to}>{label}</Link></li>)}</ul>}
          {data && !todaysPlans.length && <p className="mt-3 text-sm text-studio-muted">{canRead ? 'Nothing scheduled for today.' : 'Open your reminders for today’s updates.'}</p>}
          {data && <Link className="mt-3 inline-block text-sm underline underline-offset-4" to="/reminders">{data.reminders.unread} unread {data.reminders.unread === 1 ? 'reminder' : 'reminders'}</Link>}
        </Card>
      </div>
      {state.error && <Alert kind="error">Could not load At a Glance. <button className="underline" onClick={() => { setState({}); setAttempt((value) => value + 1); }}>Try again</button></Alert>}
      {!state.error && !data && <p role="status" className="text-sm text-stone-600">Loading marketing activity…</p>}
      {data && (
        <>
          {canRead && (
            <section aria-label="Recent content" className="grid gap-3 sm:grid-cols-3">
              {counts.map(({ label, status, to }) => (
                <Link key={status} to={to} className="overview-count min-w-0 border border-studio-linen bg-studio-pearl px-4 py-3 hover:border-studio-taupe">
                  <span className="block font-mono text-2xl text-studio-midnight">{data.posts.filter((post) => post.status === status && (status !== 'approved' || !post.blockers.length)).length}</span>
                  <span className="text-sm">{label}</span>
                </Link>
              ))}
            </section>
          )}
          {data.posts.length >= 200 && <p className="text-xs text-stone-600">Counts cover the 200 most recent records returned by Content.</p>}
          <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.16fr)_minmax(0,1fr)]">
            {canRead && <Card title="Upcoming marketing opportunities" tour="opportunities" featured className="overview-opportunities">
              {opportunities.length ? <ul className="divide-y divide-studio-linen text-sm">{opportunities.map((item) =>
                <li key={`${item.id}:${item.day}`} className="flex items-baseline justify-between gap-3 py-2">
                  <Link className="font-semibold hover:underline" to={`/calendar?day=${item.day}`}>{item.title}</Link><time dateTime={item.day} className="shrink-0 text-xs text-studio-muted">{formatDate(item.day + 'T20:00:00Z')}</time>
                </li>)}</ul> : <p className="text-sm text-studio-muted">No upcoming occasions in the current calendar.</p>}
              <Link className="mt-3 inline-block text-sm underline underline-offset-4" to="/calendar">View the calendar</Link>
            </Card>}
            {canReport && <Card title="Performance at a glance" tour="overview-performance" className="overview-performance">
              <p className="mb-3 text-xs text-studio-muted">Last 30 days · recorded workflow activity</p>
              <dl className="grid grid-cols-2 gap-3">
                {([['Created', data.activityMetrics?.created], ['Published', data.activityMetrics?.published]] as const).map(([label, value]) =>
                  <div key={label}><dt className="text-xs text-studio-muted">{label}</dt><dd className="font-mono text-xl">{typeof value === 'number' ? value : 'Unknown'}</dd></div>)}
              </dl>
              <Link className="mt-3 inline-block text-sm underline underline-offset-4" to="/performance">View Performance Insights</Link>
            </Card>}
            <Card title="Needs attention" className="overview-attention">
              {unread.length ? <ul className="divide-y divide-stone-200">{unread.map((notification) => (
                <li key={notification.id} className="py-2">
                  <Link to={notification.link} className="text-sm font-semibold underline-offset-4 hover:underline">{notification.title}</Link>
                  <p className="text-sm text-stone-600">{notification.body}</p>
                </li>
              ))}</ul> : <p className="text-sm text-stone-600">You have no unread reminders.</p>}
              <Link className="mt-3 inline-block text-sm underline underline-offset-4" to="/reminders">View reminders{data.reminders.unread ? ` (${data.reminders.unread} unread)` : ''}</Link>
            </Card>
            {canRead && <Card title="Upcoming marketing" className="overview-upcoming">
              {upcoming.length ? <ul className="divide-y divide-stone-200">{upcoming.map((post) => (
                <li key={post.itemId} className="flex justify-between gap-3 py-2 text-sm">
                  <div><Link className="font-semibold hover:underline" to={`/posts/${post.itemId}`}>{post.title}</Link>
                    <p className="text-stone-600">{POST_STATUS_LABELS[post.status]}</p></div>
                  <span className="shrink-0 text-stone-600">{formatDate(post.scheduledFor)}</span>
                </li>
              ))}</ul> : <p className="text-sm text-stone-600">No upcoming content is scheduled.</p>}
              <Link className="mt-3 inline-block text-sm underline underline-offset-4" to="/calendar">Open Marketing Calendar</Link>
            </Card>}
            {canRead && <Card title="Expiring facts" className="overview-attention">
              {facts.length ? <ul className="divide-y divide-stone-200">{facts.map((fact) => (
                <li key={fact.itemId} className="flex justify-between gap-3 py-2 text-sm">
                  <Link to="/knowledge?kind=fact" className="font-semibold hover:underline">{fact.title}</Link>
                  <span className="shrink-0 text-stone-600">{formatDate(fact.expiresAt)}</span>
                </li>
              ))}</ul> : <p className="text-sm text-stone-600">No fact expirations in the upcoming calendar window.</p>}
            </Card>}
            {canRead && <Card title="Recent activity" tour="activity" className="overview-upcoming">
              {data.activity.length ? <ul className="divide-y divide-stone-200">{data.activity.map((entry) => (
                <li key={entry.id} className="py-2 text-sm">
                  <Link className="font-semibold hover:underline" to={`/posts/${entry.itemId}`}>{entry.postTitle}</Link>
                  <p className="text-stone-600">{APPROVAL_EVENT_LABELS[entry.event] ?? entry.event} · {formatDate(entry.at)}</p>
                </li>
              ))}</ul> : <p className="text-sm text-stone-600">No recent content activity.</p>}
            </Card>}
          </div>
        </>
      )}
    </div>
  );
}
