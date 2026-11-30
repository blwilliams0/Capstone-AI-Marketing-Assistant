import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import {
  AUDIENCES,
  AUDIENCE_LABELS,
  CHANNELS,
  CHANNEL_LABELS,
  POST_STATUS_LABELS,
  pacificInstant,
  planningDay,
  type CreatePostRequest,
  type PostStatus,
  type PostSummary,
} from '@the-pocket/shared';
import { readError, useAuth } from '../auth';
import { PhotoAttachment } from '../advisor/Composer';
import { Alert, Card, buttonClass, inputClass, secondaryButtonClass } from '../ui';
import { LibraryPhotoPicker, LocalPreview, PhotoIntake, photoLabel } from '../visual/PhotoIntake';

const STATUS_STYLES: Record<PostStatus, string> = {
  draft: 'bg-stone-100 text-stone-700',
  in_review: 'bg-amber-100 text-amber-800',
  changes_requested: 'bg-orange-100 text-orange-800',
  rejected: 'bg-red-100 text-red-800',
  approved: 'bg-green-100 text-green-800',
  posted: 'bg-sky-100 text-sky-800',
  archived: 'bg-stone-100 text-stone-500',
};

export function StatusChip({ status }: { status: PostStatus }) {
  return <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_STYLES[status]}`}>{POST_STATUS_LABELS[status]}</span>;
}

const FILTERS: { key: string; label: string; match: (s: PostStatus) => boolean }[] = [
  { key: 'all', label: 'All', match: () => true },
  { key: 'review', label: 'Waiting for approval', match: (s) => s === 'in_review' },
  { key: 'work', label: 'Drafts and changes', match: (s) => s === 'draft' || s === 'changes_requested' || s === 'rejected' },
  { key: 'ready', label: 'Ready to post', match: (s) => s === 'approved' },
  { key: 'posted', label: 'Posted', match: (s) => s === 'posted' },
];

function WriteYourOwn({ day, onDiscard }: { day?: string; onDiscard: () => void }) {
  const { apiFetch } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState<CreatePostRequest>({ channel: 'instagram', audience: 'both', caption: '', angle: '' });
  const initialTime = day ? `${day}T09:00` : '';
  const [when, setWhen] = useState(initialTime);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [photo, setPhoto] = useState<{ id: string; label: string; file?: File }>();
  const saving = useRef(false);
  const request = useRef<{ content: string; id: string } | undefined>(undefined);
  const dirty = Boolean(form.caption.trim() || form.angle?.trim() || photo || when !== initialTime ||
    form.channel !== 'instagram' || form.audience !== 'both');

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (saving.current) return;
    const scheduled = when ? pacificInstant(when.slice(0, 10), when.slice(11, 16)) : undefined;
    if (when && !scheduled) return setError('Choose a valid Pacific date and time.');
    saving.current = true;
    setBusy(true);
    setError(null);
    try {
      if (photo?.file) {
        const uploaded = await apiFetch('/api/visual/assets', {
          method: 'POST', body: photo.file,
          headers: { 'X-Photo-Id': photo.id, 'X-Photo-Label': encodeURIComponent(photo.label) },
        });
        if (!uploaded.ok) throw new Error(await readError(uploaded));
      }
      const body = { ...form, origin: 'human', scheduledFor: scheduled?.toISOString(), photoAssetId: photo?.id };
      const content = JSON.stringify(body);
      if (request.current?.content !== content) request.current = { content, id: crypto.randomUUID() };
      const res = await apiFetch('/api/posts', { method: 'POST', body: { ...body, creationId: request.current.id } });
      if (!res.ok) throw new Error(await readError(res));
      navigate(`/posts/${((await res.json()) as { itemId: string }).itemId}`);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not save the draft. Your changes are still here.');
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm font-medium">
          Channel
          <select className={inputClass} value={form.channel} onChange={(e) => setForm({ ...form, channel: e.target.value as CreatePostRequest['channel'] })}>
            {CHANNELS.map((c) => (
              <option key={c} value={c}>
                {CHANNEL_LABELS[c]}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-medium">
          Audience
          <select className={inputClass} value={form.audience} onChange={(e) => setForm({ ...form, audience: e.target.value as CreatePostRequest['audience'] })}>
            {AUDIENCES.map((a) => (
              <option key={a} value={a}>
                {AUDIENCE_LABELS[a]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="block text-sm font-medium">
        Short name for this post
        <input className={inputClass} maxLength={200} placeholder="e.g. Fall menu launch" value={form.angle ?? ''} onChange={(e) => setForm({ ...form, angle: e.target.value })} />
      </label>
      <label className="block text-sm font-medium">
        Post text
        <textarea className={`${inputClass} min-h-32`} required maxLength={10000} value={form.caption} onChange={(e) => setForm({ ...form, caption: e.target.value })} />
      </label>
      <label className="block text-sm font-medium">
        When should it go out? (optional, Pacific time)
        <input type="datetime-local" className={inputClass} value={when} onChange={(e) => setWhen(e.target.value)} />
      </label>
      <fieldset disabled={busy} className="space-y-2">
        <legend className="mb-1 text-sm font-medium">Photo (optional)</legend>
        {photo ? (
          <div className="flex flex-wrap items-center gap-2">
            {photo.file ? <LocalPreview file={photo.file} /> : <ul><PhotoAttachment photo={photo} index={0} /></ul>}
            {photo.file && <span className="text-sm">{photo.file.name}</span>}
            <button type="button" className={secondaryButtonClass} onClick={() => setPhoto(undefined)}>Remove photo</button>
          </div>
        ) : (
          <>
            <PhotoIntake auto onConfirm={([file]) => {
              if (file) setPhoto({ id: crypto.randomUUID(), label: photoLabel(file), file });
            }} />
            <LibraryPhotoPicker onChoose={({ id, label }) => setPhoto({ id, label })} />
          </>
        )}
      </fieldset>
      {error && <Alert kind="error">{error}</Alert>}
      <div className="flex flex-wrap gap-2">
        <button className={buttonClass} disabled={busy}>{busy ? 'Saving…' : 'Save draft'}</button>
        <button type="button" className={secondaryButtonClass} disabled={busy} onClick={() => {
          if (!dirty || window.confirm('Discard this unsaved draft and its changes?')) onDiscard();
        }}>Discard draft</button>
      </div>
    </form>
  );
}

export function Posts() {
  const { me, apiFetch } = useAuth();
  const [posts, setPosts] = useState<PostSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [params, setParams] = useSearchParams();
  const requestedFilter = params.get('filter');
  const filter = FILTERS.find((item) => item.key === requestedFilter)?.key ?? 'all';
  const day = planningDay.safeParse(params.get('day')).data;
  const [writing, setWriting] = useState(Boolean(day));

  const load = useCallback(async () => {
    const res = await apiFetch('/api/posts');
    if (res.ok) setPosts(((await res.json()) as { posts: PostSummary[] }).posts);
    else setError(await readError(res));
  }, [apiFetch]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!me) return null;
  const canDraft = me.capabilities.includes('content.draft');
  const active = FILTERS.find((f) => f.key === filter)!;
  const shown = (posts ?? []).filter((p) => active.match(p.status));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 data-tour="content" className="text-4xl">Posts</h1>
          <p className="text-sm text-stone-600">Every post, from draft to approval to posted. Approval covers one exact version: editing an approved post sends it back for approval.</p>
        </div>
        {canDraft && (
          <div className="flex gap-2">
            <Link to="/create" className={secondaryButtonClass}>
              Draft with the assistant
            </Link>
            {!writing && <button className={secondaryButtonClass} onClick={() => setWriting(true)}>Write one yourself</button>}
          </div>
        )}
      </div>

      {canDraft && writing && (
        <Card title="Write a post yourself">
          <WriteYourOwn key={day} day={day} onDiscard={() => {
            setWriting(false);
            if (params.has('day')) {
              const next = new URLSearchParams(params);
              next.delete('day');
              setParams(next, { replace: true });
            }
          }} />
        </Card>
      )}

      <div className="flex flex-wrap gap-2" role="tablist">
        {FILTERS.map((f) => {
          const n = (posts ?? []).filter((p) => f.match(p.status)).length;
          return (
            <button
              key={f.key}
              role="tab"
              aria-selected={filter === f.key}
              onClick={() => {
                const next = new URLSearchParams(params);
                if (f.key === 'all') next.delete('filter');
                else next.set('filter', f.key);
                setParams(next);
              }}
              className={`rounded-md border px-3 py-1 text-sm ${filter === f.key ? 'border-stone-900 bg-stone-900 text-white' : 'border-stone-300 bg-white hover:bg-stone-100'}`}
            >
              {f.label} ({n})
            </button>
          );
        })}
      </div>

      {error && <Alert kind="error">{error}</Alert>}
      {posts === null && !error && <p className="text-sm text-stone-500">Loading…</p>}
      {posts !== null && shown.length === 0 && <p className="text-sm text-stone-500">Nothing here yet.</p>}

      <ul className="space-y-3">
        {shown.map((p) => (
          <li key={p.id}>
            <Link to={`/posts/${p.id}`} className="block rounded-lg bg-white p-4 shadow-sm ring-1 ring-stone-200 hover:ring-stone-400">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{p.title}</span>
                <StatusChip status={p.status} />
                <span className="text-xs text-stone-500">
                  {CHANNEL_LABELS[p.channel]} · v{p.latestVersion} · {p.createdBy.name} · updated {new Date(p.updatedAt).toLocaleString()}
                </span>
              </div>
              <p className="mt-1 line-clamp-2 text-sm text-stone-600">{p.excerpt}</p>
              {p.blockers.length > 0 && <p className="mt-1 text-xs text-red-700">Needs updating: a brand rule or fact it relies on has changed.</p>}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
