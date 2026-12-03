import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useAuth } from '../auth';
import { ConversationRecallSetting } from '../advisor/ConversationRecallSetting';
import { ResponsibleUse } from '../advisor/ResponsibleUse';
import { NotificationSettings } from '../NotificationSettings';
import { AdvisorPreferences } from '../visual/AdvisorMemory';
import { Card, InstallGuidance, secondaryButtonClass } from '../ui';
import { readProgress, tourEvent } from '../onboarding/tour';

export function Settings() {
  const { me } = useAuth();
  const [paused, setPaused] = useState(() => Boolean(me && readProgress(me).state === 'paused'));
  useEffect(() => {
    const refresh = () => setPaused(Boolean(me && readProgress(me).state === 'paused'));
    window.addEventListener('studio-onboarding-updated', refresh);
    return () => window.removeEventListener('studio-onboarding-updated', refresh);
  }, [me]);
  return <div className="max-w-3xl space-y-5">
    <header data-tour="settings"><h1 className="text-4xl">Settings</h1></header>
    <Card title="Your account">
      <p>{me?.name} <span className="ml-2 text-sm capitalize text-studio-muted">{me?.role}</span></p>
      <InstallGuidance expanded />
      {me?.capabilities.includes('users.manage') && <Link className={`${secondaryButtonClass} mt-4 inline-block`} to="/staff">Staff Management</Link>}
      {me?.capabilities.includes('analytics.view_sensitive') && <Link className={`${secondaryButtonClass} mt-4 ml-2 inline-block`} to="/performance#ai-costs">AI costs and usage</Link>}
    </Card>
    <Card title="P.I.P.A. guided tour">
      <div className="flex flex-wrap gap-2">
        {paused && <button type="button" className={secondaryButtonClass} onClick={() => window.dispatchEvent(new CustomEvent(tourEvent, { detail: 'resume' }))}>Resume tour</button>}
        <button type="button" className={secondaryButtonClass} onClick={() => window.dispatchEvent(new CustomEvent(tourEvent, { detail: 'replay' }))}>Replay introduction and tour</button>
      </div>
    </Card>
    <NotificationSettings />
    {me?.capabilities.includes('assistant.use') && <><AdvisorPreferences /><ConversationRecallSetting /><ResponsibleUse /></>}
  </div>;
}
