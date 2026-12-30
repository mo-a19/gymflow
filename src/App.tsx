import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { ToastProvider } from './components/ui/toast';
import { ConfirmProvider } from './components/ui/overlay';
import { Button, Card, Spinner } from './components/ui/primitives';
import { ErrorBoundary } from './components/ErrorBoundary';
import { loadAccess, SessionProvider, useSession, type Access } from './lib/store';
import type { Role } from './lib/types';

const Landing = lazy(() => import('./pages/Landing'));
const Login = lazy(() => import('./pages/Login'));
const AdminApp = lazy(() => import('./pages/AdminApp'));
const MemberApp = lazy(() => import('./pages/portal/MemberApp'));
const TrainerApp = lazy(() => import('./pages/portal/TrainerApp'));
const Join = lazy(() => import('./pages/Join'));
const ResetPassword = lazy(() => import('./pages/ResetPassword'));
const NewGym = lazy(() => import('./pages/NewGym'));

function FullLoader() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas">
      <Spinner className="h-6 w-6 text-flame" />
    </div>
  );
}

function ScrollTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

/** /demo — one click into a fully seeded, fictional gym. /demo?as=member opens the member view. */
function StartDemo() {
  const { startDemo } = useSession();
  const navigate = useNavigate();
  useEffect(() => {
    const as = new URLSearchParams(window.location.search).get('as') as Role;
    startDemo((['owner', 'front_desk', 'trainer', 'member'] as Role[]).includes(as) ? as : 'owner');
    navigate('/app', { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <FullLoader />;
}

function Guarded() {
  const { ready, mode, demoRole } = useSession();
  if (!ready) return <FullLoader />;
  if (!mode) return <Navigate to="/login" replace />;
  if (mode === 'demo') return <RoleApp key={demoRole} mode="demo" role={demoRole} name={null} />;
  return <SignedIn />;
}

function RoleApp({ mode, role, name }: { mode: 'demo' | 'supabase'; role: Role; name: string | null }) {
  if (role === 'member') return <MemberApp mode={mode} />;
  if (role === 'trainer') return <TrainerApp mode={mode} />;
  return <AdminApp mode={mode} role={role} name={name} />;
}

/** Asks the database which kind of login this is and opens the right app. */
function SignedIn() {
  const { signOut, email } = useSession();
  const [access, setAccess] = useState<Access | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(() => {
    setError('');
    loadAccess().then(setAccess, (e: Error) => setError(e.message));
  }, []);
  useEffect(load, [load, email]);
  if (error || access?.role === 'disabled')
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas p-4">
        <Card className="w-full max-w-md p-8 text-center">
          <h1 className="text-lg font-bold">{error ? 'Could not open your account' : 'This login is switched off'}</h1>
          <p className="mt-1 text-[13.5px] text-ink-muted">{error || 'Ask the gym owner to switch it on again.'}</p>
          <div className="mt-5 flex justify-center gap-2">
            <Button onClick={load}>Try again</Button>
            <Button variant="secondary" onClick={signOut}>
              Sign out
            </Button>
          </div>
        </Card>
      </div>
    );
  if (!access) return <FullLoader />;
  if (access.role === 'none') return <NewGym onDone={load} />;
  return <RoleApp mode="supabase" role={access.role as Role} name={access.name} />;
}

export default function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <ConfirmProvider>
          <SessionProvider>
            <ScrollTop />
            <Suspense fallback={<FullLoader />}>
              <Routes>
                <Route path="/" element={<Landing />} />
                <Route path="/login" element={<Login />} />
                <Route path="/demo" element={<StartDemo />} />
                <Route path="/join/:token" element={<Join />} />
                <Route path="/reset-password" element={<ResetPassword />} />
                <Route path="/app/*" element={<Guarded />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
          </SessionProvider>
        </ConfirmProvider>
      </ToastProvider>
    </ErrorBoundary>
  );
}
