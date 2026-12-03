import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { AiReadiness } from '@the-pocket/shared';
import { AiAvailability } from '../advisor/AiAvailability';
import { readError, useAuth } from '../auth';
import { Alert, buttonClass, inputClass } from '../ui';

interface Usage {
  provider: string; budgetUsd: number; ceilingUsd: number; monthToDateUsd: number; heldUsd: number; remainingUsd: number;
  readiness: AiReadiness;
  evaluation?: { recordedCalls: number; maxCalls: number };
  uncertainReservations: number; liveReservationUsd: number; requestSpecificReservations?: boolean;
  groups: { feature: string; provider: string; model: string; outcome: string; pricingVersion: string; requests: number;
    unknown: number; cost: number | null; input: number; output: number; cacheRead: number; cacheWrite: number }[];
  history: { month: string; knownUsd: number | null; unknown: number }[];
}
const usd = (value: number) => '$' + value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 });

export function AiCosts() {
  const { apiFetch } = useAuth();
  const [usage, setUsage] = useState<Usage>();
  const [budget, setBudget] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(async (signal?: AbortSignal) => {
    const response = await apiFetch('/api/ai/usage', { signal });
    if (!response.ok) throw new Error(await readError(response));
    const result = await response.json() as Usage;
    if (!signal?.aborted) { setUsage(result); setBudget(String(result.budgetUsd)); }
  }, [apiFetch]);
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal).catch((failure: Error) => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [load]);

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const response = await apiFetch('/api/ai/budget', { method: 'POST', body: { budgetUsd: Number(budget) } });
      if (!response.ok) throw new Error(await readError(response));
      await load();
      setNotice('AI budget saved.');
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not save the budget.'); }
    finally { setBusy(false); }
  }

  return <section id="ai-costs" data-tour="costs" className="space-y-3 rounded-lg border border-studio-linen bg-studio-pearl p-4">
    <h2 className="text-2xl font-semibold">AI operating costs</h2>
    <p className="text-sm text-studio-muted">Current Pacific calendar month. Provider invoices determine actual charges.</p>
    {error && <Alert kind="error">{error}</Alert>}
    {notice && <Alert kind="success">{notice}</Alert>}
    {usage && <>
      <details className="space-y-2">
        <summary className="cursor-pointer font-semibold">AI capability readiness</summary>
        <dl className="grid gap-2 sm:grid-cols-2">
          {([['writing', 'Advisor and drafting'], ['photos', 'Creative Photo Review and AI editing'], ['feed', 'Feed evaluation'],
            ['externalReferences', 'External reference-image processing']] as const).map(([key, label]) =>
            <div key={key}><dt className="font-medium">{label}</dt><dd><AiAvailability state={usage.readiness[key]} /></dd></div>)}
        </dl>
      </details>
      {usage.provider === 'mock' && <p className="text-sm">Practice requests are simulated and do not incur provider charges.</p>}
      <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[['Known estimated spend', usage.monthToDateUsd], ['Monthly budget', usage.budgetUsd], ['Reservations held', usage.heldUsd], ['Remaining allowance', usage.remainingUsd]].map(([label, value]) =>
          <div key={label} className="rounded-md border border-studio-linen p-3"><dt className="text-sm">{label}</dt><dd className="text-xl">{usd(Number(value))}</dd></div>)}
      </dl>
      {usage.budgetUsd === 0 ? <Alert kind="info">AI requests are paused. Manual tools remain available.</Alert> :
        (usage.remainingUsd <= usage.budgetUsd * 0.2 || (usage.provider === 'anthropic' && !usage.requestSpecificReservations && usage.remainingUsd < usage.liveReservationUsd)) && <Alert kind="info">The app’s remaining AI allowance is low. A new request needs room for its reservation.</Alert>}
      {usage.evaluation && <p className="text-sm">Evaluation calls reserved {usage.evaluation.recordedCalls} of {usage.evaluation.maxCalls}.</p>}
      {usage.uncertainReservations > 0 && <p className="text-sm">{usage.uncertainReservations} unsettled or unknown-cost reservations are held conservatively.</p>}
      <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => void save(event)}>
        <label>Monthly AI budget (USD)<input className={inputClass} required type="number" min={0} max={usage.ceilingUsd} step={0.01}
          value={budget} onChange={(event) => setBudget(event.target.value)} /></label>
        <button className={buttonClass} disabled={busy}>Save AI budget</button>
      </form>
      <details><summary>Usage by feature and provider</summary>
        {usage.groups.length ? <div className="overflow-x-auto"><table className="mt-2 w-full text-left text-sm">
          <thead><tr>{['Feature', 'Provider and model', 'Outcome', 'Requests', 'Estimated cost', 'Input / output', 'Cache read / write'].map((label) =>
            <th key={label} className="px-2 py-1">{label}</th>)}</tr></thead>
          <tbody>{usage.groups.map((group, index) => <tr key={index} className="border-t border-studio-linen">
            <td className="p-2">{group.feature.replaceAll('_', ' ')}</td>
            <td className="p-2">{group.provider === 'mock' ? 'Practice' : group.provider} · {group.model}<br />{group.pricingVersion}</td>
            <td className="p-2">{group.outcome.replaceAll('_', ' ')}</td><td className="p-2">{group.requests}</td>
            <td className="p-2">{group.cost === null ? 'Unknown' : usd(group.cost)}{group.unknown ? ` (${group.unknown} unknown)` : ''}</td>
            <td className="p-2">{group.input} / {group.output}</td><td className="p-2">{group.cacheRead} / {group.cacheWrite}</td>
          </tr>)}</tbody>
        </table></div> : <p className="text-sm">No logged AI requests this month.</p>}
      </details>
      <details><summary>Historical estimates</summary>
        {usage.history.length ? <ul className="space-y-1 text-sm">{usage.history.map((month) =>
          <li key={month.month}>{month.month} · {month.knownUsd === null ? 'Unknown' : usd(month.knownUsd)} · {month.unknown} unknown costs</li>)}</ul> :
          <p className="text-sm">No live usage history is available.</p>}
      </details>
    </>}
  </section>;
}
