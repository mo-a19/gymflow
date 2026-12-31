import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { AuthCard, FormError } from '@/components/AuthCard';
import { Button, Field, Input } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/toast';
import { useSession } from '@/lib/store';

/** Opened from the "forgot password" email, or (welcome) from "Your GymFlow account is ready". The link in it signs the person in first. */
export default function ResetPassword({ welcome = false }: { welcome?: boolean }) {
  const session = useSession();
  const navigate = useNavigate();
  const toast = useToast();
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  if (session.ready && !session.signedIn)
    return (
      <AuthCard title="This link does not work any more" text={welcome ? 'Your account is still there. We can send you a new link to choose your password.' : 'Ask for a new one on the login page.'}>
        <Link to={welcome ? '/login?form=forgot' : '/login'} className="mt-5 block">
          <Button size="lg" className="w-full">{welcome ? 'Send me a new link' : 'Go to login'}</Button>
        </Link>
      </AuthCard>
    );
  return (
    <AuthCard title={welcome ? 'Your account is ready' : 'Choose a new password'} text={welcome ? <>Choose a password for <b className="text-ink">{session.email}</b>. You use it to log in next time.</> : undefined}>
      <form
        noValidate
        className="mt-5 space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (password.length < 8) return setError('Use at least 8 characters.');
          setBusy(true);
          setError('');
          try {
            await session.setPassword(password);
            toast.success(welcome ? 'Password saved' : 'New password saved');
            navigate('/app', { replace: true });
          } catch (err) {
            setError((err as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field label={welcome ? 'Password' : 'New password'} htmlFor="r-pass" hint="At least 8 characters">
          <Input id="r-pass" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} leading={<Lock className="h-4 w-4" />} />
        </Field>
        <FormError>{error}</FormError>
        <Button type="submit" size="lg" className="w-full" loading={busy}>Save password</Button>
      </form>
    </AuthCard>
  );
}
