import { takeDocuments } from '../advisor/document-handoff';
import { Composer } from '../advisor/Composer';
import { AdvisorFeedback, AdvisorPreferences } from '../visual/AdvisorMemory';
import { Link, useLocation, useNavigate } from 'react-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { KNOWLEDGE_KIND_LABELS, type AskResponse, type DocumentAttachment, type DocumentBlock, type AssistantStatus, type KnowledgeKind, type SourceRef } from '@the-pocket/shared';
import { readError, useAuth } from '../auth';
import { Alert, secondaryButtonClass } from '../ui';
import { VisualWorkspace } from './VisualStudio';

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
  const handoff = location.state as { question?: string; assetId?: string; documentKey?: string; feedEvaluationId?: string } | null;
  const params = new URLSearchParams(location.search);
  const selectedMode = params.get('mode');
  const mode = selectedMode === 'strategy' || selectedMode === 'brand_consistency' ? selectedMode : undefined;
  const { apiFetch, me } = useAuth();
  const canDraft = me?.capabilities.includes('content.draft') ?? false;
  const [status, setStatus] = useState<AssistantStatus | null>(null);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [conversationId, setConversationId] = useState<string | undefined>();
  const [question, setQuestion] = useState('');
  const [handoffDocuments, setHandoffDocuments] = useState<DocumentAttachment[]>();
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

  const loadAttachments = useCallback(async (id: string, signal?: AbortSignal) => {
    const response = await apiFetch(`/api/assistant/conversations/${id}`, { signal });
    if (response.ok && !signal?.aborted) {
      const value = await response.json() as { attachments?: DocumentAttachment[] };
      if (!signal?.aborted) setAttachments(value.attachments ?? []);
    }
  }, [apiFetch]);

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

  async function manageAttachment(file: DocumentAttachment, action: 'remove' | 'delete') {
    if (!conversationId || busy || opening || documentBusy) return;
    if (action === 'delete' && !window.confirm('Delete the stored attachment extract? Earlier messages will remain in this conversation.')) return;
    setDocumentBusy(true);
    setError(null);
    try {
      const response = await apiFetch(`/api/assistant/documents/${file.id}/manage`, { method: 'POST', body: { action } });
      if (!response.ok) setError(await readError(response));
      else { setAttachmentPreview(undefined); await loadAttachments(conversationId); }
    } catch { setError('Could not update the attachment.'); }
    finally { setDocumentBusy(false); }
  }

  async function openConversation(id: string) {
    if (busy || opening) return;
    setOpening(true);
    setError(null);
    try {
      const res = await apiFetch(`/api/assistant/conversations/${id}`);
      if (!res.ok) return setError(await readError(res));
      const { messages } = (await res.json()) as { messages: { role: string; content: string; sources: SourceRef[] }[] };
      const restored: Turn[] = [];
      for (let i = 0; i + 1 < messages.length; i += 2) {
        restored.push({ question: messages[i]!.content, answer: messages[i + 1]!.content, sources: messages[i + 1]!.sources ?? [] });
      }
      setTurns(restored);
      setConversationId(id);
    } catch {
      setError('Could not open that conversation. Try again.');
    } finally {
      setOpening(false);
    }
  }

  const submit = useCallback(async (text: string, id?: string, documents?: DocumentAttachment[], feedEvaluationId?: string) => {
    if (request.current || text.trim().length < 3) return;
    const controller = new AbortController();
    request.current = controller;
    setQuestion(text);
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch('/api/assistant/ask', {
        method: 'POST', body: { question: text, conversationId: id, feedEvaluationId, documentIds: documents?.map((file) => file.id), documentPrivacyConfirmed: documents?.length ? true : undefined, mode }, signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      if (!res.ok) return setError(await readError(res));
      const out = (await res.json()) as AskResponse;
      if (controller.signal.aborted) return;
      setTurns((previous) => [...previous, { question: text, answer: out.answer, sources: out.sources, consulted: out.consulted }]);
      setConversationId(out.conversationId);
      if (documents?.length) {
        setHandoffDocuments(undefined);
        if (id) void loadAttachments(id, controller.signal);
      }
      setQuestion((current) => current === text ? '' : current);
      if (!id) void loadHistory().catch(() => setError('The reply was saved, but the history could not refresh.'));
    } catch {
      if (!controller.signal.aborted) setError('Could not send the question. Try again.');
    } finally {
      if (request.current === controller) {
        request.current = null;
        setBusy(false);
      }
    }
  }, [apiFetch, loadHistory, mode, loadAttachments]);

  useEffect(() => () => request.current?.abort(), []);

  useEffect(() => {
    if (!handoff?.question || consumed.current === location.key) return;
    if (!handoff.assetId && !status) return;
    consumed.current = location.key;
    const files = takeDocuments(handoff.documentKey);
    if (files) setHandoffDocuments(files);
    if (handoff.assetId && __MOCK_AUTH__ && canDraft) {
      setPhotoTask({ assetId: handoff.assetId, question: handoff.question, key: location.key });
    } else if (status?.available) {
      void submit(handoff.question, undefined, files, handoff.feedEvaluationId);
    } else {
      setQuestion(handoff.question);
    }
    navigate(location.pathname + location.search, { replace: true, state: null });
  }, [handoff, status, location.key, location.pathname, location.search, navigate, submit, canDraft]);

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_16rem]">
      <div className="space-y-4">
        <div>
          <h1 className="text-2xl font-semibold">{mode === 'brand_consistency' ? 'Brand consistency review' : mode === 'strategy' ? 'Marketing strategy' : 'AI Advisor'}</h1>
          <p className="text-sm text-stone-600">
            Answers use The Pocket's approved brand rules, facts and strategy. Always check anything marked "Please confirm" before acting.
          </p>
        </div>
        <nav aria-label="Advisor tasks" className="flex flex-wrap gap-2 text-sm">
          <Link to="/assistant" className={secondaryButtonClass}>Conversation</Link>
          <Link to="/assistant?mode=brand_consistency" className={secondaryButtonClass}>Review brand consistency</Link>
          <Link to="/assistant?mode=strategy" className={secondaryButtonClass}>Explore marketing strategy</Link>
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
              <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{t.answer}</p>
              {t.sources.length > 0 ? (
                <details className="mt-3 text-sm" open>
                  <summary className="cursor-pointer font-medium">Sources ({t.sources.length})</summary>
                  <ul className="mt-2 space-y-2">
                    {t.sources.map((s) => (
                      <li key={s.versionId} className="rounded border border-stone-200 p-2">
                        <span className="font-medium">{s.title}</span> <span className="text-xs text-stone-500">· {kindName(s.kind)}</span>
                        {s.quotes.map((q, j) => (
                          <blockquote key={j} className="mt-1 border-l-2 border-stone-300 pl-2 text-xs text-stone-600">
                            {q}
                          </blockquote>
                        ))}
                      </li>
                    ))}
                  </ul>
                </details>
              ) : (
                <p className="mt-3 text-xs text-stone-500">No approved source was cited. Treat this as general advice.</p>
              )}
              {canDraft && (
                <Link to="/create" state={{ topic: t.question.slice(0, 1000) }} className="mt-3 inline-block text-sm underline underline-offset-4">
                  Draft content from this question
                </Link>
              )}
              {t.consulted && t.consulted.length > 0 && (
                <details className="mt-2 text-xs text-stone-500">
                  <summary className="cursor-pointer">What the assistant was given ({t.consulted.length})</summary>
                  <ul className="mt-1 list-disc pl-5">
                    {canDraft && (
                <Link to="/create" state={{ topic: t.question.slice(0, 1000) }} className="mt-3 inline-block text-sm underline underline-offset-4">
                  Draft content from this question
                </Link>
              )}
              {t.consulted.map((c, j) => (
                      <li key={j}>
                        {c.title} ({kindName(c.kind)}
                        {c.core ? ', brand core' : ''})
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
          </div>
        ))}

        {error && <Alert kind="error">{error}</Alert>}
        {!busy && handoffDocuments?.length && <div className="flex flex-wrap items-center gap-2 text-sm">
          <span>Ready to retry with {handoffDocuments.map((file) => file.name).join(', ')}.</span>
          <button type="button" className="underline" onClick={() => setHandoffDocuments(undefined)}>Remove pending documents</button>
        </div>}
        <Composer value={question} onChange={setQuestion} pending={busy} autoFocus
          attachmentTools={__MOCK_AUTH__ && canDraft} disabled={opening || documentBusy || !status?.available}
          onSend={(text, photo, documents) => {
            if (photo) {
              setPhotoTask({ assetId: photo.id, question: text, key: crypto.randomUUID() });
              setQuestion('');
            } else void submit(text, conversationId, documents ?? handoffDocuments);
          }}>
          {busy && <button type="button" className="text-sm underline" onClick={() => request.current?.abort()}>Cancel response display</button>}
        </Composer>
        {(conversationId || question || photoTask) && <button type="button" className={secondaryButtonClass} disabled={busy || opening} onClick={() => {
          setError(null);
          setQuestion('');
          setTurns([]);
          setConversationId(undefined);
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
                onClick={() => void openConversation(c.id)}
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
