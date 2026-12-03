import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { KNOWLEDGE_KINDS, KNOWLEDGE_KIND_LABELS, type AdvisorKnowledgeSuggestion, type KnowledgeItemView, type KnowledgeKind } from '@the-pocket/shared';
import { readError, useAuth } from '../auth';
import { Alert, buttonClass, inputClass, secondaryButtonClass } from '../ui';
import { readDismissedProposals, rememberDismissedProposal } from './proposalDismissals';

export function KnowledgeProposal({ suggestion, close, conversationId }: { suggestion?: AdvisorKnowledgeSuggestion; close?: () => void; conversationId?: string }) {
  const { apiFetch } = useAuth();
  const [editing, setEditing] = useState(!suggestion);
  const [title, setTitle] = useState(suggestion?.title ?? '');
  const [body, setBody] = useState(suggestion?.body ?? '');
  const [kind, setKind] = useState<KnowledgeKind>(suggestion?.kind ?? 'fact');
  const [sourceNote, setSourceNote] = useState('');
  const [expiry, setExpiry] = useState('');
  const [items, setItems] = useState<KnowledgeItemView[]>([]);
  const [targetId, setTargetId] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [dismissed, setDismissed] = useState(() => {
    try { return Boolean(suggestion && (readDismissedProposals(conversationId).includes(suggestion.submissionId) || sessionStorage.getItem(`pocket.proposal.dismissed.${suggestion.submissionId}`))); }
    catch { return false; }
  });
  const [saved, setSaved] = useState(suggestion?.savedItemId ?? '');
  const [error, setError] = useState('');
  const [itemsError, setItemsError] = useState('');
  const [busy, setBusy] = useState(false);
  const submission = useRef(suggestion?.submissionId ?? crypto.randomUUID());

  useEffect(() => {
    if (!editing) return;
    const controller = new AbortController();
    setItemsError('');
    void apiFetch('/api/knowledge', { signal: controller.signal }).then(async (response) => {
      if (!response.ok) throw new Error(await readError(response));
      const data = await response.json() as { items: KnowledgeItemView[] };
      if (!controller.signal.aborted) setItems(data.items.filter(item => !item.retired && !item.visual));
    }).catch(() => { if (!controller.signal.aborted) setItemsError('Existing records could not be loaded. Close and reopen to check for a matching record.'); });
    return () => controller.abort();
  }, [apiFetch, editing]);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy || !confirmed || !title.trim() || !body.trim()) return;
    setBusy(true);
    setError('');
    const target = items.find(item => item.id === targetId);
    const attached = suggestion?.evidence;
    try {
      const response = await apiFetch('/api/assistant/knowledge-proposals', { method: 'POST', body: {
        title, kind, body, sourceNote: sourceNote.trim() || undefined, expiresAt: expiry ? new Date(expiry).toISOString() : undefined,
        submissionId: submission.current, confirmShare: true, conversationId,
        ...(target && { target: { itemId: target.id, approvedVersionId: target.current?.id ?? null } }),
        ...(attached && { evidence: { documentId: attached.documentId, location: attached.location, quote: attached.quote } }),
      } });
      if (!response.ok) throw new Error(await readError(response));
      setSaved(((await response.json()) as { itemId: string }).itemId);
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'The proposal could not be saved.'); }
    finally { setBusy(false); }
  }

  function dismiss() {
    if (busy) return;
    if (suggestion) {
      rememberDismissedProposal(conversationId, suggestion.submissionId);
      try { sessionStorage.setItem(`pocket.proposal.dismissed.${suggestion.submissionId}`, '1'); } catch { /* The current preview can still be dismissed. */ }
      setDismissed(true);
    }
    close?.();
  }

  if (saved || suggestion?.savedItemId) return <p role="status" className="rounded border border-studio-linen p-3 text-sm">
    Proposal saved for management review. <Link className="underline" to={`/knowledge?record=${saved || suggestion?.savedItemId}`}>Open Brand Studio record</Link>
    {close && <button type="button" className="ml-2 underline" onClick={close}>Close</button>}
  </p>;
  if (dismissed) return null;
  return <form className="space-y-3 rounded-lg border border-studio-linen bg-studio-pearl p-4 text-sm" onSubmit={event => void save(event)}>
    <div>
      <h3 className="font-serif text-xl">{suggestion ? 'Suggested knowledge update' : 'Propose a restaurant update'}</h3>
      <p className="text-xs text-studio-muted">Share only the wording and source below. Management reviews every proposal.</p>
    </div>
    {!editing ? <div>
      <p className="font-semibold">{title}</p><p className="text-xs text-studio-muted">{KNOWLEDGE_KIND_LABELS[kind].name} · Pending review if saved</p>
      <p className="mt-1 whitespace-pre-wrap break-words">{body}</p>
    </div> : <>
      <label className="block">Category<select className={inputClass} value={kind} onChange={event => { setKind(event.target.value as KnowledgeKind); setTargetId(''); }}>
        {KNOWLEDGE_KINDS.map(value => <option key={value} value={value}>{KNOWLEDGE_KIND_LABELS[value].name}</option>)}
      </select></label>
      <label className="block">Add or revise<select className={inputClass} value={targetId} onChange={event => {
        setTargetId(event.target.value);
        const item = items.find(value => value.id === event.target.value);
        setTitle(item?.title ?? suggestion?.title ?? '');
        if (item?.current?.expiresAt && !item.current.expired) {
          const date = new Date(item.current.expiresAt);
          setExpiry(new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16));
        } else setExpiry('');
      }}><option value="">Add a new record</option>{items.filter(item => item.kind === kind).map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
      {itemsError && <Alert kind="error">{itemsError}</Alert>}
      {targetId && items.find(item => item.id === targetId)?.current?.body && <details><summary className="cursor-pointer underline">Read current approved wording</summary>
        <p className="mt-1 whitespace-pre-wrap break-words">{items.find(item => item.id === targetId)?.current?.body}</p></details>}
      <label className="block">Title<input className={inputClass} required maxLength={200} readOnly={Boolean(targetId)} value={title} onChange={event => setTitle(event.target.value)} /></label>
      <label className="block">Proposed wording<textarea className={inputClass} required rows={4} maxLength={4500} value={body} onChange={event => setBody(event.target.value)} /></label>
      <label className="block">Source or who can confirm it<input className={inputClass} maxLength={300} value={sourceNote} onChange={event => setSourceNote(event.target.value)} /></label>
    </>}
    {suggestion?.evidence && <figure className="border-l border-studio-taupe pl-3 text-xs"><figcaption className="font-semibold break-words">{suggestion.evidence.name} · {suggestion.evidence.location}</figcaption>
      <blockquote className="whitespace-pre-wrap break-words">{suggestion.evidence.quote}</blockquote></figure>}
    {(kind === 'fact' || expiry) && <label className="block">Review after this date <span className="text-studio-muted">(for changing facts)</span>
      <input className={inputClass} type="datetime-local" value={expiry} onChange={event => setExpiry(event.target.value)} /></label>}
    <label className="flex items-start gap-2"><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} />
      I’m allowed to share these details with the team, and they contain no private guest or employee information.</label>
    {error && <Alert kind="error">{error}</Alert>}
    <div className="flex flex-wrap gap-2">
      <button type="submit" className={buttonClass} disabled={busy || !confirmed || !title.trim() || !body.trim()}>{busy ? 'Saving…' : 'Save proposal'}</button>
      {!editing && <button type="button" className={secondaryButtonClass} onClick={() => setEditing(true)}>Edit or revise an existing record</button>}
      <button type="button" className={secondaryButtonClass} disabled={busy} onClick={dismiss}>{suggestion ? 'Not now' : 'Close'}</button>
    </div>
  </form>;
}
