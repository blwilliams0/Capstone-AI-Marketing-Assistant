import { useEffect, useRef, useState } from 'react';
import { readError, supabase, useAuth } from '../auth';
import { Alert, secondaryButtonClass } from '../ui';
import { acceptedPhotos, LibraryPhotoPicker, PhotoIntake } from '../visual/PhotoIntake';
import type { PhotoFormat } from '../visual/photo-renderer';

const MAX_BYTES = 10 * 1024 * 1024;

/**
 * Shows a post version's photo through a short-lived private link, and lets staff add or replace
 * it. A new photo is a new version, so an approved post needs approving again.
 */
export function PostPhoto({
  itemId,
  versionId,
  sha256,
  canEdit,
  approved,
  onChanged,
  preferredPhotoId,
}: {
  itemId: string;
  versionId: string;
  sha256: string | null;
  canEdit: boolean;
  approved: boolean;
  onChanged?: () => Promise<void>;
  preferredPhotoId?: string;
}) {
  const { apiFetch } = useAuth();
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const uploading = useRef(false);

  // Links last 5 minutes; `refresh` asks for a new one (e.g. when the image fails after expiry).
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    setUrl(null);
    if (!sha256) return;
    let alive = true;
    let localUrl: string | undefined;
    void apiFetch(`/api/posts/${itemId}/media?versionId=${versionId}`).then(async (res) => {
      if (!res.ok) {
        const message = await readError(res);
        if (alive) setError(message);
        return;
      }
      if (res.headers.get('content-type')?.startsWith('image/')) {
        const blob = await res.blob();
        if (alive) {
          localUrl = URL.createObjectURL(blob);
          setUrl(localUrl);
        }
      } else {
        const data = (await res.json()) as { url: string };
        if (alive) setUrl(data.url);
      }
    });
    return () => {
      alive = false;
      if (localUrl) URL.revokeObjectURL(localUrl);
    };
  }, [apiFetch, itemId, versionId, sha256, refresh]);

  useEffect(() => {
    if (preferredPhotoId && window.location.hash === '#post-photo') {
      document.getElementById('post-photo')?.scrollIntoView({ block: 'start' });
    }
  }, [preferredPhotoId]);

  async function downloadPhoto() {
    const res = await apiFetch(`/api/posts/${itemId}/media?versionId=${versionId}&download=1`);
    if (!res.ok) return setError(await readError(res));
    if (res.headers.get('content-type')?.startsWith('image/')) {
      const blob = await res.blob();
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = `pocket-photo.${blob.type.split('/')[1] ?? 'jpg'}`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 30_000);
    } else window.location.assign(((await res.json()) as { url: string }).url);
  }

  async function upload(file: Blob) {
    if (uploading.current) return false;
    setError(null);
    if (!acceptedPhotos.includes(file.type) || !file.size || file.size > MAX_BYTES) {
      setError('Choose a nonempty JPEG, PNG or WebP photo up to 10 MB.');
      return false;
    }
    if (approved && !window.confirm('This post is approved. Adding a photo creates a new version that needs approving again. Continue?')) return false;
    if (!supabase && !__MOCK_AUTH__) { setError('Photo upload is not available in this setup.'); return false; }
    uploading.current = true;
    setBusy(true);
    try {
      if (!supabase) {
        const response = await apiFetch(`/api/posts/${itemId}/media/practice`, { method: 'POST', body: file });
        if (!response.ok) throw new Error(await readError(response));
        await onChanged?.();
        return true;
      }
      const link = await apiFetch(`/api/posts/${itemId}/media/upload-link`, { method: 'POST', body: { contentType: file.type } });
      if (!link.ok) throw new Error(await readError(link));
      const { bucket, path, token } = (await link.json()) as { bucket: string; path: string; token: string };
      const { error: upErr } = await supabase.storage.from(bucket).uploadToSignedUrl(path, token, file, { contentType: file.type });
      if (upErr) throw new Error('The upload did not finish. Check your connection and try again.');
      const attach = await apiFetch(`/api/posts/${itemId}/media`, { method: 'POST', body: { path } });
      if (!attach.ok) throw new Error(await readError(attach));
      await onChanged?.();
      return true;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not upload this photo.');
      return false;
    } finally {
      setBusy(false);
      uploading.current = false;
    }
  }

  async function remove() {
    if (!window.confirm(approved ? 'Remove the photo? The post will need approving again.' : 'Remove the photo?')) return;
    setBusy(true);
    const res = await apiFetch(`/api/posts/${itemId}/media/remove`, { method: 'POST', body: {} });
    setBusy(false);
    if (res.ok) await onChanged?.();
    else setError(await readError(res));
  }

  return (
    <div id="post-photo" className="space-y-2">
      <h3 className="text-sm font-medium">Photo</h3>
      {sha256 ? (
        url ? (
          <a href={url} target="_blank" rel="noreferrer" className="block w-fit">
            <img src={url} alt="Photo for this post" className="max-h-72 rounded-md ring-1 ring-stone-200" onError={() => setRefresh((n) => n + 1)} />
          </a>
        ) : (
          <p className="text-xs text-stone-500">Loading photo…</p>
        )
      ) : (
        <p className="text-xs text-stone-500">No photo attached{canEdit ? ' yet. Take it using the photo plan, then add it here so it is approved with the text.' : '.'}</p>
      )}
      {sha256 && (
        <p className="text-xs text-stone-500">
          Photo file ID <code>{sha256.slice(0, 12)}</code> (part of what is approved) ·{' '}
          <button className="underline" onClick={() => void downloadPhoto()}>
            download photo
          </button>
        </p>
      )}
      {canEdit && (
        <div className="space-y-2">
          <details open={preferredPhotoId ? true : undefined}>
            <summary className="cursor-pointer text-sm font-semibold">{sha256 ? 'Replace photo' : 'Add a photo'}</summary>
            <div className="mt-2 space-y-2">
              <PhotoIntake disabled={busy} label={sha256 ? 'Replace with selected photo' : 'Attach selected photo'}
                onConfirm={async ([file], progress) => {
                  if (!file) return false;
                  progress('Preparing photo and removing location metadata…');
                  const [{ photoRenderer }, { neutralRecipe }] = await Promise.all([
                    import('../visual/photo-renderer'), import('../visual/render'),
                  ]);
                  const renderer = photoRenderer(file);
                  try {
                    const image = await renderer.render(neutralRecipe, 4096, file.type as PhotoFormat);
                    progress('Uploading photo…');
                    return await upload(image);
                  } finally { renderer.dispose(); }
                }} />
              <LibraryPhotoPicker disabled={busy} preferredId={preferredPhotoId} onChoose={async (photo) => {
                const result = await apiFetch(`/api/visual/assets/${photo.id}/image`);
                if (!result.ok) { setError(await readError(result)); return; }
                await upload(await result.blob());
              }} />
            </div>
          </details>
          {sha256 && (
            <button className={secondaryButtonClass} disabled={busy} onClick={() => void remove()}>
              Remove photo
            </button>
          )}
        </div>
      )}
      {error && <Alert kind="error">{error}</Alert>}
    </div>
  );
}
