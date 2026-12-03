import { InstagramConnection } from '../visual/InstagramConnection';
import { PracticeInstagram } from '../visual/PracticeInstagram';
import { Link, useSearchParams } from 'react-router';
import { useEffect, useRef, useState } from 'react';
import { aiCapabilityUsable, feedSubjects, type AiCapabilityState, type FeedBaseline, type FeedBaselineEntry, type SavedFeedEvaluation, type PostDetail, type PostSummary, type VisualAsset, type VisualCollection } from '@the-pocket/shared';
import { AiAvailability } from '../advisor/AiAvailability';
import { ThinkingBowl } from '../advisor/Composer';
import { PipaResponse } from '../advisor/PipaResponse';
import { readError, useAuth } from '../auth';
import { CollectionVisibility } from '../visual/AlbumManager';
import { PhotoIntake, photoLabel } from '../visual/PhotoIntake';
import { Alert, buttonClass, Card, inputClass, secondaryButtonClass } from '../ui';

interface Tile {
  id: string;
  label: string;
  endpoint: string;
  versionId?: string;
}

function FeedImage({ tile, larger = false }: { tile: Tile; larger?: boolean }) {
  const { apiFetch } = useAuth();
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    let alive = true;
    let objectUrl: string | undefined;
    void (async () => {
      const response = await apiFetch(tile.endpoint);
      if (!response.ok || !alive) return;
      if (response.headers.get('content-type')?.startsWith('image/')) {
        const bytes = await response.blob();
        if (!alive) return;
        objectUrl = URL.createObjectURL(bytes);
        setUrl(objectUrl);
      } else {
        const signed = (await response.json()) as { url: string };
        if (alive) setUrl(signed.url);
      }
    })().catch(() => {});
    return () => { alive = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [apiFetch, tile.endpoint]);

  return <div className={larger ? "overflow-hidden bg-studio-linen" : "aspect-square overflow-hidden bg-studio-linen"}>
    {url ? <img alt={tile.label} src={url} className={larger ? "max-h-[65vh] w-full object-contain" : "h-full w-full object-cover"} />
      : <p className="grid h-full place-items-center p-2 text-center text-xs text-studio-muted">Preview unavailable or loading</p>}
  </div>;
}

function layoutIds(layout: VisualCollection) {
  return (layout.feedSlots ?? layout.items).map((item, index) => item?.assetId ?? `unavailable-${index}`);
}

function savedPlan(key: string): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string').slice(0, 24) : [];
  } catch { return []; }
}

function Planner({ storageKey }: { storageKey: string }) {
  const { apiFetch, me } = useAuth();
  const [ids, setIds] = useState(() => savedPlan(storageKey));
  const [layouts, setLayouts] = useState<VisualCollection[]>([]);
  const [albums, setAlbums] = useState<VisualCollection[]>([]);
  const [albumId, setAlbumId] = useState('');
  const [layout, setLayout] = useState<VisualCollection>();
  const [layoutName, setLayoutName] = useState('');
  const [visibility, setVisibility] = useState<VisualCollection['visibility']>('private');
  const [params, setParams] = useSearchParams();
  const linkedConversation = params.get('conversation');
  const expectedRevision = useRef(params.get('revision'));
  const initialLayout = useRef(params.get('layout'));
  const photoHandoff = useRef(params.get('photo'));
  const [baseline, setBaseline] = useState<FeedBaseline>({ revision: 0, items: [] });
  const [baselineDraft, setBaselineDraft] = useState<FeedBaseline['items']>();
  const [selection, setSelection] = useState<string[]>([]);
  const [threads, setThreads] = useState<{ id: string; title: string; feedEvaluationId?: string | null }[]>([]);
  const [thread, setThread] = useState('');
  const [instruction, setInstruction] = useState('');
  const [reviewState, setReviewState] = useState<AiCapabilityState>();
  const reviewEnabled = aiCapabilityUsable(reviewState);
  const [publish, setPublish] = useState<FeedBaselineEntry>();
  const [showIntegration, setShowIntegration] = useState(false);
  const [manager, setManager] = useState(false);
  const [existingIds, setExistingIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [dragging, setDragging] = useState<string>();
  const [assets, setAssets] = useState<VisualAsset[]>([]);
  const [published, setPublished] = useState<Tile[]>([]);
  const [includePublished, setIncludePublished] = useState(true);
  const [preview, setPreview] = useState<Tile>();
  const dialog = useRef<HTMLDialogElement>(null);
  const [review, setReview] = useState<SavedFeedEvaluation>();
  const [freshReview, setFreshReview] = useState<string>();
  const [evaluations, setEvaluations] = useState<SavedFeedEvaluation[]>([]);
  const [reviewing, setReviewing] = useState(false);
  const [privacy, setPrivacy] = useState(false);
  useEffect(() => {
    if (preview && dialog.current && !dialog.current.open) dialog.current.showModal();
  }, [preview]);
  const [error, setError] = useState('');
  const [storageError, setStorageError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    async function load() {
      try {
        const [library, content, feeds, groups, existing] = await Promise.all([
          apiFetch('/api/visual/assets'), apiFetch('/api/posts'),
          apiFetch('/api/visual/collections?kind=feed'), apiFetch('/api/visual/collections?kind=album'), apiFetch('/api/visual/feed-baseline'),
        ]);
        if (!library.ok) throw new Error(await readError(library));
        if (!content.ok) throw new Error(await readError(content));
        const { assets } = await library.json() as { assets: VisualAsset[] };
        const { posts } = await content.json() as { posts: PostSummary[] };
        if (!alive) return;
        if (!feeds.ok) throw new Error(await readError(feeds));
        if (!groups.ok) throw new Error(await readError(groups));
        setAssets(assets);
        if (photoHandoff.current && assets.some(({ id }) => id === photoHandoff.current)) setSelection([photoHandoff.current]);
        if (!existing.ok) throw new Error(await readError(existing));
        setBaseline(await existing.json());
        setManager(Boolean(me?.capabilities.includes('brand.approve')));
        const loaded = (await feeds.json() as { collections: VisualCollection[] }).collections;
        setLayouts(loaded);
        const reopen = loaded.find((entry) => entry.id === initialLayout.current);
        if (reopen) {
          if (expectedRevision.current && Number(expectedRevision.current) !== reopen.revision) {
            setNotice('This layout changed while you were editing. Review the current positions before replacing a photo.');
          }
          setLayout(reopen); setLayoutName(reopen.name); setVisibility(reopen.visibility);
          setIds(layoutIds(reopen));
          setExistingIds(reopen.items.filter((item) => item.existingFeed).map((item) => item.assetId));
        }
        setAlbums((await groups.json()).collections);
        const recent = posts.filter((item) => item.status === 'posted' && item.channel === 'instagram').slice(0, 9);
        const details = await Promise.all(recent.map(async (item) => {
          const result = await apiFetch(`/api/posts/${item.id}`);
          if (!result.ok) return null;
          const detail = await result.json() as PostDetail;
          const posted = detail.post;
          const version = detail.versions.find((entry) => entry.digest === posted?.digest && (!posted.contentVersionId || entry.id === posted.contentVersionId) && entry.media);
          if (!posted || !version) return null;
          return {
            id: item.id, versionId: version.id, label: item.title, postedAt: posted.postedAt,
            endpoint: `/api/posts/${item.id}/media?versionId=${version.id}`,
          };
        }));
        if (alive) setPublished(details.filter((tile) => tile !== null).sort((a, b) => b.postedAt.localeCompare(a.postedAt)));
      } catch (failure) {
        if (alive) setError(failure instanceof Error ? failure.message : 'Could not load the planner.');
      } finally { if (alive) setLoading(false); }
    }
    void load();
    return () => { alive = false; };
  }, [apiFetch, me]);

  function save(next: string[]) {
    setIds(next);
    if (layout) return;
    try { localStorage.setItem(storageKey, JSON.stringify(next)); }
    catch { setStorageError('This browser could not save the plan. It will last until you leave this page.'); }
  }

  function reorder(id: string, target: number) {
    const movable = ids.filter((item) => !existingIds.includes(item));
    const from = movable.indexOf(id);
    if (from < 0 || target < 0 || target >= movable.length || from === target) return;
    movable.splice(from, 1);
    movable.splice(target, 0, id);
    let next = 0;
    save(ids.map((item) => existingIds.includes(item) ? item : movable[next++]!));
  }

  function move(id: string, offset: number) {
    reorder(id, ids.filter((item) => !existingIds.includes(item)).indexOf(id) + offset);
  }

  function openLayout(next?: VisualCollection) {
    setParams({ ...(next ? { layout: next.id } : {}), ...(linkedConversation ? { conversation: linkedConversation } : {}) }, { replace: true });
    setLayout(next);
    setLayoutName(next?.name ?? '');
    setVisibility(next?.visibility ?? 'private');
    setExistingIds(next?.items.filter((item) => item.existingFeed).map((item) => item.assetId) ?? []);
    setIds(next ? layoutIds(next) : savedPlan(storageKey));
    setNotice('');
    setError('');
  }

  async function saveLayout(copy = false) {
    const current = copy ? undefined : layout;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const response = await apiFetch(`/api/visual/collections${current ? `?id=${current.id}` : ''}`, { method: 'POST', body: {
        kind: 'feed', name: copy ? `${layoutName.slice(0, 72)} copy` : layoutName,
        visibility: copy ? 'private' : visibility, revision: current?.revision,
        items: ids.map((id) => ({ assetId: id, existingFeed: existingIds.includes(id) })), baselineRevision: baseline.revision,
      } });
      if (!response.ok) {
        if (response.status === 409) {
          const fresh = await apiFetch('/api/visual/collections?kind=feed');
          if (fresh.ok) setLayouts((await fresh.json()).collections);
        }
        throw new Error(await readError(response));
      }
      const result = await response.json() as VisualCollection;
      setLayouts((items) => [...items.filter((item) => item.id !== result.id), result]);
      openLayout(result);
      setNotice('Layout saved.');
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not save the layout.');
    } finally { setSaving(false); }
  }

  function drop(targetId: string) {
    if (!dragging) return;
    reorder(dragging, ids.filter((id) => !existingIds.includes(id)).indexOf(targetId));
    setDragging(undefined);
  }

  const byId = new Map(assets.map((asset) => [asset.id, asset]));
  const movable = ids.filter((item) => !existingIds.includes(item));
  const planned = ids.map((id) => byId.get(id) ?? { id, label: 'Unavailable photo' });
  const album = albums.find((item) => item.id === albumId);
  const replacements = (id: string) => {
    const parent = byId.get(id)?.parentId;
    return assets.filter((asset) => !ids.includes(asset.id) && (asset.parentId === id || (parent && asset.parentId === parent)));
  };
  const visibleBaseline = baselineDraft ?? baseline.items;
  const available = assets.filter((item) => !(baselineDraft ? visibleBaseline.some((entry) => entry?.assetId === item.id) : ids.includes(item.id))
    && (!album || album.items.some((photo) => photo.assetId === item.id)));
  const editable = !layout || layout.editable;
  const combined = [...ids.map((id) => ({ id: byId.has(id) ? id : null, source: existingIds.includes(id) ? 'layout_existing' as const : 'planned' as const })),
    ...baseline.items.map((item) => ({ id: item?.assetId ?? null, source: 'baseline' as const }))];
  const seen = new Set<string>();
  const excluded: NonNullable<SavedFeedEvaluation['excluded']> = [];
  const reviewPhotos: SavedFeedEvaluation['photos'] = [];
  combined.forEach(({ id, source }, index) => {
    const position = index + 1;
    if (!id) { excluded.push({ position, reason: 'unavailable' }); return; }
    if (seen.has(id)) { excluded.push({ position, reason: 'duplicate' }); return; }
    if (reviewPhotos.length >= 9) { excluded.push({ position, reason: 'review_limit' }); return; }
    seen.add(id);
    reviewPhotos.push({ assetId: id, position, source, existingFeed: source !== 'planned' });
  });
  const formalPhotos: NonNullable<SavedFeedEvaluation['formalPhotos']> = [];
  if (includePublished) published.forEach((tile, index) => {
    const position = combined.length + index + 1;
    if (tile.versionId && reviewPhotos.length + formalPhotos.length < 9) formalPhotos.push({ postId: tile.id, versionId: tile.versionId, position });
    else excluded.push({ position, reason: 'review_limit' });
  });
  const matches = (evaluation: SavedFeedEvaluation) => !evaluation.outdated && evaluation.layoutId === (layout?.id ?? null)
    && evaluation.layoutRevision === (layout?.revision ?? null) && evaluation.baselineRevision === baseline.revision
    && JSON.stringify(evaluation.photos.map(({ assetId, position }) => [assetId, position])) === JSON.stringify(reviewPhotos.map(({ assetId, position }) => [assetId, position]))
    && JSON.stringify(evaluation.formalPhotos?.map(({ postId, versionId, position }) => [postId, versionId, position]) ?? [])
      === JSON.stringify(formalPhotos.filter((item) => !evaluation.excluded?.some(({ position, reason }) => position === item.position && reason === 'recorded'))
        .map(({ postId, versionId, position }) => [postId, versionId, position]))
    && JSON.stringify((evaluation.excluded ?? []).filter(({ reason }) => reason !== 'recorded').map(({ position, reason }) => [position, reason]))
      === JSON.stringify(excluded.map(({ position, reason }) => [position, reason]));

  function addPhotos(next: string[]) {
    if (baselineDraft) setBaselineDraft((items) => [...(items ?? []), ...next.filter((id) => !items?.some((item) => item?.assetId === id)).map((assetId) => ({ assetId }))].slice(0, 36));
    else save([...new Set([...ids, ...next])].slice(0, 24));
    setSelection([]);
  }

  async function uploadPhotos(files: File[], progress: (message: string) => void) {
    if (!files.length || saving) return false;
    const limit = baselineDraft ? 36 - baselineDraft.length : 24 - ids.length;
    if (files.length > 12 || files.length > limit) { setError('Select up to 12 photos per upload within the available grid slots.'); return false; }
    setSaving(true);
    setError('');
    const uploaded: VisualAsset[] = [];
    try {
      for (const [index, file] of files.entries()) {
        progress(`Uploading photo ${index + 1} of ${files.length}…`);
        const response = await apiFetch('/api/visual/assets', { method: 'POST', body: file, headers: {
          'X-Photo-Id': crypto.randomUUID(), 'X-Photo-Label': encodeURIComponent(photoLabel(file)),
        } });
        if (!response.ok) throw new Error(await readError(response));
        uploaded.push(await response.json());
      }
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Upload failed.'); }
    finally {
      setAssets((items) => [...uploaded, ...items]);
      if (uploaded.length) addPhotos(uploaded.map(({ id }) => id));
      setSaving(false);
    }
    return uploaded.length > 0;
  }

  async function updateBaseline(entry?: FeedBaselineEntry) {
    const items = (baselineDraft ?? []).filter((item): item is FeedBaselineEntry => item !== null);
    setSaving(true);
    setError('');
    try {
      const response = await apiFetch('/api/visual/feed-baseline', { method: 'POST', body: entry
        ? { action: 'publish', revision: baseline.revision, item: entry }
        : { action: 'save', revision: baseline.revision, items } });
      if (!response.ok) throw new Error(await readError(response));
      setBaseline(await response.json());
      setBaselineDraft(undefined);
      setPublish(undefined);
      if (entry) save(ids.filter((id) => id !== entry.assetId));
      setNotice(entry ? 'Publication reported in the existing feed. Save any changes to your named layout.' : 'Existing feed saved.');
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not update the existing feed.'); }
    finally { setSaving(false); }
  }

  async function shareBaselinePhotos(entry?: FeedBaselineEntry) {
    const alreadyShared = new Set(albums.filter((album) => album.visibility === 'team').flatMap((album) => album.items.map((item) => item.assetId)));
    const candidates = (entry ? [entry] : baselineDraft ?? []).filter((item) => item && byId.get(item.assetId)?.owned && !alreadyShared.has(item.assetId));
    if (!candidates.length) { setNotice('There are no additional photos you own to share.'); return; }
    setSaving(true);
    setError('');
    try {
      const response = await apiFetch('/api/visual/collections', { method: 'POST', body: {
        kind: 'album', name: 'Existing feed photographs', visibility: 'team',
        items: candidates.map((item) => ({ assetId: item!.assetId })),
      } });
      if (!response.ok) throw new Error(await readError(response));
      const album = await response.json() as VisualCollection;
      setAlbums((current) => [...current, album]);
      setNotice('Your selected photos are now available to the restaurant team.');
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not share photos.'); }
    finally { setSaving(false); }
  }
  useEffect(() => {
    if (!me?.capabilities.includes('assistant.use')) return;
    let active = true;
    void apiFetch('/api/assistant/conversations').then(async (response) => {
      if (active && response.ok) setThreads((await response.json()).conversations);
    }).catch(() => {});
    void apiFetch('/api/visual/feed-review-status').then(async (response) => {
      if (!response.ok) throw new Error('Availability could not be checked.');
      const { state } = await response.json() as { state: AiCapabilityState };
      if (active) setReviewState(state);
    }).catch(() => { if (active) setReviewState('unavailable'); });
    void apiFetch('/api/visual/feed-reviews').then(async (response) => {
      if (response.ok) {
        const { evaluations } = await response.json() as { evaluations: SavedFeedEvaluation[] };
        if (active) setEvaluations(evaluations);
      }
    }).catch(() => {});
    return () => { active = false; };
  }, [apiFetch, me]);

  async function reviewFeed() {
    if (!reviewEnabled || reviewing || !privacy || reviewPhotos.length + formalPhotos.length < 2) return;
    setReviewing(true);
    setReview(undefined);
    setError('');
    try {
      const response = await apiFetch('/api/visual/feed-review', { method: 'POST', body: { photos: reviewPhotos, formalPhotos, baselineRevision: baseline.revision, excluded, instruction, privacyConfirmed: privacy, layout: layout ? { id: layout.id, revision: layout.revision } : undefined } });
      if (!response.ok) throw new Error(await readError(response));
      const { evaluation } = await response.json() as { evaluation: SavedFeedEvaluation };
      setEvaluations((prior) => [evaluation, ...prior].slice(0, 25));
      setThread('');
      setReview(evaluation);
      setFreshReview(evaluation.id);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not review this grid.');
    } finally { setReviewing(false); }
  }

  return <div className="space-y-5">
    <header>
      <h1 data-tour="feed" className="text-4xl font-semibold">Feed Planner</h1>
      <p className="mt-1 text-sm text-studio-muted">Plan upcoming photos alongside your existing feed.</p>
    </header>
    {error && <Alert kind="error">{error}</Alert>}
    {storageError && <Alert kind="info">{storageError}</Alert>}
    {notice && <Alert kind="success">{notice}</Alert>}
    <Card title="Saved layouts">
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm font-semibold">Open layout
          <select className={inputClass} value={layout?.id ?? ''} onChange={(event) => openLayout(layouts.find((entry) => entry.id === event.target.value))}>
            <option value="">New layout / browser draft</option>
            {layouts.map((entry) => <option key={entry.id} value={entry.id}>{entry.name} · {entry.visibility}</option>)}
          </select>
        </label>
        {layout && <button className={secondaryButtonClass} onClick={() => openLayout(layouts.find((entry) => entry.id === layout.id))}>Reload saved layout</button>}
        {editable && <label className="text-sm font-semibold">Layout name
          <input className={inputClass} value={layoutName} maxLength={80} onChange={(event) => setLayoutName(event.target.value)} />
        </label>}
        {editable && <CollectionVisibility value={visibility} onChange={setVisibility} />}
        {editable && <button className={buttonClass} disabled={saving || ids.some((id) => !byId.has(id)) || !layoutName.trim()} onClick={() => void saveLayout()}>Save layout</button>}
        {layout && <button className={secondaryButtonClass} disabled={saving || ids.some((id) => !byId.has(id)) || !layoutName.trim()} onClick={() => void saveLayout(true)}>Save a private copy</button>}
      </div>
    </Card>
    <Card title={baselineDraft ? 'Set up the existing feed' : 'Add planned posts'}>
      <div className="flex flex-wrap items-end gap-3">
        {manager && !baselineDraft && <button className={secondaryButtonClass} onClick={() => { setSelection([]); setBaselineDraft(baseline.items); }}>Edit existing feed</button>}
        {baselineDraft && <>
          <button className={buttonClass} disabled={saving || baselineDraft.some((item) => !item)} onClick={() => void updateBaseline()}>Save existing feed</button>
          <button className={secondaryButtonClass} disabled={saving} onClick={() => void shareBaselinePhotos()}>Share my selected baseline photos with the team</button>
          <button className={secondaryButtonClass} onClick={() => { setBaselineDraft(undefined); setSelection([]); }}>Cancel setup</button>
        </>}
        <label className="text-sm">Album
          <select className={inputClass} value={albumId} onChange={(event) => { setAlbumId(event.target.value); setSelection([]); }}>
            <option value="">All available photos</option>
            {albums.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
          </select>
        </label>
        <label className="text-sm">Select photos
          <select aria-label="Select photos" multiple size={4} className={inputClass} value={selection} onChange={(event) =>
            setSelection(Array.from(event.currentTarget.selectedOptions, (option) => option.value))}>
            {available.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </label>
        <button className={buttonClass} disabled={saving || (!baselineDraft && !editable) || !selection.length || (baselineDraft ? baselineDraft.length + selection.length > 36 : ids.length + selection.length > 24)}
          onClick={() => addPhotos(selection)}>{baselineDraft ? 'Add existing photos' : 'Add planned photos'}</button>
        <PhotoIntake limit={Math.min(12, baselineDraft ? 36 - baselineDraft.length : 24 - ids.length)}
          disabled={saving || (!baselineDraft && !editable)} label="Upload selected photos" onConfirm={uploadPhotos} />
        {!baselineDraft && <label className="flex items-center gap-2 pb-2 text-sm">
          <input type="checkbox" checked={includePublished} onChange={(event) => setIncludePublished(event.target.checked)} /> Show formal publication records
        </label>}
      </div>
      {ids.some((id) => !byId.has(id)) && !loading && <p className="mt-2 text-sm">Remove unavailable layout tiles before saving changes.</p>}
      {baselineDraft && <p className="mt-2 text-sm text-studio-muted">Existing feed photos must belong to a team album. Use the share button to explicitly share photos you own.</p>}
    </Card>
    {layout?.baselineRevision != null && layout.baselineRevision !== baseline.revision &&
      <Alert kind="info">The existing feed changed since this layout was saved. The grid shows the current baseline.</Alert>}
    {publish && <Card title="Report a manual publication">
      <div className="space-y-2">
        <p className="text-sm">Confirm this photo was published manually. This updates the planner’s existing feed.</p>
        <label className="block text-sm">Publication date (optional)<input className={inputClass} type="date" value={publish.publishedOn ?? ''} onChange={(event) => setPublish({ ...publish, publishedOn: event.target.value || undefined })} /></label>
        <label className="block text-sm">Instagram post URL (optional)<input className={inputClass} type="url" value={publish.postUrl ?? ''} onChange={(event) => setPublish({ ...publish, postUrl: event.target.value || undefined })} /></label>
        <button className={buttonClass} disabled={saving} onClick={() => void updateBaseline(publish)}>Confirm manual publication</button>
        {byId.get(publish.assetId)?.owned && <button className={secondaryButtonClass} disabled={saving}
          onClick={() => void shareBaselinePhotos(publish)}>Share this photo with the restaurant team</button>}
        <button className={secondaryButtonClass} onClick={() => setPublish(undefined)}>Cancel</button>
      </div>
    </Card>}
    {me?.capabilities.includes('assistant.use') && !baselineDraft && <Card title="Evaluate feed" featured>
      <AiAvailability state={reviewState} />
      <div className="studio-result-split">
      <div className="max-w-lg min-w-0">
      {reviewEnabled && <>
      <p className="text-sm text-studio-muted">Evaluates up to nine eligible photos in display order.
        {excluded.length ? ` Excluded grid positions: ${excluded.map(({ position }) => position).join(', ')}.` : ''}</p>
      <label className="my-2 block text-sm">Ask about this arrangement (optional)
        <textarea className={inputClass} maxLength={600} value={instruction} disabled={reviewing} onChange={(event) => setInstruction(event.target.value)} />
      </label>
      <label className="my-2 flex gap-2 text-sm"><input type="checkbox" checked={privacy} onChange={(event) => setPrivacy(event.target.checked)} /> I have permission to use these photos and they contain no identifiable private information.</label>
      <div className="flex items-center gap-2">
        <button className={buttonClass} disabled={!privacy || reviewing || reviewPhotos.length + formalPhotos.length < 2} onClick={() => void reviewFeed()}>Evaluate arrangement</button>
      </div>
      </>}
      {evaluations.length > 0 && <label className="my-2 block text-sm">Review history
        <select aria-label="Review history" className={inputClass} value={review?.id ?? ''} disabled={reviewing} onChange={(event) => {
          setThread(''); setFreshReview(undefined); setReview(evaluations.find((item) => item.id === event.target.value));
        }}>
          <option value="">Choose an evaluation</option>
          {evaluations.map((item) => <option key={item.id} value={item.id}>{new Date(item.createdAt).toLocaleString()} · {item.photos.length + (item.formalPhotos?.length ?? 0)} photos</option>)}
        </select>
      </label>}
      </div>
      {reviewing && <div className="studio-response-region studio-local-arrival" aria-label="Feed evaluation response">
        <ThinkingBowl label="AI Advisor is preparing a feed evaluation" />
      </div>}
      {review && <div className="studio-response-region text-sm">
        <PipaResponse key={review.id} fresh={review.id === freshReview} onPresent={() => setFreshReview(undefined)}>
        {!matches(review) && <p className="font-semibold">This evaluation describes an earlier arrangement.</p>}
        {review.provider === 'mock' && <p>Simulated evaluation.</p>}
        {Boolean(review.excluded?.length) && <p>Excluded positions {review.excluded?.map(({ position, reason }) =>
          `${position} (${reason === 'review_limit' ? 'review limit' : reason === 'recorded' ? 'recorded photo unavailable' : reason})`).join(', ')}</p>}
        {review.result.story && <div className="space-y-2">
          <h3 className="font-semibold">Story across the feed</h3>
          <p>{review.result.story.summary}</p>
          {!!review.result.story.adjustments.length && <ul className="list-disc space-y-1 pl-5">
            {review.result.story.adjustments.map(({ action, position, idea }, index) =>
              <li key={index}><span className="font-semibold capitalize">{action}</span>{position ? ` near position ${position}` : ''} · {idea}</li>)}
          </ul>}
          {!!review.result.story.subjects.length && <details>
            <summary className="cursor-pointer font-medium">Subject balance</summary>
            <dl className="mt-1 divide-y divide-studio-linen">{review.result.story.subjects.map(({ subject, coverage, evidence }) =>
              <div key={subject} className="py-1"><dt className="font-medium">{feedSubjects[subject]} · {coverage}</dt><dd>{evidence}</dd></div>)}</dl>
          </details>}
        </div>}
        <ul className="list-disc pl-5">{[...review.result.observations, ...review.result.suggestions].map((line, index) => <li key={index}>{line}</li>)}</ul>
        {review.result.findings?.map((finding) => <p key={finding.position}>Position {finding.position} · {finding.observation}</p>)}
        <p>{review.result.uncertainty}</p>
        {editable && matches(review) && review.result.plannedOrder && <details>
          <summary className="cursor-pointer">Preview suggested order</summary>
          <div className="mt-2 grid grid-cols-3 gap-1">{review.result.plannedOrder.map((position) => {
            const asset = byId.get(ids[position - 1] ?? '');
            return asset && <FeedImage key={asset.id} tile={{ id: asset.id, label: asset.label, endpoint: `/api/visual/assets/${asset.id}/image?size=thumb` }} />;
          })}</div>
          <button className={secondaryButtonClass} onClick={() => {
            const proposal = review.result.plannedOrder!.map((position) => ids[position - 1]!);
            const selected = new Set(proposal);
            let index = 0;
            save(ids.map((id) => selected.has(id) ? proposal[index++]! : id));
          }}>Apply to draft arrangement</button>
        </details>}
        <label className="block">Advisor conversation
          <select className={inputClass} value={thread} onChange={(event) => setThread(event.target.value)}>
            <option value="">Start a new conversation</option>
            {threads.filter((item) => !item.feedEvaluationId || item.feedEvaluationId === review.id).map((item) =>
              <option key={item.id} value={item.id}>{item.title}</option>)}
          </select>
        </label>
        <Link className="inline-block underline" to={thread ? `/assistant?conversation=${thread}` : '/assistant'} state={{ conversationId: thread || undefined, question: 'Help me turn this feed review into practical next steps.', feedEvaluationId: review.id }}>Discuss this evaluation in Advisor</Link>
        </PipaResponse>
      </div>}
      </div>
    </Card>}
    <dialog ref={dialog} className="m-auto w-[min(90vw,48rem)] rounded-lg border border-studio-ivory bg-studio-pearl p-4 backdrop:bg-studio-ink/60" aria-label={preview?.label ?? 'Feed photograph preview'} onClose={() => setPreview(undefined)}>
      <form method="dialog" className="mb-3 flex justify-end"><button className={secondaryButtonClass} autoFocus>Close preview</button></form>
      {preview && <FeedImage key={preview.id} tile={preview} larger />}
    </dialog>
    {loading && <p role="status" className="text-sm text-studio-muted">Loading photos…</p>}
    {!loading && !planned.length && (!includePublished || !published.length)
      && <p className="text-sm text-studio-muted">Choose a library photo to start the grid.</p>}
    <div className="mx-auto grid max-w-3xl grid-cols-3 gap-1 sm:gap-2">
      {!baselineDraft && planned.map((item) => <article key={item.id} draggable={editable && !existingIds.includes(item.id)} onDragStart={() => setDragging(item.id)}
        onDragEnd={() => setDragging(undefined)} onDragOver={(event) => { if (editable && dragging) event.preventDefault(); }}
        onDrop={(event) => { event.preventDefault(); if (editable) drop(item.id); }} className="min-w-0 overflow-hidden rounded-sm bg-studio-pearl">
        <button type="button" className="block w-full" aria-label={`Preview ${item.label}`}
          onClick={() => setPreview({ id: item.id, label: item.label, endpoint: `/api/visual/assets/${item.id}/image` })}>
          <FeedImage tile={{ id: item.id, label: item.label, endpoint: `/api/visual/assets/${item.id}/image?size=thumb` }} />
        </button>
        <details className="p-1">
          <summary className="cursor-pointer truncate text-xs">{existingIds.includes(item.id) ? 'Layout existing' : 'Planned'} · {item.label}</summary>
          {!existingIds.includes(item.id) && byId.has(item.id) && <Link className="text-xs underline" to={`/visual?${new URLSearchParams({ asset: item.id, feed: layout?.id ?? 'draft',
            ...(layout ? { revision: String(layout.revision) } : {}), ...(linkedConversation ? { conversation: linkedConversation } : {}) })}`}>Open image editor</Link>}
          {manager && editable && !existingIds.includes(item.id) && <button className="block text-xs underline" onClick={() => setPublish({ assetId: item.id })}>Mark as published</button>}
          {editable && <div className="mt-2 flex flex-wrap gap-1">
            <button className={`${secondaryButtonClass} min-h-11 min-w-11 !px-2 !py-1`} aria-label={`Move ${item.label} earlier`} disabled={movable.indexOf(item.id) <= 0} onClick={() => move(item.id, -1)}>←</button>
            <button className={`${secondaryButtonClass} min-h-11 min-w-11 !px-2 !py-1`} aria-label={`Move ${item.label} later`} disabled={existingIds.includes(item.id) || movable.indexOf(item.id) === movable.length - 1} onClick={() => move(item.id, 1)}>→</button>
            <button className="px-1 text-xs underline" aria-label={`Remove ${item.label} from plan`} onClick={() => save(ids.filter((id) => id !== item.id))}>Remove</button>
          </div>}
          {editable && !existingIds.includes(item.id) && replacements(item.id).length > 0 && <label className="mt-2 block text-xs">Replace with edited copy
            <select className={inputClass} value="" onChange={(event) => {
              const replacement = event.target.value;
              if (!replacement) return;
              save(ids.map((id) => id === item.id ? replacement : id));
              setExistingIds((current) => current.map((id) => id === item.id ? replacement : id));
            }}>
              <option value="">Keep current</option>
              {replacements(item.id).map((asset) => <option key={asset.id} value={asset.id}>{asset.label}</option>)}
            </select>
          </label>}
        </details>
      </article>)}
      {visibleBaseline.map((entry, index) => {
        const asset = entry && byId.get(entry.assetId);
        const tile = asset && { id: asset.id, label: asset.label, endpoint: `/api/visual/assets/${asset.id}/image` };
        return <article key={entry?.assetId ?? `missing-${index}`} className="min-w-0 overflow-hidden rounded-sm bg-studio-pearl">
          {tile ? <button type="button" className="block w-full" aria-label={`Preview existing ${asset.label}`} onClick={() => setPreview(tile)}>
            <FeedImage tile={{ ...tile, endpoint: tile.endpoint + '?size=thumb' }} />
          </button> : <div className="grid aspect-square place-items-center bg-studio-linen text-xs">Unavailable photo</div>}
          <p className="truncate p-1 text-xs">Existing · {asset?.label ?? 'Unavailable'}</p>
          {baselineDraft && <div className="flex flex-wrap gap-2 p-1 text-xs">
            {[-1, 1].map((direction) => <button key={direction} className="min-h-11 min-w-11 underline" disabled={index + direction < 0 || index + direction >= baselineDraft.length}
              aria-label={`Move existing position ${index + 1} ${direction < 0 ? 'earlier' : 'later'}`} onClick={() => {
                const next = [...baselineDraft];
                [next[index], next[index + direction]] = [next[index + direction]!, next[index]!];
                setBaselineDraft(next);
              }}>{direction < 0 ? '←' : '→'}</button>)}
            <button className="min-h-11 min-w-11 underline" onClick={() => setBaselineDraft(baselineDraft.filter((_, i) => i !== index))}>Remove</button>
          </div>}
        </article>;
      })}
      {!baselineDraft && includePublished && published.map((item) => <article key={item.id} className="min-w-0 overflow-hidden rounded-sm bg-studio-pearl">
        <button type="button" className="block w-full" aria-label={`Preview ${item.label}`} onClick={() => setPreview(item)}><FeedImage tile={item} /></button>
        <div className="p-2"><p className="text-xs font-semibold text-studio-muted">Recorded as posted</p><p className="truncate text-sm">{item.label}</p></div>
      </article>)}
    </div>
    {me?.capabilities.includes('channel.connect') && <details className="text-sm" onToggle={(event) => setShowIntegration(event.currentTarget.open)}>
      <summary className="cursor-pointer">Optional Instagram integration</summary>
      <p className="my-2 text-studio-muted">Synchronization requires separate configuration and authorization.</p>
      {showIntegration && <InstagramConnection />}
      {showIntegration && __MOCK_AUTH__ && <details><summary className="cursor-pointer">Original practice connector</summary><PracticeInstagram /></details>}
    </details>}
  </div>;
}

export function FeedPlanner() {
  const { me } = useAuth();
  if (!me?.capabilities.includes('content.draft')) return <Alert kind="info">Your role does not have access to the feed planner.</Alert>;
  const key = `pocket.feed.${me.restaurantId}.${me.userId}`;
  return <Planner key={key} storageKey={key} />;
}
