import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { AuthCard, FormError } from '@/components/AuthCard';
import { Button, Field, Input } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/toast';
import { useSession } from '@/lib/store';

/** Opened from the "forgot password" email. The link in it signs the person in first. */
export default function ResetPassword() {
  const session = useSession();
  const navigate = useNavigate();
  const toast = useToast();
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  if (session.ready && session.mode !== 'supabase')
    return (
      <AuthCard title="This link does not work any more" text="Ask for a new one on the login page.">
        <Link to="/login" className="mt-5 block">
          <Button size="lg" className="w-full">Go to login</Button>
        </Link>
      </AuthCard>
    );
  return (
    <AuthCard title="Choose a new password">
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
            toast.success('New password saved');
            navigate('/app', { replace: true });
          } catch (err) {
            setError((err as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field label="New password" htmlFor="r-pass" hint="At least 8 characters">
          <Input id="r-pass" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} leading={<Lock className="h-4 w-4" />} />
        </Field>
        <FormError>{error}</FormError>
        <Button type="submit" size="lg" className="w-full" loading={busy}>Save password</Button>
      </form>
    </AuthCard>
  );
}
