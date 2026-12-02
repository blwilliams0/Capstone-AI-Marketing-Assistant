import { useEffect, useState } from 'react';
import { readError, useAuth } from '../auth';
import { Alert } from '../ui';

export function ConversationRecallSetting() {
  const { apiFetch } = useAuth();
  const [enabled, setEnabled] = useState<boolean>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');

  useEffect(() => {
    const control = new AbortController();
    void apiFetch('/api/assistant/conversation-recall', { signal: control.signal }).then(async response => {
      if (!response.ok) throw new Error(await readError(response));
      const result = await response.json() as { enabled: boolean };
      if (!control.signal.aborted) setEnabled(result.enabled);
    }).catch(() => { if (!control.signal.aborted) setError('Could not load your conversation memory setting.'); });
    return () => control.abort();
  }, [apiFetch]);

  async function save(next: boolean) {
    setBusy(true);
    setError('');
    setStatus('');
    try {
      const response = await apiFetch('/api/assistant/conversation-recall', { method: 'POST', body: { enabled: next } });
      if (!response.ok) throw new Error(await readError(response));
      const state = await response.json() as { enabled: boolean };
      setEnabled(state.enabled);
      setStatus(state.enabled ? 'Conversation memory is on.' : 'Conversation memory is off.');
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not save your conversation memory setting.');
    } finally { setBusy(false); }
  }

  return <section className="space-y-2 rounded-lg border border-studio-linen bg-studio-pearl p-3">
    <label className="flex min-h-9 items-center gap-2 text-sm font-bold">
      <input type="checkbox" checked={enabled === true} disabled={enabled === undefined || busy}
        aria-describedby="conversation-recall-help" onChange={event => void save(event.target.checked)} />
      Remember previous conversations
    </label>
    <p id="conversation-recall-help" className="text-sm text-studio-muted">
      Allow Pipa to use relevant discussions from your previous chats to help you continue marketing work.
      Your conversations remain private to your account. With this setting off, you can still continue a chat
      and check the status of proposals you saved.
    </p>
    {error && <Alert kind="error">{error}</Alert>}
    {status && <p className="text-sm text-studio-muted" role="status">{status}</p>}
  </section>;
}
