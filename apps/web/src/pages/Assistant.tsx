import { ResponseMarkdown } from '../advisor/ResponseMarkdown';
import { takeDocuments } from '../advisor/document-handoff';
import { Composer, PhotoAttachment } from '../advisor/Composer';
import { AdvisorFeedback, AdvisorPreferences } from '../visual/AdvisorMemory';
import { Link, useLocation, useNavigate } from 'react-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { advisorAttachmentLabel, advisorMessageIssue, KNOWLEDGE_KIND_LABELS, type AskResponse, type CreativeEvent, type DocumentAttachment, type DocumentBlock, type AssistantStatus, type KnowledgeKind, type SourceRef } from '@the-pocket/shared';
import { readError, useAuth } from '../auth';
import { Alert, secondaryButtonClass } from '../ui';
import { VisualWorkspace } from './VisualStudio';

// Preserve structured review for requests in its tighter size range.
const fitsPhotoReview = (text: string) => text.length >= 3 && text.length <= 2000;

interface Turn {
  question: string;
  answer: string;
  sources: SourceRef[];
  consulted?: AskResponse['consulted'];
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
  messages: { role: string; content: string; sources: SourceRef[] }[];
}

const EXAMPLES = [
  'What should we promote this week for locals?',
  'How should we describe the patio to visitors?',
  'Give me three Instagram ideas for a wine dinner.',
  'How can we get more referrals from the Inn and hotels?',
];

const kindName = (k: string) => KNOWLEDGE_KIND_LABELS[k as KnowledgeKind]?.name ?? k;

export function Assistant() {
  const location = useLocation();
  const navigate = useNavigate();
  const handoff = location.state as { question?: string; assetId?: string; photoIds?: string[]; documentKey?: string; conversationId?: string; feedEvaluationId?: string } | null;
  const params = new URLSearchParams(location.search);
  const selectedMode = params.get('mode');
  const mode = selectedMode === 'strategy' || selectedMode === 'brand_consistency' ? selectedMode : undefined;
  const { apiFetch, me } = useAuth();
  const canDraft = me?.capabilities.includes('content.draft') ?? false;
  const [status, setStatus] = useState<AssistantStatus | null>(null);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [conversationId, setConversationId] = useState<string | undefined>();
  const [feed, setFeed] = useState<{ layoutId: string | null; outdated?: boolean }>();
  const [question, setQuestion] = useState('');
  const [handoffDocuments, setHandoffDocuments] = useState<DocumentAttachment[]>();
  const [creativeEvents, setCreativeEvents] = useState<CreativeEvent[]>([]);
  const [photoTask, setPhotoTask] = useState<{ assetId: string; question: string; key: string }>();
  const request = useRef<AbortController | null>(null);
  const consumed = useRef<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attachments, setAttachments] = useState<DocumentAttachment[]>([]);
  const [attachmentPreview, setAttachmentPreview] = useState<{ id: string; excerpts: DocumentBlock[] }>();
  const [documentBusy, setDocumentBusy] = useState(false);
  const [history, setHistory] = useState<ConversationSummary[]>([]);

  const loadHistory = useCallback(async () => {
    const res = await apiFetch('/api/assistant/conversations');
    if (!res.ok) throw new Error(await readError(res));
    setHistory(((await res.json()) as { conversations: ConversationSummary[] }).conversations);
  }, [apiFetch]);

  useEffect(() => {
    void apiFetch('/api/assistant/status')
      .then(async (res) => {
        if (!res.ok) throw new Error('Assistant status unavailable');
        setStatus((await res.json()) as AssistantStatus);
      })
      .catch(() => setError('Could not check whether the advisor is available.'));
    void loadHistory().catch(() => setError('Could not load conversation history.'));
  }, [apiFetch, loadHistory, mode]);

  const setConversationDetails = useCallback((details: ConversationDetails) => {
    setFeed(details.feed);
    setAttachments(details.attachments ?? []);
    setCreativeEvents(details.creativeEvents ?? []);
  }, []);

  const loadAttachments = useCallback(async (id: string, signal?: AbortSignal) => {
    const response = await apiFetch(`/api/assistant/conversations/${id}`, { signal });
    if (response.ok && !signal?.aborted) {
      const details = (await response.json()) as ConversationDetails;
      if (!signal?.aborted) setConversationDetails(details);
    }
  }, [apiFetch, setConversationDetails]);

  useEffect(() => {
    if (!conversationId) return;
    const control = new AbortController();
    void loadAttachments(conversationId, control.signal);
    return () => control.abort();
  }, [conversationId, loadAttachments]);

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

  const openConversation = useCallback(async (id: string) => {
    if (request.current) return;
    setOpening(true);
    setError(null);
    try {
      const res = await apiFetch(`/api/assistant/conversations/${id}`);
      if (!res.ok) return setError(await readError(res));
      const details = (await res.json()) as ConversationDetails;
      const { messages } = details;
      const restored: Turn[] = [];
      for (let i = 0; i + 1 < messages.length; i += 2) {
        restored.push({ question: messages[i]!.content, answer: messages[i + 1]!.content, sources: messages[i + 1]!.sources ?? [] });
      }
      setTurns(restored);
      setConversationDetails(details);
      setConversationId(id);
    } catch {
      setError('Could not open that conversation. Try again.');
    } finally {
      setOpening(false);
    }
  }, [apiFetch, setConversationDetails]);

  async function manageAttachment(file: DocumentAttachment, action: 'remove' | 'delete') {
    if (!conversationId || busy || opening || documentBusy) return;
    if (action === 'delete' && !window.confirm('Delete the stored attachment extract? Findings that relied on it may be withheld.')) return;
    setDocumentBusy(true);
    setError(null);
    try {
      const response = await apiFetch(`/api/assistant/documents/${file.id}/manage`, { method: 'POST', body: { action } });
      if (!response.ok) setError(await readError(response));
      else { setAttachmentPreview(undefined); await openConversation(conversationId); }
    } catch { setError('Could not update the attachment.'); }
    finally { setDocumentBusy(false); }
  }

  const requestedConversation = params.get('conversation');
  useEffect(() => {
    if (requestedConversation && !request.current) void openConversation(requestedConversation);
  }, [requestedConversation, openConversation]);

  const submitPhotos = useCallback(async (text: string, ids: string[], id?: string) => {
    if (request.current) return false;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setQuestion(text);
    setError(null);
    try {
      const response = await apiFetch('/api/visual/review', { method: 'POST', signal: controller.signal,
        body: { ids, request: text, conversationId: id, startConversation: !id, privacyConfirmed: true, mode: mode === 'brand_consistency' ? mode : undefined } });
      if (!response.ok) { setError(await readError(response)); return false; }
      const { conversationId: thread } = await response.json() as { conversationId: string };
      if (controller.signal.aborted) return false;
      setConversationId(thread);
      if (!id) navigate(`/assistant?conversation=${thread}${mode ? `&mode=${mode}` : ''}`, { replace: true });
      setQuestion((current) => current === text ? '' : current);
      await Promise.all([loadAttachments(thread, controller.signal), loadHistory()]);
      return true;
    } catch {
      if (!controller.signal.aborted) setError('Could not send the photo review. Try again.');
      return false;
    } finally {
      request.current = null;
      setBusy(false);
    }
  }, [apiFetch, loadAttachments, loadHistory, mode, navigate]);

  const submit = useCallback(async (text: string, id?: string, documents?: DocumentAttachment[], feedEvaluationId?: string, photoIds?: string[]) => {
    if (request.current || advisorMessageIssue(text, Boolean(documents?.length || photoIds?.length))) return false;
    const controller = new AbortController();
    request.current = controller;
    setQuestion(text);
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch('/api/assistant/ask', {
        method: 'POST', body: { question: text, conversationId: id, feedEvaluationId, photoIds, photoPrivacyConfirmed: photoIds?.length ? true : undefined,
          performanceWindow: mode === 'strategy' && new URLSearchParams(location.search).has('from') ? {
            from: new URLSearchParams(location.search).get('from'), through: new URLSearchParams(location.search).get('through'),
          } : undefined, documentIds: documents?.map((file) => file.id), documentPrivacyConfirmed: documents?.length ? true : undefined, mode }, signal: controller.signal,
      });
      if (controller.signal.aborted) return false;
      if (!res.ok) { setError(await readError(res)); return false; }
      const out = (await res.json()) as AskResponse;
      if (controller.signal.aborted) return false;
      setTurns((previous) => [...previous, { question: text || advisorAttachmentLabel(Boolean(documents?.length), Boolean(photoIds?.length)), answer: out.answer, sources: out.sources, consulted: out.consulted }]);
      setConversationId(out.conversationId);
      if (!id) {
        const next = new URLSearchParams(location.search);
        next.set('conversation', out.conversationId);
        navigate(`/assistant?${next}`, { replace: true });
      }
      if (feedEvaluationId && id) void loadAttachments(id, controller.signal);
      if (documents?.length) {
        setHandoffDocuments(undefined);
        if (id) void loadAttachments(id, controller.signal);
      }
      setQuestion((current) => current === text ? '' : current);
      if (!id) void loadHistory().catch(() => setError('The reply was saved, but the history could not refresh.'));
      return true;
    } catch {
      if (!controller.signal.aborted) setError('Could not send the question. Try again.');
      return false;
    } finally {
      if (request.current === controller) {
        request.current = null;
        setBusy(false);
      }
    }
  }, [apiFetch, loadHistory, mode, loadAttachments, location.search, navigate]);

  useEffect(() => () => request.current?.abort(), []);

  useEffect(() => {
    if (handoff?.question === undefined || consumed.current === location.key || (handoff.conversationId && handoff.conversationId !== conversationId)) return;
    if (!handoff.assetId && !handoff.photoIds?.length && !status) return;
    consumed.current = location.key;
    const files = takeDocuments(handoff.documentKey);
    if (files) setHandoffDocuments(files);
    if (handoff.photoIds?.length && (files?.length || !fitsPhotoReview(handoff.question)) && canDraft) {
      void submit(handoff.question, handoff.conversationId, files, handoff.feedEvaluationId, handoff.photoIds);
    } else if (handoff.photoIds?.length && canDraft) {
      void submitPhotos(handoff.question, handoff.photoIds);
    } else if (handoff.assetId && __MOCK_AUTH__ && canDraft) {
      setPhotoTask({ assetId: handoff.assetId, question: handoff.question, key: location.key });
    } else if (status?.available) {
      void submit(handoff.question, handoff.conversationId, files, handoff.feedEvaluationId);
    } else {
      setQuestion(handoff.question);
    }
    navigate(location.pathname + location.search, { replace: true, state: null });
  }, [handoff, status, location.key, location.pathname, location.search, navigate, submit, submitPhotos, canDraft, conversationId]);

  const taskLink = (task?: string) => {
    const query = new URLSearchParams();
    if (conversationId) query.set('conversation', conversationId);
    if (task) query.set('mode', task);
    return query.size ? `/assistant?${query}` : '/assistant';
  };

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_16rem]">
      <div className="space-y-4">
        <div>
          <h1 className="text-2xl font-semibold">{mode === 'brand_consistency' ? 'Brand consistency review' : mode === 'strategy' ? 'Marketing strategy' : 'AI Advisor'}</h1>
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

        {turns.length === 0 && (
          <div className="flex flex-wrap gap-2">
            {EXAMPLES.map((q) => (
              <button key={q} className={secondaryButtonClass} onClick={() => setQuestion(q)}>
                {q}
              </button>
            ))}
          </div>
        )}

        {turns.map((t, i) => (
          <div key={i} className="space-y-3">
            <p className="ml-auto max-w-prose break-words rounded-lg bg-stone-900 px-4 py-2 text-white">{t.question}</p>
            <div className="max-w-prose rounded-lg bg-white p-4 shadow-sm ring-1 ring-stone-200">
              <ResponseMarkdown text={t.answer} />
              <details className="mt-3 text-sm">
                <summary className="cursor-pointer font-medium">
                  {t.sources.length > 0 ? `Approved sources (${t.sources.length})` : 'Source status'}
                </summary>
                {t.sources.length === 0 && <p className="mt-2 text-xs text-studio-muted">No approved source was cited for this reply.</p>}
                {t.sources.length > 0 && <ul className="mt-2 space-y-2">{t.sources.map((source) => (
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
            </div>
          </div>
        ))}

        {creativeEvents.length > 0 && <div className="space-y-3">
          <h2 className="font-semibold">Creative work in this conversation</h2>
          {mode === 'brand_consistency' && canDraft && <Link className={secondaryButtonClass} to="/create">Open content drafting</Link>}
          {[...creativeEvents].reverse().map((event) => <CreativeEntry key={event.id} event={event} conversation={conversationId!} />)}
        </div>}
        {error && <Alert kind="error">{error}</Alert>}
        {!busy && handoffDocuments?.length && <div className="flex flex-wrap items-center gap-2 text-sm">
          <span>Ready to retry with {handoffDocuments.map((file) => file.name).join(', ')}.</span>
          <button type="button" className="underline" onClick={() => setHandoffDocuments(undefined)}>Remove pending documents</button>
        </div>}
        <Composer value={question} onChange={setQuestion} pending={busy} autoFocus documentAction
          attachmentTools={canDraft && Boolean(status?.photoAdviceAvailable)} disabled={opening || documentBusy || !status?.available}
          hasPendingDocuments={Boolean(handoffDocuments?.length)}
          onSend={(text, photoIds, documents) => {
            const files = documents ?? handoffDocuments;
            if (photoIds && fitsPhotoReview(text)
              && !files?.length && !attachments.some((file) => file.state === 'active')) {
              return submitPhotos(text, photoIds, conversationId);
            }
            return submit(text, conversationId, files, undefined, photoIds);
          }}>
          {busy && <button type="button" className="text-sm underline" onClick={() => request.current?.abort()}>Cancel response display</button>}
        </Composer>
        {(conversationId || question || photoTask) && <button type="button" className={secondaryButtonClass} disabled={busy || opening} onClick={() => {
          setError(null);
          setQuestion('');
          setTurns([]);
          setConversationId(undefined);
          setFeed(undefined);
          setCreativeEvents([]);
          if (requestedConversation) navigate('/assistant', { replace: true });
          setPhotoTask(undefined);
          setHandoffDocuments(undefined);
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
                disabled={busy || opening}
                onClick={() => {
                  const next = new URLSearchParams(location.search);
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

function CreativeEntry({ event, conversation }: { event: CreativeEvent; conversation: string }) {
  const { payload, assetIds, kind } = event;
  const review = payload.review;
  const recommended = review?.recommendedSubject ?? (assetIds.length === 1 ? 1 : undefined);
  const asset = kind === 'derivative' ? assetIds[1] : kind === 'recommendation' ? assetIds[0] : recommended && assetIds[recommended - 1];
  const label = kind === 'review' ? (payload.mode === 'brand_consistency' ? 'Photo brand review' : 'Photo review') : kind === 'recommendation' ? 'Editing recommendation' : 'Saved edited copy';
  return <section className="space-y-2 rounded-xl border border-studio-ivory bg-studio-pearl p-4 text-sm">
    <h3 className="font-semibold">{label}</h3>
    {payload.request && <p className="whitespace-pre-wrap">{payload.request}</p>}
    {payload.simulated && <p className="text-studio-muted">Simulated result · No visual judgment was made.</p>}
    {kind === 'review' && <ol className="flex flex-wrap gap-2">{assetIds.map((id, index) =>
      <PhotoAttachment key={id} photo={{ id, label: payload.labels?.[index] ?? 'Photo' }} index={index} />)}</ol>}
    {review && <ul className="list-disc space-y-1 pl-5">
      {[...review.observations, ...review.brandConsiderations, ...review.recommendations, ...review.verify].map((note, index) => <li key={index}>{note}</li>)}
      {review.findings?.map((item) => <li key={item.subject}>Photo {item.subject} · {item.composition} · {item.lighting} · {item.brandAlignment}</li>)}
    </ul>}
    {review?.approvedKnowledge?.length ? <div>
      <h4 className="font-semibold">Approved standards referenced</h4>
      <ul className="list-disc pl-5">{review.approvedKnowledge.map((source) => <li key={source.versionId}>{source.title}</li>)}</ul>
    </div> : null}
    {payload.rationale && <p>{payload.rationale}</p>}
    {kind === 'derivative' && <p>{payload.labels?.[0]}</p>}
    {asset && <Link className="inline-block underline underline-offset-4"
      to={`/visual?asset=${asset}&conversation=${conversation}&event=${event.id}`}>
      {kind === 'derivative' ? 'Reopen edited copy' : payload.recipe || review?.suggestedRecipe ? 'Preview recommended edit in Visual Studio' : 'Open in Visual Studio'}
    </Link>}
  </section>;
}
