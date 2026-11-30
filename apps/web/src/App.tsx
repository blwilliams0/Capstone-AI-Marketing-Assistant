import { lazy, Suspense } from 'react';
import { InstagramCallback } from './visual/InstagramConnection';
import { Navigate, Route, Routes } from 'react-router';
import { useAuth } from './auth';
import { AdvisorSubmissions } from './advisor/submissions';
import { Layout } from './Layout';
import { Activity } from './pages/Activity';
import { Calendar } from './pages/Calendar';
import { PhotoGuide } from './pages/PhotoGuide';
import { Reminders } from './pages/Reminders';
import { Interview } from './pages/Interview';
import { Interviews } from './pages/Interviews';
import { PostDetail } from './pages/PostDetail';
import { Posts } from './pages/Posts';
import { ReadyToPost } from './pages/ReadyToPost';
import { Draft } from './pages/Draft';
import { Home } from './pages/Home';
import { SetPassword } from './pages/SetPassword';
import { SignIn } from './pages/SignIn';
import { Staff } from './pages/Staff';
import { Settings } from './pages/Settings';
import { AuthShell, secondaryButtonClass } from './ui';

const Assistant = lazy(() => import('./pages/Assistant').then((module) => ({ default: module.Assistant })));

const VisualStudio = lazy(() => import('./pages/VisualStudio').then((module) => ({ default: module.VisualStudio })));

const FeedPlanner = lazy(() => import('./pages/FeedPlanner').then((module) => ({ default: module.FeedPlanner })));

const Performance = lazy(() => import('./pages/Performance').then((module) => ({ default: module.Performance })));

const Knowledge = lazy(() => import('./pages/Knowledge').then((module) => ({ default: module.Knowledge })));

export default function App() {
  const { status, message, signOut, me } = useAuth();
  switch (status) {
    case 'loading':
      return (
        <AuthShell>
          <p>Loading…</p>
        </AuthShell>
      );
    case 'signed_out':
      return <SignIn />;
    case 'needs_password':
      return <SetPassword />;
    case 'no_access':
    case 'error':
      return (
        <AuthShell>
          <div className="space-y-4 rounded-lg bg-white p-6 shadow-sm ring-1 ring-stone-200">
            <p role="alert">{message ?? 'Something went wrong.'}</p>
            <button onClick={() => void signOut()} className={secondaryButtonClass}>
              Sign out
            </button>
          </div>
        </AuthShell>
      );
    case 'ready':
      return (
        <AdvisorSubmissions key={`${me?.restaurantId}:${me?.userId}`}>
        <Suspense fallback={<p role="status" className="p-6">Opening workspace…</p>}>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<Home />} />
            <Route path="assistant" element={<Assistant />} />
            <Route path="visual" element={<VisualStudio />} />
            <Route path="instagram/callback" element={<InstagramCallback />} />
            <Route path="feed-planner" element={<FeedPlanner />} />
            <Route path="performance" element={<Performance />} />
            <Route path="create" element={<Draft />} />
            <Route path="posts" element={<Posts />} />
            <Route path="posts/:itemId" element={<PostDetail />} />
            <Route path="ready" element={<ReadyToPost />} />
            <Route path="activity" element={<Activity />} />
            <Route path="knowledge" element={<Knowledge />} />
            <Route path="calendar" element={<Calendar />} />
            <Route path="photo-guide" element={<PhotoGuide />} />
            <Route path="reminders" element={<Reminders />} />
            <Route path="interviews" element={<Interviews />} />
            <Route path="interviews/:sessionId" element={<Interview />} />
            <Route path="staff" element={<Staff />} />
            <Route path="settings" element={<Settings />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
        </Suspense>
        </AdvisorSubmissions>
      );
  }
}
