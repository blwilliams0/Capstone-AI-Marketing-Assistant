import { useEffect, useRef, useState } from 'react';
import type { VisualAsset } from '@the-pocket/shared';
import { readError, useAuth } from '../auth';
import { Alert, inputClass, secondaryButtonClass } from '../ui';

export const acceptedPhotos = ['image/jpeg', 'image/png', 'image/webp'];
const maxBytes = 10 * 1024 * 1024;

export function photoFileIssue(file: File) {
  if (/\.(heic|heif)$/i.test(file.name) || ['image/heic', 'image/heif'].includes(file.type)) {
    return 'This device supplied an HEIC photo. Choose JPEG when exporting it, or turn on Most Compatible in iPhone Camera settings for new photos.';
  }
  if (!acceptedPhotos.includes(file.type)) return 'Choose a JPEG, PNG or WebP photo.';
  if (!file.size || file.size > maxBytes) return 'Choose a nonempty photo up to 10 MB.';
}

export function photoLabel(file: File) {
  return Array.from(file.name.replace(/\.[^.]+$/, '')).slice(0, 95).join('') || 'Photo';
}

export function LocalPreview({ file }: { file: File }) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    const preview = URL.createObjectURL(file);
    setUrl(preview);
    return () => URL.revokeObjectURL(preview);
  }, [file]);
  return <img loading="lazy" src={url} alt="" className="size-16 rounded object-cover" />;
}

export function PhotoIntake({ limit = 1, disabled, label = 'Add photos', drop = false, auto = false, onConfirm }: {
  limit?: number; disabled?: boolean; label?: string; drop?: boolean; auto?: boolean;
  onConfirm: (files: File[], progress: (message: string) => void) => void | boolean | Promise<void | boolean>;
}) {
  const camera = useRef<HTMLInputElement>(null);
  const device = useRef<HTMLInputElement>(null);
  const retake = useRef<number | null>(null);
  const submitting = useRef(false);
  const [selected, setSelected] = useState<{ id: string; file: File }[]>([]);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const blocked = disabled || !!progress;

  function stage(input: File[], replace?: number | null) {
    if (!input.length || blocked) return;
    const issues = input.flatMap((file) => {
      const issue = photoFileIssue(file);
      return issue ? [`${file.name || 'Photo'} — ${issue}`] : [];
    });
    const items = input.filter((file) => !photoFileIssue(file)).map((file) => ({ id: crypto.randomUUID(), file }));
    if (auto) {
      if (items.length > limit) issues.push(`Choose up to ${limit} ${limit === 1 ? 'photo' : 'photos'}.`);
      setError(issues.join(' '));
      void confirm(items.slice(0, limit).map(({ file }) => file), false);
      return;
    }
    if (replace != null && items[0] && selected[replace]) {
      const next = selected.slice();
      next[replace] = items[0];
      setSelected(next);
    } else {
      const count = Math.max(0, limit - selected.length);
      if (items.length > count) issues.push(`Choose up to ${limit} ${limit === 1 ? 'photo' : 'photos'}.`);
      setSelected([...selected, ...items.slice(0, count)]);
    }
    setError(issues.join(' '));
  }

  async function confirm(files = selected.map(({ file }) => file), clearError = true) {
    if (blocked || submitting.current || !files.length) return;
    submitting.current = true;
    setProgress('Preparing upload…');
    if (clearError) setError('');
    try {
      if (await onConfirm(files, setProgress) !== false) setSelected([]);
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not upload the selected photos.'); }
    finally { setProgress(''); submitting.current = false; }
  }

  return <div className="space-y-2" onDragOver={drop ? (event) => event.preventDefault() : undefined}
    onDrop={drop ? (event) => { event.preventDefault(); stage(Array.from(event.dataTransfer.files)); } : undefined}>
    <div className="flex flex-wrap gap-2">
      <input ref={camera} type="file" accept="image/*" capture="environment" aria-label="Rear camera" hidden
        onChange={(event) => {
          stage(Array.from(event.currentTarget.files ?? []), retake.current);
          event.currentTarget.value = '';
          retake.current = null;
        }} />
      <input ref={device} type="file" accept={acceptedPhotos.join(',')} aria-label="Photo files" multiple={limit > 1} hidden
        onChange={(event) => { stage(Array.from(event.currentTarget.files ?? [])); event.currentTarget.value = ''; }} />
      <button type="button" className={secondaryButtonClass} disabled={blocked || selected.length >= limit}
        onClick={() => { retake.current = null; camera.current?.click(); }}>Take a photo</button>
      <button type="button" className={secondaryButtonClass} disabled={blocked || selected.length >= limit}
        onClick={() => device.current?.click()}>Choose from device</button>
    </div>
    {drop && !selected.length && <p className="text-xs text-studio-muted">You can also drop photos here.</p>}
    {!!selected.length && <ul className="flex flex-wrap gap-2" aria-label="Photos ready to upload">
      {selected.map(({ file, id }, index) => <li key={id} className="flex min-w-0 items-center gap-2 rounded border border-studio-linen p-2">
        <LocalPreview file={file} />
        <div className="min-w-0 space-y-1 text-xs">
          <p className="max-w-32 break-all">{file.name || 'Photo'}</p>
          <button type="button" className="mr-2 underline" disabled={blocked} onClick={() => {
            retake.current = index; camera.current?.click();
          }}>Retake</button>
          <button type="button" className="underline" disabled={blocked}
            onClick={() => setSelected(selected.filter((item) => item.id !== id))}>Remove</button>
        </div>
      </li>)}
    </ul>}
    {error && <Alert kind="error">{error}</Alert>}
    {progress && <p role="status" className="text-sm">{progress}</p>}
    {!!selected.length && <button type="button" className={secondaryButtonClass} disabled={blocked}
      onClick={() => void confirm()}>{label}</button>}
  </div>;
}

export function LibraryPhotoPicker({ disabled, onChoose, preferredId }: { disabled?: boolean; onChoose: (asset: VisualAsset) => void | Promise<void>; preferredId?: string }) {
  const { apiFetch } = useAuth();
  const [photos, setPhotos] = useState<VisualAsset[]>();
  const [selected, setSelected] = useState(preferredId ?? '');
  const [error, setError] = useState('');
  async function open() {
    setError('');
    const response = await apiFetch('/api/visual/assets');
    if (!response.ok) { setError(await readError(response)); return; }
    setPhotos((await response.json() as { assets: VisualAsset[] }).assets);
  }
  return <div className="space-y-2">
    {!photos ? <button type="button" className={secondaryButtonClass} disabled={disabled} onClick={() => void open()}>Choose from Media Library</button> :
      photos.length ? <div className="flex flex-wrap items-end gap-2">
        <label className="text-sm">Library photo
          <select aria-label="Library photo" className={inputClass} value={selected} onChange={(event) => setSelected(event.target.value)}>
            <option value="">Select a photo</option>{photos.map((photo) => <option key={photo.id} value={photo.id}>{photo.label}</option>)}
          </select>
        </label>
        <button type="button" className={secondaryButtonClass} disabled={disabled || !photos.some(({ id }) => id === selected)}
          onClick={() => { const photo = photos.find(({ id }) => id === selected); if (photo) void onChoose(photo); }}>Use selected photo</button>
      </div> : <p className="text-sm text-studio-muted">No accessible library photos.</p>}
    {error && <Alert kind="error">{error}</Alert>}
  </div>;
}
