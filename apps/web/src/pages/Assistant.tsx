import { ResponseMarkdown } from '../advisor/ResponseMarkdown';
import { CreativeAssessment } from '../visual/CreativeAssessment';
import { Composer, PhotoAttachment, ThinkingBowl } from '../advisor/Composer';
import { submittedText, useAdvisorSubmissions, type AdvisorInput, type AdvisorPhoto, type Failure, type Receipt } from '../advisor/submissions';
import { AdvisorFeedback, AdvisorPreferences } from '../visual/AdvisorMemory';
import { Link, useLocation, useNavigate } from 'react-router';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { KNOWLEDGE_KIND_LABELS, type AskResponse, type CreativeEvent, type DocumentAttachment, type DocumentBlock, type AssistantStatus, type KnowledgeKind, type SourceRef } from '@the-pocket/shared';
import { readError, useAuth } from '../auth';
import { Alert, secondaryButtonClass } from '../ui';
import { VisualWorkspace } from './VisualStudio';

interface Turn {
  id: string;
  createdAt: string;
  question: string;
  answer?: string;
  review?: CreativeEvent;
  sources?: SourceRef[];
  consulted?: AskResponse['consulted'];
  documents?: DocumentAttachment[];
  photos?: AdvisorPhoto[];
}

interface ConversationSummary {
  id: string;
  title: string;
  created_at: string;
}

interface ConversationDetails {
  attachments?: DocumentAttachment[];
  creativeEvents?: CreativeEvent[];
  feed?: { layoutId: string | null; outdated?: boolean };
  messages: { id: string; created_at: string; role: string; content: string; sources: SourceRef[];
    documentIds?: string[]; photos?: AdvisorPhoto[] | null }[];
}

const EXAMPLES = [
  'What should we promote this week for locals?',
  'How should we describe the patio to visitors?',
  'Give me three Instagram ideas for a wine dinner.',
  'How can we get more referrals from the Inn and hotels?',
];

const kindName = (k: string) => KNOWLEDGE_KIND_LABELS[k as KnowledgeKind]?.name ?? k;

function reviewTurn(event: CreativeEvent): Turn {
  return {
    id: event.id, createdAt: event.createdAt, question: event.payload.request ?? 'Attached photos', review: event,
    photos: event.assetIds.map((id, index) => ({ id, label: event.payload.labels?.[index] ?? 'Photo' })),
  };
}

function savedTurn(receipt: Receipt): Turn {
  const { result } = receipt;
  return 'event' in result ? reviewTurn(result.event) : {
    id: result.messageId ?? receipt.id, question: submittedText(receipt), createdAt: receipt.createdAt,
    answer: result.answer, sources: result.sources, consulted: result.consulted, documents: receipt.documents, photos: receipt.photos,
  };
}

function conversationTurns(details?: ConversationDetails): Turn[] {
  if (!details) return [];
  const documents = new Map(details.attachments?.map((file) => [file.id, file]));
  const turns = details.messages.flatMap((message, index): Turn[] => {
    if (message.role !== 'user') return [];
    const following = details.messages[index + 1];
    const reply = following?.role === 'assistant' ? following : undefined;
    return [{
      id: message.id, question: message.content, createdAt: message.created_at, answer: reply?.content,
      sources: reply?.sources, photos: message.photos ?? undefined,
      documents: message.documentIds?.flatMap((id) => {
        const file = documents.get(id);
        return file ? [file] : [];
      }),
    }];
  });
  return turns.concat((details.creativeEvents ?? []).filter((event) => event.kind === 'review').map(reviewTurn));
}

export function Assistant() {
  const location = useLocation();
  const navigate = useNavigate();
  const handoff = location.state as { question?: string; draftQuestion?: string; assetId?: string; conversationId?: string; feedEvaluationId?: string } | null;
  const params = new URLSearchParams(location.search);
  const conversationId = params.get('conversation') ?? undefined;
  const selectedMode = params.get('mode');
  const mode = selectedMode === 'strategy' || selectedMode === 'brand_consistency' ? selectedMode : undefined;
  const { apiFetch, me } = useAuth();
  const { active, failures, saved, send, stopWaiting, acknowledgeStart, reconcile } = useAdvisorSubmissions();
  const canDraft = me?.capabilities.includes('content.draft') ?? false;
  const [status, setStatus] = useState<AssistantStatus | null>(null);
  const [loaded, setLoaded] = useState<{ id: string; receiptId?: string; details: ConversationDetails }>();
  const [revision, setRevision] = useState(0);
  const [question, setQuestion] = useState('');
  const [draftAttachments, setDraftAttachments] = useState(false);
  const [recovered, setRecovered] = useState<Failure>();
  const [photoTask, setPhotoTask] = useState<{ assetId: string; question: string; key: string }>();
  const consumed = useRef<string | undefined>(undefined);
  const end = useRef<HTMLDivElement>(null);
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attachmentPreview, setAttachmentPreview] = useState<{ id: string; excerpts: DocumentBlock[] }>();
  const [documentBusy, setDocumentBusy] = useState(false);
  const [history, setHistory] = useState<ConversationSummary[]>([]);
  const receipt = saved && (saved.result.conversationId === conversationId ||
    (saved.conversationId === undefined && conversationId === undefined)) ? saved : undefined;
  const receiptId = receipt?.id;
  const current = loaded?.id === conversationId ? loaded : undefined;
  const details = current?.details;
  const attachments = details?.attachments ?? [];
  const creativeEvents = (details?.creativeEvents ?? []).filter((event) => event.kind !== 'review');
  const feed = details?.feed;
  const busy = Boolean(active);
  const pending = active && active.conversationId === conversationId ? active : undefined;
  const relevantFailures = failures.filter((failure) => failure.conversationId === conversationId && failure.id !== recovered?.id);
  const turns = conversationTurns(details);
  if (receipt && !receipt.reconciled && current?.receiptId !== receipt.id) {
    const turn = savedTurn(receipt);
    if (!turns.some(({ id }) => id === turn.id)) turns.push(turn);
  } else if (receipt && current?.receiptId === receipt.id && 'consulted' in receipt.result) {
    const { messageId, consulted } = receipt.result;
    const turn = turns.find(({ id }) => id === messageId);
    if (turn && !turn.answer?.startsWith('Earlier findings are unavailable')) turn.consulted = consulted;
  }

  const loadHistory = useCallback(async (signal: AbortSignal) => {
    const res = await apiFetch('/api/assistant/conversations', { signal });
    if (!res.ok) throw new Error(await readError(res));
    const { conversations } = await res.json() as { conversations: ConversationSummary[] };
    if (!signal.aborted) setHistory(conversations);
  }, [apiFetch]);

  useEffect(() => {
    const control = new AbortController();
    void apiFetch('/api/assistant/status', { signal: control.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error('Assistant status unavailable');
        const next = await res.json() as AssistantStatus;
        if (!control.signal.aborted) setStatus(next);
      })
      .catch(() => { if (!control.signal.aborted) setError('Could not check whether the advisor is available.'); });
    return () => control.abort();
  }, [apiFetch]);

  useEffect(() => {
    const control = new AbortController();
    void loadHistory(control.signal).catch(() => {
      if (!control.signal.aborted) setError('Could not refresh conversation history.');
    });
    return () => control.abort();
  }, [loadHistory, saved?.id, revision]);

  useEffect(() => {
    if (!conversationId) {
      setOpening(false);
      return;
    }
    const control = new AbortController();
    const id = conversationId;
    setOpening(true);
    setError(null);
    setAttachmentPreview(undefined);
    void (async () => {
      try {
        const res = await apiFetch(`/api/assistant/conversations/${id}`, { signal: control.signal });
        if (!res.ok) throw new Error(await readError(res));
        const data = await res.json() as ConversationDetails;
        if (!control.signal.aborted) {
          setLoaded({ id, receiptId, details: data });
          if (receiptId) reconcile(receiptId);
        }
      } catch (failure) {
        if (!control.signal.aborted) setError(failure instanceof Error ? failure.message : 'Could not open that conversation.');
      } finally {
        if (!control.signal.aborted) setOpening(false);
      }
    })();
    return () => { control.abort(); };
  }, [apiFetch, conversationId, receiptId, revision, reconcile]);

  useEffect(() => {
    if (!receipt || conversationId || handoff) return;
    const next = new URLSearchParams(location.search);
    next.set('conversation', receipt.result.conversationId);
    acknowledgeStart();
    navigate(`/assistant?${next}`, { replace: true });
  }, [receipt, conversationId, handoff, location.search, acknowledgeStart, navigate]);

  useEffect(() => {
    if (typeof handoff?.draftQuestion === 'string' && consumed.current !== location.key) {
      consumed.current = location.key;
      setQuestion(handoff.draftQuestion);
      navigate(location.pathname + location.search, { replace: true, state: null });
      return;
    }
    if (handoff?.question === undefined || consumed.current === location.key || !status || busy) return;
    if (handoff.conversationId && handoff.conversationId !== current?.id) return;
    if (handoff.assetId && __MOCK_AUTH__ && canDraft) {
      setPhotoTask({ assetId: handoff.assetId, question: handoff.question, key: location.key });
    } else if (!status.available || !send({ text: handoff.question, conversationId: handoff.conversationId, feedEvaluationId: handoff.feedEvaluationId, mode })) {
      setQuestion(handoff.question);
    }
    consumed.current = location.key;
    navigate(location.pathname + location.search, { replace: true, state: null });
  }, [handoff, status, busy, current?.id, canDraft, send, mode, location, navigate]);

  const timeline = [...turns.map((turn) => ({ kind: 'saved' as const, turn })),
    ...relevantFailures.map((turn) => ({ kind: 'failed' as const, turn })),
    ...(pending ? [{ kind: 'pending' as const, turn: pending }] : []),
  ].sort((left, right) => Date.parse(left.turn.createdAt) - Date.parse(right.turn.createdAt));
  const latestId = timeline.at(-1)?.turn.id;
  useLayoutEffect(() => {
    if (latestId) end.current?.scrollIntoView({ block: 'end' });
  }, [latestId]);

  async function previewAttachment(file: DocumentAttachment) {
    if (attachmentPreview?.id === file.id) { setAttachmentPreview(undefined); return; }
    setDocumentBusy(true);
    setError(null);
    try {
      const response = await apiFetch(`/api/assistant/documents/${file.id}`);
      if (!response.ok) setError(await readError(response));
      else setAttachmentPreview({ id: file.id, excerpts: (await response.json()).excerpts });
    } finally { setDocumentBusy(false); }
  }

  async function manageAttachment(file: DocumentAttachment, action: 'remove' | 'delete') {
    if (!conversationId || busy || opening || documentBusy) return;
    if (action === 'delete' && !window.confirm('Delete the stored attachment extract? Findings that relied on it may be withheld.')) return;
    setDocumentBusy(true);
    setError(null);
    try {
      const response = await apiFetch(`/api/assistant/documents/${file.id}/manage`, { method: 'POST', body: { action } });
      if (!response.ok) setError(await readError(response));
      else { setAttachmentPreview(undefined); setRevision((value) => value + 1); }
    } catch { setError('Could not update the attachment.'); }
    finally { setDocumentBusy(false); }
  }

  const taskLink = (task?: string) => {
    const query = new URLSearchParams();
    if (conversationId) query.set('conversation', conversationId);
    if (task) query.set('mode', task);
    return query.size ? `/assistant?${query}` : '/assistant';
  };

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[minmax(0,1fr)_16rem]">
      <div className="min-w-0 space-y-4">
        <div>
          <h1 data-tour="advisor" className="text-4xl">{mode === 'brand_consistency' ? 'Brand consistency review' : mode === 'strategy' ? 'Marketing strategy' : 'P.I.P.A. · AI Advisor'}</h1>
          <p className="text-sm text-stone-600">
            Answers use The Pocket's approved brand rules, facts and strategy. Always check anything marked "Please confirm" before acting.
          </p>
          {conversationId && feed && <Link className="text-sm underline" to={`/feed-planner?${new URLSearchParams({ conversation: conversationId, ...(feed.layoutId ? { layout: feed.layoutId } : {}) })}`}>
            {feed.outdated ? 'Open the current Feed Planner arrangement' : 'Return to Feed Planner'}
          </Link>}
        </div>
        <nav aria-label="Advisor tasks" className="flex flex-wrap gap-2 text-sm">
          <Link to={taskLink()} className={secondaryButtonClass}>Conversation</Link>
          <Link to={taskLink('brand_consistency')} className={secondaryButtonClass}>Review brand consistency</Link>
          <Link to={taskLink('strategy')} className={secondaryButtonClass}>Explore marketing strategy</Link>
        </nav>
        {status?.provider === 'mock' && (
          <Alert kind="info">Practice mode: no AI service is connected, so answers are placeholders. Nothing is sent anywhere.</Alert>
        )}
        {__MOCK_AUTH__ && status?.provider === 'anthropic' && (
          <Alert kind="info">Live Claude evaluation is active. Use fictional material. Requests can incur charges.</Alert>
        )}
        {status && !status.available && <Alert kind="error">The assistant is not set up yet. An administrator needs to add the AI service key.</Alert>}
        {active && !pending && <p role="status" className="text-sm text-studio-muted">Advisor is responding in <Link className="underline"
          to={active.conversationId ? `/assistant?conversation=${active.conversationId}` : '/assistant'}>another conversation</Link>.</p>}

        {turns.length === 0 && !pending && relevantFailures.length === 0 && (
          <div className="flex flex-wrap gap-2">
            {EXAMPLES.map((q) => (
              <button key={q} className={secondaryButtonClass} onClick={() => setQuestion(q)}>
                {q}
              </button>
            ))}
          </div>
        )}

        {timeline.map((entry) => {
          if (entry.kind === 'pending') {
            const { turn } = entry;
            return <div key={turn.id} className="space-y-3">
              <UserMessage text={submittedText(turn)} photos={turn.photos} documents={turn.documents} />
              {turn.stopped
                ? <p role="status" className="text-sm text-studio-muted">The request may still finish. You can keep typing while Advisor receives the result.</p>
                : <div className="flex items-center gap-3">
                  <ThinkingBowl />
                  <button type="button" className="text-sm underline" onClick={stopWaiting}>Stop waiting</button>
                </div>}
            </div>;
          }
          if (entry.kind === 'failed') {
            const { turn } = entry;
            return <div key={turn.id} className="space-y-3">
              <UserMessage text={submittedText(turn)} photos={turn.photos} documents={turn.documents} />
              <Alert kind="error">
                <p>{turn.uncertain ? 'Delivery could not be confirmed.' : 'Advisor could not finish this request.'} {turn.error}</p>
                {turn.uncertain && <p className="mt-1">Check conversation history before retrying. The earlier request may already have run.</p>}
                <div className="mt-2 flex flex-wrap gap-3">
                  {turn.uncertain && <button type="button" className="underline" disabled={opening} onClick={() => setRevision((value) => value + 1)}>Check history</button>}
                  <button type="button" className="underline disabled:opacity-50" disabled={busy || opening || !status?.available || (Boolean(turn.photos?.length) && (!canDraft || !status.photoAdviceAvailable))}
                    onClick={() => {
                      if (turn.uncertain && !window.confirm('The earlier request may have run. Retrying can use another AI call. Retry this message?')) return;
                      send(turn, turn.id);
                    }}>Retry message</button>
                  <button type="button" className="underline disabled:opacity-50" disabled={busy || !!question || draftAttachments}
                    title={question || draftAttachments ? 'Finish your current draft before editing this message.' : undefined}
                    onClick={() => {
                      setQuestion(turn.text);
                      setRecovered(turn);
                    }}>Edit message</button>
                </div>
              </Alert>
            </div>;
          }
          const t = entry.turn;
          const sources = t.sources ?? [];
          return <div key={t.id} className="space-y-3">
            <UserMessage text={t.question} photos={t.photos} documents={t.documents} />
            {t.review && conversationId && <CreativeEntry event={t.review} conversation={conversationId} />}
            {t.answer !== undefined && <div className="max-w-prose rounded-lg bg-white p-4 shadow-sm ring-1 ring-stone-200">
              <ResponseMarkdown text={t.answer} />
              <details className="mt-3 text-sm">
                <summary className="cursor-pointer font-medium">
                  {sources.length > 0 ? `Approved sources (${sources.length})` : 'Source status'}
                </summary>
                {sources.length === 0 && <p className="mt-2 text-xs text-studio-muted">No approved source was cited for this reply.</p>}
                {sources.length > 0 && <ul className="mt-2 space-y-2">{sources.map((source) => (
                  <li key={source.versionId} className="rounded border border-studio-linen p-2">
                    <span className="font-medium">{source.title}</span>
                    <p className="break-all text-xs text-studio-muted">{kindName(source.kind)} · Version {source.versionId}</p>
                    {source.quotes.map((quote, index) => (
                      <blockquote key={index} className="mt-1 border-l-2 border-studio-linen pl-2 text-xs">{quote}</blockquote>
                    ))}
                  </li>
                ))}</ul>}
                {t.consulted && t.consulted.length > 0 && <div className="mt-2 text-xs text-studio-muted">
                  <p>Approved knowledge consulted</p>
                  <ul className="mt-1 list-disc pl-5">{t.consulted.map((source, index) => (
                    <li key={index}>{source.title} ({kindName(source.kind)}{source.core ? ', brand core' : ''})</li>
                  ))}</ul>
                </div>}
                <p className="mt-2 text-xs text-studio-muted">Staff uploads are working evidence. General suggestions may need confirmation.</p>
              </details>
              {canDraft && (
                <Link to="/create" state={{ topic: t.question.slice(0, 1000) }} className="mt-3 inline-block text-sm underline underline-offset-4">
                  Draft content from this question
                </Link>
              )}
            </div>}
          </div>;
        })}

        {creativeEvents.length > 0 && <div className="space-y-3">
          <h2 className="font-semibold">Creative work in this conversation</h2>
          {mode === 'brand_consistency' && canDraft && <Link className={secondaryButtonClass} to="/create">Open content drafting</Link>}
          {[...creativeEvents].reverse().map((event) => <CreativeEntry key={event.id} event={event} conversation={conversationId!} />)}
        </div>}
        {mode === 'brand_consistency' && canDraft && !creativeEvents.length && turns.some((turn) => turn.review) &&
          <Link className={secondaryButtonClass} to="/create">Open content drafting</Link>}
        {error && <Alert kind="error">{error}</Alert>}
        <Composer value={question} onChange={setQuestion} pending={busy} autoFocus documentAction recovered={recovered}
          onAttachmentsChange={setDraftAttachments}
          attachmentTools={canDraft && Boolean(status?.photoAdviceAvailable)}
          disabled={opening || documentBusy || !status?.available || Boolean(conversationId && !details && !receipt)}
          onSend={(input) => {
            const from = params.get('from');
            const through = params.get('through');
            if (recovered?.uncertain && !window.confirm('The earlier request may have run. Sending this edited message can use another AI call. Continue?')) return false;
            const accepted = send({ ...input, conversationId, mode, feedEvaluationId: recovered?.feedEvaluationId,
              performanceWindow: mode === 'strategy' && from ? { from, through: through ?? '' } : undefined,
              structuredReview: !attachments.some((file) => file.state === 'active') }, recovered?.id);
            if (accepted) setRecovered(undefined);
            return accepted;
          }} />
        <div ref={end} />
        {(conversationId || question || photoTask) && <button type="button" className={secondaryButtonClass} disabled={busy || opening || draftAttachments} onClick={() => {
          setError(null);
          setQuestion('');
          setLoaded(undefined);
          setAttachmentPreview(undefined);
          if (conversationId) navigate('/assistant', { replace: true });
          setPhotoTask(undefined);
          setRecovered(undefined);
        }}>New conversation</button>}
      </div>

      {__MOCK_AUTH__ && canDraft && <details key={photoTask?.key} open={photoTask ? true : undefined} className="order-last rounded-lg border border-studio-linen bg-studio-pearl p-4 xl:col-span-2">
        <summary className="cursor-pointer font-semibold">Photos in AI Advisor</summary>
        <div className="mt-4"><VisualWorkspace advisor conversationId={conversationId} initialAssetId={photoTask?.assetId} initialPrompt={photoTask?.question} /></div>
      </details>}
      <aside className="self-start space-y-2 rounded-xl border border-stone-200 bg-white p-4">
        <AdvisorPreferences />
        {conversationId && attachments.length > 0 && <details open className="rounded-md border border-studio-linen p-3 text-sm">
          <summary className="cursor-pointer font-semibold">Conversation documents</summary>
          <ul className="mt-2 space-y-3">
            {attachments.map((file) => <li key={file.id}>
              <p className="break-all font-semibold">{file.name ?? 'Unavailable document'}</p>
              <p className="capitalize text-studio-muted">{file.format?.toUpperCase() ?? 'Text'} · {file.state}</p>
              <div className="flex flex-wrap gap-2">
                {(file.state === 'active' || file.state === 'removed') && <button type="button" className="underline"
                  aria-expanded={attachmentPreview?.id === file.id} disabled={documentBusy || busy}
                  onClick={() => void previewAttachment(file)}>{attachmentPreview?.id === file.id ? 'Hide extract' : 'View extract'}</button>}
                {file.state === 'active' && <button type="button" className="underline" disabled={documentBusy || busy}
                  onClick={() => void manageAttachment(file, 'remove')}>Remove from context</button>}
                {(file.state === 'active' || file.state === 'removed') && <button type="button" className="underline" disabled={documentBusy || busy}
                  onClick={() => void manageAttachment(file, 'delete')}>Delete attachment</button>}
              </div>
              {attachmentPreview?.id === file.id && <dl className="mt-2 space-y-2 border-l border-studio-taupe pl-2">
                {attachmentPreview.excerpts.map((excerpt, index) => <div key={index}>
                  <dt className="font-semibold">{excerpt.location}</dt>
                  <dd className="whitespace-pre-wrap break-words">{excerpt.text}</dd>
                </div>)}
              </dl>}
            </li>)}
          </ul>
          <p className="mt-2 text-xs text-studio-muted">Earlier messages remain visible after removing or deleting documents.</p>
        </details>}
        {conversationId && <AdvisorFeedback key={conversationId} conversationId={conversationId} />}
        <h2 className="text-sm font-medium text-stone-600">Your recent conversations</h2>
        {history.length === 0 && <p className="text-sm text-stone-500">None yet.</p>}
        <ul className="space-y-1">
          {history.map((c) => (
            <li key={c.id}>
              <button
                className={`w-full truncate rounded px-2 py-1 text-left text-sm hover:bg-stone-100 ${c.id === conversationId ? 'bg-stone-200' : ''}`}
                aria-current={c.id === conversationId ? 'true' : undefined}
                disabled={busy || opening || Boolean(recovered)}
                onClick={() => {
                  const next = new URLSearchParams(location.search);
                  if (c.id === conversationId) setRevision((value) => value + 1);
                  next.set('conversation', c.id);
                  navigate(`/assistant?${next}`);
                }}
              >
                {c.title}
              </button>
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}

function UserMessage({ text, photos, documents }: AdvisorInput) {
  return <div className="ml-auto max-w-prose space-y-2 rounded-lg bg-stone-900 px-4 py-2 text-white">
    <p className="whitespace-pre-wrap break-words">{text}</p>
    {!!documents?.length && <ul aria-label="Submitted documents" className="flex flex-wrap gap-2 text-sm">
      {documents.map((file) => <li key={file.id} className="break-all rounded border border-stone-500 px-2 py-1">{file.name ?? 'Unavailable document'}</li>)}
    </ul>}
    {!!photos?.length && <ol aria-label="Submitted photos" className="flex flex-wrap gap-2 text-sm">
      {photos.map((photo, index) => <PhotoAttachment key={photo.id} photo={photo} index={index} />)}
    </ol>}
  </div>;
}

function CreativeEntry({ event, conversation }: { event: CreativeEvent; conversation: string }) {
  const { payload, assetIds, kind } = event;
  const review = payload.review;
  const recommended = review?.recommendedSubject ?? (assetIds.length === 1 ? 1 : undefined);
  const asset = kind === 'derivative' ? assetIds[1] : kind === 'recommendation' || review?.renderedEvidence ? assetIds[0] : recommended && assetIds[recommended - 1];
  const label = kind === 'review' ? (payload.mode === 'brand_consistency' ? 'Photo brand review' : 'Photo review') : kind === 'recommendation' ? 'Editing recommendation' : 'Saved edited copy';
  return <section className="space-y-2 rounded-xl border border-studio-ivory bg-studio-pearl p-4 text-sm">
    <h3 className="font-semibold">{label}</h3>
    {payload.request && kind !== 'review' && <p className="whitespace-pre-wrap">{payload.request}</p>}
    {payload.simulated && <p className="text-studio-muted">Simulated result · No visual judgment was made.</p>}
    {review && <CreativeAssessment review={review} compact />}
    {review?.renderedEvidence && <p className="text-xs text-studio-muted">
      Reviewed the rendered edit{review.renderedEvidence.comparedWithSource ? ' alongside its source' : ''}.
    </p>}
    {review?.approvedKnowledge?.length ? <div>
      <h4 className="font-semibold">Approved standards referenced</h4>
      <ul className="list-disc pl-5">{review.approvedKnowledge.map((source) => <li key={source.versionId}>{source.title}</li>)}</ul>
    </div> : null}
    {payload.rationale && <p>{payload.rationale}</p>}
    {kind === 'derivative' && <p>{payload.labels?.[0]}</p>}
    {asset && <Link className="inline-block underline underline-offset-4"
      to={`/visual?asset=${asset}&conversation=${conversation}&event=${event.id}`}>
      {kind === 'derivative' ? 'Reopen edited copy' : review?.renderedEvidence ? 'Reopen reviewed recipe'
        : payload.recipe || review?.suggestedRecipe ? 'Preview recommended edit in Visual Studio' : 'Open in Visual Studio'}
    </Link>}
    {asset && !review?.renderedEvidence && review?.styles?.map((style, index) => <Link key={style.name} className="block underline underline-offset-4"
      to={`/visual?asset=${asset}&conversation=${conversation}&event=${event.id}&style=${index}`}>
      Preview {style.name}
    </Link>)}
  </section>;
}
