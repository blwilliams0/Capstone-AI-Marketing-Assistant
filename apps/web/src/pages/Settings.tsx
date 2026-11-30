import { Link } from 'react-router';
import { useAuth } from '../auth';
import { NotificationSettings } from '../NotificationSettings';
import { AdvisorPreferences } from '../visual/AdvisorMemory';
import { Card, InstallGuidance, secondaryButtonClass } from '../ui';

export function Settings() {
  const { me } = useAuth();
  return <div className="max-w-3xl space-y-5">
    <header data-tour="settings"><h1 className="text-4xl">Settings</h1></header>
    <Card title="Your account">
      <p>{me?.name} <span className="ml-2 text-sm capitalize text-studio-muted">{me?.role}</span></p>
      <InstallGuidance expanded />
      {me?.capabilities.includes('users.manage') && <Link className={`${secondaryButtonClass} mt-4 inline-block`} to="/staff">Staff Management</Link>}
      {me?.capabilities.includes('analytics.view_sensitive') && <Link className={`${secondaryButtonClass} mt-4 ml-2 inline-block`} to="/performance#ai-costs">AI costs and usage</Link>}
    </Card>
    <NotificationSettings />
    {me?.capabilities.includes('assistant.use') && <AdvisorPreferences />}
  </div>;
}
