import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, FlaskConical, Info, Lock, Mail } from 'lucide-react';
import { useSession } from '@/lib/store';
import { supabaseConfigured } from '@/lib/datasource';
import { isEmail } from '@/lib/utils';
import { Button, Field, Input } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/toast';
import { BrandLogo } from '@/components/Brand';

export default function Login() {
  const session = useSession();
  const navigate = useNavigate();
  const toast = useToast();
  const [params] = useSearchParams();
  const [mode, setMode] = useState<'signin' | 'signup' | 'forgot'>(() => {
    const form = params.get('form'); // links such as /login?form=signup
    return supabaseConfigured && (form === 'signup' || form === 'forgot') ? form : 'signin';
  });
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ email?: string; password?: string; form?: string }>({});
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    // Someone who is trying the demo can still log in or make an account.
    if (session.ready && (session.mode === 'supabase' || (session.mode && !supabaseConfigured))) navigate('/app', { replace: true });
  }, [session.ready, session.mode, navigate]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const er: typeof errors = {};
    if (!isEmail(email)) er.email = 'Enter a valid email address.';
    if (mode !== 'forgot' && password.length < (mode === 'signup' ? 8 : 1)) er.password = mode === 'signup' ? 'Use at least 8 characters.' : 'Enter your password.';
    setErrors(er);
    if (Object.keys(er).length) return;
    setBusy(true);
    try {
      if (mode === 'forgot') {
        await session.forgotPassword(email);
        setSent(true);
      } else if (mode === 'signin') {
        await session.signIn(email, password);
        navigate('/app');
      } else {
        const r = await session.signUp(email, password);
        if (r === 'confirm-email') setSent(true);
        else navigate('/app');
      }
    } catch (err) {
      setErrors({ form: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="relative hidden overflow-hidden bg-charcoal p-12 text-white lg:flex lg:flex-col">
        <div className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-flame/25 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-32 -left-20 h-96 w-96 rounded-full bg-flame/10 blur-3xl" />
        <Link to="/" className="relative flex items-center gap-2.5">
          <BrandLogo height={36} />
        </Link>
        <div className="relative mt-auto max-w-md">
          <h2 className="font-display text-4xl font-bold leading-tight">Run your gym floor, not your spreadsheets.</h2>
          <p className="mt-4 text-[15px] leading-relaxed text-white/60">Members, check-ins, classes and payments in one calm dashboard built for small gyms and studios.</p>
        </div>
      </div>

      <div className="flex flex-col justify-center px-6 py-12 sm:px-12">
        <div className="mx-auto w-full max-w-sm">
          <Link to="/" className="mb-8 inline-flex items-center gap-1.5 text-[13px] font-medium text-ink-muted hover:text-ink">
            <ArrowLeft className="h-4 w-4" /> Back to site
          </Link>
          <h1 className="font-display text-[28px] font-bold">{mode === 'signin' ? 'Log in' : mode === 'forgot' ? 'Forgot your password?' : 'Create your gym account'}</h1>
          <p className="mt-1 text-[14px] text-ink-muted">{mode === 'signin' ? 'For owners, staff and members.' : mode === 'forgot' ? 'We send you a link to choose a new one.' : 'For gym owners. Members and staff use the invite link from their gym.'}</p>

          {!supabaseConfigured ? (
            <div className="mt-6 rounded-xl border border-line bg-canvas p-4 text-[13px] leading-relaxed text-ink-2">
              <div className="mb-1 flex items-center gap-1.5 font-semibold text-ink">
                <Info className="h-4 w-4 text-flame" /> Accounts aren’t enabled on this deployment
              </div>
              This copy of GymFlow is not connected to a Supabase project, so real sign-in is unavailable. Explore the full product with the demo — it runs entirely in your browser with fictional data. See the README to connect your own Supabase project.
            </div>
          ) : sent ? (
            <div className="mt-6 rounded-xl border border-success/30 bg-success-soft p-4 text-[13px] text-success-ink">
              {mode === 'forgot' ? <>If <b>{email}</b> has a login, a link to choose a new password is on its way.</> : <>Check <b>{email}</b> for a confirmation link, then come back and sign in.</>}
              <button className="mt-2 block font-semibold underline" onClick={() => { setSent(false); setMode('signin'); }}>
                Back to sign in
              </button>
            </div>
          ) : (
            <form onSubmit={submit} noValidate className="mt-6 space-y-4">
              <Field label="Email" htmlFor="l-email" error={errors.email}>
                <Input id="l-email" type="email" autoComplete="email" value={email} invalid={!!errors.email} onChange={(e) => setEmail(e.target.value)} leading={<Mail className="h-4 w-4" />} placeholder="you@yourgym.com" />
              </Field>
              {mode !== 'forgot' && (
              <Field label="Password" htmlFor="l-pass" error={errors.password}>
                <Input id="l-pass" type="password" autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} value={password} invalid={!!errors.password} onChange={(e) => setPassword(e.target.value)} leading={<Lock className="h-4 w-4" />} placeholder="••••••••" />
              </Field>
              )}
              {errors.form && (
                <p className="rounded-lg bg-danger-soft px-3 py-2 text-[13px] text-danger-ink" role="alert">
                  {errors.form}
                </p>
              )}
              <Button type="submit" size="lg" className="w-full" loading={busy}>
                {mode === 'signin' ? 'Sign in' : mode === 'forgot' ? 'Send the link' : 'Create account'}
              </Button>
              {mode === 'signin' && (
                <button type="button" className="block w-full text-center text-[13px] font-medium text-ink-muted hover:text-ink hover:underline" onClick={() => { setMode('forgot'); setErrors({}); }}>
                  Forgot password?
                </button>
              )}
              <p className="text-center text-[13px] text-ink-muted">
                {mode === 'signin' ? 'New gym?' : mode === 'forgot' ? 'Know it again?' : 'Already have an account?'}{' '}
                <button
                  type="button"
                  className="font-semibold text-flame-dark hover:underline"
                  onClick={() => {
                    setMode(mode === 'signin' ? 'signup' : 'signin');
                    setErrors({});
                  }}
                >
                  {mode === 'signin' ? 'Create an account' : 'Sign in'}
                </button>
              </p>
            </form>
          )}

          <div className="my-6 flex items-center gap-3 text-[12px] text-ink-subtle">
            <span className="h-px flex-1 bg-line" /> or <span className="h-px flex-1 bg-line" />
          </div>
          <Button
            variant="dark"
            size="lg"
            className="w-full"
            onClick={() => {
              session.startDemo();
              toast.info('Demo mode — fictional data stored only in this browser');
              navigate('/app');
            }}
          >
            <FlaskConical className="h-4 w-4" /> Try the demo instead
          </Button>
          <p className="mt-2 text-center text-[12px] text-ink-subtle">No sign-up. 30 fictional members, plans, classes and payments.</p>
        </div>
      </div>
    </div>
  );
}
