import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router';
import type { Capability } from '@the-pocket/shared';
import { StudioIcon, iconPaths } from './advisor/Composer';
import { InstallGuidance, StudioIdentity } from './ui';
import { useAuth } from './auth';
import { freshAdvisorConversation } from './advisor/submissions';

const GuidedOnboarding = lazy(() => import('./onboarding/GuidedOnboarding').then((module) => ({ default: module.GuidedOnboarding })));

interface NavItem {
  to: string;
  label: string;
  icon: keyof typeof iconPaths;
  /** Shown only when the person has this capability. Informational only: the server enforces access. */
  needs?: Capability;
}

const groups: { title: string; items: NavItem[] }[] = [
  { title: 'Workspace', items: [
    { to: '/', label: 'At a Glance', icon: 'home' },
    { to: '/assistant', label: 'AI Advisor', icon: 'chat', needs: 'assistant.use' },
    { to: '/visual', label: 'Visual Studio', icon: 'photo', needs: 'content.draft' },
    { to: '/feed-planner', label: 'Feed Planner', icon: 'grid', needs: 'content.draft' },
    { to: '/performance', label: 'Performance Insights', icon: 'file', needs: 'analytics.view' },
    { to: '/posts', label: 'Content', icon: 'file', needs: 'content.view' },
    { to: '/calendar', label: 'Marketing Calendar', icon: 'calendar', needs: 'content.view' },
    { to: '/ready', label: 'Ready to Post', icon: 'check', needs: 'post.record' },
  ] },
  { title: 'Brand', items: [
    { to: '/knowledge', label: 'Brand Studio', icon: 'book', needs: 'knowledge.view' },
    { to: '/visual#visual-standards', label: 'Visual Standards', icon: 'grid', needs: 'content.draft' },
    { to: '/photo-guide', label: 'Photo Guide', icon: 'photo', needs: 'content.view' },
    { to: '/interviews', label: 'Brand Interviews', icon: 'chat', needs: 'interview.conduct' },
  ] },
  { title: 'Management', items: [
    { to: '/posts?filter=review', label: 'Approvals', icon: 'check', needs: 'post.approve' },
    { to: '/staff', label: 'Staff Management', icon: 'person', needs: 'users.manage' },
    { to: '/activity', label: 'Activity History', icon: 'file', needs: 'content.view' },
  ] },
];

/** Unread reminders, refreshed on each page change and every two minutes. */
function useUnreadReminders(): number {
  const { me, apiFetch } = useAuth();
  const { pathname } = useLocation();
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    if (!me) return;
    let alive = true;
    const check = () =>
      apiFetch('/api/notifications')
        .then(async (r) => (r.ok ? ((await r.json()) as { unread: number }).unread : 0))
        .then((n) => alive && setUnread(n))
        .catch(() => {});
    void check();
    const timer = setInterval(check, 2 * 60 * 1000);
    // The Reminders page announces changes (marked read) so the badge updates at once.
    window.addEventListener('reminders-changed', check);
    return () => {
      alive = false;
      clearInterval(timer);
      window.removeEventListener('reminders-changed', check);
    };
  }, [me, apiFetch, pathname]);
  return unread;
}

export function Layout() {
  const { me, signOut } = useAuth();
  const { pathname, search, hash } = useLocation();
  const unread = useUnreadReminders();
  const [open, setOpen] = useState(false);
  const preferenceKey = `pocket.navigation.${me?.restaurantId}.${me?.userId}`;
  const [mode, setMode] = useState<'expanded' | 'rail' | 'focus'>(() => {
    try {
      const stored = localStorage.getItem(preferenceKey);
      return stored === 'rail' || stored === 'focus' ? stored : 'expanded';
    } catch { return 'expanded'; }
  });
  const restoreButton = useRef<HTMLButtonElement>(null);
  const collapseButton = useRef<HTMLButtonElement>(null);
  function changeMode(next: typeof mode) {
    try { localStorage.setItem(preferenceKey, next); } catch { /* The layout still works for this visit. */ }
    setMode(next);
    if (next !== mode) {
      requestAnimationFrame(() => (next === 'expanded' ? collapseButton : restoreButton).current?.focus());
    }
  }
  const menuButton = useRef<HTMLButtonElement>(null);

  function closeMenu() {
    if (!open) return;
    setOpen(false);
    menuButton.current?.focus();
  }

  if (!me) return null;
  return (
    <div className={`min-h-screen lg:grid ${mode === 'rail' ? 'lg:grid-cols-[4.75rem_minmax(0,1fr)]' : mode === 'focus' ? 'lg:grid-cols-[minmax(0,1fr)]' : 'lg:grid-cols-[15rem_minmax(0,1fr)]'}`}>
      <a href="#workspace" className="sr-only focus:not-sr-only focus:absolute focus:z-20 focus:bg-white focus:p-3">Skip to workspace</a>
      <aside className={`bg-linear-to-b from-studio-midnight via-studio-heritage to-studio-midnight text-studio-pearl lg:sticky lg:top-0 lg:h-dvh lg:flex-col lg:overflow-auto ${mode === 'focus' ? 'lg:hidden' : 'lg:flex'}`}
        onKeyDown={(event) => { if (event.key === 'Escape') closeMenu(); }}>
        <div className={`flex items-center justify-between px-5 py-4 lg:py-6 ${mode === 'rail' ? 'lg:justify-center lg:px-2' : ''}`}>
          <Link to="/" aria-label="The Pocket Marketing Studio, At a Glance" title="At a Glance" onClick={closeMenu} className="rounded">
            <span className={mode === 'rail' ? 'lg:hidden' : ''}><StudioIdentity sidebar /></span>
            {mode === 'rail' && <span aria-hidden="true" className="hidden font-serif text-2xl font-semibold lg:block">TP</span>}
          </Link>
          <button ref={menuButton} type="button" className="rounded-md border border-stone-400 px-3 py-2 text-sm lg:hidden"
            aria-controls="studio-navigation" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? 'Close menu' : 'Menu'}
          </button>
        </div>
        <div id="studio-navigation" className={`${open ? 'flex' : 'hidden'} flex-1 flex-col px-4 pb-4 lg:flex ${mode === 'rail' ? 'lg:px-2' : ''}`}>
          <nav aria-label="Studio" className="flex flex-1 flex-col gap-3">
            {groups.map(({ title, items }) => {
              const allowed = items.filter((item) => !item.needs || me.capabilities.includes(item.needs));
              if (!allowed.length) return null;
              return (
                <section key={title} aria-label={title} className={`studio-nav-group pt-2 ${title === 'Management' ? 'mt-auto' : ''}`}>
                  <p className={`mb-1 px-3 text-[0.63rem] font-bold uppercase tracking-[0.15em] text-studio-ivory ${mode === 'rail' ? 'lg:sr-only' : ''}`}>{title}</p>
                  <ul>
                    {allowed.map(({ to, label, icon }) => {
                      const [target, anchor] = to.split('#');
                      const [path, query] = target!.split('?');
                      const active = anchor ? pathname === path && hash === `#${anchor}` : query ? pathname === path && search === `?${query}`
                        : (pathname === path && !(path === '/posts' && search === '?filter=review') && !(path === '/visual' && hash === '#visual-standards'))
                          || (path !== '/' && pathname.startsWith(`${path}/`));
                      return (
                        <li key={to}>
                          <Link to={to} state={to === '/assistant' && pathname === to ? freshAdvisorConversation : undefined}
                            title={label} aria-label={label} aria-current={active ? 'page' : false} onClick={closeMenu}
                            className={`relative flex min-h-10 items-center gap-2 rounded-md px-3 py-1 text-[0.82rem] ${mode === 'rail' ? 'lg:justify-center' : ''} ${active ? 'bg-studio-black-olive font-bold text-white ring-1 ring-studio-ivory/65' : 'hover:bg-studio-french'}`}>
                            <StudioIcon name={icon} /><span className={mode === 'rail' ? 'lg:sr-only' : ''}>{label}</span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              );
            })}
          </nav>
          <div className="mt-3 border-t border-studio-ivory/40 px-2 pt-3 text-sm">
            <Link to="/reminders" onClick={closeMenu} title="Reminders" aria-label={unread ? `Reminders, ${unread} unread` : 'Reminders'} className="flex min-h-10 items-center gap-2 rounded hover:bg-studio-french"><StudioIcon name="bell" /><span className={mode === 'rail' ? 'lg:sr-only' : ''}>Reminders</span>{unread > 0 && <span className="font-mono text-xs">{unread}</span>}</Link>
            <Link to="/settings" onClick={closeMenu} title="Settings" aria-label="Settings" className="mb-2 flex min-h-10 items-center gap-2 rounded hover:bg-studio-french"><StudioIcon name="person" /><span className={mode === 'rail' ? 'lg:sr-only' : ''}>Settings</span></Link>
            <p className={mode === 'rail' ? 'font-medium lg:sr-only' : 'font-medium'}>{me.name}</p>
            <p className={`capitalize text-stone-300 ${mode === 'rail' ? 'lg:sr-only' : ''}`}>{me.role}</p>
            {mode !== 'rail' && <InstallGuidance />}
            <button onClick={() => void signOut()} aria-label="Sign out" title="Sign out" className="mt-3 flex items-center gap-2 underline underline-offset-4"><StudioIcon name="exit" /><span className={mode === 'rail' ? 'lg:sr-only' : ''}>Sign out</span></button>
          </div>
        </div>
        {mode === 'expanded' && <div className="mx-4 mb-4 hidden justify-end gap-2 lg:flex"><button type="button" aria-label="Compact navigation" title="Compact navigation" className="rounded p-1 text-studio-ivory hover:bg-studio-midnight" onClick={() => changeMode('rail')}><StudioIcon name="rail" /></button><button ref={collapseButton} type="button"
          aria-label="Collapse navigation" title="Collapse navigation"
          className="mx-4 mb-4 hidden self-end rounded p-1 text-studio-ivory hover:bg-stone-700 lg:block"
          onClick={() => changeMode('focus')}><StudioIcon name="left" /></button></div>}
      </aside>
      <main id="workspace" tabIndex={-1} className={`mx-auto w-full max-w-7xl min-w-0 px-4 py-7 sm:px-8 relative lg:py-10`}>
        {mode !== 'expanded' && <button ref={restoreButton} type="button" aria-label="Expand navigation" title="Expand navigation"
          className="absolute left-1 top-2 hidden rounded p-1 text-studio-muted hover:bg-studio-linen lg:block"
          onClick={() => changeMode('expanded')}><StudioIcon name="right" /></button>}
        <Suspense fallback={<p role="status" className="p-6">Opening workspace…</p>}><Outlet /></Suspense>
      </main>
      <Suspense fallback={null}><GuidedOnboarding key={me.restaurantId + me.userId} me={me} /></Suspense>
    </div>
  );
}
