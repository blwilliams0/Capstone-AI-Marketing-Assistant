import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { advancedPhotoControls, proposedPhotoLooks, type RenderedPhotoEvidence, type VisualRecipe,
  aiCapabilityUsable, type VisualEditResult, type VisualReviewResult, type VisualStandard } from '@the-pocket/shared';
import { Link } from 'react-router';
import { AiAvailability } from '../advisor/AiAvailability';
import { StudioIcon, ThinkingBowl, usePhotoAdviceState } from '../advisor/Composer';
import { PipaResponse } from '../advisor/PipaResponse';
import { readError, useAuth } from '../auth';
import { Alert, buttonClass, inputClass, secondaryButtonClass } from '../ui';
import { neutralRecipe, presets } from './render';
import { closePhotoFrame, photoRenderer, type PhotoFormat } from './photo-renderer';
import { CreativeAssessment } from './CreativeAssessment';
import { CropFrame } from './CropFrame';

const controls = [
  ['exposure', 'Exposure', -1], ['warmth', 'Warmth', -1], ['contrast', 'Contrast', -1], ['saturation', 'Saturation', -1],
  ['highlights', 'Highlights', -1], ['shadows', 'Shadows', -1], ['sharpness', 'Sharpness', 0],
] as const;
const adjustmentControls = [...controls, ...advancedPhotoControls];
type AdjustmentKey = typeof adjustmentControls[number][0];
const groups: Record<string, AdjustmentKey[]> = {
  Light: ['exposure', 'brilliance', 'highlights', 'shadows', 'contrast', 'blackPoint', 'whitePoint'],
  Color: ['saturation', 'vibrance', 'warmth', 'tint'],
  Detail: ['sharpness', 'definition', 'noiseReduction'],
  'Film and Finish': ['grain', 'fade', 'rolloff', 'vignette'],
  'Color Grading': ['curveShadows', 'curveMidtones', 'curveHighlights', 'redSaturation', 'amberSaturation', 'greenSaturation', 'blueSaturation'],
};

function resetCrop(recipe: VisualRecipe): VisualRecipe {
  return { ...recipe, crop: 'original', cropX: undefined, cropY: undefined, cropScale: undefined,
    customRatio: undefined, rotation: undefined, straighten: undefined };
}

function blendLook(current: VisualRecipe, look: Partial<VisualRecipe>, amount: number): VisualRecipe {
  const grade = Object.fromEntries([...controls, ...advancedPhotoControls].flatMap(([key]) => {
    const value = look[key];
    return value === undefined ? [] : [[key, value * amount]];
  }));
  const { crop, rotation, cropScale, cropX, cropY, customRatio, straighten } = current;
  return { ...neutralRecipe, ...grade, crop, rotation, cropScale, cropX, cropY, customRatio, straighten,
    version: look.version ?? current.version, presetVersionId: look.presetVersionId };
}

function encodedJpeg(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(new Error('Could not prepare the rendered preview.'));
    reader.readAsDataURL(blob);
  });
}

export function PhotoEditor({ source, save, assetId, label, initialRecipe, initialPrompt, conversationId, handoffs, unsavedInitial, savedReview, savedReviewPending, onDirty, onClose }: {
  source: Blob;
  assetId: string;
  label: string;
  handoffs?: ReactNode;
  unsavedInitial?: boolean;
  onDirty?: (dirty: boolean) => void;
  onClose?: () => void;
  savedReview?: ReactNode;
  savedReviewPending?: boolean;
  initialRecipe?: VisualRecipe;
  initialPrompt?: string;
  conversationId?: string;
  save?: (image: Blob, edits: VisualRecipe, assetId: string, thread?: string) => Promise<void>;
}) {
  const { apiFetch } = useAuth();
  const photoAdviceState = usePhotoAdviceState();
  const photoAdvice = aiCapabilityUsable(photoAdviceState);
  const [baseline] = useState<VisualRecipe>(initialRecipe ?? { ...neutralRecipe, version: 2 });
  const [recipe, setRecipe] = useState(baseline);
  const dirty = Boolean(unsavedInitial || JSON.stringify(recipe) !== JSON.stringify(baseline));
  const [prompt, setPrompt] = useState(initialPrompt ?? '');
  const [previousRequests, setPreviousRequests] = useState<string[]>([]);
  const [privacy, setPrivacy] = useState(false);
  const [advice, setAdvice] = useState<{ result: VisualEditResult; recipe: VisualRecipe }>();
  const [recommendationPreview, setRecommendationPreview] = useState<{ previous: VisualRecipe; applied: VisualRecipe; preset: string | null }>();
  const [asking, setAsking] = useState(false);
  const askingRef = useRef(false);
  const assessing = useRef(false);
  const reviewWork = useRef<AbortController | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const [reviewConsent, setReviewConsent] = useState(false);
  const [compareSource, setCompareSource] = useState(true);
  const [assessment, setAssessment] = useState<{
    recipe: VisualRecipe; review: VisualReviewResult & { renderedEvidence?: RenderedPhotoEvidence };
    conversationId?: string; simulated: boolean;
  }>();
  const [cropDraft, setCropDraft] = useState<VisualRecipe>();
  const [guides, setGuides] = useState(true);
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [frameSize, setFrameSize] = useState({ width: 1, height: 1 });
  const [reviewMode, setReviewMode] = useState<'saved' | 'rendered'>(savedReview ? 'saved' : 'rendered');
  const [reviewError, setReviewError] = useState('');
  const [reviewPhase, setReviewPhase] = useState<'prepare' | 'request'>();
  const [editingReview, setEditingReview] = useState(true);
  const [reviewRequest, setReviewRequest] = useState('');
  const [freshAssessment, setFreshAssessment] = useState(false);
  const [reviewedFocus, setReviewedFocus] = useState('');
  const [before, setBefore] = useState(false);
  const cropRotation = cropDraft?.rotation;
  const cropMode = Boolean(cropDraft);
  useEffect(() => { onDirty?.(dirty || cropMode); return () => onDirty?.(false); }, [dirty, cropMode, onDirty]);
  const previewRecipe = useMemo(() => cropMode ? { ...resetCrop(recipe), rotation: cropRotation }
    : before ? neutralRecipe : recipe, [recipe, cropMode, cropRotation, before]);
  const [format, setFormat] = useState<PhotoFormat>('image/png');
  const [approved, setApproved] = useState<VisualStandard[]>([]);
  const [preset, setPreset] = useState<string | null>(initialRecipe ? null : '');
  const [intensity, setIntensity] = useState(100);
  const [renderer, setRenderer] = useState<ReturnType<typeof photoRenderer>>();
  const [ready, setReady] = useState(false);
  const [previewing, setPreviewing] = useState(true);
  const [busy, setBusy] = useState<'preparing' | 'saving'>();
  const [error, setError] = useState('');
  const [prepared, setPrepared] = useState<{ url: string; recipe: VisualRecipe; format: string }>();
  const canvas = useRef<HTMLCanvasElement>(null);
  const finishing = useRef<AbortController | null>(null);
  const miniature = useRef(new Map<string, HTMLCanvasElement>());
  const carousel = useRef<HTMLDivElement>(null);
  const looks = useMemo(() => [
    { id: '', name: 'Original', type: '', edits: {} as Partial<VisualRecipe> },
    ...proposedPhotoLooks.map((look) => ({ ...look, type: 'Proposed' })),
    ...presets.map((look) => ({ id: look.name, name: look.name, type: 'Legacy', edits: look.edits })),
    ...approved.flatMap((look) => look.recipe ? [{
      id: look.versionId, name: look.title, type: `Approved · v${look.version}`,
      edits: { ...look.recipe, presetVersionId: look.versionId },
    }] : []),
  ], [approved]);

  useEffect(() => {
    const service = photoRenderer(source);
    setRenderer(service);
    return () => {
      finishing.current?.abort();
      reviewWork.current?.abort();
      service.dispose();
    };
  }, [source]);

  useEffect(() => {
    if (!renderer) return;
    const controller = new AbortController();
    setPreviewing(true);
    void renderer.frame(previewRecipe, 900, controller.signal).then((frame) => {
      try {
        const target = canvas.current;
        if (!target || controller.signal.aborted) return;
        target.width = frame.width;
        target.height = frame.height;
        target.getContext('2d')?.drawImage(frame, 0, 0);
        setFrameSize({ width: frame.width, height: frame.height });
        setReady(true);
      } finally { closePhotoFrame(frame); }
    }).catch((failure: Error) => {
      if (!controller.signal.aborted) setError(failure.message);
    }).finally(() => {
      if (!controller.signal.aborted) setPreviewing(false);
    });
    return () => controller.abort();
  }, [renderer, previewRecipe]);

  useEffect(() => {
    if (!renderer) return;
    const controller = new AbortController();
    async function drawLooks(service: ReturnType<typeof photoRenderer>) {
      for (const look of looks) {
        if (controller.signal.aborted) return;
        const frame = await service.frame(blendLook(neutralRecipe, look.edits, 1), Math.min(288, Math.ceil(108 * (window.devicePixelRatio || 1))), controller.signal);
        try {
          const target = miniature.current.get(look.id);
          if (target && !controller.signal.aborted) {
            target.width = frame.width;
            target.height = frame.height;
            target.getContext('2d')?.drawImage(frame, 0, 0);
          }
        } finally { closePhotoFrame(frame); }
      }
    }
    void drawLooks(renderer).catch(() => {});
    return () => controller.abort();
  }, [renderer, looks]);

  useEffect(() => () => { if (prepared) URL.revokeObjectURL(prepared.url); }, [prepared]);
  useEffect(() => {
    if (prepared && (prepared.recipe !== recipe || prepared.format !== format)) setPrepared(undefined);
  }, [prepared, recipe, format]);

  useEffect(() => {
    let active = true;
    void apiFetch('/api/visual/standards').then(async (response) => {
      if (!response.ok) return;
      const { standards } = await response.json() as { standards: VisualStandard[] };
      if (active) setApproved(standards.filter((item) => item.kind === 'preset' && item.status === 'approved' && item.recipe));
    }).catch(() => {});
    return () => { active = false; };
  }, [apiFetch]);

  function applyPreset(name: string, strength: number) {
    setPreset(name);
    setIntensity(strength);
    const index = looks.findIndex((item) => item.id === name);
    const look: Partial<VisualRecipe> = looks[index]?.edits ?? {};
    const selected = carousel.current?.children.item(index);
    if (selected instanceof HTMLElement && carousel.current) {
      const rail = carousel.current;
      const target = selected.getBoundingClientRect();
      const view = rail.getBoundingClientRect();
      if (target.left < view.left || target.right > view.right) rail.scrollLeft += target.left - view.left;
    }
    const framing = recipe.crop === 'story' || recipe.crop === 'wide' || recipe.crop === 'custom' ||
      [recipe.cropScale, recipe.cropX, recipe.cropY, recipe.customRatio, recipe.straighten].some((value) => value !== undefined);
    setRecipe(blendLook(framing || look.version === 2 ? recipe : { ...recipe, version: name ? undefined : recipe.version }, look, strength / 100));
    setBefore(false);
  }

  function stepPreset(offset: number, focus = false) {
    const index = looks.findIndex((item) => item.id === preset);
    const next = Math.max(0, Math.min(looks.length - 1, index + offset));
    applyPreset(looks[next]!.id, intensity);
    if (focus) (carousel.current?.children.item(next) as HTMLElement | null)?.focus({ preventScroll: true });
  }

  function changeAdjustment(key: AdjustmentKey, value: number) {
    setPreset(null);
    setBefore(false);
    setRecipe((current) => ({
      ...current, [key]: value, presetVersionId: undefined,
      ...(advancedPhotoControls.some(([field]) => field === key) && { version: 2 as const }),
    }));
  }

  const [confirmClose, setConfirmClose] = useState(false);

  async function finish(mode: 'download' | 'save', close = false) {
    if (!renderer || !ready || cropDraft || finishing.current) return;
    const controller = new AbortController();
    finishing.current = controller;
    setBusy('preparing');
    setError('');
    try {
      const blob = await renderer.render(recipe, 4096, format, controller.signal);
      if (controller.signal.aborted) return;
      if (mode === 'save') {
        if (blob.size > 10 * 1024 * 1024) throw new Error('This file exceeds the 10 MB library limit. Choose JPEG to save a smaller copy.');
        setBusy('saving');
        await save?.(blob, recipe, assetId, assessment?.conversationId ?? conversationId);
        if (close) onClose?.();
      }
      else setPrepared({ url: URL.createObjectURL(blob), recipe, format });
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : 'Could not finish the image.');
    } finally {
      if (finishing.current === controller) {
        finishing.current = null;
        setBusy(undefined);
      }
    }
  }

  const askForEdit = useCallback(async () => {
    if (!privacy || prompt.trim().length < 3 || askingRef.current) return;
    askingRef.current = true;
    setAsking(true);
    setError('');
    setAdvice(undefined);
    try {
      const response = await apiFetch('/api/visual/edit-advice', {
        method: 'POST', body: { assetId, request: prompt, currentRecipe: recipe,
          conversationId: assessment?.conversationId ?? conversationId, privacyConfirmed: privacy, previousRequests },
      });
      if (!response.ok) throw new Error(await readError(response));
      setAdvice({ result: await response.json() as VisualEditResult, recipe });
      setPreviousRequests((prior) => [...prior, prompt.trim().slice(0, 600)].slice(-3));
      setPrompt((current) => current === prompt ? '' : current);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not get editing advice.');
    } finally { setAsking(false); askingRef.current = false; }
  }, [apiFetch, assetId, prompt, recipe, privacy, previousRequests, conversationId, assessment?.conversationId]);

  async function assessRender() {
    if (!renderer || !ready || cropDraft || !reviewConsent || assessing.current) return;
    assessing.current = true;
    setBefore(false);
    setReviewing(true);
    setEditingReview(false);
    setReviewConsent(false);
    setReviewError('');
    setAssessment(undefined);
    setReviewPhase('prepare');
    setReviewedFocus(reviewRequest.trim());
    const controller = new AbortController();
    reviewWork.current = controller;
    try {
      let preview = await renderer.render(recipe, 1100, 'image/jpeg', controller.signal);
      if (preview.size > 500_000) preview = await renderer.render(recipe, 760, 'image/jpeg', controller.signal);
      const jpeg = await encodedJpeg(preview);
      if (jpeg.length > 700_000) throw new Error('Could not fit this render within the review size limit.');
      if (controller.signal.aborted) return;
      setReviewPhase('request');
      const response = await apiFetch('/api/visual/review', {
        method: 'POST', signal: controller.signal, body: { ids: [assetId], privacyConfirmed: true,
          conversationId: assessment?.conversationId ?? conversationId, detail: 'studio',
          request: reviewRequest.trim().length >= 3 ? reviewRequest : 'Assess the current rendered edit for the intended marketing placement. Explain improvements and any remaining concerns.',
          renderedPreview: { jpeg, recipe, compareSource },
        },
      });
      if (!response.ok) throw new Error(await readError(response));
      const result = await response.json() as Omit<NonNullable<typeof assessment>, 'recipe'>;
      if (!controller.signal.aborted) {
        setAssessment({ ...result, recipe });
        setFreshAssessment(true);
        setReviewConsent(false);
      }
    } catch (failure) {
      if (!controller.signal.aborted) setReviewError(failure instanceof Error ? failure.message : 'Could not review the rendered photo.');
    } finally {
      assessing.current = false;
      reviewWork.current = null;
      if (!controller.signal.aborted) { setReviewing(false); setReviewPhase(undefined); }
    }
  }

  const activePreview = recommendationPreview?.applied === recipe ? recommendationPreview : undefined;

  function previewRecommendation(next: VisualRecipe) {
    setRecommendationPreview({ previous: activePreview?.previous ?? recipe, applied: next, preset: activePreview ? activePreview.preset : preset });
    setRecipe(next);
    setBefore(false);
    setPreset(null);
  }

  const adviceIsCurrent = advice?.recipe === recipe || (!!activePreview && advice?.recipe === activePreview.previous);
  const adviceIsPreviewed = advice?.result.recipe === recipe;
  const assessmentIsCurrent = assessment?.recipe === recipe || (!!activePreview && assessment?.recipe === activePreview.previous);
  const activePreset = looks.findIndex((look) => look.id === preset);
  const selectedLook = looks[activePreset];
  const cannotSave = !ready || !!busy || cropMode;
  const cannotClose = !!busy || asking || reviewing || savedReviewPending;
  return <div className="space-y-4" data-tour="photo-editor">
    <div className="grid min-w-0 items-start gap-3 lg:grid-cols-[13.5rem_minmax(0,1fr)]">
      <div className="min-w-0 space-y-2 lg:col-start-2 lg:row-start-1">
        <div className="relative z-20 flex flex-wrap items-center gap-2 rounded-lg border border-studio-linen bg-studio-cream p-2 pr-12" role="group" aria-label="Photo actions">
          <button className={secondaryButtonClass} aria-pressed={before} disabled={cropMode}
            onClick={() => setBefore(!before)}>{before ? 'Show adjustments' : 'Show before'}</button>
          {save && <button className={buttonClass} disabled={cannotSave} onClick={() => void finish('save')}>Save edited copy</button>}
          {onClose && <button type="button" aria-label="Close photo editor" title="Close photo editor"
            className="absolute right-2 top-2 grid size-8 place-items-center rounded hover:bg-studio-linen"
            disabled={cannotClose}
            onClick={() => dirty || cropMode ? setConfirmClose(true) : onClose()}>×</button>}
          {confirmClose && <div role="group" aria-label="Unsaved adjustments" className="order-last w-full space-y-2 rounded border border-studio-linen p-2"
            onKeyDown={(event) => { if (event.key === 'Escape' && !busy) setConfirmClose(false); }}>
            <p className="text-sm">{cropMode ? 'Apply or cancel the active crop before saving.' : 'Save this edited copy before closing?'}</p>
            <div className="flex flex-wrap gap-2">
              {save && <button type="button" className={buttonClass} disabled={cannotSave || cannotClose}
                onClick={() => void finish('save', true)}>Save and close editor</button>}
              <button type="button" className={secondaryButtonClass} disabled={cannotClose} onClick={onClose}>Discard changes</button>
              <button type="button" autoFocus className={secondaryButtonClass} disabled={!!busy}
                onClick={() => setConfirmClose(false)}>Cancel</button>
            </div>
          </div>}
          <details className="text-sm sm:relative">
            <summary className={`${secondaryButtonClass} flex cursor-pointer list-none items-center`}>More actions</summary>
            <div className="absolute inset-x-2 top-full z-20 mt-2 sm:inset-x-auto sm:right-0 sm:w-72 space-y-2 rounded-lg border border-studio-taupe bg-studio-pearl p-3 shadow-xl">
              <button className={secondaryButtonClass} disabled={cropMode} onClick={() => { setPreset(''); setIntensity(100); setRecipe({ ...neutralRecipe, version: 2 }); setBefore(false); }}>Reset adjustments</button>
              <label className="block">Export format
                <select className={inputClass} value={format} onChange={(event) => setFormat(event.target.value === 'image/jpeg' ? 'image/jpeg' : 'image/png')}>
                  <option value="image/png">PNG</option><option value="image/jpeg">JPEG</option>
                </select>
              </label>
              <button className={secondaryButtonClass} disabled={cannotSave} onClick={() => void finish('download')}>Prepare {format === 'image/png' ? 'PNG' : 'JPEG'}</button>
              {handoffs && <div className="space-y-2 border-t border-studio-linen pt-2">
                {dirty || cropMode ? <p>Save an edited copy to use these adjustments in another workflow.</p> : handoffs}
              </div>}
            </div>
          </details>
          <span className="ml-auto text-xs text-studio-muted" aria-live="polite">{dirty || cropMode ? 'Unsaved adjustments' : 'Saved photo'}</span>
          {prepared?.recipe === recipe && prepared.format === format && !cropMode && <a className={secondaryButtonClass} href={prepared.url} download={format === 'image/png' ? 'pocket-photo.png' : 'pocket-photo.jpg'}>Download image</a>}
          {busy === 'preparing' && <button className={secondaryButtonClass} onClick={() => {
            finishing.current?.abort(); finishing.current = null; setBusy(undefined);
          }}>Cancel preparation</button>}
        </div>
        <div className="grid min-h-48 min-w-0 place-items-center overflow-hidden rounded-lg bg-studio-canvas p-3" aria-busy={previewing}>
          <div className="relative inline-grid max-w-full">
            <canvas ref={canvas} aria-label={cropMode ? 'Source with crop preview' : before ? 'Before adjustments' : 'After adjustments'} role="img"
              className="block h-auto max-h-[min(48vh,37rem)] w-auto max-w-full object-contain" />
            {cropDraft && ready && <CropFrame {...frameSize} recipe={cropDraft} guides={guides} change={setCropDraft} />}
          </div>
        </div>
        <section aria-label="Photo filters" className="min-w-0 rounded-lg border border-studio-linen bg-studio-pearl p-2">
          <div className="flex min-w-0 items-center gap-1">
            <button type="button" className="grid size-10 shrink-0 place-items-center rounded-full text-studio-olive disabled:opacity-40 hover:bg-studio-linen" aria-label="Previous preset"
              disabled={activePreset <= 0 || cropMode} onClick={() => stepPreset(-1)}><StudioIcon name="left" /></button>
            <div ref={carousel} className="flex min-w-0 flex-1 snap-x gap-1.5 overflow-x-auto px-1 py-1"
              onKeyDown={(event) => {
                if (cropMode || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return;
                event.preventDefault(); stepPreset(event.key === 'ArrowLeft' ? -1 : 1, true);
              }}>
              {looks.map((look) => <button key={look.id} type="button" aria-pressed={preset === look.id} disabled={cropMode}
                onClick={() => applyPreset(look.id, intensity)}
                className={`w-[6.75rem] shrink-0 snap-start rounded-md border p-0.5 text-left text-xs ${preset === look.id ? 'border-studio-olive bg-studio-olive/10 ring-1 ring-studio-olive' : 'border-studio-linen'}`}>
                <canvas ref={(element) => { if (element) miniature.current.set(look.id, element); else miniature.current.delete(look.id); }}
                  aria-hidden="true" className="aspect-[3/2] w-full rounded-sm bg-studio-canvas object-cover" />
                <span className="block min-h-8 px-1 pt-1 font-bold">{look.name}</span>
                {look.type && <span className="block px-1 pb-0.5 text-[0.65rem] text-studio-muted">{look.type}</span>}
              </button>)}
            </div>
            <button type="button" className="grid size-10 shrink-0 place-items-center rounded-full text-studio-olive disabled:opacity-40 hover:bg-studio-linen" aria-label="Next preset"
              disabled={activePreset >= looks.length - 1 || cropMode} onClick={() => stepPreset(1)}><StudioIcon name="right" /></button>
          </div>
          {preset && <label className="mt-2 flex flex-wrap items-center gap-2 px-2 text-sm">
            Preset intensity <span aria-hidden="true" className="font-mono text-xs">{intensity}%</span>
            <input className="h-7 min-w-24 flex-1 accent-studio-olive" type="range" min="0" max="100" value={intensity}
              disabled={cropMode} onChange={(event) => applyPreset(preset, Number(event.target.value))} />
          </label>}
          {selectedLook && 'description' in selectedLook && <p className="px-2 text-xs text-studio-muted">{selectedLook.description as string}</p>}
        </section>
        {(busy || previewing && !ready) && <p role="status" className="text-sm">{busy === 'saving' ? 'Saving edited copy…' : busy ? 'Preparing full-size photo…' : 'Preparing preview…'}</p>}
        {renderer?.boundedFallback && <p className="text-xs text-studio-muted">This browser uses a bounded 1,280-pixel export.</p>}
      </div>

      <fieldset className="min-w-0 rounded-lg border border-studio-linen bg-studio-pearl p-2 lg:col-start-1 lg:row-start-1">
        <legend className="sr-only">Manual editing controls</legend>
        <div className="flex gap-2" aria-label="Editor sections">
          <button type="button" className={secondaryButtonClass} aria-pressed={!cropMode} onClick={() => { setCropDraft(undefined); setAdjustOpen(!adjustOpen || cropMode); }}>Adjust</button>
          <button type="button" className={secondaryButtonClass} aria-pressed={cropMode}
            onClick={() => { setBefore(false); setCropDraft(recipe); }}>Crop</button>
        </div>
        {!cropDraft && <div className={`mt-2 max-h-60 overflow-y-auto px-1 lg:block lg:max-h-[57vh] ${adjustOpen ? '' : 'hidden'}`}>
          {Object.entries(groups).map(([group, keys]) => <details open={group === 'Light' || undefined} key={group}
            className="border-t border-studio-linen py-2">
            <summary className="cursor-pointer text-sm font-bold">{group}</summary>
            {keys.map((key) => {
              const [, label, min] = adjustmentControls.find(([field]) => field === key)!;
              return <div key={key} className="mt-1 flex items-center gap-2">
                <label className="min-w-0 flex-1 text-xs">{label} <span aria-hidden="true" className="float-right font-mono text-studio-muted">{Math.round((recipe[key] ?? 0) * 100)}</span>
                  <input className="block h-7 w-full accent-studio-olive" type="range" min={min} max="1" step="0.01"
                    value={recipe[key] ?? 0} onChange={(event) => changeAdjustment(key, Number(event.target.value))} />
                </label>
                <button type="button" title={`Reset ${label.toLowerCase()}`} aria-label={`Reset ${label.toLowerCase()}`}
                  className="grid size-8 shrink-0 place-items-center rounded-full text-studio-olive hover:bg-studio-linen disabled:opacity-35"
                  disabled={!recipe[key]} onClick={() => changeAdjustment(key, 0)}>↶</button>
              </div>;
            })}
          </details>)}
        </div>}
        {cropDraft && <div className="mt-2 max-h-[55vh] space-y-2 overflow-y-auto px-1 pb-1">
          <label className="block text-sm font-semibold">Crop format
            <select className={inputClass} value={cropDraft.crop} onChange={(event) => {
              const crop = event.target.value as VisualRecipe['crop'];
              setCropDraft({ ...cropDraft, version: 2, crop, ...(crop === 'custom' && { customRatio: cropDraft.customRatio ?? 1 }) });
            }}>
              <option value="original">Original ratio</option><option value="square">Square · 1:1</option>
              <option value="portrait">Portrait · 4:5</option><option value="landscape">Landscape · 3:2</option>
              <option value="story">Stories · 9:16</option><option value="wide">Wide · 16:9</option>
              <option value="custom">Freeform</option>
            </select>
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={secondaryButtonClass} onClick={() => setCropDraft({ ...cropDraft,
              rotation: (((cropDraft.rotation ?? 0) + 90) % 360) as VisualRecipe['rotation'],
            })}>Rotate 90°</button>
            <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={guides} onChange={(event) => setGuides(event.target.checked)} /> Guides</label>
          </div>
          {([
            ...(cropDraft.crop === 'custom' ? [['customRatio', 'Width-to-height ratio', .4, 3, .01, 1] as const] : []),
            ['cropScale', 'Zoom', 1, 5, .01, 1],
            ['cropX', 'Horizontal position', -1, 1, .01, 0],
            ['cropY', 'Vertical position', -1, 1, .01, 0],
            ['straighten', 'Straighten', -15, 15, .1, 0],
          ] as const).map(([key, name, min, max, step, fallback]) => {
            const value = key === 'cropScale' ? 1 / (cropDraft[key] ?? 1) : cropDraft[key] ?? fallback;
            return <label key={key} className="block text-xs">{name} <span aria-hidden="true" className="float-right font-mono">{Number(value.toFixed(2))}{key === 'straighten' ? '°' : key === 'cropScale' ? '×' : ''}</span>
              <input className={`block h-7 w-full accent-studio-olive ${key === 'straighten' ? 'studio-ruler' : ''}`} type="range"
                min={min} max={max} step={step} value={value}
                onChange={(event) => setCropDraft({ ...cropDraft, version: 2, [key]: key === 'cropScale' ? 1 / Number(event.target.value) : Number(event.target.value) })} />
            </label>;
          })}
          <div className="flex flex-wrap gap-1">
            <button type="button" className={buttonClass} onClick={() => { setRecipe(cropDraft); setCropDraft(undefined); }}>Apply</button>
            <button type="button" className={secondaryButtonClass} onClick={() => setCropDraft(resetCrop(cropDraft))}>Reset crop</button>
            <button type="button" className="min-h-10 px-2 text-sm underline" onClick={() => setCropDraft(undefined)}>Cancel crop</button>
          </div>
        </div>}
      </fieldset>
    </div>

    {activePreview && <div className="flex flex-wrap items-center gap-2 text-sm">
      <p role="status">Previewing recommended adjustments. Save an edited copy or export to keep them.</p>
      <button type="button" className={secondaryButtonClass} disabled={cropMode || !!busy} onClick={() => {
        setRecipe(activePreview.previous); setPreset(activePreview.preset); setBefore(false); setRecommendationPreview(undefined);
      }}>Undo recommendation preview</button>
    </div>}
    {!photoAdvice && <section aria-label="AI photo tools" className="rounded-lg border border-studio-linen bg-studio-pearl p-4">
      <h3 className="font-serif text-2xl">Creative Photo Review and Ask for an Edit</h3>
      <AiAvailability state={photoAdviceState} />
    </section>}
    {photoAdvice && <form className="space-y-2 rounded-lg border border-studio-linen bg-studio-pearl p-4" onSubmit={(event) => { event.preventDefault(); void askForEdit(); }}>
      <label className="block font-semibold">Ask for an Edit
        <textarea className={inputClass} value={prompt} maxLength={2000} placeholder="Make this a little warmer…" onChange={(event) => setPrompt(event.target.value)} />
      </label>
      <label className="flex gap-2 text-sm"><input type="checkbox" checked={privacy} onChange={(event) => setPrivacy(event.target.checked)} /> I have permission to use this image and it contains no identifiable private information.</label>
      <button className={buttonClass} disabled={asking || cropMode || !privacy || prompt.trim().length < 3}>Suggest adjustments</button>{asking && <ThinkingBowl label="P.I.P.A. is preparing photo advice" />}
      {advice && <PipaResponse fresh>
        <details open={advice.result.rationale.length < 240 || undefined}>
          <summary className="cursor-pointer font-semibold">Editing recommendation</summary>
          <p>{advice.result.rationale}</p>
          {advice.result.observations?.map((line, index) => <p key={index}>{line}</p>)}
          {advice.result.verify?.map((line, index) => <p key={index} className="text-studio-muted">{line}</p>)}
        </details>
        {!adviceIsCurrent && !adviceIsPreviewed && <p role="status" className="text-sm text-studio-muted">The photo’s adjustments have changed since this recommendation. Your current edits are preserved. You can still use the notes to make changes manually.</p>}
        {!adviceIsPreviewed && <button type="button" className={secondaryButtonClass} disabled={cropMode || !!busy || !adviceIsCurrent}
          onClick={() => previewRecommendation(advice.result.recipe)}>Preview suggested adjustments</button>}
      </PipaResponse>}
    </form>}
    {photoAdvice && <section className="editorial-frame space-y-3 p-4" aria-label="Creative Photo Review">
      <h3 className="font-serif text-2xl">Creative Photo Review</h3>
      <AiAvailability state={photoAdviceState} />
      <div className="flex flex-wrap gap-2" role="group" aria-label="Photo review input">
        {savedReview && <button type="button" className={secondaryButtonClass} disabled={reviewing || savedReviewPending} aria-pressed={reviewMode === 'saved'}
          onClick={() => setReviewMode('saved')}>Saved photos</button>}
        <button type="button" className={secondaryButtonClass} disabled={reviewing || savedReviewPending} aria-pressed={reviewMode === 'rendered'}
          onClick={() => setReviewMode('rendered')}>Rendered edit</button>
      </div>
      {reviewMode === 'saved' ? savedReview : <div className="studio-result-split text-sm">
        <div className="max-w-lg min-w-0 space-y-2">
        <p className="font-semibold break-words">{label} · rendered edit {compareSource ? 'and source' : ''}</p>
        {!editingReview && reviewedFocus && <p className="whitespace-pre-wrap break-words text-studio-muted">{reviewedFocus}</p>}
        {reviewError && <Alert kind="error">{reviewError} Sending again can use another AI call.</Alert>}
        {editingReview && !reviewing ? <>
          <label className="block">What should P.I.P.A. focus on? <input className={inputClass} value={reviewRequest} maxLength={2000} onChange={(event) => setReviewRequest(event.target.value)} /></label>
          <label className="flex gap-2"><input type="checkbox" checked={compareSource} onChange={(event) => setCompareSource(event.target.checked)} /> Compare with the source image</label>
          <label className="flex gap-2"><input type="checkbox" checked={reviewConsent} onChange={(event) => setReviewConsent(event.target.checked)} /> I have permission to use all reviewed images and they contain no identifiable private information.</label>
          <button type="button" className={buttonClass} disabled={!ready || cropMode || !reviewConsent || !!busy} onClick={() => void assessRender()}>Assess this rendered edit</button>
        </> : !reviewing && <button type="button" className={secondaryButtonClass} onClick={() => setEditingReview(true)}>{reviewError ? 'Edit and retry' : 'Review again'}</button>}
        </div>
        {reviewPhase && <div className="studio-response-region studio-local-arrival">
          {reviewPhase === 'prepare' ? <p role="status">Preparing the edited photo…</p> : <ThinkingBowl label="P.I.P.A. is reviewing the rendered photo" />}
        </div>}
        {assessment && !editingReview && <div className="studio-response-region">
          <PipaResponse fresh={freshAssessment} onPresent={() => setFreshAssessment(false)}>
          {assessment.simulated && <p className="text-xs text-studio-muted">Simulated review of the supplied pixels.</p>}
          {!assessmentIsCurrent && <p role="status" className="text-sm text-studio-muted">This assessment is for an earlier set of adjustments. Your current edits are preserved.</p>}
          <CreativeAssessment review={assessment.review} compact showChannels />
          <div className="flex flex-wrap gap-2">
            {assessment.review.suggestedRecipe && <button type="button" className={secondaryButtonClass} disabled={cropMode || !!busy || !assessmentIsCurrent} onClick={() => {
              previewRecommendation(assessment.review.suggestedRecipe!);
              canvas.current?.scrollIntoView({ block: 'center' });
            }}>Preview recommended edits</button>}
            {assessment.review.styles?.map(({ name, reason, recipe: style }) => <button type="button" key={name} title={reason} className={secondaryButtonClass} disabled={cropMode || !!busy || !assessmentIsCurrent}
              onClick={() => { previewRecommendation(style); canvas.current?.scrollIntoView({ block: 'center' }); }}>Preview {name}</button>)}
            {assessment.conversationId && <Link className={secondaryButtonClass} to={`/assistant?conversation=${assessment.conversationId}`}>Open review in Advisor</Link>}
          </div>
          </PipaResponse>
        </div>}
      </div>}
    </section>}
    {error && <Alert kind="error">{error}</Alert>}
  </div>;
}
