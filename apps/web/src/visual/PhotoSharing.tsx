import { useState } from 'react';
import type { VisualCollection } from '@the-pocket/shared';
import { readError, useAuth } from '../auth';
import { Alert, inputClass, secondaryButtonClass } from '../ui';
import { CollectionVisibility } from './AlbumManager';

export const visibilityLabel = { private: 'Only me', team: 'Restaurant team', management: 'Management only' };
export type SharingChoice = { visibility: VisualCollection['visibility']; albumId: string; name: string };
export const privatePhoto: SharingChoice = { visibility: 'private', albumId: '', name: '' };

export function AlbumChoice({ choice, albums, change }: {
  choice: SharingChoice; albums: VisualCollection[]; change: (choice: SharingChoice) => void;
}) {
  return <div className="grid gap-2 sm:grid-cols-2">
    <CollectionVisibility value={choice.visibility} onChange={(visibility) => change({ ...privatePhoto, visibility })} />
    {choice.visibility !== 'private' && <>
      <label className="text-sm font-semibold">Album
        <select className={inputClass} value={choice.albumId} onChange={(event) => change({ ...choice, albumId: event.target.value })}>
          <option value="">Create a new album</option>
          {albums.filter((album) => album.owned && album.visibility === choice.visibility).map((album) =>
            <option key={album.id} value={album.id}>{album.name}</option>)}
        </select>
      </label>
      {!choice.albumId && <label className="text-sm font-semibold">New album name
        <input maxLength={80} className={inputClass} value={choice.name} onChange={(event) => change({ ...choice, name: event.target.value })} />
      </label>}
      <p className="text-sm text-studio-muted sm:col-span-2">This album grants internal access to the selected audience. External AI permission is handled separately.</p>
    </>}
  </div>;
}

export function useSavePhotoAlbum() {
  const { apiFetch } = useAuth();
  return async (choice: SharingChoice, albums: VisualCollection[], ids: string[], remove = false) => {
    const album = albums.find((item) => item.owned && item.id === choice.albumId && item.visibility === choice.visibility);
    if (choice.albumId && !album) throw new Error('This album is unavailable. Reload before trying again.');
    const items = new Set(album?.items.map((item) => item.assetId));
    for (const id of ids) {
      if (remove) items.delete(id);
      else items.add(id);
    }
    const response = await apiFetch(album ? `/api/visual/collections?id=${album.id}` : '/api/visual/collections', {
      method: 'POST',
      body: {
        kind: 'album', name: album?.name ?? choice.name,
        visibility: choice.visibility, revision: album?.revision,
        items: [...items].map((assetId) => ({ assetId })),
      },
    });
    if (!response.ok) throw new Error(await readError(response));
  };
}

export function PhotoSharing({ id, albums, onChange }: { id: string; albums: VisualCollection[]; onChange: () => Promise<void> }) {
  const save = useSavePhotoAlbum();
  const [choice, setChoice] = useState<SharingChoice>(privatePhoto);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const members = albums.filter((album) => album.owned && album.items.some((item) => item.assetId === id));
  async function update(selection: SharingChoice, remove = false) {
    setBusy(true);
    setError('');
    try {
      await save(selection, albums, [id], remove);
      await onChange();
      setChoice(privatePhoto);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not change album membership.');
    } finally {
      setBusy(false);
    }
  }
  return <details className="rounded border border-studio-linen p-3">
    <summary className="cursor-pointer text-sm font-semibold">Manage sharing</summary>
    <div className="mt-3 space-y-3">
      {error && <Alert kind="error">{error}</Alert>}
      <p className="text-sm">Removing a photo from one album leaves any access granted through another shared album in place.</p>
      <ul className="space-y-2">{members.map((album) => <li key={album.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span>{album.name} · {visibilityLabel[album.visibility]}</span>
        <button type="button" className={secondaryButtonClass} disabled={busy}
          onClick={() => void update({ albumId: album.id, visibility: album.visibility, name: album.name }, true)}>Remove from album</button>
      </li>)}</ul>
      <AlbumChoice choice={choice} albums={albums} change={setChoice} />
      <button type="button" className={secondaryButtonClass} disabled={busy || choice.visibility === 'private' || (!choice.albumId && !choice.name.trim())}
        onClick={() => void update(choice)}>Add to shared album</button>
    </div>
  </details>;
}
