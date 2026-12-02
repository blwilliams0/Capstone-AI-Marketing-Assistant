import { captureDockOrigin, dockArtwork } from '../onboarding/pipa-orb/dock-motion';
import { PipaGlass, orbAsset } from '../onboarding/pipa-orb/PipaGlass';
import { advisorSuggestions, conversationLabel } from '../advisor/conversationPresentation';
import { PipaResponse } from '../advisor/PipaResponse';
import { WrittenAnswer } from '../advisor/WrittenAnswer';
import { KnowledgeProposal } from '../advisor/KnowledgeProposal';
import { useAdvisorScroll } from '../advisor/useAdvisorScroll';
import { CreativeAssessment } from '../visual/CreativeAssessment';
import { Composer, PhotoAttachment, ThinkingBowl } from '../advisor/Composer';
import { advisorResumeMs, freshAdvisorConversation, submittedText, useAdvisorSubmissions, type AdvisorInput, type AdvisorPhoto, type Failure, type Receipt } from '../advisor/submissions';
import { AdvisorFeedback, AdvisorPreferences } from '../visual/AdvisorMemory';
import { Link, useLocation, useNavigate } from 'react-router';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { type AdvisorPreference, type AskResponse, type CreativeEvent, type DocumentAttachment, type DocumentBlock, type AssistantStatus, type SourceRef } from '@the-pocket/shared';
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
  performanceEvidence?: AskResponse['performanceEvidence'];
  consulted?: AskResponse['consulted'];
  suggestions?: AskResponse['knowledgeSuggestions'];
  personalReferences?: string[] | null;
  documents?: DocumentAttachment[];
  photos?: AdvisorPhoto[];
}

interface ConversationSummary {
  id: string;
  description?: string;
  customDescription?: string | null;
  created_at: string;
}

interface ConversationDetails {
  conversation?: ConversationSummary;
  attachments?: DocumentAttachment[];
  creativeEvents?: CreativeEvent[];
  feed?: { layoutId: string | null; outdated?: boolean };
  messages: { id: string; created_at: string; role: string; content: string; sources: SourceRef[];
    documentIds?: string[]; photos?: AdvisorPhoto[] | null; performanceEvidence?: AskResponse['performanceEvidence']; consulted?: AskResponse['consulted'] | null;
    knowledgeSuggestions?: AskResponse['knowledgeSuggestions']; personalReferences?: string[] | null }[];
}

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
    answer: result.answer, sources: result.sources, consulted: result.consulted, suggestions: result.knowledgeSuggestions,
    personalReferences: result.personalReferences, performanceEvidence: result.performanceEvidence, documents: receipt.documents, photos: receipt.photos,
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
      sources: reply?.sources, personalReferences: reply?.personalReferences, consulted: reply?.consulted ?? undefined, performanceEvidence: reply?.performanceEvidence, photos: message.photos ?? undefined,
      suggestions: reply?.knowledgeSuggestions,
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
  const proposalDialog = useRef<HTMLDialogElement>(null);
  const [manualProposal, setManualProposal] = useState(false);
  useEffect(() => {
    const dialog = proposalDialog.current;
    if (manualProposal) dialog?.showModal();
    return () => { dialog?.close(); };
  }, [manualProposal]);
  const handoff = location.state as {
    question?: string; draftQuestion?: string; assetId?: string; conversationId?: string; feedEvaluationId?: string;
    startedFromOverview?: boolean; freshConversation?: boolean; failedStartId?: string;
  } | null;
  const params = new URLSearchParams(location.search);
  const conversationId = params.get('conversation') ?? undefined;
  const selectedMode = params.get('mode');
  const mode = selectedMode === 'strategy' || selectedMode === 'brand_consistency' ? selectedMode : undefined;
  const { apiFetch, me } = useAuth();
  const { active, failures, saved, send, stopWaiting, acknowledgeStart, reconcile, navigation } = useAdvisorSubmissions();
  const canDraft = me?.capabilities.includes('content.draft') ?? false;
  const [status, setStatus] = useState<AssistantStatus | null>(null);
  const [loaded, setLoaded] = useState<{ id: string; receiptId?: string; details: ConversationDetails }>();
  const [revision, setRevision] = useState(0);
  const draftKey = conversationId ?? navigation.startId;
  if (!navigation.drafts.has(draftKey)) navigation.drafts.set(draftKey, { text: '', composerKey: draftKey });
  const draft = navigation.drafts.get(draftKey)!;
  const { text: question, recovered } = draft;
  const [, refreshDraft] = useState(0);
  const [draftAttachments, setDraftAttachments] = useState(false);
  const setQuestion = useCallback((text: string) => { draft.text = text; refreshDraft((count) => count + 1); }, [draft]);
  function setRecovered(value?: Failure) { draft.recovered = value; refreshDraft((count) => count + 1); }
  const restored = useRef<string | undefined>(undefined);
  const entry = useRef({ bare: !location.search && !location.state });
  const savedSearch = navigation.recent;
  useLayoutEffect(() => {
    if (entry.current.bare && savedSearch && Date.now() - savedSearch.time <= advisorResumeMs) {
      restored.current = new URLSearchParams(savedSearch.search).get('conversation') ?? undefined;
      navigate('/assistant' + savedSearch.search, { replace: true });
    }
    entry.current.bare = false;
  }, [navigate, savedSearch]);
  const [photoTask, setPhotoTask] = useState<{ assetId: string; question: string; key: string }>();
  const consumed = useRef<string | undefined>(undefined);
  const workspace = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDetailsElement>(null);
  const pipaAvatar = useRef<HTMLImageElement>(null);
  const pipaOrigin = useRef<ReturnType<typeof captureDockOrigin>>(undefined);
  const nextPage = useRef<AbortController | null>(null);
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attachmentPreview, setAttachmentPreview] = useState<{ id: string; excerpts: DocumentBlock[] }>();
  const [documentBusy, setDocumentBusy] = useState(false);
  const [history, setHistory] = useState<ConversationSummary[]>([]);
  const [cursor, setCursor] = useState<string>();
  const [chatFilter, setChatFilter] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [rename, setRename] = useState<{ id: string; value: string }>();
  const [renaming, setRenaming] = useState(false);
  const [moreLoading, setMoreLoading] = useState(false);
  const [preference, setPreference] = useState<AdvisorPreference>();
  const matchesSelection = (attempt: { conversationId?: string; startId?: string }) =>
    attempt.conversationId === conversationId && (conversationId !== undefined || attempt.startId === draftKey);
  const receipt = saved && (saved.result.conversationId === conversationId ||
    matchesSelection(saved)) ? saved : undefined;
  const receiptId = receipt?.id;
  const current = loaded?.id === conversationId ? loaded : undefined;
  const details = current?.details;
  useEffect(() => {
    if (!conversationId || !details) return;
    const remember = () => { navigation.recent = { search: location.search, time: Date.now() }; };
    remember();
    return () => { if (navigation.recent?.search === location.search) remember(); };
  }, [conversationId, details, location.search, navigation]);
  const attachments = details?.attachments ?? [];
  const creativeEvents = (details?.creativeEvents ?? []).filter((event) => event.kind !== 'review');
  const feed = details?.feed;
  const busy = Boolean(active);
  const pending = active && matchesSelection(active) ? active : undefined;
  const relevantFailures = failures.filter((failure) => matchesSelection(failure) && failure.id !== recovered?.id);
  const failedStarts = [...new Map(failures.flatMap(failure => failure.startId && failure.startId !== draftKey
    ? [[failure.startId, failure] as const] : [])).values()].reverse();
  const turns = conversationTurns(details);
  if (receipt && !receipt.reconciled && current?.receiptId !== receipt.id) {
    const turn = savedTurn(receipt);
    if (!turns.some(({ id }) => id === turn.id)) turns.push(turn);
  } else if (receipt && current?.receiptId === receipt.id && 'consulted' in receipt.result) {
    const { messageId, consulted, knowledgeSuggestions } = receipt.result;
    const turn = turns.find(({ id }) => id === messageId);
    if (turn && !turn.answer?.startsWith('Earlier findings are unavailable')) {
      turn.consulted = consulted;
      const restoredIds = new Set(turn.suggestions?.map(suggestion => suggestion.submissionId));
      const transientDrafts = knowledgeSuggestions?.filter(suggestion => !restoredIds.has(suggestion.submissionId)
        && (!suggestion.evidence || attachments.some(file => file.id === suggestion.evidence?.documentId && file.state === 'active'))) ?? [];
      if (transientDrafts.length) turn.suggestions = [...(turn.suggestions ?? []), ...transientDrafts];
    }
  }

  const loadHistory = useCallback(async (signal: AbortSignal, before?: string) => {
    const query = before ? `?before=${encodeURIComponent(before)}` : '';
    const res = await apiFetch('/api/assistant/conversations' + query, { signal });
    if (!res.ok) throw new Error(await readError(res));
    const { conversations, next } = await res.json() as { conversations: ConversationSummary[]; next?: string };
    if (!signal.aborted) {
      setHistory((previous) => before
        ? [...new Map([...previous, ...conversations].map((entry) => [entry.id, entry])).values()] : conversations);
      setCursor(next);
    }
  }, [apiFetch]);

  async function olderChats() {
    if (!cursor || nextPage.current) return;
    const control = new AbortController();
    nextPage.current = control;
    setMoreLoading(true);
    try { await loadHistory(control.signal, cursor); }
    catch { if (!control.signal.aborted) setError('Could not load older conversations.'); }
    finally {
      if (nextPage.current === control) { nextPage.current = null; setMoreLoading(false); }
    }
  }

  useEffect(() => {
    const closeOutside = (event: PointerEvent) => {
      if (panel.current?.open && event.target instanceof Node && !panel.current.contains(event.target)) panel.current.open = false;
    };
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, []);

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const update = () => workspace.current?.style.setProperty('--advisor-viewport', `${viewport.height}px`);
    viewport.addEventListener('resize', update);
    update();
    return () => viewport.removeEventListener('resize', update);
  }, []);

  useEffect(() => {
    const control = new AbortController();
    const refresh = () => void apiFetch('/api/assistant/preferences', { signal: control.signal }).then(async (response) => {
      if (response.ok && !control.signal.aborted) setPreference((await response.json()).preference);
    }).catch(() => {});
    refresh();
    window.addEventListener('advisor-preferences-changed', refresh);
    return () => { control.abort(); window.removeEventListener('advisor-preferences-changed', refresh); };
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
    return () => { control.abort(); nextPage.current?.abort(); };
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
        if (!res.ok && res.status === 404 && restored.current === id && !control.signal.aborted) {
          restored.current = undefined;
          navigation.recent = undefined;
          navigate('/assistant', { replace: true });
          return;
        }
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
  }, [apiFetch, conversationId, receiptId, revision, reconcile, navigate, navigation]);

  useEffect(() => {
    if (!receipt || conversationId || (handoff && !handoff.startedFromOverview)) return;
    const next = new URLSearchParams(location.search);
    next.set('conversation', receipt.result.conversationId);
    if (!navigation.drafts.has(receipt.result.conversationId)) {
      navigation.drafts.set(receipt.result.conversationId, draft);
      navigation.drafts.delete(draftKey);
    }
    acknowledgeStart();
    navigate(`/assistant?${next}`, { replace: true });
  }, [receipt, conversationId, handoff, location.search, acknowledgeStart, navigate, navigation, draft, draftKey]);

  const freshAction = useRef<string | undefined>(undefined);
  useLayoutEffect(() => {
    if ((!handoff?.freshConversation && !handoff?.failedStartId) || freshAction.current === location.key) return;
    freshAction.current = location.key;
    navigation.recent = undefined;
    navigation.drafts.delete(navigation.startId);
    navigation.startId = handoff.failedStartId ?? crypto.randomUUID();
    restored.current = undefined;
    pipaOrigin.current = undefined;
    setError(null);
    setLoaded(undefined);
    setAttachmentPreview(undefined);
    setPhotoTask(undefined);
    setDraftAttachments(false);
    if (panel.current) panel.current.open = false;
    navigate('/assistant', { replace: true, state: null });
  }, [handoff, location.key, navigate, navigation]);

  useEffect(() => {
    if (typeof handoff?.draftQuestion === 'string' && consumed.current !== location.key) {
      consumed.current = location.key;
      if (draft.text && draft.text !== handoff.draftQuestion) draft.previousText = draft.text;
      setQuestion(handoff.draftQuestion);
      navigate(location.pathname + location.search, { replace: true, state: null });
      return;
    }
    if (handoff?.question === undefined || consumed.current === location.key || !status || busy) return;
    if (handoff.conversationId && handoff.conversationId !== current?.id) return;
    if (handoff.assetId && __MOCK_AUTH__ && canDraft) {
      setPhotoTask({ assetId: handoff.assetId, question: handoff.question, key: location.key });
    } else if (!status.available || !send({ text: handoff.question, conversationId: handoff.conversationId, feedEvaluationId: handoff.feedEvaluationId, mode })) {
      if (draft.text && draft.text !== handoff.question) draft.previousText = draft.text;
      setQuestion(handoff.question);
    }
    consumed.current = location.key;
    navigate(location.pathname + location.search, { replace: true, state: null });
  }, [handoff, status, busy, current?.id, canDraft, send, mode, location, navigate, draft, setQuestion]);

  const timeline = [...turns.map((turn) => ({ kind: 'saved' as const, turn })),
    ...relevantFailures.map((turn) => ({ kind: 'failed' as const, turn })),
    ...(pending ? [{ kind: 'pending' as const, turn: pending }] : []),
  ].sort((left, right) => Date.parse(left.turn.createdAt) - Date.parse(right.turn.createdAt));
  if (receipt) {
    const result = receipt.result;
    const id = 'event' in result ? result.event.id : result.messageId;
    if (id) navigation.turnKeys.set(id, receipt.id);
  }
  const turnKey = (id: string) => navigation.turnKeys.get(id) ?? id;
  const latestId = timeline.at(-1)?.turn.id;
  const scroll = useAdvisorScroll(list, {
    key: draftKey, latest: latestId && turnKey(latestId), attempt: pending?.id ?? (receipt && !receipt.reconciled ? receipt.id : undefined),
    carryingStart: Boolean(conversationId && receipt?.startId), detailsReady: Boolean(details),
    positions: navigation.scrollPositions, positioned: navigation.positionedAttempts,
  });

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
    if (task === 'strategy') {
      for (const key of ['from', 'through']) {
        const value = params.get(key);
        if (value) query.set(key, value);
      }
    }
    return query.size ? `/assistant?${query}` : '/assistant';
  };

  const landing = !conversationId && !timeline.length && !photoTask;
  useLayoutEffect(() => {
    if (landing || !pipaAvatar.current || !pipaOrigin.current) return;
    const origin = pipaOrigin.current;
    pipaOrigin.current = undefined;
    return dockArtwork(origin, pipaAvatar.current);
  }, [landing]);

  const started = details?.conversation?.created_at ?? history.find(({ id }) => id === conversationId)?.created_at ?? timeline[0]?.turn.createdAt;
  const title = started ? conversationLabel(started) : 'Conversation';
  const suggestions = landing && question.trim() ? advisorSuggestions(question, canDraft, preference) : [];

  async function deleteConversation() {
    if (!conversationId || busy || opening || deleting || documentBusy || draftAttachments) return;
    if (!window.confirm('Remove this conversation from your history? Advisor will stop recalling it. Saved Brand Studio proposals will remain.')) return;
    setDeleting(true);
    try {
      const response = await apiFetch(`/api/assistant/conversations/${conversationId}/delete`, { method: 'POST' });
      if (!response.ok) throw new Error(await readError(response));
      setHistory(chats => chats.filter(chat => chat.id !== conversationId));
      navigation.drafts.delete(conversationId);
      navigation.scrollPositions.delete(conversationId);
      if (panel.current) panel.current.open = false;
      navigate('/assistant', { replace: true, state: freshAdvisorConversation });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not delete the conversation.');
    } finally { setDeleting(false); }
  }

  async function saveDescription() {
    if (!rename || renaming) return;
    setRenaming(true);
    try {
      const response = await apiFetch(`/api/assistant/conversations/${rename.id}/description`, {
        method: 'POST', body: { description: rename.value.trim() || null },
      });
      if (!response.ok) throw new Error(await readError(response));
      setRename(undefined);
      setRevision((value) => value + 1);
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not save description.'); }
    finally { setRenaming(false); }
  }

  return <div ref={workspace} className="advisor-workspace mx-auto flex min-w-0 max-w-5xl flex-col gap-2">
      <div className="relative z-30 flex min-h-11 shrink-0 items-center justify-between gap-3 border-b border-studio-ivory/65 pb-2">
        {!landing ? <h1 data-tour="advisor" className="text-2xl leading-tight">{title}</h1> : <span />}
        <div className="ml-auto flex shrink-0 items-center gap-2">
          {!landing && <span className="flex items-center gap-1 font-serif text-xl italic text-studio-olive">
            <img ref={pipaAvatar} src={orbAsset('avatar')} width="36" height="36" alt="" className="pipa-chat-avatar" />
            P.I.P.A.
          </span>}
          <details ref={panel} className="relative" onKeyDown={(event) => {
            if (event.key === 'Escape' && panel.current?.open) {
              panel.current.open = false;
              panel.current.querySelector('summary')?.focus();
            }
          }}>
            <summary className="list-none cursor-pointer rounded-full bg-studio-olive px-4 py-2 text-sm font-bold text-studio-pearl hover:bg-studio-black-olive">Advisor menu</summary>
            <div className="advisor-panel absolute right-0 mt-2 w-[min(20rem,calc(100vw-2.5rem))] space-y-2 overflow-y-auto overscroll-contain rounded-xl border border-studio-black-olive bg-studio-olive p-3 text-studio-pearl shadow-xl">
              <nav aria-label="Advisor modes" className="flex flex-wrap gap-1 border-b border-studio-ivory/45 pb-2 text-xs">
                {([[undefined, 'Conversation'], ['brand_consistency', 'Brand Review'], ['strategy', 'Marketing Strategy']] as const).map(([key, label]) =>
                  <Link key={label} aria-current={mode === key ? 'page' : undefined} className={`rounded-full px-2 py-2 hover:bg-studio-black-olive ${mode === key ? 'bg-studio-black-olive font-bold' : ''}`}
                    onClick={() => { if (panel.current) panel.current.open = false; }} to={taskLink(key)}>{label}</Link>)}
              </nav>
              <AdvisorPreferences compact />
              <details className="rounded-md border border-studio-ivory/45">
                <summary className="min-h-10 cursor-pointer px-2 py-2 text-sm font-bold">Recent Chats</summary>
                <div className="space-y-2 bg-studio-black-olive p-2">
                  <button type="button" className="min-h-9 w-full rounded bg-studio-pearl text-center text-sm font-bold text-studio-olive"
                    onClick={() => navigate('/assistant', { replace: true, state: freshAdvisorConversation })}>New conversation</button>
                  {!history.length && !failedStarts.length && <p className="px-1 text-xs">No conversations yet.</p>}
                  {history.length > 0 && <input type="search" aria-label="Filter loaded conversations" placeholder="Find loaded chats"
                    className="w-full rounded bg-studio-pearl p-1.5 text-sm" value={chatFilter} onChange={(event) => setChatFilter(event.target.value)} />}
                  {rename && <form className="space-y-1" onSubmit={(event) => { event.preventDefault(); void saveDescription(); }}>
                    <label className="text-xs">Conversation description
                      <input className="w-full rounded bg-studio-pearl p-1.5" maxLength={80} value={rename.value}
                        onChange={(event) => setRename({ ...rename, value: event.target.value })} />
                    </label>
                    <button type="submit" className="mr-3 underline" disabled={renaming}>Save</button>
                    <button type="button" className="underline" disabled={renaming} onClick={() => setRename(undefined)}>Cancel</button>
                    <p className="text-xs">Leave blank to use the automatic description.</p>
                  </form>}
                  <ul className="max-h-45 space-y-1 overflow-auto">
                    {failedStarts.map((failure) => <li key={failure.startId}>
                      <button type="button" className="min-h-9 w-full break-words rounded px-2 text-left text-sm hover:bg-studio-olive"
                        onClick={() => navigate('/assistant', { state: { failedStartId: failure.startId } })}>
                        <span className="block">Unfinished conversation</span>
                        <span className="block text-xs">{submittedText(failure).slice(0, 80)}</span>
                      </button>
                    </li>)}
                    {history.filter(chat => !chatFilter.trim() || chat.description?.toLowerCase().includes(chatFilter.trim().toLowerCase()))
                      .map((chat) => <li key={chat.id} className="flex items-center"><button type="button" aria-current={chat.id === conversationId ? 'true' : undefined}
                      className={`min-h-9 w-full rounded px-2 text-left text-sm hover:bg-studio-olive ${chat.id === conversationId ? 'bg-studio-olive font-bold' : ''}`}
                      disabled={busy || opening || Boolean(recovered) || draftAttachments}
                      onClick={() => {
                        const next = new URLSearchParams(location.search);
                        if (chat.id === conversationId) setRevision((value) => value + 1);
                        next.set('conversation', chat.id);
                        if (panel.current) panel.current.open = false;
                        navigate(`/assistant?${next}`);
                      }}><span className="block">{conversationLabel(chat.created_at)}</span>
                        {chat.description && <span className="block break-words text-xs font-normal">{chat.description}</span>}
                      </button><button type="button" className="shrink-0 px-1 text-xs underline" aria-label={`Edit description for ${conversationLabel(chat.created_at)}`}
                        onClick={() => setRename({ id: chat.id, value: chat.customDescription ?? chat.description ?? '' })}>Edit</button></li>)}
                  </ul>
                  {conversationId && <button type="button" className="min-h-9 px-2 text-sm underline"
                    disabled={busy || opening || deleting || documentBusy || draftAttachments} onClick={() => void deleteConversation()}>
                    Delete current conversation
                  </button>}
                  {cursor && <button className="min-h-9 px-2 text-sm underline" type="button" disabled={moreLoading} onClick={() => void olderChats()}>{moreLoading ? 'Loading…' : 'Load older chats'}</button>}
                </div>
              </details>
              {me?.capabilities.includes('knowledge.propose') && (
                <button className="block w-full rounded-md px-2 py-2 text-left text-sm underline" type="button" onClick={() => setManualProposal(true)}>
                  Propose a restaurant update
                </button>
              )}
              <details className="rounded-md border border-studio-ivory/45">
                <summary className="min-h-10 cursor-pointer px-2 py-2 text-sm font-bold">Disclosure</summary>
                <p className="px-2 pb-2 text-sm">Answers use The Pocket's approved brand rules, facts and strategy. Always check anything marked "Please confirm" before acting.</p>
              </details>
            </div>
          </details>
        </div>
      </div>
      {manualProposal && <dialog ref={proposalDialog} aria-label="Propose a restaurant update"
        className="editorial-frame pipa-modal mx-auto my-auto max-h-[90dvh] w-[min(calc(100%-2rem),36rem)] overflow-auto p-3 text-studio-ink"
        onCancel={event => { event.preventDefault(); setManualProposal(false); }}>
        <KnowledgeProposal conversationId={conversationId} close={() => setManualProposal(false)} />
      </dialog>}
      {mode && <p className="shrink-0 text-xs font-bold uppercase tracking-widest text-studio-muted">{mode === 'brand_consistency' ? 'Brand Review' : 'Marketing Strategy'}</p>}
      {conversationId && feed && <Link className="shrink-0 text-sm underline" to={`/feed-planner?${new URLSearchParams({ conversation: conversationId, ...(feed.layoutId ? { layout: feed.layoutId } : {}) })}`}>
        {feed.outdated ? 'Open the current Feed Planner arrangement' : 'Return to Feed Planner'}
      </Link>}
      <div ref={list} tabIndex={0} aria-label="Conversation messages" role="region" className="advisor-transcript min-h-0 min-w-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-1 py-2"
        onWheel={scroll.yieldScroll} onPointerDown={scroll.yieldScroll}
        onKeyDown={(event) => { if (['Home', 'End', 'PageUp', 'PageDown', 'ArrowUp', 'ArrowDown'].includes(event.key)) scroll.yieldScroll(); }}>
        {status?.provider === 'mock' && (
          <Alert kind="info">Practice mode: no AI service is connected, so answers are placeholders. Nothing is sent anywhere.</Alert>
        )}
        {__MOCK_AUTH__ && status?.provider === 'anthropic' && (
          <Alert kind="info">Live Claude evaluation is active. Use fictional material. Requests can incur charges.</Alert>
        )}
        {status && !status.available && <Alert kind="error">The assistant is not set up yet. An administrator needs to add the AI service key.</Alert>}
        {active && !pending && <p role="status" className="text-sm text-studio-muted">Advisor is responding in <Link className="underline"
          to={active.conversationId ? `/assistant?conversation=${active.conversationId}` : '/assistant'}>another conversation</Link>.</p>}

        {landing && <div className="advisor-welcome grid min-h-[75%] place-content-center justify-items-center text-center">
          <PipaGlass mode="advisor" />
          <h1 data-tour="advisor" className="-mt-4 font-serif text-6xl leading-none italic text-studio-midnight sm:text-7xl">P.I.P.A.</h1>
          <p className="mt-2 text-[0.65rem] font-bold tracking-[0.29em] text-studio-olive">AI ADVISOR</p>
        </div>}

      {__MOCK_AUTH__ && canDraft && !landing && <details key={photoTask?.key} open={photoTask ? true : undefined} className="shrink-0 rounded-lg border border-studio-linen bg-studio-pearl p-3">
        <summary className="cursor-pointer font-semibold">Photos in AI Advisor</summary>
        <div className="mt-4"><VisualWorkspace advisor conversationId={conversationId} initialAssetId={photoTask?.assetId} initialPrompt={photoTask?.question} /></div>
      </details>}
      {(attachments.length > 0 || conversationId) && <aside className="shrink-0 space-y-2 text-sm">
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
      </aside>}
        {timeline.map((entry) => {
          if (entry.kind === 'pending') {
            const { turn } = entry;
            return <div key={turn.id} data-advisor-turn={turn.id}><div className="space-y-3">
              <UserMessage text={submittedText(turn)} photos={turn.photos} documents={turn.documents} />
              {turn.stopped
                ? <p role="status" className="text-sm text-studio-muted">The request may still finish. You can keep typing while Advisor receives the result.</p>
                : <div className="flex items-center gap-3">
                  <ThinkingBowl />
                  <button type="button" className="text-sm underline" onClick={stopWaiting}>Stop waiting</button>
                </div>}
            </div></div>;
          }
          if (entry.kind === 'failed') {
            const { turn } = entry;
            return <div key={turn.id} data-advisor-turn={turn.id}><div className="space-y-3">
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
            </div></div>;
          }
          const t = entry.turn;
          const sources = t.sources ?? [];
          const delivered = receipt && ('answer' in receipt.result
            ? (receipt.result.messageId ?? receipt.id) === t.id
            : receipt.result.event.id === t.review?.id);
          const assigningConversation = delivered && !conversationId && (!handoff || handoff.startedFromOverview);
          const fresh = Boolean(delivered && !navigation.revealed.has(t.id));
          const markPresented = () => navigation.revealed.add(t.id);
          return <div key={turnKey(t.id)} data-advisor-turn={turnKey(t.id)}><div className="space-y-3">
            <UserMessage text={t.question} photos={t.photos} documents={t.documents} />
            {t.review && conversationId && <CreativeEntry event={t.review} conversation={conversationId} fresh={fresh} onPresent={markPresented} />}
            {!assigningConversation && t.answer !== undefined && <div className="max-w-prose space-y-1 border-l border-studio-ivory px-3 py-2 text-studio-ink">
              <WrittenAnswer text={t.answer} sources={sources} consulted={t.consulted}
                performance={t.performanceEvidence} personalReferences={t.personalReferences} fresh={fresh} onPresent={markPresented} />
              {me?.capabilities.includes('knowledge.propose') && t.suggestions?.map(suggestion =>
                <KnowledgeProposal key={suggestion.submissionId} conversationId={conversationId} suggestion={suggestion} />)}
              {canDraft && (
                <Link to="/create" state={{ topic: t.question.slice(0, 1000) }} className="mt-3 inline-block text-sm underline underline-offset-4">
                  Draft content from this question
                </Link>
              )}
            </div>}
          </div></div>;
        })}

        {creativeEvents.length > 0 && <div data-advisor-tail className="space-y-3">
          <h2 className="font-semibold">Creative work in this conversation</h2>
          {mode === 'brand_consistency' && canDraft && <Link className={secondaryButtonClass} to="/create">Open content drafting</Link>}
          {[...creativeEvents].reverse().map((event) => <CreativeEntry key={event.id} event={event} conversation={conversationId!} />)}
        </div>}
        {mode === 'brand_consistency' && canDraft && !creativeEvents.length && turns.some((turn) => turn.review) &&
          <Link className={secondaryButtonClass} to="/create">Open content drafting</Link>}
        {error && <Alert kind="error">{error}</Alert>}
      </div>
      <div className="relative z-20 mx-auto w-full max-w-3xl shrink-0 pb-[env(safe-area-inset-bottom)]">
        {scroll.showJump && <button type="button" aria-label="Jump to latest" title="Jump to latest"
          className="absolute -top-12 left-1/2 z-10 grid size-10 -translate-x-1/2 place-items-center rounded-full border border-studio-taupe bg-studio-pearl text-studio-olive shadow-sm hover:bg-studio-linen focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-studio-olive"
          onClick={event => scroll.jump(event.detail === 0)}>
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 4v15m-6-6 6 6 6-6" />
          </svg>
        </button>}
        {suggestions.length > 0 && <div aria-label="Suggested prompts" className="advisor-suggestions absolute inset-x-1 bottom-full mb-2 flex flex-wrap gap-1.5">
          {suggestions.map(({ key, chip, prompt }, index) => <button type="button" key={key} title={prompt}
            className="advisor-suggestion min-h-9 rounded-full border border-studio-ivory bg-studio-linen px-3 text-xs font-bold text-studio-midnight hover:border-studio-olive hover:text-studio-olive"
            style={{ animationDelay: `${index * 55}ms` }} onMouseDown={(event) => event.preventDefault()}
            onClick={() => { setQuestion(prompt); workspace.current?.querySelector('textarea')?.focus(); }}>{chip}</button>)}
        </div>}
        <div className="advisor-composer-scroll max-h-[min(47dvh,22rem)] overflow-auto px-px py-0.5">
        {draft.previousText && <p className="px-3 py-1 text-xs">A previous draft is available.
          <button type="button" className="ml-2 underline" onClick={() => {
            const previous = draft.previousText!;
            draft.previousText = question || undefined;
            setQuestion(previous);
          }}>Switch draft text</button></p>}
        <Composer key={draft.composerKey ?? draftKey} draft={draft} value={question} onChange={setQuestion} pending={busy} conversational ordinaryDocuments={!mode && !feed} recovered={recovered}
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
            if (accepted) {
              if (landing) pipaOrigin.current = captureDockOrigin(workspace.current?.querySelector('.advisor-welcome .pipa-glass') ?? null);
              setRecovered(undefined);
            }
            return accepted;
          }} />
        </div>
      </div>

    </div>;
}

function UserMessage({ text, photos, documents }: AdvisorInput) {
  return <div className="ml-auto w-fit max-w-[min(90%,42rem)] space-y-2 rounded-2xl rounded-br-sm bg-studio-heritage px-4 py-2 text-white">
    <p className="whitespace-pre-wrap break-words">{text}</p>
    {!!documents?.length && <ul aria-label="Submitted documents" className="flex flex-wrap gap-2 text-sm">
      {documents.map((file) => <li key={file.id} className="break-all rounded border border-stone-500 px-2 py-1">{file.name ?? 'Unavailable document'}</li>)}
    </ul>}
    {!!photos?.length && <ol aria-label="Submitted photos" className="flex flex-wrap gap-2 text-sm">
      {photos.map((photo, index) => <PhotoAttachment key={photo.id} photo={photo} index={index} />)}
    </ol>}
  </div>;
}

function CreativeEntry({ event, conversation, fresh, onPresent }: {
  event: CreativeEvent; conversation: string; fresh?: boolean; onPresent?: () => void;
}) {
  const { payload, assetIds, kind } = event;
  const review = payload.review;
  const recommended = review?.recommendedSubject ?? (assetIds.length === 1 ? 1 : undefined);
  const asset = kind === 'derivative' ? assetIds[1] : kind === 'recommendation' || review?.renderedEvidence ? assetIds[0] : recommended && assetIds[recommended - 1];
  const label = kind === 'review' ? (payload.mode === 'brand_consistency' ? 'Photo brand review' : 'Photo review') : kind === 'recommendation' ? 'Editing recommendation' : 'Saved edited copy';
  return <section className="space-y-2 rounded-xl border border-studio-ivory bg-studio-pearl p-4 text-sm">
    <h3 className="font-semibold">{label}</h3>
    {payload.request && kind !== 'review' && <p className="whitespace-pre-wrap">{payload.request}</p>}
    {payload.simulated && <p className="text-studio-muted">Simulated result · No visual judgment was made.</p>}
    {review && <PipaResponse identity={false} fresh={fresh} onPresent={onPresent}><CreativeAssessment review={review} compact /></PipaResponse>}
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
