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
const setupTopics = [
  ['Marketing priorities', 'What one or two marketing priorities should the team focus on now?'],
  ['Customer audiences', 'Which guests or dining occasions should current campaigns focus on?'],
  ['Staff capacity', 'Who can contribute and how much time can the team spend on marketing?'],
  ['Channel responsibilities', 'Who currently owns each channel or approves work for it?'],
  ['Content frequency', 'What publication rhythm can staff realistically sustain?'],
  ['Performance information', 'Which aggregate measurements are available, and who can verify them?'],
  ['Campaigns and opportunities', 'Which campaigns, dates or upcoming opportunities should staff plan around?'],
] as const;
type ProposalPrefill = { title: string; body: string; setupQuestion?: string };

export function Knowledge() {
  const { me, apiFetch } = useAuth();
  const [params, setParams] = useSearchParams();
  const selectedKind = params.get('kind');
  const kind = KNOWLEDGE_KINDS.find((value) => value === selectedKind) ?? 'brand_rule';
  const [items, setItems] = useState<KnowledgeItemView[] | null>(null);
  const [core, setCore] = useState<BrandCore | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [adding, setAdding] = useState(() => params.get('proposal') === '1');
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
    void load();
  }, [load]);

  const act = async (path: string, body: object, success: string) => {
    setError(null);
    setNotice(null);
    const res = await apiFetch(path, { method: 'POST', body });
    if (res.ok) {
      setNotice(success);
      await load();
      return true;
    }
    setError(await readError(res));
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
    if (item.kind !== kind || (onlyLearnings && !learningIds.includes(item.id))) return false;
    const versions = [item.current, ...item.pending];
    return !query || item.title.toLowerCase().includes(query) || versions.some((version) =>
      version && [version.body, version.sourceNote].some((text) => text?.toLowerCase().includes(query)));
  });
  const pendingCount = (k: KnowledgeKind) => (items ?? []).filter((i) => i.kind === k && i.pending.length > 0).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 data-tour="knowledge" className="text-2xl font-semibold">Brand Studio</h1>
          <p className="text-sm text-stone-600">
            Advisor uses approved, current knowledge. You can explore a proposal separately as working evidence while it waits for approval.
          </p>
        </div>
        {canPropose && (
          <button className={buttonClass} onClick={() => { setPrefill(undefined); setAdding(!adding); }}>
            {adding ? 'Close' : 'New proposal'}
          </button>
        )}
      </div>

      {core && (
        <Alert kind="info">
          <strong>Brand core</strong> (sent with every assistant request): {core.entries.length} items, {core.words.toLocaleString()} of{' '}
          {core.maxWords.toLocaleString()} words.
        </Alert>
      )}
      {error && <Alert kind="error">{error}</Alert>}
      {notice && <Alert kind="success">{notice}</Alert>}
      {canApprove && items && <details className="rounded-lg border border-studio-linen bg-studio-pearl p-4">
        <summary className="cursor-pointer font-semibold">Optional marketing setup</summary>
        <p className="mb-3 mt-2 text-sm">Choose one topic to answer when you are ready. Each answer becomes a proposal you can revise or approve here.</p>
        <ul className="flex flex-wrap gap-2">
          {setupTopics.map(([topic, question]) => {
            const title = `Marketing setup: ${topic}`;
            const existing = items.find((item) => item.title === title && item.kind === 'strategy' && !item.retired);
            return <li key={topic}><button type="button" className={secondaryButtonClass} onClick={() => {
              setOnlyLearnings(false);
              setParams({ kind: 'strategy' });
              setSearch(existing ? title : '');
              setPrefill(existing ? undefined : { title, body: '', setupQuestion: question });
              setAdding(!existing);
            }}>{topic}{existing ? ' · Review' : ''}</button></li>;
          })}
        </ul>
      </details>}
      {adding && canPropose && (
        <AddForm
          key={prefill?.title ?? 'blank'}
          prefill={prefill}
          initialKind={kind}
          onSubmit={async (body) => {
            if (await act('/api/knowledge', body, 'Saved as a proposal. An administrator needs to approve it before the assistant uses it.')) setAdding(false);
          }}
        />
      )}
      <VisualStandards propose />
      {canApprove && <button type="button" className={secondaryButtonClass} aria-pressed={onlyLearnings}
        onClick={() => { setOnlyLearnings(!onlyLearnings); setSearch(''); setParams({ kind: 'brand_rule' }); }}>
        {onlyLearnings ? 'Show all brand rules' : 'Review staff learning proposals'}
      </button>}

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
            setPrefill({ title: entry.topic, body: entry.guidance });
            setAdding(true);
          }}>Edit as proposal</button>}
        </section>)}</PipaResponse></div>}
      </Card>}
      <div className="flex flex-wrap gap-2 border-b border-stone-200">
        {KNOWLEDGE_KINDS.map((k) => (
          <button
            aria-pressed={k === kind}
            key={k}
            onClick={() => { setOnlyLearnings(false); setSearch(''); setParams({ kind: k }); }}
            className={`-mb-px border-b-2 px-3 py-2 text-sm ${k === kind ? 'border-stone-900 font-medium' : 'border-transparent text-stone-600'}`}
          >
            {KNOWLEDGE_KIND_LABELS[k].name}
            {canPropose && pendingCount(k) > 0 && <span className="ml-1 rounded bg-amber-100 px-1.5 text-xs text-amber-900">{pendingCount(k)}</span>}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-stone-600">{KNOWLEDGE_KIND_LABELS[kind].description}</p>
        <input aria-label="Filter knowledge in this category" value={search} onChange={(event) => setSearch(event.target.value)}
          placeholder="Filter this category" type="search" className="rounded-md border border-stone-300 bg-white px-3 py-2 text-sm" />
      </div>

      {!items && !error && <p className="text-sm text-stone-500">Loading…</p>}
      {items && shown.length === 0 && <p className="text-sm text-stone-500">{query ? 'No items match this filter.' : 'Nothing here yet.'}</p>}
      <div className="space-y-4">
        {shown.map((item) => (
          <ItemCard key={item.id} item={item} canPropose={canPropose} canApprove={canApprove} canExplore={canExplore} myId={me?.userId ?? ''} act={act} />
        ))}
      </div>
      {me?.capabilities.includes('interview.conduct') &&
        <Link to="/interviews" className="text-sm underline">Brand interview records</Link>}
    </div>
  );
}

function AddForm({ initialKind, prefill, onSubmit }: { initialKind: KnowledgeKind; prefill?: ProposalPrefill; onSubmit: (body: object) => Promise<void> }) {
  const setupQuestion = prefill?.setupQuestion;
  const [kind, setKind] = useState<KnowledgeKind>(setupQuestion ? 'strategy' : initialKind);
  const [title, setTitle] = useState(prefill?.title ?? '');
  const [body, setBody] = useState(prefill?.body ?? '');
  const [sourceNote, setSourceNote] = useState('');
  const [expires, setExpires] = useState('');
  const [busy, setBusy] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);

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
    <Card title="Add to the knowledge library">
      {setupQuestion && <p className="mb-3 text-sm font-medium">{setupQuestion}</p>}
      <form onSubmit={submit} className="space-y-4">
        <label className="block text-sm font-medium">
          Type
          <select className={inputClass} value={kind} disabled={Boolean(setupQuestion)} onChange={(e) => setKind(e.target.value as KnowledgeKind)}>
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
          <input className={inputClass} required maxLength={200} value={title} readOnly={Boolean(setupQuestion)} onChange={(e) => setTitle(e.target.value)} />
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
      </form>
    </Card>
  );
}

function VersionText({ v }: { v: KnowledgeVersionView }) {
  const [full, setFull] = useState(false);
  const long = v.body.length > 1200;
  return (
    <div className="space-y-1">
      <p className="whitespace-pre-wrap text-sm">{long && !full ? `${v.body.slice(0, 1200)}…` : v.body}</p>
      {long && (
        <button className="text-xs underline" onClick={() => setFull((f) => !f)}>
          {full ? 'Show less' : `Show the full text (${v.body.length.toLocaleString()} characters) before approving`}
        </button>
      )}
      <p className="text-xs text-stone-500">
        Version {v.version} · {ORIGIN_LABELS[v.origin]} · proposed by {v.proposedBy.name} {fmt(v.proposedAt)}
        {v.decidedBy && v.decidedAt && ` · ${v.status === 'rejected' ? 'rejected' : 'approved'} by ${v.decidedBy.name} ${fmt(v.decidedAt)}`}
        {v.decisionNote && ` · Decision note: ${v.decisionNote}`}
        {v.sourceNote && ` · Source: ${v.sourceNote}`}
        {v.expiresAt && ` · ${v.expired ? 'Expired' : 'Expires'} ${fmt(v.expiresAt)}`}
      </p>
    </div>
  );
}

function ItemCard({
  item,
  canPropose,
  canApprove,
  canExplore,
  myId,
  act,
}: {
  item: KnowledgeItemView;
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

  return (
    <section className={`rounded-lg bg-white p-5 shadow-sm ring-1 ${item.retired ? 'opacity-60 ring-stone-200' : 'ring-stone-200'}`}>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h3 className="font-medium">{item.title}</h3>
        {item.inBrandCore && <span className="rounded bg-stone-900 px-1.5 text-xs text-white">Brand core</span>}
        {item.retired && <span className="rounded bg-stone-200 px-1.5 text-xs">Retired</span>}
        {!item.current && !item.retired && <span className="rounded bg-amber-100 px-1.5 text-xs text-amber-900">Not approved yet</span>}
        {item.current?.expired && <span className="rounded bg-red-100 px-1.5 text-xs text-red-800">Expired</span>}
      </div>

      {item.current ? <VersionText v={item.current} /> : <p className="text-sm text-stone-500">No approved version yet.</p>}

      {item.pending.map((p) => (
        <div key={p.id} className="mt-4 rounded-md border border-amber-200 bg-amber-50 p-3">
          <p className="mb-2 text-xs font-medium uppercase tracking-wide text-amber-900">Proposed change, waiting for approval</p>
          <VersionText v={p} />
          {canPropose && !item.retired && <button type="button" className="mt-2 text-sm underline" onClick={() => startEditing(p)}>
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
          {canApprove && (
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
          {canPropose && (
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
          <textarea className={`${inputClass} min-h-32 text-sm`} value={draft} onChange={(e) => setDraft(e.target.value)} />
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
    </section>
  );
}
