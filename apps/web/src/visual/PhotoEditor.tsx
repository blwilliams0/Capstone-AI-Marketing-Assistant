import { useCallback, useEffect, useRef, useState } from 'react';
import { advancedPhotoControls, proposedPhotoLooks, type RenderedPhotoEvidence, type VisualRecipe,
  type VisualEditResult, type VisualReviewResult, type VisualStandard } from '@the-pocket/shared';
import { Link } from 'react-router';
import { ThinkingBowl, usePhotoAdviceAvailable } from '../advisor/Composer';
import { readError, useAuth } from '../auth';
import { Alert, buttonClass, inputClass, secondaryButtonClass } from '../ui';
import { neutralRecipe, presets } from './render';
import { closePhotoFrame, photoRenderer, type PhotoFormat } from './photo-renderer';
import { CreativeAssessment } from './CreativeAssessment';

const controls = [
  ['exposure', 'Exposure'], ['warmth', 'Warmth'], ['contrast', 'Contrast'], ['saturation', 'Saturation'],
  ['highlights', 'Highlights'], ['shadows', 'Shadows'], ['sharpness', 'Sharpness'],
] as const;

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

export function PhotoEditor({ source, save, assetId, initialRecipe, initialPrompt, conversationId }: {
  source: Blob;
  assetId: string;
  initialRecipe?: VisualRecipe;
  initialPrompt?: string;
  conversationId?: string;
  save?: (image: Blob, edits: VisualRecipe, assetId: string, thread?: string) => Promise<void>;
}) {
  const { apiFetch } = useAuth();
  const photoAdvice = usePhotoAdviceAvailable();
  const [recipe, setRecipe] = useState<VisualRecipe>(initialRecipe ?? { ...neutralRecipe, version: 2 });
  const [prompt, setPrompt] = useState(initialPrompt ?? '');
  const [previousRequests, setPreviousRequests] = useState<string[]>([]);
  const [privacy, setPrivacy] = useState(false);
  const [advice, setAdvice] = useState<VisualEditResult>();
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
  const [section, setSection] = useState<'Adjust' | 'Filters' | 'Crop'>('Adjust');
  const [format, setFormat] = useState<PhotoFormat>('image/png');
  const [approved, setApproved] = useState<VisualStandard[]>([]);
  const [preset, setPreset] = useState('');
  const [intensity, setIntensity] = useState(100);
  const [before, setBefore] = useState(false);
  const [renderer, setRenderer] = useState<ReturnType<typeof photoRenderer>>();
  const [ready, setReady] = useState(false);
  const [previewing, setPreviewing] = useState(true);
  const [busy, setBusy] = useState<'preparing' | 'saving'>();
  const [error, setError] = useState('');
  const [prepared, setPrepared] = useState<{ url: string; recipe: VisualRecipe; format: string }>();
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const finishing = useRef<AbortController | null>(null);
  const miniature = useRef(new Map<string, HTMLCanvasElement>());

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
    void renderer.frame(before ? neutralRecipe : recipe, 900, controller.signal).then((frame) => {
      try {
        const target = canvas.current;
        if (!target || controller.signal.aborted) return;
        target.width = frame.width;
        target.height = frame.height;
        target.getContext('2d')?.drawImage(frame, 0, 0);
        setReady(true);
      } finally { closePhotoFrame(frame); }
    }).catch((failure: Error) => {
      if (!controller.signal.aborted) setError(failure.message);
    }).finally(() => {
      if (!controller.signal.aborted) setPreviewing(false);
    });
    return () => controller.abort();
  }, [renderer, recipe, before]);

  useEffect(() => {
    if (!renderer || section !== 'Filters') return;
    const controller = new AbortController();
    async function drawLooks(service: ReturnType<typeof photoRenderer>) {
      for (const look of proposedPhotoLooks) {
        if (controller.signal.aborted) return;
        const frame = await service.frame({ ...neutralRecipe, ...look.edits }, 144, controller.signal);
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
  }, [renderer, section]);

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
    const approvedPreset = approved.find((item) => item.versionId === name);
    const practice = presets.find((item) => item.name === name);
    const proposed = proposedPhotoLooks.find((item) => item.id === name);
    const look: Partial<VisualRecipe> = approvedPreset?.recipe
      ? { ...approvedPreset.recipe, presetVersionId: approvedPreset.versionId } : proposed?.edits ?? practice?.edits ?? {};
    const framing = recipe.crop === 'story' || recipe.crop === 'wide' || recipe.crop === 'custom' ||
      [recipe.cropScale, recipe.cropX, recipe.cropY, recipe.customRatio, recipe.straighten].some((value) => value !== undefined);
    setRecipe(blendLook(framing || proposed ? recipe : { ...recipe, version: name ? undefined : recipe.version }, look, strength / 100));
    setBefore(false);
  }

  async function finish(mode: 'download' | 'save') {
    if (!renderer || !ready || finishing.current) return;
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
      setAdvice(await response.json() as VisualEditResult);
      setPreviousRequests((prior) => [...prior, prompt.trim().slice(0, 600)].slice(-3));
      setPrompt('');
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not get editing advice.');
    } finally { setAsking(false); askingRef.current = false; }
  }, [apiFetch, assetId, prompt, recipe, privacy, previousRequests, conversationId, assessment?.conversationId]);

  async function assessRender() {
    if (!renderer || !ready || !reviewConsent || assessing.current) return;
    assessing.current = true;
    setBefore(false);
    setReviewing(true);
    setError('');
    const controller = new AbortController();
    reviewWork.current = controller;
    try {
      let preview = await renderer.render(recipe, 1100, 'image/jpeg', controller.signal);
      if (preview.size > 500_000) preview = await renderer.render(recipe, 760, 'image/jpeg', controller.signal);
      const jpeg = await encodedJpeg(preview);
      if (jpeg.length > 700_000) throw new Error('Could not fit this render within the review size limit.');
      if (controller.signal.aborted) return;
      const response = await apiFetch('/api/visual/review', {
        method: 'POST', signal: controller.signal, body: { ids: [assetId], privacyConfirmed: true,
          conversationId: assessment?.conversationId ?? conversationId, detail: 'studio',
          request: 'Assess the current rendered edit for the intended marketing placement. Explain improvements and any remaining concerns.',
          renderedPreview: { jpeg, recipe, compareSource },
        },
      });
      if (!response.ok) throw new Error(await readError(response));
      const result = await response.json() as Omit<NonNullable<typeof assessment>, 'recipe'>;
      if (!controller.signal.aborted) {
        setAssessment({ ...result, recipe });
        setReviewConsent(false);
      }
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : 'Could not review the rendered photo.');
    } finally {
      assessing.current = false;
      reviewWork.current = null;
      if (!controller.signal.aborted) setReviewing(false);
    }
  }

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_16rem]">
      <div className="space-y-3">
        <div className="grid min-h-56 place-items-center rounded-md bg-studio-slate p-4" aria-busy={previewing}>
          <canvas ref={canvas} aria-label={before ? 'Before adjustments' : 'After adjustments'} role="img"
            className={`max-h-[60vh] max-w-full object-contain ${section === 'Crop' && !before ? 'cursor-move touch-none' : ''}`}
            onPointerDown={(event) => {
              if (section !== 'Crop' || before || !ready || event.button !== 0) return;
              event.currentTarget.setPointerCapture(event.pointerId);
              drag.current = { x: event.clientX, y: event.clientY };
            }}
            onPointerMove={(event) => {
              const from = drag.current;
              if (!from) return;
              const dx = (event.clientX - from.x) / Math.max(1, event.currentTarget.clientWidth);
              const dy = (event.clientY - from.y) / Math.max(1, event.currentTarget.clientHeight);
              drag.current = { x: event.clientX, y: event.clientY };
              setRecipe((current) => ({ ...current, version: 2,
                cropX: Math.max(-1, Math.min(1, (current.cropX ?? 0) + dx * 2)),
                cropY: Math.max(-1, Math.min(1, (current.cropY ?? 0) + dy * 2)),
              }));
            }}
            onLostPointerCapture={() => { drag.current = null; }} />
        </div>
        <div className="flex flex-wrap gap-2">
          <button className={secondaryButtonClass} aria-pressed={before} onClick={() => setBefore(!before)}>{before ? 'Show adjustments' : 'Show before'}</button>
          <label className="text-sm">Export format
            <select className={inputClass} value={format} onChange={(event) => setFormat(event.target.value === 'image/jpeg' ? 'image/jpeg' : 'image/png')}>
              <option value="image/png">PNG</option><option value="image/jpeg">JPEG</option>
            </select>
          </label>
          <button className={secondaryButtonClass} disabled={!ready || !!busy} onClick={() => void finish('download')}>Prepare {format === 'image/png' ? 'PNG' : 'JPEG'}</button>
          {prepared?.recipe === recipe && prepared.format === format && <a className={secondaryButtonClass} href={prepared.url} download={format === 'image/png' ? 'pocket-photo.png' : 'pocket-photo.jpg'}>Download image</a>}
          {save && <button className={buttonClass} disabled={!ready || !!busy} onClick={() => void finish('save')}>Save edited copy</button>}
          {busy === 'preparing' && <button className={secondaryButtonClass} onClick={() => {
            finishing.current?.abort();
            finishing.current = null;
            setBusy(undefined);
          }}>Cancel preparation</button>}
        </div>
        {(busy || previewing && !ready) && <p role="status" className="text-sm">{busy === 'saving' ? 'Saving edited copy…' : busy ? 'Preparing full-size photo…' : 'Preparing preview…'}</p>}
        {renderer?.boundedFallback && <p className="text-xs text-studio-muted">This browser uses a bounded 1,280-pixel export.</p>}
        {photoAdvice && <form className="space-y-2 rounded-md border border-studio-linen p-3" onSubmit={(event) => { event.preventDefault(); void askForEdit(); }}>
          <label className="block font-semibold">Ask for an edit
            <textarea className={inputClass} value={prompt} maxLength={2000} placeholder="Make this a little warmer…" onChange={(event) => setPrompt(event.target.value)} />
          </label>
          <label className="flex gap-2 text-sm"><input type="checkbox" checked={privacy} onChange={(event) => setPrivacy(event.target.checked)} /> I have permission to use this image and it contains no identifiable private information.</label>
          <button className={buttonClass} disabled={asking || !privacy || prompt.trim().length < 3}>Suggest adjustments</button>{asking && <ThinkingBowl label="AI Advisor is preparing photo advice" />}
          {advice && <div role="status" className="space-y-2 text-sm">
            <p>{advice.rationale}</p>
            <button type="button" className={secondaryButtonClass} onClick={() => { setRecipe(advice.recipe); setBefore(false); setPreset(''); setAdvice(undefined); }}>Preview suggested adjustments</button>
          </div>}
        </form>}
        {photoAdvice && <details className="space-y-2 rounded-md border border-studio-linen p-3">
          <summary className="cursor-pointer font-semibold">Review rendered edit</summary>
          <label className="flex gap-2 text-sm">
            <input type="checkbox" checked={compareSource} disabled={reviewing} onChange={(event) => setCompareSource(event.target.checked)} /> Compare with the source image
          </label>
          <label className="flex gap-2 text-sm">
            <input type="checkbox" checked={reviewConsent} disabled={reviewing} onChange={(event) => setReviewConsent(event.target.checked)} /> I have permission to use all reviewed images and they contain no identifiable private information.
          </label>
          <button type="button" className={buttonClass} disabled={!ready || !reviewConsent || reviewing || !!busy}
            onClick={() => void assessRender()}>Assess this rendered edit</button>
          {reviewing && <ThinkingBowl label="AI Advisor is reviewing the rendered photo" />}
          {assessment && <div className="space-y-2">
            {assessment.simulated && <p className="text-xs text-studio-muted">Simulated review of the supplied pixels.</p>}
            {assessment.recipe !== recipe && <p className="text-xs text-studio-muted">This assessment is for an earlier set of adjustments.</p>}
            <CreativeAssessment review={assessment.review} />
            {assessment.conversationId && <Link className="text-sm underline" to={`/assistant?conversation=${assessment.conversationId}`}>Open review in Advisor</Link>}
          </div>}
        </details>}
        {error && <Alert kind="error">{error}</Alert>}
      </div>
      <fieldset className="space-y-3" disabled={asking}>
        <legend className="sr-only">Manual editing controls</legend>
        <div className="flex flex-wrap gap-1" aria-label="Editor sections">
          {(['Adjust', 'Filters', 'Crop'] as const).map((item) => <button key={item} className={secondaryButtonClass} aria-pressed={section === item} onClick={() => setSection(item)}>{item}</button>)}
        </div>
        {section === 'Filters' && <>
          <h3 className="text-sm font-semibold">Proposed practice looks</h3>
          <div className="grid grid-cols-2 gap-2">
            {proposedPhotoLooks.map((look) => <button key={look.id} type="button" aria-pressed={preset === look.id}
              onClick={() => applyPreset(look.id, intensity)}
              className={`overflow-hidden rounded border p-1 text-left text-xs ${preset === look.id ? 'border-studio-slate ring-1 ring-studio-slate' : 'border-studio-linen'}`}>
              <canvas ref={(element) => { if (element) miniature.current.set(look.id, element); else miniature.current.delete(look.id); }}
                aria-hidden="true" className="aspect-[4/3] w-full rounded bg-studio-linen object-contain" />
              <span className="block px-1 py-1 font-semibold">{look.name}</span>
            </button>)}
          </div>
          {proposedPhotoLooks.find((look) => look.id === preset) && <p className="text-xs text-studio-muted">
            {proposedPhotoLooks.find((look) => look.id === preset)?.description}
          </p>}
          <label className="block text-sm font-semibold">Other presets
          <select className={inputClass} value={preset} onChange={(event) => applyPreset(event.target.value, intensity)}>
            <option value="">None / manual</option>
            <optgroup label="Proposed practice looks">{proposedPhotoLooks.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}</optgroup>
            <optgroup label="Earlier practice presets">{presets.map(({ name }) => <option key={name} value={name}>{name}</option>)}</optgroup>
            {approved.length > 0 && <optgroup label="Management-approved presets">
              {approved.map((item) => <option key={item.versionId} value={item.versionId}>{item.title} · v{item.version}</option>)}
            </optgroup>}
          </select>
        </label>
        {preset && <label className="block text-sm">Preset intensity {intensity}%
          <input className="block w-full accent-studio-slate" type="range" min="0" max="100" value={intensity} onChange={(event) => applyPreset(preset, Number(event.target.value))} />
        </label>}
        </>}
        {section === 'Adjust' && <>{controls.map(([key, label]) => (
          <label key={key} className="block text-sm">{label} <span className="float-right tabular-nums">{Math.round(recipe[key] * 100)}</span>
            <input className="block w-full accent-studio-slate" type="range" min={key === 'sharpness' ? 0 : -1} max="1" step="0.01"
              value={recipe[key]} onChange={(event) => { setPreset(''); setRecipe({ ...recipe, [key]: Number(event.target.value) }); }} />
          </label>
        ))}
          <details className="space-y-2 border-t border-studio-linen pt-2">
            <summary className="cursor-pointer text-sm font-semibold">Advanced adjustments</summary>
            {advancedPhotoControls.map(([key, label, min]) => <label key={key} className="block text-sm">
              {label} <span className="float-right tabular-nums">{Math.round((recipe[key] ?? 0) * 100)}</span>
              <input className="block w-full accent-studio-slate" type="range" min={min} max="1" step="0.01" value={recipe[key] ?? 0}
                onChange={(event) => { setPreset(''); setRecipe({ ...recipe, version: 2, [key]: Number(event.target.value) }); }} />
            </label>)}
          </details>
        </>}
        {section === 'Crop' && <><button className={secondaryButtonClass} onClick={() => setRecipe({ ...recipe,
          rotation: (((recipe.rotation ?? 0) + 90) % 360) as VisualRecipe['rotation'],
        })}>Rotate 90°</button>
        <label className="block text-sm font-semibold">Crop format
          <select className={inputClass} value={recipe.crop} onChange={(event) => {
            const crop = event.target.value as VisualRecipe['crop'];
            setRecipe({ ...recipe, crop, ...(crop === 'story' || crop === 'wide' || crop === 'custom' ? { version: 2 as const } : {}),
              ...(crop === 'custom' ? { customRatio: recipe.customRatio ?? 1 } : {}) });
          }}>
            <option value="original">Original ratio</option><option value="square">Square · 1:1</option>
            <option value="portrait">Portrait · 4:5</option><option value="landscape">Landscape · 3:2</option>
            <option value="story">Stories · 9:16</option><option value="wide">Wide · 16:9</option>
            <option value="custom">Custom</option>
          </select>
        </label>
        <p className="text-xs text-studio-muted">Choose a format or reduce crop size, then drag the preview to reposition the crop.</p>
        {([
          ...(recipe.crop === 'custom' ? [['customRatio', 'Custom width-to-height ratio', .4, 3, .01, 1] as const] : []),
          ['cropScale', 'Crop size', .2, 1, .01, 1],
          ['cropX', 'Horizontal crop position', -1, 1, .01, 0],
          ['cropY', 'Vertical crop position', -1, 1, .01, 0],
          ['straighten', 'Straighten (degrees)', -15, 15, .1, 0],
        ] as const).map(([key, label, min, max, step, fallback]) => <label key={key} className="block text-sm">
          {label} <span className="float-right tabular-nums">{recipe[key] ?? fallback}</span>
          <input className="block w-full accent-studio-slate" type="range" min={min} max={max} step={step} value={recipe[key] ?? fallback}
            onChange={(event) => setRecipe({ ...recipe, version: 2, [key]: Number(event.target.value) })} />
        </label>)}
        </>}
        <button className={secondaryButtonClass} onClick={() => { setPreset(''); setIntensity(100); setRecipe({ ...neutralRecipe, version: 2 }); setBefore(false); }}>Reset adjustments</button>
      </fieldset>
    </div>
  );
}
