import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { ADVISOR_COUNTER_START, ADVISOR_MESSAGE_MAX, advisorMessageIssue, aiCapabilityUsable, type AiCapabilityState, type AssistantStatus, type DocumentAttachment, type VisualAsset, type VisualCollection } from '@the-pocket/shared';
import { readError, useAuth } from '../auth';
import { useRoutineConsent } from './ResponsibleUse';
import { pastedImages, prepareAttachments } from './attachment-files';
import { PhotoIntake } from '../visual/PhotoIntake';
import { secondaryButtonClass } from '../ui';
import type { AdvisorDraft, AdvisorInput, AdvisorPhoto } from './submissions';

export const iconPaths = {
  left: 'm15 5-7 7 7 7', right: 'm9 5 7 7-7 7',
  plus: 'M12 5v14M5 12h14', photo: 'M3 4h18v16H3zM3 17l5-5 4 4 3-3 6 5M15 8h2',
  send: 'M12 19V5m-6 6 6-6 6 6', menu: 'M4 6h16M4 12h16M4 18h16',
  rail: 'M3 4h18v16H3zM9 4v16', focus: 'M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5',
  home: 'M3 11l9-8 9 8v9h-6v-6H9v6H3z', chat: 'M4 4h16v12H9l-5 4zM8 8h8m-8 4h6',
  book: 'M4 4h14l2 2v14H4zM8 4v16m3-11h5m-5 4h5', grid: 'M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h7v7h-7z',
  file: 'M5 3h10l4 4v14H5zM8 12h8m-8 4h8', calendar: 'M4 5h16v15H4zM4 9h16M8 3v4m8-4v4',
  check: 'm5 12 4 4L19 6', bell: 'M5 17h14l-2-3V9a5 5 0 0 0-10 0v5zM10 20h4',
  person: 'M4 20v-3a8 4 0 0 1 16 0v3M12 4a4 4 0 1 0 0 8 4 4 0 1 0 0-8',
  exit: 'M9 4H4v16h5m4-13 5 5-5 5m-4-5h9',
};

export function StudioIcon({ name }: { name: keyof typeof iconPaths }) {
  return <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d={iconPaths[name]} /></svg>;
}

export function ThinkingBowl({ label = 'AI Advisor is preparing a response' }: { label?: string }) {
  return <span role="status" className="grid size-10 place-items-center"><span className="sr-only">{label}</span>
    <svg aria-hidden="true" width="38" height="38" viewBox="0 0 40 40">
      <ellipse cx="20" cy="22" rx="15" ry="5" fill="#D6C7AA" stroke="#4E5156" />
      <g className="studio-spoon" stroke="#655644" strokeWidth="2.8" strokeLinecap="round"><path d="M20 24 22 5" /><ellipse cx="19.8" cy="24" rx="3.3" ry="4.2" fill="#826E55" /></g>
      <path d="M5 22q3 15 15 15t15-15q-15 8-30 0Z" fill="#4E5156" stroke="#150C0C" strokeLinejoin="round" />
      <path d="M11 29q3 3 7 4" fill="none" stroke="#D6C7AA" strokeLinecap="round" />
    </svg>
  </span>;
}

export function usePhotoAdviceState() {
  const { apiFetch, me } = useAuth();
  const [state, setState] = useState<AiCapabilityState>();
  const canAsk = me?.capabilities.includes('assistant.use');
  useEffect(() => {
    if (!canAsk) return;
    const control = new AbortController();
    void apiFetch('/api/assistant/status', { signal: control.signal }).then(async (response) => {
      if (!response.ok) throw new Error('Availability could not be checked.');
      const status = await response.json() as AssistantStatus;
      if (!control.signal.aborted) setState(status.photoAdviceState);
    }).catch(() => { if (!control.signal.aborted) setState('unavailable'); });
    return () => control.abort();
  }, [apiFetch, canAsk]);
  return canAsk ? state : undefined;
}

export function usePhotoAdviceAvailable() {
  return aiCapabilityUsable(usePhotoAdviceState());
}

interface StagedAttachments {
  photos: AdvisorPhoto[];
  documents: DocumentAttachment[];
  failed: { file: File; uploadId: string }[];
  progress?: string;
}

// A draft may temporarily have no mounted composer while its private upload finishes.
const draftStaging = new WeakMap<AdvisorDraft, ReturnType<typeof createStaging>>();
function createStaging() {
  let snapshot: StagedAttachments = { photos: [], documents: [], failed: [] };
  const subscribers = new Set<() => void>();
  return {
    read: () => snapshot,
    subscribe(listener: () => void) {
      subscribers.add(listener);
      return () => { subscribers.delete(listener); };
    },
    update(values: Partial<StagedAttachments>) {
      snapshot = { ...snapshot, ...values };
      subscribers.forEach((listener) => listener());
    },
    hashes: new Map<string, string>(),
    recovered: undefined as AdvisorInput | undefined,
  };
}

export function Composer({ value, onChange, onSend, home, attachmentTools, pending, disabled, autoFocus, documentAction, recovered, onAttachmentsChange, ordinaryDocuments = false, conversational = false, draft, children }: {
  value: string; onChange: (value: string) => void; onSend: (input: AdvisorInput) => boolean;
  home?: boolean; attachmentTools?: boolean; pending?: boolean; disabled?: boolean; autoFocus?: boolean; documentAction?: boolean;
  ordinaryDocuments?: boolean; conversational?: boolean;
  draft: AdvisorDraft; recovered?: AdvisorInput; onAttachmentsChange?: (present: boolean) => void; children?: ReactNode;
}) {
  const { apiFetch } = useAuth();
  const { consent } = useRoutineConsent();
  const remembered = ordinaryDocuments && !recovered && consent?.enabled ? consent.policyVersion : undefined;
  const [picker, setPicker] = useState<'actions' | 'photos'>();
  const [photos, setPhotos] = useState<VisualAsset[]>([]);
  const [albums, setAlbums] = useState<VisualCollection[]>([]);
  const [album, setAlbum] = useState('');
  let staging = draftStaging.get(draft);
  if (!staging) { staging = createStaging(); draftStaging.set(draft, staging); }
  const staged = staging;
  const { photos: attachedPhotos, documents, failed: failedFiles, progress } = useSyncExternalStore(staged.subscribe, staged.read);
  const [documentConsent, setDocumentConsent] = useState(false);
  const documentInput = useRef<HTMLInputElement>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [libraryLoading, setLibraryLoading] = useState(false);
  const loading = libraryLoading || progress !== undefined;
  const [dragging, setDragging] = useState(false);
  const dragDepth = useRef(0);
  const [error, setError] = useState('');
  const textarea = useRef<HTMLTextAreaElement>(null);
  const launchButton = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (autoFocus && !document.querySelector('[data-studio-guidance="tour"], dialog[open][data-studio-guidance]')) textarea.current?.focus();
  }, [autoFocus]);
  useEffect(() => {
    if (!recovered || staged.recovered === recovered) return;
    staged.recovered = recovered;
    staged.update({ photos: recovered.photos ?? [], documents: recovered.documents ?? [] });
    setConfirmed(false);
    setDocumentConsent(false);
    textarea.current?.focus();
  }, [recovered, staged]);
  const hasAttachments = Boolean(attachedPhotos.length || documents.length);
  const hasStagedFiles = hasAttachments || loading || failedFiles.length > 0;
  useEffect(() => onAttachmentsChange?.(hasStagedFiles), [hasStagedFiles, onAttachmentsChange]);
  async function choosePhotos() {
    setPicker('photos');
    setLibraryLoading(true);
    setError('');
    try {
      const [assets, collections] = await Promise.all([apiFetch('/api/visual/assets'), apiFetch('/api/visual/collections?kind=album')]);
      if (!assets.ok || !collections.ok) throw new Error('Could not open the media library.');
      setPhotos((await assets.json()).assets);
      setAlbums((await collections.json()).collections);
    } catch (failure) { setError((failure as Error).message); }
    finally { setLibraryLoading(false); }
  }

  function attach(asset: VisualAsset) {
    const selected = staged.read().photos;
    if (selected.length < 3 && !selected.some(({ id }) => id === asset.id)) staged.update({ photos: [...selected, asset] });
    setConfirmed(false);
    setPicker(undefined);
    textarea.current?.focus();
  }

  useEffect(() => {
    function preventFileNavigation(event: DragEvent) {
      if (event.dataTransfer?.types.includes('Files')) event.preventDefault();
      if (event.type === 'drop') {
        dragDepth.current = 0;
        setDragging(false);
      }
    }
    window.addEventListener('dragover', preventFileNavigation);
    window.addEventListener('drop', preventFileNavigation);
    return () => {
      window.removeEventListener('dragover', preventFileNavigation);
      window.removeEventListener('drop', preventFileNavigation);
    };
  }, []);

  async function receive(files: File[], retry?: { file: File; uploadId: string }) {
    if (!files.length) return;
    if (disabled || pending || loading || staged.read().progress !== undefined) {
      setError('Wait for the current request or attachment to finish before adding files.');
      return;
    }
    staged.update({ progress: 'Preparing attachments…' });
    setError('');
    try {
      const selectedIds = new Set([...attachedPhotos, ...documents].map(({ id }) => id));
      for (const [hash, id] of staged.hashes) if (!selectedIds.has(id)) staged.hashes.delete(hash);
      const unique = new Map<File, string>();
      const seen = new Set(staged.hashes.keys());
      const errors: string[] = [];
      for (const file of files.slice(0, 12)) {
        const check = prepareAttachments([file], { photo: 0, document: 0 }, Boolean(attachmentTools));
        errors.push(...check.errors);
        if (!check.accepted.length) continue;
        const bytes = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
        const hash = Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('');
        if (seen.has(hash)) {
          errors.push(`${file.name || 'Pasted photo'} is already attached.`);
          continue;
        }
        seen.add(hash);
        unique.set(file, hash);
      }
      if (files.length > 12) errors.push('Choose up to 12 files at a time. Each message can have three photos and three documents.');
      const { accepted, errors: limitErrors } = prepareAttachments([...unique.keys()],
        { photo: attachedPhotos.length, document: documents.length }, Boolean(attachmentTools));
      errors.push(...limitErrors);
      setError(errors.join(' '));
      if (accepted.length) setPicker(undefined);
      for (const [index, { file, kind }] of accepted.entries()) {
        const name = file.name || 'Pasted photo';
        const uploadId = retry?.uploadId ?? crypto.randomUUID();
        staged.update({ progress: `Uploading and processing ${name} (${index + 1} of ${accepted.length})…` });
        try {
          let attachedId: string;
          if (kind === 'photo') {
            const label = [...name.replace(/\.[^.]+$/, '')].slice(0, 95).join('') || 'Photo';
            const response = await apiFetch('/api/visual/assets', { method: 'POST', body: file,
              headers: { 'X-Photo-Id': uploadId, 'X-Photo-Label': encodeURIComponent(label) } });
            if (!response.ok) throw new Error(await readError(response));
            const asset = await response.json() as VisualAsset;
            attachedId = asset.id;
            attach(asset);
          } else {
            const response = await apiFetch('/api/assistant/documents', { method: 'POST',
              headers: { 'X-Document-Id': uploadId, 'X-Document-Name': encodeURIComponent(name) },
              body: file.slice(0, file.size, 'application/octet-stream') });
            if (!response.ok) throw new Error(await readError(response));
            const attachment = await response.json() as DocumentAttachment;
            attachedId = attachment.id;
            staged.update({ documents: [...staged.read().documents, attachment] });
            setDocumentConsent(false);
          }
          staged.hashes.set(unique.get(file)!, attachedId);
          if (retry) staged.update({ failed: staged.read().failed.filter((entry) => entry.uploadId !== retry.uploadId) });
        } catch (failure) {
          if (!retry) staged.update({ failed: [...staged.read().failed, { file, uploadId }] });
          errors.push(`${name}: ${failure instanceof Error ? failure.message : 'Could not attach this file.'}`);
          setError(errors.join(' '));
        }
      }
    } catch {
      setError('Could not read the selected files. Choose them again to retry.');
    } finally {
      staged.update({ progress: undefined });
    }
  }

  async function discard(file: DocumentAttachment) {
    setError('');
    const response = await apiFetch(`/api/assistant/documents/${file.id}/manage`, { method: 'POST', body: { action: 'remove' } });
    if (response.ok || response.status === 404) staged.update({ documents: staged.read().documents.filter((item) => item.id !== file.id) });
    else setError(await readError(response));
  }

  const messageIssue = advisorMessageIssue(value, hasAttachments);
  const showCounter = value.length >= ADVISOR_COUNTER_START;
  const showMessageIssue = Boolean(messageIssue && (value.trim() || showCounter));
  const blocked = disabled || pending || loading || failedFiles.length > 0 || Boolean(messageIssue) || (attachedPhotos.length > 0 && !attachmentTools)
    || (attachedPhotos.length > 0 && !confirmed) || (documents.length > 0 && !documentConsent && !remembered);
  const activeAlbum = albums.find((entry) => entry.id === album);
  const send = () => {
    if (blocked || staged.read().progress !== undefined || !onSend({ text: value.trim(), photos: attachedPhotos.length ? attachedPhotos : undefined,
      documents: documents.length ? documents : undefined, routineDocumentPolicy: documents.length && !documentConsent ? remembered : undefined })) return;
    onChange('');
    staged.update({ photos: [], documents: [] });
    staged.hashes.clear();
    staged.recovered = undefined;
    setConfirmed(false);
    setDocumentConsent(false);
    setPicker(undefined);
    textarea.current?.focus({ preventScroll: true });
  };

  const tool = 'grid size-11 place-items-center rounded-full border border-studio-linen text-studio-olive hover:bg-studio-linen disabled:opacity-50';
  return <form data-tour="composer" className={`relative ${home || conversational ? 'editorial-frame studio-composer-frame' : 'rounded-xl border border-studio-ivory bg-studio-pearl'} p-4 sm:p-5 ${dragging ? 'ring-2 ring-studio-taupe' : ''}`}
    onDragEnter={(event) => {
      if (!event.dataTransfer.types.includes('Files')) return;
      event.preventDefault();
      dragDepth.current++;
      setDragging(true);
    }}
    onDragOver={(event) => {
      if (!event.dataTransfer.types.includes('Files')) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = disabled || pending || loading ? 'none' : 'copy';
    }}
    onDragLeave={() => {
      dragDepth.current = Math.max(0, dragDepth.current - 1);
      if (!dragDepth.current) setDragging(false);
    }}
    onDrop={(event) => {
      if (!event.dataTransfer.types.includes('Files') && !event.dataTransfer.files.length) return;
      event.preventDefault();
      dragDepth.current = 0;
      setDragging(false);
      void receive(Array.from(event.dataTransfer.files));
    }}
    onPaste={(event) => {
      const images = pastedImages(event.clipboardData);
      if (!images.length) return;
      event.preventDefault();
      void receive(images);
    }}
    onSubmit={(event) => { event.preventDefault(); send(); }}
    onKeyDown={(event) => {
      if (event.key === 'Escape' && picker) { setPicker(undefined); launchButton.current?.focus(); }
    }}>
    {dragging && <div role="status" className="pointer-events-none absolute inset-0 z-10 grid place-items-center rounded-[20px] bg-studio-ivory/90 font-semibold text-studio-slate">Drop files here.</div>}
    {attachedPhotos.length > 0 && <div className="my-2 space-y-2 text-sm">
      <ol className="flex flex-wrap gap-3">{attachedPhotos.map((photo, index) =>
        <PhotoAttachment key={photo.id} photo={photo} index={index} remove={() => {
          staged.update({ photos: staged.read().photos.filter(({ id }) => id !== photo.id) });
          setConfirmed(false);
        }} />)}</ol>
      <label className="flex items-start gap-2"><input className="mt-0.5 size-4 shrink-0" type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} /> I have permission to use these photos and they contain no identifiable private information.</label>
    </div>}
    {documents.length > 0 && <div className="my-2 space-y-2 text-sm">
      <ul className="flex flex-wrap gap-2">{documents.map((file) => <li key={file.id} className="flex items-center gap-2 rounded-full border border-studio-ivory px-3 py-1">
        <StudioIcon name="file" /><span className="break-all">{file.name} · {file.format?.toUpperCase()} · {Math.max(1, Math.ceil((file.sizeBytes ?? 0) / 1024))} KB</span>
        <button type="button" className="underline" aria-label={`Remove ${file.name}`} disabled={loading || pending} onClick={() => void discard(file)}>Remove</button>
      </li>)}</ul>
      {remembered ? <details className="text-xs text-studio-muted"><summary className="cursor-pointer">Send shares the selected documents with the configured AI service when needed.</summary><p className="mt-1">Submit only authorized documents without private guest or employee information. Manage this confirmation in Settings.</p></details>
        : <label className="flex items-start gap-2"><input type="checkbox" checked={documentConsent} onChange={(event) => setDocumentConsent(event.target.checked)} /> I may use these files, and they contain no private guest or employee information.</label>}
    </div>}
    <div className="relative">
      {(home || conversational) && !value && <span aria-hidden="true" className="pointer-events-none absolute left-1 top-1 text-base text-studio-muted sm:text-lg">What are we <em className="font-serif text-[1.4em] leading-none">cookin'</em> up today?</span>}
      <textarea ref={textarea} aria-label={home || conversational ? "What are we cookin' up today?" : 'Ask AI Advisor'} placeholder={home || conversational ? undefined : 'Ask a marketing question…'}
        rows={home ? 3 : 2} aria-describedby={showCounter || showMessageIssue ? 'advisor-message-limit' : undefined}
        aria-invalid={showMessageIssue} value={value} onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault();
            send();
          }
        }} className="block w-full resize-y bg-transparent px-1 py-1 text-base" />
    </div>
    {(showCounter || showMessageIssue) && <p id="advisor-message-limit"
      className={`mt-1 text-right text-xs ${messageIssue ? 'text-red-800' : 'text-studio-muted'}`}>
      {messageIssue && <span role="alert">{messageIssue} </span>}
      {showCounter && `${value.length.toLocaleString('en-US')} / ${ADVISOR_MESSAGE_MAX.toLocaleString('en-US')} characters`}
    </p>}
    {documentAction && <button type="button" className="mb-2 text-sm underline underline-offset-4"
      disabled={disabled || pending || loading || documents.length >= 3} onClick={() => documentInput.current?.click()}>Upload documents</button>}
    {error && <p role="alert" className="my-2 text-sm text-studio-ink">{error}</p>}
    {failedFiles.length > 0 && <ul className="my-2 space-y-1 text-sm" aria-label="Attachments that could not be added">
      {failedFiles.map((entry) => <li className="flex flex-wrap items-center gap-2" key={entry.uploadId}>
        <span>{entry.file.name || 'Pasted photo'} could not be added.</span>
        <button type="button" className="underline" disabled={loading || pending} onClick={() => void receive([entry.file], entry)}>Retry</button>
        <button type="button" className="underline" disabled={loading}
          onClick={() => staged.update({ failed: staged.read().failed.filter((file) => file !== entry) })}>Remove</button>
      </li>)}
    </ul>}
    {loading && <p role="status" className="text-sm text-studio-muted">{progress || 'Preparing attachments'}</p>}
    <div className="relative mt-2 flex items-center gap-1">
      <input ref={documentInput} type="file" hidden multiple accept=".pdf,.docx,.xlsx,.txt,.csv"
        onChange={(event) => { void receive(Array.from(event.target.files ?? [])); event.target.value = ''; }} />
      <button type="button" className={tool} aria-label="Add to prompt" title="Add to prompt" aria-expanded={picker === 'actions'} disabled={pending || loading}
        onClick={(event) => { launchButton.current = event.currentTarget; setPicker(picker === 'actions' ? undefined : 'actions'); }}><StudioIcon name="plus" /></button>
      {attachmentTools && <>
        <button type="button" className={tool} aria-label="Attach photos" title="Attach up to three photos" aria-expanded={picker === 'photos'} disabled={pending || loading || attachedPhotos.length >= 3}
          onClick={(event) => { launchButton.current = event.currentTarget; if (picker === 'photos') setPicker(undefined); else void choosePhotos(); }}><StudioIcon name="photo" /></button>
      </>}
      {children}
      <span className="ml-auto text-xs font-bold tracking-[0.14em] text-studio-olive">P.I.P.A.</span>
      <button type="submit" aria-label={documents.length && remembered ? 'Send message and authorized documents to AI Advisor' : 'Send to AI Advisor'} disabled={blocked}
        className="grid size-11 place-items-center rounded-full bg-studio-olive text-studio-pearl hover:bg-studio-black-olive disabled:cursor-not-allowed disabled:opacity-50"><StudioIcon name="send" /></button>
    </div>
    {picker && <div className="mt-2 space-y-2 rounded-xl border border-studio-ivory p-3 text-sm">
      {picker === 'actions' && <button type="button" className={secondaryButtonClass} disabled={loading}
        onClick={() => documentInput.current?.click()}>Upload documents</button>}
      {attachmentTools && <PhotoIntake auto limit={3 - attachedPhotos.length} disabled={disabled || pending || loading}
        onConfirm={(files) => receive(files)} />}
      {picker === 'actions' ? attachmentTools && <button type="button" className={`${secondaryButtonClass} ml-2`} disabled={loading} onClick={() => void choosePhotos()}>Choose from Media Library</button> :
        <>
          <label className="block">Album <select className="ml-2 max-w-full rounded border border-studio-ivory p-1" value={album} onChange={(event) => setAlbum(event.target.value)}>
            <option value="">All accessible photos</option>
            {albums.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
          </select></label>
          {!loading && <ul className="max-h-44 overflow-auto">
            {photos.filter((entry) => !activeAlbum || activeAlbum.items.some((item) => item.assetId === entry.id)).map((entry) =>
              <li key={entry.id}><button type="button" className="w-full rounded p-2 text-left hover:bg-studio-linen" disabled={attachedPhotos.length >= 3 || attachedPhotos.some(({ id }) => id === entry.id)} onClick={() => attach(entry)}>{entry.label}</button></li>)}
          </ul>}
        </>}
    </div>}
  </form>;
}

export function PhotoAttachment({ photo, index, remove }: { photo: { id: string; label: string }; index: number; remove?: () => void }) {
  const { apiFetch } = useAuth();
  const [preview, setPreview] = useState('');
  useEffect(() => {
    let active = true;
    let url: string | undefined;
    void apiFetch(`/api/visual/assets/${photo.id}/image?size=thumb`).then(async (res) => {
      if (!res.ok) return;
      const blob = await res.blob();
      if (active) { url = URL.createObjectURL(blob); setPreview(url); }
    }).catch(() => {});
    return () => { active = false; if (url) URL.revokeObjectURL(url); };
  }, [apiFetch, photo.id]);

  return <li className="flex items-center gap-2 rounded-lg border border-studio-ivory p-1.5">
    {preview && <img src={preview} alt="" className="size-12 rounded object-cover" />}
    <span className="break-all">{index + 1}. {photo.label}</span>
    {remove && <button type="button" className="underline" aria-label={`Remove ${photo.label}`} onClick={remove}>Remove</button>}
  </li>;
}
