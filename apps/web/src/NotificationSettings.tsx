import { useEffect, useImperativeHandle, useState, type Ref } from 'react';
import type { NotificationPreferences } from '@the-pocket/shared';
import { readError, useAuth } from './auth';
import { Alert, Card, secondaryButtonClass, type PreferenceSaveHandle } from './ui';

const options = {
  inApp: 'In-app notifications',
  email: 'Email notifications',
  events: 'Calendar event reminders',
  reminders: 'Manual reminders',
  automatic: 'Automatic post, approval and fact reminders',
} satisfies Record<keyof NotificationPreferences, string>;

export function NotificationSettings({ saveRef }: { saveRef?: Ref<PreferenceSaveHandle> } = {}) {
  const { apiFetch } = useAuth();
  const [preferences, setPreferences] = useState<NotificationPreferences>();
  const [original, setOriginal] = useState<NotificationPreferences>();
  const [error, setError] = useState('');
  const [lastEmail, setLastEmail] = useState<string>();
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const control = new AbortController();
    void apiFetch('/api/notification-preferences', { signal: control.signal }).then(async (response) => {
      if (!response.ok) throw new Error(await readError(response));
      const { lastEmailConfirmedAt, ...result } = await response.json() as NotificationPreferences & { lastEmailConfirmedAt: string | null };
      if (!control.signal.aborted) {
        setPreferences(result);
        setOriginal(result);
        setLastEmail(lastEmailConfirmedAt ?? undefined);
      }
    }).catch((failure: Error) => { if (!control.signal.aborted) setError(failure.message); });
    return () => control.abort();
  }, [apiFetch]);

  async function save() {
    if (!preferences) return true;
    setBusy(true);
    setError('');
    try {
      const response = await apiFetch('/api/notification-preferences', { method: 'POST', body: preferences });
      if (!response.ok) throw new Error(await readError(response));
      setOriginal(preferences);
      setSaved(true);
      window.dispatchEvent(new Event('planning-changed'));
      return true;
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not save preferences.'); return false; }
    finally { setBusy(false); }
  }
  useImperativeHandle(saveRef, () => ({
    saveChanges: async () => JSON.stringify(preferences) === JSON.stringify(original) || await save(),
  }));
  return <Card title="Notification preferences">
    <p className="mb-3 text-sm text-studio-muted">Choose delivery channels and categories. Email requires a verified account address and a configured provider. Set timing on each event or manual reminder.</p>
    {saveRef && <p className="mb-3 text-xs text-studio-muted">These choices apply to optional reminders. Account and security messages follow their own delivery rules.</p>}
    {preferences?.email && <p className="mb-3 text-sm text-studio-muted">{lastEmail
      ? `Last provider confirmation ${new Date(lastEmail).toLocaleString('en-US', { timeZone: 'America/Los_Angeles' })} Pacific.`
      : 'No email delivery has been confirmed yet.'} {__MOCK_AUTH__ && 'Practice email is simulated.'}</p>}
    {error && <Alert kind="error">{error}</Alert>}
    {saved && <Alert kind="success">Preferences saved.</Alert>}
    {preferences && <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); if (!saveRef) void save(); }}>
      <fieldset disabled={busy} className="grid gap-2">
        {(Object.keys(options) as (keyof NotificationPreferences)[]).map((key) => <label className="flex gap-2 text-sm" key={key}>
          <input type="checkbox" checked={preferences[key]} onChange={(event) => {
            setSaved(false);
            setPreferences({ ...preferences, [key]: event.target.checked });
          }} /> {options[key]}
        </label>)}
      </fieldset>
      {!saveRef && <button className={secondaryButtonClass} disabled={busy}>Save preferences</button>}
    </form>}
  </Card>;
}
