import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { AuthCard, FormError } from '@/components/AuthCard';
import { Button, Field, Input, Spinner } from '@/components/ui/primitives';
import { supabaseConfigured } from '@/lib/datasource';
import { dbCall, useSession } from '@/lib/store';

interface Info {
  kind: 'member' | 'front_desk' | 'trainer';
  email: string;
  full_name: string;
  gym_name: string;
  logo_url: string | null;
}
const FOR = { member: 'your membership', front_desk: 'the front desk', trainer: 'your classes' };

/** Opened from an invite link. The person picks a password and is connected to their gym. */
export default function Join() {
  const { token = '' } = useParams();
  const session = useSession();
  const navigate = useNavigate();
  const [info, setInfo] = useState<Info | null | undefined>(undefined);
  const [have, setHave] = useState(false);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const demo = token.startsWith('demo-');

  useEffect(() => {
    if (demo || !supabaseConfigured) return setInfo(null);
    dbCall<Info | null>('invite_info', { p_token: token }).then(setInfo, (e: Error) => {
      setError(e.message);
      setInfo(null);
    });
  }, [token, demo]);

  if (demo)
    return (
      <AuthCard title="This is a demo invite" text="In a real gym, this link lets the person pick a password and opens their own page. In the demo you can go straight to it.">
        <Button size="lg" className="mt-5 w-full" onClick={() => { session.startDemo('member'); navigate('/app'); }}>
          Open the member view
        </Button>
      </AuthCard>
    );
  if (info === undefined || !session.ready)
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas">
        <Spinner className="h-6 w-6" />
      </div>
    );
  if (!info)
    return (
      <AuthCard title="This link does not work any more" text="It was already used, or it is older than 7 days. Ask your gym for a new one.">
        <FormError>{error}</FormError>
        <Link to="/login" className="mt-5 block">
          <Button variant="secondary" size="lg" className="w-full">Go to login</Button>
        </Link>
      </AuthCard>
    );

  const signedIn = session.mode === 'supabase';
  const other = signedIn && session.email?.toLowerCase() !== info.email;
  const accept = async () => {
    await dbCall('accept_invite', { p_token: token });
    navigate('/app', { replace: true });
  };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!signedIn && password.length < (have ? 1 : 8)) return setError(have ? 'Enter your password.' : 'Use at least 8 characters.');
    setBusy(true);
    try {
      if (!signedIn) {
        if (have) await session.signIn(info.email, password);
        else if ((await session.signUp(info.email, password, `/join/${token}`)) === 'confirm-email') return setSent(true);
      }
      await accept();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (sent)
    return <AuthCard logo={info.logo_url} title="Check your email" text={<>We sent a message to <b className="text-ink">{info.email}</b>. Open the link in it to finish.</>} />;
  return (
    <AuthCard logo={info.logo_url} title={`Welcome to ${info.gym_name}`} text={`Hi ${info.full_name.split(' ')[0]}. ${signedIn ? 'Connect this login to' : have ? 'Sign in to open' : 'Pick a password to open'} ${FOR[info.kind]}.`}>
      {other ? (
        <div className="mt-5 space-y-4">
          <p className="rounded-lg bg-warning-soft px-3 py-2.5 text-[13px] text-warning-ink">
            You are signed in as {session.email}, but this invite is for {info.email}.
          </p>
          <Button size="lg" className="w-full" onClick={session.signOut}>Sign out and continue</Button>
        </div>
      ) : (
        <form onSubmit={submit} noValidate className="mt-5 space-y-4">
          <Field label="Email" htmlFor="j-email">
            <Input id="j-email" type="email" autoComplete="username" value={info.email} readOnly disabled />
          </Field>
          {!signedIn && (
            <Field label="Password" htmlFor="j-pass" hint={have ? undefined : 'At least 8 characters'}>
              <Input id="j-pass" type="password" autoComplete={have ? 'current-password' : 'new-password'} value={password} onChange={(e) => setPassword(e.target.value)} leading={<Lock className="h-4 w-4" />} />
            </Field>
          )}
          <FormError>{error}</FormError>
          <Button type="submit" size="lg" className="w-full" loading={busy}>
            {signedIn ? 'Continue' : have ? 'Sign in and continue' : 'Create my login'}
          </Button>
          {!signedIn && (
            <button type="button" className="w-full text-center text-[13px] font-semibold text-flame-dark hover:underline" onClick={() => { setHave(!have); setError(''); }}>
              {have ? 'I do not have a login yet' : 'I already have a login'}
            </button>
          )}
        </form>
      )}
    </AuthCard>
  );
}
