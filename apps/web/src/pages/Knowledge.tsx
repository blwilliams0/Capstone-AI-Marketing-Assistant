import { VisualStandards } from '../visual/VisualStandards';
import { Link, useSearchParams } from 'react-router';
import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  KNOWLEDGE_KIND_LABELS,
  KNOWLEDGE_KINDS,
  type KnowledgeItemView,
  type KnowledgeKind,
  type KnowledgeVersionView,
} from '@the-pocket/shared';
import { readError, useAuth } from '../auth';
import { toLocalInput } from './PostDetail';
import { Alert, Card, buttonClass, inputClass, secondaryButtonClass } from '../ui';
import { PipaResponse } from '../advisor/PipaResponse';
import { ThinkingBowl } from '../advisor/Composer';
import { MarketingSetup, hasMarketingSetupDraft } from '../onboarding/MarketingSetup';

interface LearningPattern {
  topic: string;
  guidance: string;
  evidence: { versionId: string; title: string; guidance: string; evidence: string | null }[];
}

interface BrandCore {
  entries: { itemId: string; title: string }[];
  words: number;
  maxWords: number;
}

const ORIGIN_LABELS: Record<KnowledgeVersionView['origin'], string> = {
  human: 'Written by staff',
  interview: 'From a management interview',
  ai_proposal: 'Suggested by the AI assistant',
};

const fmt = (iso: string) => new Date(iso).toLocaleString();
const categories = { all: 'All knowledge', fact: 'Restaurant Facts', brand_rule: 'Brand Identity', strategy: 'Marketing Strategy',
  visual: 'Visual Standards', reference: 'Research & References' } as const;
const addLabels = { fact: 'Add restaurant fact', brand_rule: 'Add brand guidance', strategy: 'Add marketing guidance', reference: 'Add research or reference' };
const reviewNeeded = (item: KnowledgeItemView) => !item.retired && [item.current, ...item.pending]
  .some(version => version?.expiresAt && Date.parse(version.expiresAt) < Date.now() + 30 * 86_400_000);
type ProposalPrefill = { title: string; body: string };
type RecordFilter = 'all' | 'approved' | 'pending' | 'review' | 'retired';

export function Knowledge() {
  const { me, apiFetch } = useAuth();
  const [params, setParams] = useSearchParams();
  const selectedKind = params.get('kind');
  const kind = selectedKind === 'visual' ? 'visual' : KNOWLEDGE_KINDS.find((value) => value === selectedKind) ?? 'all';
  const recordId = params.get('record');
  const [items, setItems] = useState<KnowledgeItemView[] | null>(null);
  const [core, setCore] = useState<BrandCore | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [addKind, setAddKind] = useState<KnowledgeKind>();
  const [adding, setAdding] = useState(() => params.get('proposal') === '1');
  const [formKey, setFormKey] = useState(0);
  const [setupOpen, setSetupOpen] = useState(() => params.get('setup') === '1');
  const [filter, setFilter] = useState<RecordFilter>('all');
  const [learningIds, setLearningIds] = useState<string[]>([]);
  const [learningPatterns, setLearningPatterns] = useState<LearningPattern[]>([]);
  const [learningStatus, setLearningStatus] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [prefill, setPrefill] = useState<ProposalPrefill>();
  const [onlyLearnings, setOnlyLearnings] = useState(false);
  const [search, setSearch] = useState('');

  const canPropose = me?.capabilities.includes('knowledge.propose') ?? false;
  const canApprove = me?.capabilities.includes('brand.approve') ?? false;
  const canExplore = me?.capabilities.includes('assistant.use') ?? false;

  const load = useCallback(async () => {
    const [a, b] = await Promise.all([apiFetch('/api/knowledge'), apiFetch('/api/knowledge/brand-core')]);
    if (a.ok) setItems(((await a.json()) as { items: KnowledgeItemView[] }).items);
    else setError(await readError(a));
    if (b.ok) setCore((await b.json()) as BrandCore);
    if (canApprove) {
      const learning = await apiFetch('/api/assistant/learnings');
      if (learning.ok) setLearningIds(((await learning.json()) as { itemIds: string[] }).itemIds);
      else setError(await readError(learning));
    }
  }, [apiFetch, canApprove]);

  useEffect(() => {
    void load().catch(() => setError('Could not open the knowledge library. Refresh to try again.'));
  }, [load]);

  const act = async (path: string, body: object, success: string) => {
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch(path, { method: 'POST', body });
      if (res.ok) {
        setNotice(success);
        await load().catch(() => setError('Saved. Refresh to see the latest knowledge.'));
        return true;
      }
      setError(await readError(res));
    } catch {
      setError('Could not reach Brand Studio. Your draft is still here.');
    }
    return false;
  };

  async function analyzeLearnings() {
    setAnalyzing(true);
    setLearningPatterns([]);
    setLearningStatus('');
    setError(null);
    try {
      const response = await apiFetch('/api/assistant/learning-patterns', { method: 'POST', body: { confirmAnalysis: true } });
      if (!response.ok) throw new Error(await readError(response));
      const result = await response.json() as { patterns: LearningPattern[]; provider?: string; eligible: number };
      setLearningPatterns(result.patterns);
      if (result.provider === 'mock') setLearningStatus('Practice mode does not infer semantic groups.');
      else if (!result.patterns.length) setLearningStatus('No recurring guidance found among the eligible submissions.');
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not analyze submissions.');
    } finally { setAnalyzing(false); }
  }

  const query = search.trim().toLowerCase();
  const shown = (items ?? []).filter((item) => {
    if (recordId) return item.id === recordId;
    if ((kind !== 'all' && (item.visual || item.kind !== kind)) || (onlyLearnings && !learningIds.includes(item.id))) return false;
    if (filter === 'approved' && (!item.current || item.current.expired || item.retired)) return false;
    if (filter === 'pending' && (!item.pending.length || item.retired)) return false;
    if (filter === 'review' && !reviewNeeded(item)) return false;
    if (filter === 'retired' && !item.retired) return false;
    const versions = [item.current, ...item.pending];
    return !query || item.title.toLowerCase().includes(query) || versions.some((version) =>
      version && [version.body, version.sourceNote].some((text) => text?.toLowerCase().includes(query)));
  });
  const canReadVisual = me?.capabilities.includes('content.draft');
  const count = (match: (item: KnowledgeItemView) => boolean) => (items ?? []).filter(match).length;
  function changeCategory(next: keyof typeof categories) {
    setOnlyLearnings(false); setSearch(''); setFilter('all');
    setParams(next === 'all' ? {} : { kind: next });
  }
  function openForm(next: KnowledgeKind) {
    setAddKind(next);
    setAdding(true);
  }
  function closeSetup() {
    setSetupOpen(false);
    if (params.has('setup')) { const next = new URLSearchParams(params); next.delete('setup'); setParams(next, { replace: true }); }
  }

  return (
    <div className="space-y-6">
      <header className="editorial-frame flex flex-wrap items-start justify-between gap-4 p-5 sm:p-7">
        <div>
          <h1 data-tour="knowledge" className="font-serif text-4xl leading-tight sm:text-5xl">Brand Studio</h1>
          <p className="mt-2 text-sm text-studio-muted">Everything Pipa knows about The Pocket. Explore approved knowledge and propose updates as the restaurant changes.</p>
        </div>
        {canApprove && <button className={secondaryButtonClass} type="button" onClick={() => setSetupOpen(true)}>
          {me && hasMarketingSetupDraft(me.restaurantId, me.userId) ? 'Resume marketing setup' : 'Start marketing setup'}
        </button>}
        {items && <dl className="grid w-full grid-cols-2 gap-3 border-t border-studio-linen pt-4 text-sm sm:grid-cols-4">
          <div><dt>Knowledge records</dt><dd className="font-serif text-2xl">{items.length}</dd></div>
          {canPropose && <div><dt>Awaiting approval</dt><dd className="font-serif text-2xl">{count(item => !item.retired && item.pending.length > 0)}</dd></div>}
          <div><dt>Review needed</dt><dd className="font-serif text-2xl">{count(reviewNeeded)}</dd></div>
          {core && <div><dt>Brand Core</dt><dd className="font-serif text-2xl">{core.entries.length} <span className="text-sm">approved</span></dd>
            <dd className="text-xs text-studio-muted">{core.words.toLocaleString()} of {core.maxWords.toLocaleString()} words</dd></div>}
        </dl>}
      </header>
      {error && <Alert kind="error">{error}</Alert>}
      {notice && <Alert kind="success">{notice}</Alert>}
      {canApprove && items && setupOpen && <MarketingSetup records={items} close={closeSetup}
        onSaved={() => { setNotice('Marketing setup answers saved for review.'); void load(); }} />}
      <nav aria-label="Knowledge categories" className="flex flex-wrap gap-2 border-b border-studio-linen pb-2">
        {Object.entries(categories).filter(([value]) => value !== 'visual' || canReadVisual).map(([value, label]) => <button type="button" key={value}
          aria-pressed={kind === value && !recordId} className={kind === value && !recordId ? buttonClass : secondaryButtonClass}
          onClick={() => changeCategory(value as keyof typeof categories)}>{label}</button>)}
      </nav>
      {canReadVisual && <section hidden={kind !== 'visual'} aria-label="Visual Standards collection" className="space-y-3">
        <VisualStandards propose compact active={kind === 'visual'} onChanged={() => { void load(); }} />
        {canPropose && (items ?? []).some(item => item.visual && item.retired) && <details>
          <summary className="cursor-pointer text-sm underline">Retired visual standards</summary>
          <ul className="pl-4 text-sm">{(items ?? []).filter(item => item.visual && item.retired).map(item =>
            <li key={item.id}><Link className="underline" to={`/knowledge?record=${item.id}`}>{item.title}</Link></li>)}</ul>
        </details>}
      </section>}
      {kind !== 'visual' && <>
        {recordId && <button className={secondaryButtonClass} type="button" onClick={() => changeCategory('all')}>Back to all knowledge</button>}
        {!recordId && <div className="flex flex-wrap items-end gap-3">
          <label className="min-w-0 grow text-sm font-semibold">Search knowledge
            <input aria-label="Search knowledge" value={search} onChange={event => setSearch(event.target.value)} type="search" placeholder="Search title, guidance or source" className={inputClass} />
          </label>
          <label className="text-sm font-semibold">Status<select aria-label="Status" className={inputClass} value={filter} onChange={event => setFilter(event.target.value as RecordFilter)}>
            <option value="all">All statuses</option><option value="approved">Approved</option>
            {canPropose && <option value="pending">Pending approval</option>}
            <option value="review">Review needed</option>{canPropose && <option value="retired">Retired</option>}
          </select></label>
          {canPropose && (kind === 'all' ? <details className="relative"><summary className={`${secondaryButtonClass} cursor-pointer list-none`}>Add knowledge</summary>
            <div className="absolute right-0 z-10 mt-1 grid w-51 gap-1 rounded border border-studio-linen bg-studio-pearl p-2 shadow">
              {KNOWLEDGE_KINDS.map(value => <button type="button" className="min-h-9 rounded px-2 text-left text-sm hover:bg-studio-cream" key={value}
                onClick={event => { event.currentTarget.closest('details')?.removeAttribute('open'); openForm(value); }}>{addLabels[value]}</button>)}
            </div>
          </details> : <button className={buttonClass} type="button" onClick={() => openForm(kind)}>{addLabels[kind]}</button>)}
        </div>}
      </>}
        {canPropose && (adding || addKind) && <div hidden={!adding || kind === 'visual'}>
          <AddForm key={formKey} prefill={prefill} initialKind={addKind ?? (kind === 'all' || kind === 'visual' ? 'fact' : kind)} close={() => setAdding(false)}
            onSubmit={async body => {
              if (await act('/api/knowledge', body, 'Saved as a proposal for management review.')) {
                setAdding(false); setAddKind(undefined); setPrefill(undefined); setFormKey(value => value + 1);
              }
            }} />
        </div>}
      {kind !== 'visual' && <>
      {onlyLearnings && <Card title="Recurring staff guidance">
        <p className="mb-2 text-sm text-studio-muted">Analyze explicitly shared, recent proposals for related corrections. Review the evidence before proposing consolidated guidance.</p>
        <button className={secondaryButtonClass} disabled={analyzing} onClick={() => void analyzeLearnings()}>
          {analyzing ? 'Analyzing…' : 'Analyze shared proposals'}
        </button>
        {analyzing && <ThinkingBowl label="P.I.P.A. is reviewing shared proposals" />}
        {learningStatus && <p className="mt-2 text-sm" role="status">{learningStatus}</p>}
        {!!learningPatterns.length && <div className="mt-4"><PipaResponse fresh>{learningPatterns.map((entry, index) => <section className="space-y-2 border-t border-studio-linen pt-3" key={index}>
          <h3 className="font-semibold">{entry.topic}</h3>
          <p className="text-sm">{entry.guidance}</p>
          <details className="text-sm">
            <summary>Supporting proposals</summary>
            <ul className="list-disc space-y-2 pl-5">
              {entry.evidence.map((item) => <li key={item.versionId}>
                <strong>{item.title}</strong> · {item.guidance}
                {item.evidence && <p>{item.evidence}</p>}
                <p className="break-all text-studio-muted">Version {item.versionId}</p>
              </li>)}
            </ul>
          </details>
          {canPropose && <button className={secondaryButtonClass} onClick={() => {
            if (addKind && !window.confirm('Replace the current unsaved form with this proposal?')) return;
            setPrefill({ title: entry.topic, body: entry.guidance });
            setFormKey(value => value + 1); openForm('brand_rule');
          }}>Edit as proposal</button>}
        </section>)}</PipaResponse></div>}
      </Card>}
      {!items && !error && <p className="text-sm text-studio-muted">Loading…</p>}
      {items && shown.length === 0 && <p className="rounded-lg border border-studio-linen p-4 text-sm text-studio-muted">
        {recordId ? 'That record is unavailable.' : query || filter !== 'all' ? 'No records match this search and status.' : 'No records in this category yet.'}</p>}
      <div className="space-y-2">
        {shown.map(item => <ItemCard key={item.id} item={item} selected={item.id === recordId}
          canPropose={canPropose} canApprove={canApprove} canExplore={canExplore} myId={me?.userId ?? ''} act={act} />)}
      </div>
      </>}
      {(canApprove || me?.capabilities.includes('interview.conduct')) && <footer className="flex flex-wrap gap-4 border-t border-studio-linen pt-3 text-sm">
        {canApprove && <button type="button" className="underline" aria-pressed={onlyLearnings}
          onClick={() => { setOnlyLearnings(!onlyLearnings); setSearch(''); setFilter('all'); setParams({ kind: 'brand_rule' }); }}>
          {onlyLearnings ? 'Show all brand rules' : 'Review staff learning proposals'}</button>}
        {me?.capabilities.includes('interview.conduct') && <Link to="/interviews" className="underline">Brand interview records</Link>}
      </footer>}
    </div>
  );
}

function AddForm({ initialKind, prefill, close, onSubmit }: { initialKind: KnowledgeKind; prefill?: ProposalPrefill; close: () => void; onSubmit: (body: object) => Promise<void> }) {
  const [kind, setKind] = useState<KnowledgeKind>(initialKind);
  const [title, setTitle] = useState(prefill?.title ?? '');
  const [body, setBody] = useState(prefill?.body ?? '');
  const [sourceNote, setSourceNote] = useState('');
  const [expires, setExpires] = useState('');
  const [busy, setBusy] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const pristine = !title && !body && !sourceNote && !expires;
  useEffect(() => { if (pristine) setKind(initialKind); }, [initialKind, pristine]);

  async function readFile(e: ChangeEvent<HTMLInputElement>) {
    setFileError(null);
    const f = e.target.files?.[0];
    if (!f) return;
    if (!/\.(md|txt)$/i.test(f.name) || f.size > 90_000) {
      setFileError('Please choose a .md or .txt file under 90 KB.');
      return;
    }
    setBody(await f.text());
    if (!title) setTitle(f.name.replace(/\.(md|txt)$/i, '').replace(/[_-]+/g, ' '));
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    await onSubmit({
      kind,
      title,
      body,
      sourceNote: sourceNote || undefined,
      expiresAt: expires ? new Date(expires).toISOString() : undefined,
    });
    setBusy(false);
  }

  return (
    <Card title={addLabels[kind]}>
      <form onSubmit={submit} className="space-y-4">
        <label className="block text-sm font-medium">
          Type
          <select className={inputClass} value={kind} onChange={(e) => setKind(e.target.value as KnowledgeKind)}>
            {KNOWLEDGE_KINDS.map((k) => (
              <option key={k} value={k}>
                {KNOWLEDGE_KIND_LABELS[k].name}
              </option>
            ))}
          </select>
          <span className="mt-1 block font-normal text-stone-600">{KNOWLEDGE_KIND_LABELS[kind].description}</span>
        </label>
        <label className="block text-sm font-medium">
          Title
          <input className={inputClass} required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label className="block text-sm font-medium">
          Text
          <textarea className={`${inputClass} min-h-40 font-mono text-sm`} required value={body} onChange={(e) => setBody(e.target.value)} />
        </label>
        {(kind === 'strategy' || kind === 'reference') && (
          <label className="block text-sm font-medium">
            Or upload a .md or .txt file
            <input type="file" accept=".md,.txt,text/markdown,text/plain" className="mt-1 block text-sm" onChange={readFile} />
            {fileError && <span className="mt-1 block text-red-700">{fileError}</span>}
          </label>
        )}
        <label className="block text-sm font-medium">
          Source (who confirmed this, or where it came from)
          <input className={inputClass} maxLength={500} value={sourceNote} onChange={(e) => setSourceNote(e.target.value)} placeholder="e.g. Confirmed by Chef Mike, Nov 14" />
        </label>
        {kind === 'fact' && (
          <label className="block text-sm font-medium">
            Stop using this fact after (optional)
            <input className={inputClass} type="datetime-local" value={expires} onChange={(e) => setExpires(e.target.value)} />
          </label>
        )}
        <button className={buttonClass} disabled={busy}>
          {busy ? 'Saving…' : 'Save as proposal'}
        </button>
        <button type="button" className={`ml-2 ${secondaryButtonClass}`} onClick={close} disabled={busy}>Close form</button>
      </form>
    </Card>
  );
}

function VersionText({ v }: { v: KnowledgeVersionView }) {
  return (
    <div className="space-y-1">
      <p className="whitespace-pre-wrap break-words text-sm">{v.body}</p>
      <details className="text-xs text-studio-muted"><summary className="cursor-pointer underline">Source and version {v.version}</summary><p className="break-words">
        Version {v.version} · {ORIGIN_LABELS[v.origin]} · proposed by {v.proposedBy.name} {fmt(v.proposedAt)}
        {v.decidedBy && v.decidedAt && ` · ${v.status === 'rejected' ? 'rejected' : 'approved'} by ${v.decidedBy.name} ${fmt(v.decidedAt)}`}
        {v.decisionNote && ` · Decision note: ${v.decisionNote}`}
        {v.sourceNote && ` · Source: ${v.sourceNote}`}
        {v.expiresAt && ` · ${v.expired ? 'Expired' : 'Expires'} ${fmt(v.expiresAt)}`}
      </p></details>
    </div>
  );
}

function ItemCard({
  item,
  selected,
  canPropose,
  canApprove,
  canExplore,
  myId,
  act,
}: {
  item: KnowledgeItemView;
  selected: boolean;
  canPropose: boolean;
  canApprove: boolean;
  canExplore: boolean;
  myId: string;
  act: (path: string, body: object, success: string) => Promise<boolean>;
}) {
  const { apiFetch } = useAuth();
  const [historyOpen, setHistoryOpen] = useState(false);
  const [versions, setVersions] = useState<KnowledgeVersionView[]>();
  const [historyError, setHistoryError] = useState('');
  useEffect(() => {
    if (!historyOpen) return;
    const abort = new AbortController();
    setHistoryError('');
    void apiFetch(`/api/knowledge/${item.id}`, { signal: abort.signal }).then(async (response) => {
      if (!response.ok) throw new Error(await readError(response));
      const data = await response.json() as { versions: KnowledgeVersionView[] };
      if (!abort.signal.aborted) setVersions(data.versions);
    }).catch((error: unknown) => {
      if (!abort.signal.aborted) setHistoryError(error instanceof Error ? error.message : 'Could not load version history.');
    });
    return () => abort.abort();
  }, [apiFetch, historyOpen, item]);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(item.current?.body ?? '');
  const [sourceNote, setSourceNote] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const startEditing = (cur = item.current ?? item.pending.at(-1)) => {
    setDraft(cur?.body ?? '');
    setSourceNote(cur?.sourceNote ?? '');
    setExpiresAt(cur?.expiresAt && !cur.expired ? toLocalInput(cur.expiresAt) : '');
    setEditing(true);
  };
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [reason, setReason] = useState('');

  const excerpt = (item.current?.body ?? item.pending.at(-1)?.body ?? '').replace(/^#+\s*/, '').replace(/\s+/g, ' ').trim();

  return (
    <section className="rounded-lg border border-studio-linen bg-studio-pearl">
      <details open={selected || undefined}>
        <summary className="cursor-pointer rounded-lg px-4 py-3 marker:text-studio-olive focus-visible:outline-2 focus-visible:outline-studio-olive">
          <span className="ml-1 break-words font-serif text-xl font-semibold">{item.title}</span>
          <span className="mt-1 flex flex-wrap items-center gap-2 text-xs text-studio-muted">
            <span>{categories[item.visual ? 'visual' : item.kind]}</span>
            <span className="rounded bg-studio-cream px-2 py-0.5 font-medium text-studio-ink">
              {item.retired ? 'Retired' : item.current?.expired ? 'Expired' : item.current ? 'Approved' : item.pending.length ? 'Pending approval' : 'No approved version'}
            </span>
            {!item.retired && item.current && item.pending.length > 0 && <span>Changes pending</span>}
            {!item.retired && item.inBrandCore && <span>Brand Core</span>}
            {reviewNeeded(item) && <span>Review needed</span>}
          </span>
          {excerpt && <span className="mt-1 block truncate text-sm text-studio-muted">{excerpt.slice(0, 145)}{excerpt.length > 145 ? '…' : ''}</span>}
        </summary>
        <div className="border-t border-studio-linen p-4">
      {item.visual && canExplore && !item.retired && <Link className="mb-2 block text-sm underline" to="/knowledge?kind=visual">Review visual standard in the collection</Link>}

      {item.current ? <VersionText v={item.current} /> : <p className="text-sm text-stone-500">No approved version yet.</p>}

      {item.pending.map((p) => (
        <div key={p.id} className="mt-4 rounded-md border border-amber-200 bg-amber-50 p-3">
          <p className="mb-2 text-xs font-medium uppercase tracking-wide text-amber-900">Proposed change, waiting for approval</p>
          <VersionText v={p} />
          {canPropose && !item.visual && !item.retired && <button type="button" className="mt-2 text-sm underline" onClick={() => startEditing(p)}>
            Revise this proposal
          </button>}
          {canExplore && !item.retired && (item.kind === 'strategy' || item.kind === 'brand_rule') && <details className="mt-2 text-sm">
            <summary className="cursor-pointer font-medium">Explore with P.I.P.A.</summary>
            <p className="my-2">Save an excerpt and attach it in Advisor as working evidence. The proposal stays in Brand Studio for management review.</p>
            <button type="button" className={secondaryButtonClass} onClick={() => {
              const excerpt = p.body.slice(0, 12_000);
              const text = `Unapproved Brand Studio proposal. Internal exploration only.\nTitle: ${item.title}\n${excerpt}${excerpt.length < p.body.length ? '\n[Excerpt ends here.]' : ''}`;
              const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
              const anchor = document.createElement('a');
              anchor.href = url;
              anchor.download = `brand-proposal-${p.id.slice(0, 8)}.txt`;
              anchor.click();
              setTimeout(() => URL.revokeObjectURL(url), 1000);
            }}>Save proposal excerpt</button>
            <Link className="ml-3 underline" to="/assistant" state={{ draftQuestion: 'Help me evaluate the attached unapproved proposal as working evidence. Explain trade-offs, suggest one small test, and flag anything management needs to confirm.' }}>Open Advisor</Link>
          </details>}
          {canApprove && !item.visual && (
            <div className="mt-3 flex flex-wrap items-end gap-2">
              <button
                className={buttonClass}
                onClick={() => {
                  const self = p.proposedBy.id === myId;
                  if (self && !window.confirm('You proposed this yourself. Approve it exactly as written? This is recorded as a self-approval.')) return;
                  void act(`/api/knowledge/versions/${p.id}/approve`, { confirmSelfApproval: self }, 'Approved. The assistant will use this version.');
                }}
              >
                Approve exactly as written
              </button>
              {rejecting === p.id ? (
                <>
                  <input className={`${inputClass} max-w-sm`} placeholder="Why? (required)" value={reason} onChange={(e) => setReason(e.target.value)} />
                  <button
                    className={secondaryButtonClass}
                    disabled={!reason.trim()}
                    onClick={() => void act(`/api/knowledge/versions/${p.id}/reject`, { note: reason }, 'Rejected.').then(() => setRejecting(null))}
                  >
                    Confirm reject
                  </button>
                </>
              ) : (
                <button className={secondaryButtonClass} onClick={() => setRejecting(p.id)}>
                  Reject
                </button>
              )}
            </div>
          )}
        </div>
      ))}

      {!item.retired && (canPropose || canApprove) && (
        <div className="mt-4 flex flex-wrap gap-2">
          {canPropose && !item.visual && (
            <button className={secondaryButtonClass} onClick={() => (editing ? setEditing(false) : startEditing())}>
              {editing ? 'Cancel' : 'Propose a change'}
            </button>
          )}
          {canApprove && (item.kind === 'brand_rule' || item.kind === 'fact') && (
            <button
              className={secondaryButtonClass}
              onClick={() =>
                void act(`/api/knowledge/${item.id}/brand-core`, { inBrandCore: !item.inBrandCore }, item.inBrandCore ? 'Removed from the brand core.' : 'Added to the brand core.')
              }
            >
              {item.inBrandCore ? 'Remove from brand core' : 'Add to brand core'}
            </button>
          )}
          {canApprove && (
            <button
              className={secondaryButtonClass}
              onClick={() => {
                const why = window.prompt('Why is this being retired? The assistant will stop using it.');
                if (why?.trim()) void act(`/api/knowledge/${item.id}/retire`, { reason: why }, 'Retired.');
              }}
            >
              Retire
            </button>
          )}
        </div>
      )}

      {editing && (
        <div className="mt-3 space-y-2">
          <label className="block text-sm font-medium">Proposed wording
            <textarea className={`${inputClass} min-h-32 text-sm`} value={draft} onChange={(e) => setDraft(e.target.value)} />
          </label>
          <label className="block text-sm font-medium">
            Source (who confirmed it, and when)
            <input className={inputClass} maxLength={500} value={sourceNote} onChange={(e) => setSourceNote(e.target.value)} />
          </label>
          {item.kind === 'fact' && (
            <label className="block text-sm font-medium">
              Stop using it after (optional)
              <input type="datetime-local" className={inputClass} value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} />
            </label>
          )}
          <button
            className={buttonClass}
            disabled={!draft.trim()}
            onClick={() =>
              void act(
                `/api/knowledge/${item.id}/versions`,
                { body: draft, sourceNote: sourceNote.trim() || undefined, expiresAt: expiresAt ? new Date(expiresAt).toISOString() : undefined },
                'Proposed. The current approved version stays in use until this is approved.',
              ).then((ok) => ok && setEditing(false))
            }
          >
            Save proposal
          </button>
        </div>
      )}
      <details className="mt-4 text-sm" onToggle={(event) => { setHistoryOpen(event.currentTarget.open); }}>
        <summary className="cursor-pointer font-medium">Version history</summary>
        {historyError && <Alert kind="error">{historyError}</Alert>}
        {versions?.map((version) => <div className="border-t border-studio-linen py-2" key={version.id}>
          <p className="font-medium capitalize">{version.status}</p>
          <VersionText v={version} />
        </div>)}
      </details>
        </div>
      </details>
    </section>
  );
}
