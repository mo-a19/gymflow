import { lazy, Suspense, useEffect } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { ToastProvider } from './components/ui/toast';
import { ConfirmProvider } from './components/ui/overlay';
import { Spinner } from './components/ui/primitives';
import { ErrorBoundary } from './components/ErrorBoundary';
import { SessionProvider, useSession } from './lib/store';

const Landing = lazy(() => import('./pages/Landing'));
const Login = lazy(() => import('./pages/Login'));
const AdminApp = lazy(() => import('./pages/AdminApp'));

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

/** /demo — one click into a fully seeded, fictional gym. */
function StartDemo() {
  const { startDemo } = useSession();
  const navigate = useNavigate();
  useEffect(() => {
    startDemo();
    navigate('/app', { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <FullLoader />;
}

function Guarded() {
  const { ready, mode } = useSession();
  if (!ready) return <FullLoader />;
  if (!mode) return <Navigate to="/login" replace />;
  return <AdminApp key={mode} mode={mode} />;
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
