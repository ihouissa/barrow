import { ROLE_LABELS, type Role } from '@barrow/shared';
import { Banner, BarrowLogo, Button, EmptyState } from '@barrow/ui';
import { Smartphone } from 'lucide-react';
import { Navigate, Route, Routes, useLocation } from 'react-router';
import { useAuth } from './auth/auth';
import { ErrorBanner, LoadingRows } from './components/common';
import { Layout, SignedOut } from './components/Layout';
import { PHONE_URL } from './config';
import { ChatPage } from './pages/ChatPage';
import { CompanyPage } from './pages/CompanyPage';
import { IssuesPage } from './pages/IssuesPage';
import { NewsPage } from './pages/NewsPage';
import { NotesPage } from './pages/NotesPage';
import { NumbersPage } from './pages/NumbersPage';
import { PeoplePage } from './pages/PeoplePage';
import { PlatformPage } from './pages/PlatformPage';
import { TodayPage } from './pages/TodayPage';
import { RealtimeProvider } from './realtime';
import { SessionGate, useSession } from './session';

function UsePhone() {
  const { me } = useSession();
  const { signOut } = useAuth();
  const role = me.memberships.find((m) => m.status === 'active')?.role;
  return (
    <div className="mx-auto max-w-lg py-8">
      <EmptyState icon={Smartphone} title="Barrow is on your phone" description={role ? `This page is for supervisors and site managers. You are a ${ROLE_LABELS[role].toLowerCase()}: your notes, issues and news are in the phone app.` : 'Open the phone app and ask to join your site first.'}
        action={<div className="flex flex-wrap justify-center gap-2"><Button asChild><a href={PHONE_URL}>Open the phone app</a></Button><Button variant="secondary" onClick={signOut}>Sign out</Button></div>} />
    </div>
  );
}
function Need({ role, children }: { role: Role; children: React.ReactNode }) {
  return useSession().can(role) ? <>{children}</> : <Banner tone="warning" title="This page is for site managers">Ask a site manager if you need something from here.</Banner>;
}

function Signed() {
  const { company, me } = useSession();
  if (!company) return (
    <Routes><Route element={<Layout />}>
      {me.user.isPlatformAdmin ? <><Route path="platform" element={<PlatformPage />} /><Route path="*" element={<Navigate to="/platform" replace />} /></> : <Route path="*" element={<UsePhone />} />}
    </Route></Routes>
  );
  return (
    <RealtimeProvider>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<TodayPage />} />
          <Route path="notes" element={<NotesPage />} />
          <Route path="issues/:id?" element={<IssuesPage />} />
          <Route path="news" element={<NewsPage />} />
          <Route path="chat" element={<ChatPage />} />
          <Route path="numbers" element={<NumbersPage />} />
          <Route path="people" element={<Need role="manager"><PeoplePage /></Need>} />
          <Route path="company" element={<Need role="manager"><CompanyPage /></Need>} />
          {me.user.isPlatformAdmin ? <Route path="platform" element={<PlatformPage />} /> : null}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </RealtimeProvider>
  );
}

const Loading = () => <div className="flex flex-col gap-6 p-5"><BarrowLogo /><LoadingRows rows={3} /></div>;

export function App() {
  const { user, loading, error, signIn, returnTo } = useAuth();
  const { pathname } = useLocation();
  if (loading) return <Loading />;
  if (user && pathname === '/auth/callback') return <Navigate to={returnTo === '/auth/callback' ? '/' : returnTo} replace />;
  if (!user) return <SignedOut error={error} onSignIn={signIn} />;
  return <SessionGate loading={<Loading />} error={(e, retry) => <div className="mx-auto max-w-lg p-5"><ErrorBanner error={e} onRetry={retry} title="Your account did not load" /></div>}><Signed /></SessionGate>;
}
