import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import type { InstagramConnection as Connection } from '@the-pocket/shared';
import { readError, useAuth } from '../auth';
import { Alert, buttonClass, Card, secondaryButtonClass } from '../ui';

const browserKey = 'pocket.instagram.authorization';
const labels: Record<Connection['state'], string> = {
  not_configured: 'Not configured', disconnected: 'Disconnected', connected: 'Connected',
  syncing: 'Synchronizing', expired: 'Authorization expired', reauthorize: 'Reauthorization required', failed: 'Synchronization failed',
};

function InstagramPreview({ media }: { media: Connection['media'][number] }) {
  const { apiFetch } = useAuth();
  const [image, setImage] = useState('');
  useEffect(() => {
    if (!media.hasPreview) return;
    const control = new AbortController();
    let url: string | undefined;
    void apiFetch(`/api/instagram/previews/${media.id}`, { signal: control.signal }).then(async (response) => {
      if (!response.ok) return;
      const blob = await response.blob();
      if (!control.signal.aborted) {
        url = URL.createObjectURL(blob);
        setImage(url);
      }
    }).catch(() => {});
    return () => { control.abort(); if (url) URL.revokeObjectURL(url); };
  }, [apiFetch, media.id, media.hasPreview]);
  return <li className="overflow-hidden rounded-lg border border-studio-ivory">
    {image ? <img className="aspect-square w-full object-cover" src={image} alt={media.title} />
      : <div className="grid aspect-square place-items-center bg-studio-linen p-2 text-center text-sm">Preview unavailable</div>}
    <div className="space-y-1 p-2 text-sm"><p>{media.title}</p><p className="text-studio-muted">{new Date(media.publishedAt).toLocaleDateString()}</p></div>
  </li>;
}

export function InstagramCallback() {
  const { apiFetch, me } = useAuth();
  const [result, setResult] = useState('');
  const [waiting, setWaiting] = useState(false);
  const original = useRef(new URL(window.location.href));
  const canManage = me?.capabilities.includes('channel.connect');
  useEffect(() => {
    window.history.replaceState(window.history.state, '', '/instagram/callback');
  }, []);
  async function finish() {
    const url = original.current;
    const browser = sessionStorage.getItem(browserKey);
    sessionStorage.removeItem(browserKey);
    const states = url.searchParams.getAll('state');
    const codes = url.searchParams.getAll('code');
    if (!browser || states.length !== 1 || codes.length > 1 || url.searchParams.has('error') === Boolean(codes.length)) {
      setResult('This authorization could not be matched to your browser. Return to Feed Planner and start again.');
      return;
    }
    setWaiting(true);
    try {
      const response = await apiFetch('/api/instagram/callback', { method: 'POST', body: {
        browser, state: states[0], callback: url.origin + url.pathname, ...(codes.length ? { code: codes[0] } : { denied: true }),
      } });
      setResult(response.ok ? 'Instagram connection saved.' : await readError(response));
    } finally { setWaiting(false); }
  }
  return <Card title={__MOCK_AUTH__ ? 'Fictional Instagram authorization' : 'Finish Instagram connection'}>
    <div className="space-y-3">
      {!canManage ? <Alert kind="error">Management authorization is required.</Alert>
        : result ? <p role="status">{result}</p>
          : <button className={buttonClass} type="button" disabled={waiting} onClick={() => void finish()}>
            {waiting ? 'Verifying authorization…' : 'Confirm Instagram connection'}</button>}
      <Link className="block underline" to="/feed-planner">Return to Feed Planner</Link>
    </div>
  </Card>;
}

type ConnectionAction = 'authorize' | 'sync' | 'disconnect';

export function InstagramConnection() {
  const { apiFetch, me } = useAuth();
  const [value, setValue] = useState<Connection>();
  const [pending, setPending] = useState<ConnectionAction>();
  const [error, setError] = useState('');
  const [scenario, setScenario] = useState('normal');
  const canManage = me?.capabilities.includes('channel.connect');
  const load = useCallback(async () => {
    const response = await apiFetch('/api/instagram/connection');
    if (!response.ok) throw new Error(await readError(response));
    setValue(await response.json() as Connection);
  }, [apiFetch]);
  useEffect(() => { void load().catch(() => setError('Instagram connection status is unavailable.')); }, [load]);
  useEffect(() => {
    if (value?.state !== 'syncing') return;
    const timer = window.setInterval(() => void load().catch(() => {}), 2500);
    return () => window.clearInterval(timer);
  }, [load, value?.state]);

  async function act(action: ConnectionAction) {
    if (action === 'disconnect' && !window.confirm('Disconnect Instagram and remove the saved connection and synchronized previews from The Pocket?')) return;
    setPending(action);
    setError('');
    try {
      let body = {};
      if (action === 'authorize') {
        const browser = Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) => byte.toString(16).padStart(2, '0')).join('');
        sessionStorage.setItem(browserKey, browser);
        body = { browser };
      } else if (action === 'sync' && value?.mode === 'practice') body = { scenario };
      const response = await apiFetch(`/api/instagram/${action}`, { method: 'POST', body });
      if (!response.ok) throw new Error(await readError(response));
      if (action === 'authorize') {
        const { authorizationUrl } = await response.json() as { authorizationUrl: string };
        window.location.assign(authorizationUrl);
        return;
      }
      setValue(await response.json() as Connection);
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Instagram request failed.'); }
    finally { setPending(undefined); }
  }

  const state = value?.state;
  const practice = value?.mode === 'practice';
  const connected = state === 'connected' || state === 'failed' || state === 'syncing';
  const reconnect = state === 'expired' || state === 'reauthorize' || state === 'failed';
  return <Card title={practice ? 'Fictional Instagram connection' : 'Instagram connection'}>
    <div className="space-y-3">
      <p role="status">{pending === 'sync' ? 'Synchronizing' : state ? labels[state] : 'Checking connection…'}{value?.username && ` · @${value.username}`}</p>
      {state === 'not_configured' && <p className="text-sm text-studio-muted">An administrator must configure the server integration before connecting Instagram.</p>}
      {value?.lastSyncedAt && <p className="text-sm">Last successful refresh {new Date(value.lastSyncedAt).toLocaleString()}</p>}
      {value?.lastError === 'rate_limited' && <Alert kind="info">Instagram rate limited this refresh. Previously synchronized media remains available within its retention window.</Alert>}
      {value?.lastError === 'unavailable' && <Alert kind="info">Instagram was temporarily unavailable. Try another refresh later.</Alert>}
      {error && <Alert kind="error">{error}</Alert>}
      {canManage && state && state !== 'not_configured' && <div className="flex flex-wrap items-end gap-2">
        {(state === 'disconnected' || reconnect) && <button className={buttonClass} type="button" disabled={Boolean(pending)}
          onClick={() => void act('authorize')}>{reconnect ? 'Reconnect' : practice ? 'Connect fictional Instagram' : 'Connect Instagram'}</button>}
        {connected && <>
          {practice && <label className="grid text-sm">Practice scenario
            <select className="rounded border border-studio-ivory bg-studio-pearl p-2" value={scenario} onChange={(event) => setScenario(event.target.value)}>
              <option value="normal">Normal refresh</option><option value="changed">Changed media</option>
              <option value="expired">Expired authorization</option><option value="rate_limited">Rate limited</option><option value="unavailable">Unavailable</option>
            </select></label>}
          <button className={buttonClass} type="button" disabled={Boolean(pending) || state === 'syncing'} onClick={() => void act('sync')}>Refresh feed</button>
        </>}
        {state !== 'disconnected' && <button className={secondaryButtonClass} type="button" disabled={Boolean(pending)}
          onClick={() => void act('disconnect')}>Disconnect</button>}
      </div>}
      {Boolean(value?.media.length) && <>
        <h3 className="font-semibold">{practice ? 'Fictional published media' : 'Recently synchronized published media'}</h3>
        <p className="text-sm text-studio-muted">Newest first. Instagram profile pins and grid order may differ.</p>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">{value?.media.map((media) =>
          <InstagramPreview key={`${value.lastSyncedAt}:${media.id}`} media={media} />)}</ul>
      </>}
    </div>
  </Card>;
}
