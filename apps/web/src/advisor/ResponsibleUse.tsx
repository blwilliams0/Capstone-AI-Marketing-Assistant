import { useEffect, useImperativeHandle, useState, type Ref } from 'react';
import { ROUTINE_DOCUMENT_POLICY, type RoutineConsent } from '@the-pocket/shared';
import { readError, useAuth } from '../auth';
import { Alert, Card, secondaryButtonClass, type PreferenceSaveHandle } from '../ui';

const path = '/api/assistant/responsible-use';
const changeEvent = 'advisor-responsible-use-changed';

export function useRoutineConsent() {
  const { apiFetch, me } = useAuth();
  const canAsk = me?.capabilities.includes('assistant.use') ?? false;
  const [consent, setConsent] = useState<RoutineConsent>();
  const [error, setError] = useState('');
  useEffect(() => {
    if (!canAsk) return;
    const control = new AbortController();
    const refresh = () => {
      setError('');
      void apiFetch(path, { signal: control.signal }).then(async (response) => {
        if (!response.ok) throw new Error(await readError(response));
        const fresh = await response.json() as RoutineConsent;
        if (!control.signal.aborted) setConsent(fresh);
      }).catch(() => {
        if (!control.signal.aborted) {
          setConsent(undefined);
          setError('Could not load the responsible-use preference.');
        }
      });
    };
    refresh();
    window.addEventListener(changeEvent, refresh);
    window.addEventListener('focus', refresh);
    return () => {
      control.abort();
      window.removeEventListener('focus', refresh);
      window.removeEventListener(changeEvent, refresh);
    };
  }, [apiFetch, canAsk]);
  return { consent, error };
}

export function ResponsibleUse({ saveRef }: { saveRef?: Ref<PreferenceSaveHandle> } = {}) {
  const { apiFetch } = useAuth();
  const { consent, error } = useRoutineConsent();
  const [draft, setDraft] = useState<boolean>();
  const checked = draft ?? consent?.enabled ?? false;
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [problem, setProblem] = useState('');
  async function saveChanges() {
    if (!consent || draft === undefined || checked === consent.enabled) return true;
    setBusy(true);
    setStatus('');
    setProblem('');
    try {
      const result = await apiFetch(path, { method: 'POST', body: { enabled: checked, policyVersion: ROUTINE_DOCUMENT_POLICY } });
      if (!result.ok) throw new Error(await readError(result));
      setStatus(checked ? 'Confirmation remembered.' : 'Remembered confirmation revoked.');
      window.dispatchEvent(new Event(changeEvent));
      return true;
    } catch (failure) {
      setProblem(failure instanceof Error ? failure.message : 'Could not update the confirmation.');
      return false;
    } finally { setBusy(false); }
  }
  useImperativeHandle(saveRef, () => ({ saveChanges }));
  return <Card title="Privacy and Responsible Use">
    <p className="text-sm">Submit materials only when you have permission for internal marketing assistance. Eligible information you send to P.I.P.A. may be processed by the configured AI service. Keep private guest or employee information, confidential material and restricted third-party content out of submissions.</p>
    <p className="mt-2 text-sm text-studio-muted">This optional shortcut covers privately uploaded documents in ordinary Advisor chats. Photos, other workflows, sharing, and publication follow their own permission checks.</p>
    {(error || problem) && <Alert kind="error">{problem || error}</Alert>}
    {status && <Alert kind="success">{status}</Alert>}
    {consent && <form className="mt-3 space-y-2" onSubmit={(event) => { event.preventDefault(); if (!saveRef) void saveChanges(); }}>
      <label className="flex min-h-10 items-center gap-2 text-sm">
        <input type="checkbox" disabled={busy} checked={checked} onChange={(event) => { setDraft(event.target.checked); setStatus(''); }} />
        Remember my confirmation for routine private documents
      </label>
      {!saveRef && <button className={secondaryButtonClass} disabled={busy || checked === consent.enabled}>Save confirmation preference</button>}
    </form>}
  </Card>;
}
