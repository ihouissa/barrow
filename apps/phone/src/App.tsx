import { Banner, BarrowLogo, Button, Spinner } from '@barrow/ui';
import { Navigate, Route, Routes } from 'react-router';
import { Layout } from './components/Layout';
import { useSession } from './lib/session';
import { Callback } from './screens/Callback';
import { Chat } from './screens/Chat';
import { IssueDetail } from './screens/IssueDetail';
import { Issues } from './screens/Issues';
import { Join } from './screens/Join';
import { Me } from './screens/Me';
import { NewIssue } from './screens/NewIssue';
import { NewNews } from './screens/NewNews';
import { NewNote } from './screens/NewNote';
import { News } from './screens/News';
import { SendNotes } from './screens/SendNotes';
import { NoteDetail } from './screens/NoteDetail';
import { Notes } from './screens/Notes';
import { Welcome } from './screens/Welcome';

export function App() {
  return (
    <Routes>
      <Route path="/auth/callback" element={<Callback />} />
      <Route path="*" element={<Gate />} />
    </Routes>
  );
}

function Gate() {
  const s = useSession();
  if (s.status === 'loading') return <div role="status" className="flex min-h-dvh flex-col items-center justify-center gap-8"><BarrowLogo size="lg" /><Spinner label="Loading" className="size-icon-lg" /></div>;
  if (s.status === 'signed_out') return <Welcome />;
  if (s.status === 'error') return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 p-6">
      <Banner tone="danger" title="No connection to Barrow">Check your signal and try again.</Banner>
      <Button size="tap" onClick={() => void s.refresh()}>Try again</Button>
      <Button variant="ghost" size="tap" onClick={() => void s.signOut()}>Sign out</Button>
    </div>
  );
  if (!s.site) return <Join first />;
  return (
    <Routes>
      <Route element={<Layout key={s.site.id} />}>
        <Route index element={<Notes />} />
        <Route path="notes/new" element={<NewNote />} />
        <Route path="notes/send" element={<SendNotes />} />
        <Route path="notes/:id" element={<NoteDetail />} />
        <Route path="issues" element={<Issues />} />
        <Route path="issues/new" element={<NewIssue />} />
        <Route path="issues/:id" element={<IssueDetail />} />
        <Route path="news" element={<News />} />
        <Route path="news/new" element={<NewNews />} />
        <Route path="chat" element={<Chat />} />
        <Route path="me" element={<Me />} />
      </Route>
      <Route path="join" element={<Join />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
