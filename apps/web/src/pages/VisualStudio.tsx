import { AdvisorFeedback } from '../visual/AdvisorMemory';
import { VisualStandards } from '../visual/VisualStandards';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useLocation, Link, useSearchParams } from 'react-router';
import { aiCapabilityUsable, type CreativeEvent, type PostSummary, type RenderedPhotoEvidence, type VisualAsset, type VisualCollection, type VisualRecipe, type VisualReviewResult } from '@the-pocket/shared';
import { readError, useAuth } from '../auth';
import { Alert, buttonClass, Card, inputClass, secondaryButtonClass } from '../ui';
import { AlbumManager } from '../visual/AlbumManager';
import { AlbumChoice, PhotoSharing, privatePhoto, useSavePhotoAlbum, visibilityLabel } from '../visual/PhotoSharing';
import { PhotoEditor } from '../visual/PhotoEditor';
import { PhotoIntake, photoLabel } from '../visual/PhotoIntake';
import { ThinkingBowl, usePhotoAdviceState } from '../advisor/Composer';
import { AiAvailability } from '../advisor/AiAvailability';
import { PipaResponse } from '../advisor/PipaResponse';
import { PhotoDialog } from '../visual/PhotoDialog';
import { CreativeAssessment } from '../visual/CreativeAssessment';

function usePrivateImage(id: string, thumbnail = false, enabled = true) {
  const { apiFetch } = useAuth();
  const [result, setResult] = useState<{ id: string; blob?: Blob; url?: string }>();
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    let url: string | undefined;
    void (async () => {
      const response = await apiFetch(`/api/visual/assets/${id}/image?size=${thumbnail ? 'thumb' : 'full'}`, { signal: controller.signal });
      if (controller.signal.aborted) return;
      if (response.ok) {
        const blob = await response.blob();
        if (controller.signal.aborted) return;
        if (thumbnail) url = URL.createObjectURL(blob);
        setResult({ id, url, blob: thumbnail ? undefined : blob });
      } else {
        setResult({ id });
      }
    })().catch(() => { if (!controller.signal.aborted) setResult({ id }); });
    return () => { controller.abort(); if (url) URL.revokeObjectURL(url); };
  }, [id, thumbnail, apiFetch, enabled]);
  return result?.id === id ? result : undefined;
}

function AssetTile({ asset, active, open }: { asset: VisualAsset; active: boolean; open: () => void }) {
  const tile = useRef<HTMLButtonElement>(null);
  const [visible, setVisible] = useState(typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    if (!tile.current || visible) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) setVisible(true);
    }, { rootMargin: '200px' });
    observer.observe(tile.current);
    return () => observer.disconnect();
  }, [visible]);
  const image = usePrivateImage(asset.id, true, visible);
  return (
    <button ref={tile} type="button" onClick={open} aria-pressed={active}
      className={`overflow-hidden rounded-md border bg-studio-pearl text-left text-studio-ink ${active ? 'border-studio-slate ring-2 ring-studio-slate' : 'border-studio-linen hover:border-studio-taupe'}`}>
      {image?.url ? <img src={image.url} alt="" className="aspect-[4/3] w-full object-cover" />
        : <div className="grid aspect-[4/3] place-items-center bg-studio-linen p-2 text-xs">{image ? 'Preview unavailable' : 'Loading preview…'}</div>}
      <span className="block truncate px-3 pt-2 text-sm font-semibold">{asset.label}</span>
      <span className="block px-3 pb-2 text-xs text-studio-muted">
        {asset.parentId ? 'Edited copy' : 'Source photo'} · {visibilityLabel[asset.sharing ?? 'private']}
      </span>
    </button>
  );
}

type Upload = { id: string; blob: Blob; label: string; parentId?: string; edits?: VisualRecipe; thread?: string };
type StudioReview = VisualReviewResult & { renderedEvidence?: RenderedPhotoEvidence };

export function VisualWorkspace({ advisor = false, initialAssetId, initialPrompt, showAlbums, conversationId, eventId, capture, style }: { advisor?: boolean; initialAssetId?: string; initialPrompt?: string; showAlbums?: boolean; conversationId?: string; eventId?: string; capture?: boolean; style?: number }) {
  const { me, apiFetch } = useAuth();
  const [albums, setAlbums] = useState<VisualCollection[]>([]);
  const [albumRevision, setAlbumRevision] = useState(0);
  const [choice, setChoice] = useState(privatePhoto);
  const [audience, setAudience] = useState('all');
  const [batchBusy, setBatchBusy] = useState(false);
  const saveAlbum = useSavePhotoAlbum();
  const [assets, setAssets] = useState<VisualAsset[]>();
  const [active, setActive] = useState<string | undefined>(initialAssetId);
  const [albumIds, setAlbumIds] = useState<string[] | null>(null);
  const [reviewIds, setReviewIds] = useState<string[]>([]);
  const [privacyConfirmed, setPrivacyConfirmed] = useState(false);
  const [review, setReview] = useState<StudioReview>();
  const [reviewId, setReviewId] = useState<string>();
  const [freshReview, setFreshReview] = useState<string>();
  const [reviewConversation, setReviewConversation] = useState<string>();
  const [simulatedReview, setSimulatedReview] = useState(false);
  const reviewing = useRef(false);
  const [awaitingReview, setAwaitingReview] = useState(false);
  const [showReviewForm, setShowReviewForm] = useState(true);
  const [reviewError, setReviewError] = useState('');
  const [reviewRequest, setReviewRequest] = useState('');
  const [reviewedLabels, setReviewedLabels] = useState<string[]>([]);
  const [reviewedFocus, setReviewedFocus] = useState('');
  const [libraryOpen, setLibraryOpen] = useState(Boolean(showAlbums) && !capture);
  const [intakeOpen, setIntakeOpen] = useState(Boolean(capture));
  const edited = useRef(false);
  const editingChanged = useCallback((changed: boolean) => { edited.current = changed; }, []);
  const editor = useRef<HTMLDivElement>(null);
  const libraryTrigger = useRef<HTMLButtonElement>(null);
  const [reviewAssetId, setReviewAssetId] = useState<string>();
  const [reviewHistory, setReviewHistory] = useState<{ id: string; result: StudioReview; createdAt: string; assetCount: number;
    simulated: boolean; conversationId?: string | null }[]>([]);
  const [reviewPreview, setReviewPreview] = useState<{ assetId: string; recipe: VisualRecipe; id: string }>();
  const [query, setQuery] = useState('');
  const [view, setView] = useState('all');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState<Upload>();
  const selected = assets?.find((asset) => asset.id === active);
  const effectiveReviewIds = reviewIds.length ? reviewIds : active ? [active] : [];
  const selectedLabels = effectiveReviewIds.map((id) => assets?.find((asset) => asset.id === id)?.label).filter((label): label is string => Boolean(label));
  const canUse = me?.capabilities.includes('content.draft') ?? false;
  const photoAdviceState = usePhotoAdviceState();
  const canAsk = me?.capabilities.includes('assistant.use');
  const canReview = aiCapabilityUsable(photoAdviceState);

  const load = useCallback(async () => {
    const result = await apiFetch('/api/visual/assets');
    if (!result.ok) return setError(await readError(result));
    setAssets(((await result.json()) as { assets: VisualAsset[] }).assets);
  }, [apiFetch]);

  const loadAlbums = useCallback(async () => {
    const response = await apiFetch('/api/visual/collections?kind=album');
    if (!response.ok) throw new Error(await readError(response));
    setAlbums(((await response.json()) as { collections: VisualCollection[] }).collections);
  }, [apiFetch]);

  async function refreshSharing() {
    await Promise.all([load(), loadAlbums()]);
    setAlbumRevision((current) => current + 1);
    setAlbumIds(null);
  }

  useEffect(() => {
    if (canUse && !advisor) void loadAlbums().catch(() => setError('Could not load sharing albums.'));
  }, [advisor, canUse, loadAlbums]);

  useEffect(() => {
    if (canUse) void load().catch(() => setError('Could not load the photo library.'));
  }, [canUse, load]);

  useEffect(() => {
    if (!conversationId || !eventId) return;
    const control = new AbortController();
    void apiFetch(`/api/assistant/conversations/${conversationId}`, { signal: control.signal }).then(async (response) => {
      if (control.signal.aborted) return;
      if (!response.ok) throw new Error(await readError(response));
      const { creativeEvents } = await response.json() as { creativeEvents: CreativeEvent[] };
      if (control.signal.aborted) return;
      const event = creativeEvents.find((item) => item.id === eventId);
      if (!event || !initialAssetId || !event.assetIds.includes(initialAssetId)) throw new Error('This editing handoff is unavailable.');
      const review = event.payload.review;
      const subject = review?.recommendedSubject ?? (event.assetIds.length === 1 ? 1 : undefined);
      const recipe = event.kind === 'recommendation' ? event.payload.recipe
        : review?.renderedEvidence?.sourceAssetId === initialAssetId ? review.renderedEvidence.recipe
        : subject && event.assetIds[subject - 1] === initialAssetId
          ? (style !== undefined ? review?.styles?.[style]?.recipe : undefined) ?? review?.suggestedRecipe ?? review?.styles?.[0]?.recipe
          : undefined;
      if (recipe) setReviewPreview({ assetId: initialAssetId, recipe, id: eventId });
    }).catch((failure: Error) => { if (!control.signal.aborted) setError(failure.message); });
    return () => control.abort();
  }, [apiFetch, conversationId, eventId, initialAssetId, style]);

  async function upload(request: Upload, batch = false) {
    setBusy(true);
    setError('');
    setNotice('');
    setRetry(undefined);
    try {
      const thread = request.thread ?? conversationId;
      const response = await apiFetch('/api/visual/assets', {
        method: 'POST', body: request.blob,
        headers: {
          'X-Photo-Id': request.id, 'X-Photo-Label': encodeURIComponent(request.label),
          ...(request.parentId && { 'X-Photo-Parent': request.parentId, 'X-Photo-Edits': JSON.stringify(request.edits),
            ...(thread && { 'X-Photo-Conversation': thread }) }),
        },
      });
      if (!response.ok) {
        if (response.status >= 500) setRetry(request);
        throw new Error(await readError(response));
      }
      const saved = await response.json() as VisualAsset;
      setAssets((current) => [saved, ...(current ?? []).filter((item) => item.id !== saved.id)]);
      if (request.parentId || !edited.current) setActive(saved.id);
      if (advisor) {
        setReviewIds([saved.id]);
        setPrivacyConfirmed(false);
        setReview(undefined);
      }
      if (!batch) setNotice(request.parentId ? 'Edited copy saved.' : 'Photo added to your private library.');
      return saved;
    } catch (failure) {
      const message = failure instanceof Error ? failure.message : 'Upload failed.';
      setError(message);
      if (request.parentId || batch) throw new Error(message);
    } finally { setBusy(false); }
  }

  async function receive(list: File[], progress: (message: string) => void) {
    if (!list.length || busy || batchBusy) return false;
    if (choice.visibility !== 'private' && !choice.albumId && !choice.name.trim()) {
      setError('Choose a shared album or enter a name for a new album.');
      return false;
    }
    setBatchBusy(true);
    const saved: string[] = [];
    try {
      for (const [index, file] of list.entries()) {
        progress(`Uploading photo ${index + 1} of ${list.length}…`);
        const photo = await upload({ id: crypto.randomUUID(), blob: file, label: photoLabel(file) }, true);
        if (photo) saved.push(photo.id);
      }
      if (choice.visibility !== 'private') {
        await saveAlbum(choice, albums, saved);
        await refreshSharing();
      }
      setNotice(`${saved.length} ${saved.length === 1 ? 'photo' : 'photos'} added · ${visibilityLabel[choice.visibility]}`);
      setChoice(privatePhoto);
      setIntakeOpen(false);
    } catch (failure) {
      setError(`${failure instanceof Error ? failure.message : 'Upload failed.'} ${saved.length ? `Saved photos: ${saved.length}. Check Manage sharing for their current access.` : ''}`.trim());
      return saved.length > 0;
    } finally {
      setBatchBusy(false);
    }
  }

  function toggleReview(id: string) {
    setReviewIds((current) => current.includes(id) ? current.filter((value) => value !== id) : [...current, id].slice(0, 3));
    setReview(undefined);
    setShowReviewForm(true);
    setPrivacyConfirmed(false);
  }

  async function assess() {
    if (reviewing.current || !privacyConfirmed || !effectiveReviewIds.length) return;
    reviewing.current = true;
    const submittedIds = [...effectiveReviewIds];
    setReviewedLabels(selectedLabels);
    setReviewedFocus(reviewRequest.trim());
    setAwaitingReview(true);
    setPrivacyConfirmed(false);
    setShowReviewForm(false);
    setReview(undefined);
    setReviewError('');
    try {
      const thread = conversationId ?? reviewConversation;
      const response = await apiFetch('/api/visual/review', { method: 'POST',
        body: { ids: submittedIds, privacyConfirmed: true, conversationId: thread, startConversation: !thread, detail: 'studio',
          ...(reviewRequest.trim().length >= 3 && { request: reviewRequest }) } });
      if (!response.ok) throw new Error(await readError(response));
      const result = await response.json() as { reviewId: string; review: VisualReviewResult; simulated: boolean; conversationId?: string };
      setReview(result.review);
      setReviewId(result.reviewId);
      setFreshReview(result.reviewId);
      setReviewConversation(result.conversationId);
      setSimulatedReview(result.simulated);
      const subject = result.review.recommendedSubject ?? (submittedIds.length === 1 ? 1 : undefined);
      setReviewAssetId(subject ? submittedIds[subject - 1] : undefined);
    } catch (failure) { setReviewError(failure instanceof Error ? failure.message : 'Could not read the photo review.'); }
    finally { reviewing.current = false; setAwaitingReview(false); }
  }

  async function loadReviewHistory() {
    if (!active) return;
    try {
      const response = await apiFetch(`/api/visual/reviews?assetId=${active}`);
      if (!response.ok) return setError(await readError(response));
      setReviewHistory((await response.json()).reviews);
    } catch { setError('Could not load saved photo reviews.'); }
  }

  function openPhoto(id: string, recipe?: VisualRecipe) {
    if ((id !== active || recipe) && edited.current && !window.confirm('Switch photos and discard unsaved edits?')) return;
    if (recipe) setReviewPreview({ assetId: id, recipe, id: crypto.randomUUID() });
    setActive(id);
    setLibraryOpen(false);
    setPrivacyConfirmed(false);
    setReviewHistory([]);
    requestAnimationFrame(() => editor.current?.scrollIntoView({ block: 'start' }));
  }

  if (!canUse) return <Alert kind="info">Your role does not have access to private photo tools.</Alert>;
  const shown = (assets ?? []).filter((item) => (!albumIds || albumIds.includes(item.id)) && item.label.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())
    && (audience === 'all' || (audience === 'private') === (!item.sharing || item.sharing === 'private'))
    && (view === 'all' || (view === 'edited') === Boolean(item.parentId)));

  const savedReview = <div className="studio-result-split text-sm">
    <div className="max-w-lg min-w-0 space-y-3">
    {(awaitingReview || !showReviewForm) && reviewedLabels.length > 0 && <p className="font-semibold break-words">{reviewedLabels.join(' · ')}</p>}
    {(awaitingReview || !showReviewForm) && reviewedFocus && <p className="whitespace-pre-wrap break-words text-studio-muted">{reviewedFocus}</p>}
    {reviewError && <Alert kind="error">{reviewError} Sending again can use another AI call.</Alert>}
    {showReviewForm && !awaitingReview && <>
      <p className="text-studio-muted">{selectedLabels.length ? `Selected: ${selectedLabels.join(', ')}` : 'Choose up to three photos in Media Library.'}</p>
      {reviewIds.length > 0 && active && <button type="button" className="text-sm underline" onClick={() => {
        setReviewIds([]); setPrivacyConfirmed(false);
      }}>Review only the open photo</button>}
      <button type="button" className="text-sm underline" onClick={() => {
        setLibraryOpen(true);
      }}>{effectiveReviewIds.length ? 'Change saved photos or compare' : 'Open Media Library'}</button>
      <label className="block">What should P.I.P.A. focus on? <input className={inputClass} value={reviewRequest} maxLength={2000} onChange={(event) => setReviewRequest(event.target.value)} /></label>
      <label className="flex items-start gap-2">
        <input type="checkbox" checked={privacyConfirmed} onChange={(event) => setPrivacyConfirmed(event.target.checked)} />
        I have permission to use these photos and they contain no identifiable guests or private details.
      </label>
      <button type="button" className={buttonClass} disabled={!privacyConfirmed || !effectiveReviewIds.length || busy} onClick={() => void assess()}>
        {effectiveReviewIds.length > 1 ? 'Compare photos' : 'Review photo'}
      </button>
    </>}
    {!awaitingReview && !showReviewForm && <button type="button" className={secondaryButtonClass} onClick={() => setShowReviewForm(true)}>
      {reviewError ? 'Edit and retry' : 'Review again'}
    </button>}
    {active && !awaitingReview && <button type="button" className={secondaryButtonClass} onClick={() => void loadReviewHistory()}>Load selected photo’s saved reviews</button>}
    {!awaitingReview && reviewHistory.map((record) => <button key={record.id} type="button" className={secondaryButtonClass} onClick={() => {
      setReview(record.result); setReviewId(record.id); setFreshReview(undefined); setReviewAssetId(record.assetCount === 1 ? active : undefined);
      setSimulatedReview(record.simulated); setReviewConversation(record.conversationId ?? undefined);
      setReviewedLabels(record.assetCount === 1 && selected ? [selected.label] : [`Saved comparison · ${record.assetCount} photos`]);
      setShowReviewForm(false); setReviewError(''); setReviewedFocus('');
    }}>Review from {new Date(record.createdAt).toLocaleString()}</button>)}
    </div>
    {awaitingReview && <div className="studio-response-region studio-local-arrival" aria-label="Photo review response">
      <ThinkingBowl label="P.I.P.A. is reviewing the saved photos" />
    </div>}
    {review && !awaitingReview && <div className="studio-response-region">
      <PipaResponse key={reviewId} fresh={Boolean(reviewId && reviewId === freshReview)} onPresent={() => setFreshReview(undefined)}>
      {simulatedReview && <Alert kind="info">Simulated result. The practice provider makes no visual judgments.</Alert>}
      <CreativeAssessment review={review} compact showChannels />
      <button type="button" className={secondaryButtonClass} onClick={() => {
        setShowReviewForm(true); setLibraryOpen(true);
      }}>Change reviewed photos</button>
      {reviewAssetId && (review.renderedEvidence || review.suggestedRecipe) && <button type="button" className={buttonClass} onClick={() => {
        openPhoto(reviewAssetId, review.renderedEvidence?.recipe ?? review.suggestedRecipe);
      }}>{review.renderedEvidence ? 'Reopen reviewed recipe' : 'Preview recommended edits'}</button>}
      {reviewAssetId && !review.renderedEvidence && review.styles?.map((item) => <button key={item.name} type="button" className={secondaryButtonClass} title={item.reason} onClick={() => {
        openPhoto(reviewAssetId, item.recipe);
      }}>Preview {item.name}</button>)}
      {reviewConversation && <Link className="block text-sm underline" to={`/assistant?conversation=${reviewConversation}`}>Open the review in Advisor</Link>}
      {reviewId && <AdvisorFeedback key={reviewId} reviewId={reviewId} />}
      </PipaResponse>
    </div>}
  </div>;

  return (
    <div className="space-y-5">
      {error && <Alert kind="error">{error} {retry && <button type="button" className="underline" onClick={() => void upload(retry).catch(() => {})}>Retry upload</button>}</Alert>}
      {notice && <Alert kind="success">{notice}</Alert>}
      <div className="grid grid-cols-2 gap-2" data-tour="photo-intake">
        <button type="button" aria-haspopup="dialog" aria-expanded={intakeOpen}
          className="min-h-12 rounded-lg bg-studio-midnight px-3 text-sm font-bold text-white hover:bg-studio-heritage"
          onClick={() => setIntakeOpen(true)}>+ Add Photos</button>
        <button ref={libraryTrigger} type="button" id="visual-library" aria-haspopup="dialog" aria-expanded={libraryOpen}
          className="min-h-12 rounded-lg bg-studio-olive px-3 text-sm font-bold text-white hover:bg-studio-black-olive"
          onClick={() => setLibraryOpen(true)}>{advisor ? 'Photos for this review' : 'Media Library'}</button>
      </div>
      <PhotoDialog title="Add Photos" open={intakeOpen} close={() => { if (!batchBusy) setIntakeOpen(false); }}>
        <div className="space-y-3">
          <p className="text-xs text-studio-muted">Up to 10 JPEG, PNG or WebP photos, each up to 10 MB.</p>
          {error && <Alert kind="error">{error}</Alert>}
          <PhotoIntake limit={10} disabled={busy || batchBusy} label="Save selected photos" drop onConfirm={receive} />
          {!advisor && <fieldset disabled={batchBusy}><AlbumChoice choice={choice} albums={albums} change={setChoice} /></fieldset>}
        </div>
      </PhotoDialog>
      <PhotoDialog title="Media Library" open={libraryOpen} wide close={() => setLibraryOpen(false)}>
        {!advisor && assets && <AlbumManager initiallyOpen={showAlbums} assets={assets} onFilter={setAlbumIds} refresh={albumRevision} onChanged={() => void refreshSharing().catch(() => setError("Could not reload sharing."))} />}
        <div className="mb-3 flex flex-wrap gap-2">
          <input className={`${inputClass} max-w-64`} type="search" aria-label="Search your photos" placeholder="Search your photos" value={query} onChange={(event) => setQuery(event.target.value)} />
          <select className={`${inputClass} max-w-40`} aria-label="Filter originals and edits" value={view} onChange={(event) => setView(event.target.value)}>
            <option value="all">All photos</option><option value="source">Source photos</option><option value="edited">Edited copies</option>
          </select>
          {!advisor && <select className={`${inputClass} max-w-40`} aria-label="Filter by sharing" value={audience} onChange={(event) => setAudience(event.target.value)}>
            <option value="all">Any visibility</option><option value="private">Only me</option><option value="shared">Shared photos</option>
          </select>}
        </div>
        {!assets ? <p className="text-sm text-studio-muted">Loading photo library…</p>
          : !shown.length ? <p className="text-sm text-studio-muted">{assets.length ? 'No photos match those filters.' : 'Add a photo above to start your library.'}</p>
            : <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {shown.map((asset) => (
                <div key={asset.id} className="grid gap-2">
                  <AssetTile asset={asset} active={active === asset.id}
                    open={() => openPhoto(asset.id)} />
                  {canReview && asset.owned !== false && <label className="flex gap-2 text-sm">
                    <input type="checkbox" checked={reviewIds.includes(asset.id)} disabled={awaitingReview || reviewIds.length === 3 && !reviewIds.includes(asset.id)}
                      onChange={() => toggleReview(asset.id)} /> Select for review
                  </label>}
                </div>
              ))}
            </div>}
        {!advisor && selected && selected.owned !== false && <div className="mt-4">
          <PhotoSharing key={selected.id} id={selected.id} albums={albums} onChange={refreshSharing} />
        </div>}
      </PhotoDialog>
      {selected && <div ref={editor} className="scroll-mt-3"><Card title={selected.label}>
        <SelectedPhoto key={`${selected.id}:${reviewPreview?.assetId === selected.id ? reviewPreview.id : ''}`} asset={selected} assets={assets ?? []} onSource={openPhoto} onDirty={editingChanged} onClose={() => {
            setActive(undefined); setReviewPreview(undefined);
            requestAnimationFrame(() => libraryTrigger.current?.focus());
          }} savedReview={canReview ? savedReview : undefined} savedReviewPending={awaitingReview}
          suggested={reviewPreview?.assetId === selected.id ? reviewPreview.recipe : undefined} initialPrompt={selected.id === initialAssetId ? initialPrompt : undefined}
          conversationId={conversationId ?? (reviewPreview?.assetId === selected.id ? reviewConversation : undefined)}
          save={async (blob, edits, parentId, thread) => { await upload({ id: crypto.randomUUID(), blob, label: `${selected.label.slice(0, 84)} — edited`, parentId, edits, thread }); }} />
        {!advisor && selected.owned !== false && <PhotoSharing key={selected.id} id={selected.id} albums={albums} onChange={refreshSharing} />}
      </Card></div>}
      {!selected && canAsk && <Card title="Creative Photo Review">
        <AiAvailability state={photoAdviceState} />
        {canReview && savedReview}
      </Card>}
    </div>
  );
}

function SelectedPhoto({ asset, assets, onSource, save, initialPrompt, suggested, conversationId, savedReview, savedReviewPending, onDirty, onClose }: {
  savedReview?: ReactNode; savedReviewPending?: boolean; onDirty: (dirty: boolean) => void; onClose: () => void;
  suggested?: VisualRecipe; initialPrompt?: string; conversationId?: string; asset: VisualAsset; assets: VisualAsset[]; onSource: (id: string) => void;
  save: (blob: Blob, edits: VisualRecipe, parentId: string, thread?: string) => Promise<void>;
}) {
  // Older derivatives may describe an edit of an already-rendered derivative.
  // Replay that recipe on its immediate input, preserving earlier edits.
  const [replay, setReplay] = useState(false);
  const [changed, setChanged] = useState(false);
  const changedEditor = useCallback((dirty: boolean) => { setChanged(dirty); onDirty(dirty); }, [onDirty]);
  const source = assets.find((item) => item.id === asset.parentId);
  const replaySource = replay && !suggested && asset.edits ? source : undefined;
  const input = replaySource ?? asset;
  const image = usePrivateImage(input.id);
  const { apiFetch } = useAuth();
  const [posts, setPosts] = useState<PostSummary[]>();
  const [postId, setPostId] = useState('');
  const [error, setError] = useState('');
  const [loadingDrafts, setLoadingDrafts] = useState(false);

  async function loadPosts() {
    setLoadingDrafts(true);
    setError('');
    try {
      const response = await apiFetch('/api/posts');
      if (!response.ok) throw new Error(await readError(response));
      setPosts(((await response.json()) as { posts: PostSummary[] }).posts.filter((item) => item.status !== 'posted' && item.status !== 'archived'));
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not load drafts.'); }
    finally { setLoadingDrafts(false); }
  }

  const handoffs = <>
    <div className="grid gap-2">
      <Link className={secondaryButtonClass} to={`/feed-planner?photo=${asset.id}`}>Use in Feed Planner</Link>
      <Link className={secondaryButtonClass} to="/create" state={{ photoAssetId: asset.id }}>Prepare a content draft</Link>
    </div>
    <div className="flex flex-wrap items-end gap-2 border-t border-studio-linen pt-3">
      {!posts ? <button type="button" className={secondaryButtonClass} disabled={loadingDrafts} onClick={() => void loadPosts()}>{loadingDrafts ? 'Loading drafts…' : 'Choose a draft to attach this version'}</button>
        : posts.length ? <>
          <label className="min-w-0 max-w-full text-sm font-semibold">Content draft
            <select aria-label="Content draft" className={inputClass} value={postId} onChange={(event) => { setPostId(event.target.value); }}>
              <option value="">Choose a draft</option>
              {posts.map((post) => <option key={post.id} value={post.id}>{post.title}</option>)}
            </select>
          </label>
          {postId && <Link className={secondaryButtonClass} to={`/posts/${postId}#post-photo`} state={{ photoAssetId: asset.id }}>Open selected draft to attach photo</Link>}
        </> : <Link to="/posts" className="text-sm underline">Create a draft before attaching a photo.</Link>}
    </div>
  </>;
  return <div id="photo-editor" className="space-y-4">
    {!image?.blob && <button type="button" className={secondaryButtonClass} onClick={onClose}>Close photo editor</button>}
    {source && <div className="flex flex-wrap gap-3">
      <button className="text-sm font-semibold underline underline-offset-4" type="button" onClick={() => onSource(source.id)}>Open source: {source.label}</button>
      {asset.edits && !suggested && <button className="text-sm underline underline-offset-4" type="button" onClick={() => { if (!changed || window.confirm('Change views and discard unsaved edits?')) setReplay(!replay); }}>
        {replay ? 'Show stored edited copy' : 'Edit recorded recipe from source'}
      </button>}
    </div>}
    {image?.blob ? <PhotoEditor key={input.id} source={image.blob} label={input.label} onDirty={changedEditor} onClose={onClose} unsavedInitial={!!suggested} savedReview={savedReview} savedReviewPending={savedReviewPending} handoffs={handoffs} save={input.owned === false ? undefined : save} assetId={input.id} initialRecipe={suggested ?? (replaySource ? asset.edits ?? undefined : undefined)} initialPrompt={initialPrompt} conversationId={conversationId} /> : <p role="status">{image ? 'Photo unavailable.' : 'Loading image…'}</p>}
    {error && <Alert kind="error">{error}</Alert>}
  </div>;
}

export function VisualStudio() {
  const [params] = useSearchParams();
  const { hash } = useLocation();
  useEffect(() => {
    if (hash === '#visual-standards') document.getElementById('visual-standards')?.scrollIntoView({ block: 'start' });
  }, [hash]);
  return <div className="space-y-5">
    <header data-tour="visual">
      <h1 className="text-4xl font-semibold">Visual Studio</h1>
      <p className="mt-1 text-sm text-studio-muted">Prepare photographs, compare adjustments, and save edited versions.</p>
    </header>
    {params.get('feed') && <Link className="text-sm underline underline-offset-4"
      to={`/feed-planner?${new URLSearchParams({
        ...(params.get('feed') !== 'draft' ? { layout: params.get('feed')! } : {}),
        ...(params.get('revision') ? { revision: params.get('revision')! } : {}),
        ...(params.get('conversation') ? { conversation: params.get('conversation')! } : {}),
      })}`}>Return to Feed Planner</Link>}
    {params.get('conversation') && <Link className="text-sm underline underline-offset-4"
      to={`/assistant?conversation=${encodeURIComponent(params.get('conversation')!)}`}>Return to conversation</Link>}
    <VisualWorkspace key={params.toString()} eventId={params.get('event') ?? undefined} initialAssetId={params.get('asset') ?? undefined} conversationId={params.get('conversation') ?? undefined} showAlbums={params.get('albums') === '1'} capture={params.get('capture') === '1'} style={params.has('style') ? Number(params.get('style')) : undefined} />
    <details id="visual-standards" data-tour="standards" open={hash === '#visual-standards' || undefined} className="rounded-lg border border-studio-linen bg-studio-pearl p-4"><summary className="cursor-pointer font-serif text-2xl">Visual Standards</summary><div className="mt-3"><VisualStandards /></div></details>
  </div>;
}
