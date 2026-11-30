import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation } from 'react-router';
import { AUDIENCES, CHANNELS, KPI_COVERAGE, KPI_OWNERS, KPI_SOURCES, METRICS, reportingWindow, type KpiRecord, type ReportingWindow } from '@the-pocket/shared';
import { readError, useAuth } from '../auth';
import { Alert, buttonClass, inputClass, secondaryButtonClass } from '../ui';
import { AiCosts } from './AiCosts';

type Activity = {
  practice: boolean; definitions: Record<string, string>;
  distribution: { channel: string; audience: string; count: number }[];
} & Record<string, unknown>;
type Report = { activity: Activity; outcomes: (KpiRecord & { editable: boolean })[]; outcomesTruncated: boolean };
const labels: Record<string, string> = {
  created: 'Content created', submitted: 'Items submitted', approved: 'Items approved', published: 'Publications recorded',
  requests: 'Approval requests', pending: 'Pending at period end', rejected: 'Items rejected', changesRequested: 'Changes requested',
  revisions: 'Content revisions', decidedRequests: 'Requests decided', averageDecisionHours: 'Average decision time (hours)',
};
const readable = (text: string) => text.replaceAll('_', ' ').replace(/^./, (letter) => letter.toUpperCase());
const iso = (date: Date) => date.toISOString().slice(0, 10);
function windowFor(preset: string): ReportingWindow {
  const today = new Date(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()) + 'T00:00:00Z');
  const year = today.getUTCFullYear();
  const month = today.getUTCMonth();
  if (preset === 'previous') return { from: iso(new Date(Date.UTC(year, month - 1, 1))), through: iso(new Date(Date.UTC(year, month, 0))) };
  if (preset === 'recent') return { from: iso(new Date(today.getTime() - 29 * 86_400_000)), through: iso(today) };
  return { from: iso(new Date(Date.UTC(year, month, 1))), through: iso(today) };
}

export function Performance() {
  const { apiFetch, me } = useAuth();
  const { hash } = useLocation();
  useEffect(() => {
    if (hash === '#ai-costs') document.getElementById('ai-costs')?.scrollIntoView({ block: 'start' });
  }, [hash]);
  const canEnter = me?.capabilities.includes('data.import') ?? false;
  const management = me?.capabilities.includes('analytics.view_sensitive') ?? false;
  const canExport = me?.capabilities.includes('data.export') ?? false;
  const [window, setWindow] = useState(() => windowFor('current'));
  const [preset, setPreset] = useState('current');
  const [data, setData] = useState<Report>();
  const [refresh, setRefresh] = useState(0);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [entry, setEntry] = useState<'new' | KpiRecord>();
  const [history, setHistory] = useState<{ id: string; versions: KpiRecord[] }>();
  const [busy, setBusy] = useState(false);
  const query = new URLSearchParams(window).toString();

  useEffect(() => {
    const abort = new AbortController();
    setData(undefined);
    setError('');
    if (!reportingWindow.safeParse(window).success) {
      setError('Choose an inclusive date range of up to 366 days.');
      return;
    }
    void apiFetch('/api/performance?' + query, { signal: abort.signal }).then(async (response) => {
      if (!response.ok) throw new Error(await readError(response));
      const fresh = await response.json() as Report;
      if (!abort.signal.aborted) setData(fresh);
    }).catch((failure: Error) => { if (!abort.signal.aborted) setError(failure.message); });
    return () => abort.abort();
  }, [apiFetch, query, refresh, window]);

  const update = useCallback(async (path: string, body: object, notice: string) => {
    setBusy(true);
    setError('');
    try {
      const result = await apiFetch('/api/performance/measurements' + path, { method: 'POST', body });
      if (!result.ok) throw new Error(await readError(result));
      setMessage(notice);
      setRefresh((value) => value + 1);
      setEntry(undefined);
      setHistory(undefined);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'The measurement could not be saved.');
    } finally { setBusy(false); }
  }, [apiFetch]);

  const openHistory = async (row: KpiRecord) => {
    setError('');
    try {
      const response = await apiFetch('/api/performance/measurements/' + row.id);
      if (!response.ok) throw new Error(await readError(response));
      setHistory({ id: row.id, versions: (await response.json()).versions });
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'History could not load.'); }
  };

  const download = async (format: string, filename: string) => {
    try {
      const response = await apiFetch('/api/performance/export/' + format + '?' + query);
      if (!response.ok) throw new Error(await readError(response));
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Export unavailable.'); }
  };

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const raw = form.get('value');
    const unknown = form.has('unknown');
    if (!unknown && (raw === '' || raw === null)) {
      setError('Enter a measured value or select Value unavailable.');
      return;
    }
    const evidence = { value: unknown ? null : Number(raw), collectedOn: form.get('collectedOn'),
      source: form.get('source'), evidenceOwner: form.get('evidenceOwner'), coverage: form.get('coverage'), notes: form.get('notes') };
    if (entry && entry !== 'new') {
      void update('/' + entry.id + '/correct', { ...evidence, revision: entry.revision }, 'Correction submitted for review.');
    } else {
      const { metric, kind, from, through, channel, audience } = Object.fromEntries(form);
      void update('', { ...evidence, metric, kind, from, through, channel, audience }, 'Measurement submitted for review.');
    }
  }

  const facts = data?.activity;
  const values = (keys: string[]) => <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
    {keys.map((key) => <div className="rounded-md border border-studio-linen p-3" key={key}>
      <dt className="text-sm font-semibold" title={facts?.definitions[key]}>{labels[key]}</dt>
      <dd className="text-2xl tabular-nums">{typeof facts?.[key] === 'number' ? (facts[key] as number).toLocaleString(undefined, { maximumFractionDigits: 2 }) : 'Unavailable'}</dd>
    </div>)}
  </dl>;
  const chart = (field: 'channel' | 'audience') => {
    const counts = new Map<string, number>();
    facts?.distribution.forEach((row) => counts.set(row[field], (counts.get(row[field]) ?? 0) + row.count));
    const total = facts?.published as number;
    return <div><h3 className="font-semibold">By {field}</h3>
      {counts.size ? <ul className="mt-2 space-y-2">{[...counts].map(([name, count]) =>
        <li key={name}><div className="flex justify-between text-sm"><span>{readable(name)}</span><span>{count}</span></div>
          <progress className="h-2 w-full accent-studio-taupe" aria-label={readable(name)} value={count} max={total} /></li>)}</ul>
        : <p className="text-sm text-studio-muted">No recorded publications in this period.</p>}
    </div>;
  };

  return <div className="space-y-6">
    <header><h1 data-tour="performance" className="text-4xl font-semibold">Performance Insights</h1>
      <p className="text-sm text-studio-muted">Marketing activity, approval workflow, and verified business measurements.</p></header>
    <div className="flex flex-wrap items-end gap-3">
      <label>Reporting period<select className={inputClass} value={preset} onChange={(e) => {
        const next = e.target.value; setPreset(next); if (next !== 'custom') setWindow(windowFor(next));
      }}><option value="current">Current month</option><option value="previous">Previous month</option>
        <option value="recent">Recent 30 days</option><option value="custom">Custom range</option></select></label>
      <label>From<input className={inputClass} type="date" value={window.from} onChange={(e) => { setPreset('custom'); setWindow({ ...window, from: e.target.value }); }} /></label>
      <label>Through<input className={inputClass} type="date" value={window.through} onChange={(e) => { setPreset('custom'); setWindow({ ...window, through: e.target.value }); }} /></label>
      <span className="pb-2 text-sm text-studio-muted">Pacific time</span>
    </div>
    {error && <Alert kind="error">{error}</Alert>}
    {message && <Alert kind="success">{message}</Alert>}
    {facts?.practice && <Alert kind="info">Fictional practice workspace</Alert>}
    {!data && !error && <p role="status">Loading performance…</p>}

    {data && <>
      <section className="space-y-3"><h2 className="text-2xl font-semibold">Marketing activity</h2>
        {values(['created', 'submitted', 'approved', 'published'])}</section>
      <section className="space-y-3"><h2 className="text-2xl font-semibold">Approval and workflow</h2>
        {values(['requests', 'pending', 'rejected', 'changesRequested', 'revisions', 'decidedRequests', 'averageDecisionHours'])}
        <details className="text-sm"><summary>How metrics are counted</summary><ul className="list-disc pl-5">{Object.entries(facts!.definitions).map(([key, definition]) =>
          <li key={key}><strong>{labels[key]}</strong> · {definition}</li>)}</ul></details></section>
      <section className="space-y-3"><h2 className="text-2xl font-semibold">Publication distribution</h2>
        <div className="grid gap-5 sm:grid-cols-2">{chart('channel')}{chart('audience')}</div></section>
      <section className="space-y-3"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-2xl font-semibold">Business outcomes</h2>
        {canEnter && <button className={secondaryButtonClass} onClick={() => setEntry(entry === 'new' ? undefined : 'new')}>Enter measurement</button>}</div>
        <p className="text-sm text-studio-muted">Source periods may overlap this window. Unlisted metrics are unavailable. Partial coverage is shown as reported.</p>
        {entry && <form key={entry === 'new' ? 'new' : entry.id} className="grid gap-3 rounded-md border border-studio-linen p-4 sm:grid-cols-2" onSubmit={submit}>
          {entry === 'new' ? <>
            <label>Metric<select name="metric" className={inputClass}>{Object.entries(METRICS).filter(([, unit]) => management || unit[1] === 'count')
              .map(([key, [name, unit]]) => <option value={key} key={key}>{name} ({unit})</option>)}</select></label>
            <label>Measurement kind<select name="kind" className={inputClass}><option value="actual">Actual</option><option value="target">Target</option></select></label>
            <label>Period start<input name="from" type="date" defaultValue={window.from} className={inputClass} required /></label>
            <label>Period end<input name="through" type="date" defaultValue={window.through} className={inputClass} required /></label>
            <label>Channel<select name="channel" className={inputClass}>{['all', ...CHANNELS].map((key) => <option key={key} value={key}>{readable(key)}</option>)}</select></label>
            <label>Audience<select name="audience" className={inputClass}>{['all', ...AUDIENCES].map((key) => <option key={key} value={key}>{readable(key)}</option>)}</select></label>
          </> : <p className="sm:col-span-2">Correcting {METRICS[entry.metric][0]} · Revision {entry.revision}</p>}
          <label>Measured value<input name="value" type="number" min={0} max={1_000_000_000} step="any" defaultValue={entry === 'new' ? '' : entry.value ?? ''} className={inputClass} /></label>
          <label className="flex items-center gap-2"><input name="unknown" type="checkbox" defaultChecked={entry !== 'new' && entry.value === null} /> Value unavailable</label>
          <label>Collected on<input name="collectedOn" type="date" defaultValue={entry === 'new' ? windowFor('current').through : entry.collectedOn} className={inputClass} required /></label>
          <label>Source<select name="source" className={inputClass} defaultValue={entry === 'new' ? undefined : entry.source}>{KPI_SOURCES.map((key) => <option key={key} value={key}>{readable(key)}</option>)}</select></label>
          <label>Evidence owner<select name="evidenceOwner" className={inputClass} defaultValue={entry === 'new' ? undefined : entry.evidenceOwner}>{KPI_OWNERS.map((key) => <option key={key} value={key}>{readable(key)}</option>)}</select></label>
          <label>Coverage<select name="coverage" className={inputClass} defaultValue={entry === 'new' ? 'unknown' : entry.coverage}>{KPI_COVERAGE.map((key) => <option key={key} value={key}>{readable(key)}</option>)}</select></label>
          <label className="sm:col-span-2">Coverage notes (no guest or employee details)<textarea name="notes" maxLength={300} className={inputClass} defaultValue={entry === 'new' ? '' : entry.notes} /></label>
          <div className="flex gap-2 sm:col-span-2"><button className={buttonClass} disabled={busy}>Submit for review</button>
            <button className={secondaryButtonClass} type="button" onClick={() => setEntry(undefined)}>Cancel</button></div>
        </form>}
        {data.outcomesTruncated && <p role="status">Showing the latest 500 results. Shorten the date range to see individual periods.</p>}
        {data.outcomes.length === 0 && <p className="rounded-md border border-studio-linen p-4">No eligible measurements overlap this period.</p>}
        <ul className="space-y-2">{data.outcomes.map((row) => <li key={row.id} className="rounded-md border border-studio-linen p-3">
          <strong>{METRICS[row.metric][0]} · {readable(row.kind)}</strong>
          <p>{row.value === null ? 'Unknown' : row.value.toLocaleString() + ' ' + METRICS[row.metric][1]} · {readable(row.verification)}</p>
          <p className="text-sm text-studio-muted">{row.from} to {row.through} · {readable(row.channel)} / {readable(row.audience)} · {readable(row.coverage)} coverage · {readable(row.source)} · {readable(row.evidenceOwner)} · Collected {row.collectedOn} · Revision {row.revision}</p>
          {row.notes && <p className="text-sm">{row.notes}</p>}
          {canEnter && row.editable && <div className="mt-2 flex flex-wrap gap-2">
            <button className={secondaryButtonClass} onClick={() => setEntry(row)}>Correct</button>
            <button className={secondaryButtonClass} onClick={() => void openHistory(row)}>Revision history</button>
            {management && row.verification === 'pending' && (['verified', 'rejected'] as const).map((decision) =>
              <button key={decision} className={secondaryButtonClass} disabled={busy} onClick={() => void update('/' + row.id + '/decision', { revision: row.revision, decision }, 'Review saved.')}>{decision === 'verified' ? 'Verify' : 'Reject'}</button>)}
          </div>}
          {history?.id === row.id && <ol className="mt-2 list-disc pl-5 text-sm">{history.versions.map((version) =>
            <li key={version.revision}>Revision {version.revision} · {version.value ?? 'Unknown'} · {readable(version.verification)} · {readable(version.source)} · {readable(version.coverage)} coverage · Recorded {new Date(version.recordedAt).toLocaleString()}</li>)}</ol>}
        </li>)}</ul>
      </section>
      <div className="flex flex-wrap gap-2">
        {me?.capabilities.includes('assistant.use') && <Link className={buttonClass} to={'/assistant?mode=strategy&' + query}>Discuss performance with Advisor</Link>}
        {canExport && <>
          <button className={secondaryButtonClass} onClick={() => void download('brand', 'approved-brand-reference.txt')}>Export approved brand reference</button>
          <button className={secondaryButtonClass} onClick={() => void download('report', 'marketing-activity-report.txt')}>Export activity report</button>
          <button className={secondaryButtonClass} onClick={() => void download('csv', 'performance-measurements.csv')}>Export measurements CSV</button>
        </>}
      </div>
    </>}
    {management && <AiCosts />}
  </div>;
}
