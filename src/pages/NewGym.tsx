import { useState } from 'react';
import { AuthCard, FormError } from '@/components/AuthCard';
import { Button, Field, Input } from '@/components/ui/primitives';
import { browserTimezone } from '@/lib/seed';
import { dbCall, useSession } from '@/lib/store';

/** First screen for a login that does not belong to any gym yet. */
export default function NewGym({ onDone }: { onDone: () => void }) {
  const { signOut, email } = useSession();
  const [gym, setGym] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <AuthCard title="Set up your gym" text={`Signed in as ${email}. You will be the owner.`}>
      <form
        noValidate
        className="mt-5 space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!gym.trim() || !name.trim()) return setError('Fill in both fields.');
          setBusy(true);
          setError('');
          try {
            await dbCall('create_gym', { p_name: gym, p_admin_name: name, p_timezone: browserTimezone() });
            onDone();
          } catch (err) {
            setError((err as Error).message);
            setBusy(false);
          }
        }}
      >
        <Field label="Gym name" htmlFor="n-gym" required>
          <Input id="n-gym" value={gym} onChange={(e) => setGym(e.target.value)} placeholder="e.g. Harbor Fitness" />
        </Field>
        <Field label="Your name" htmlFor="n-name" required>
          <Input id="n-name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <FormError>{error}</FormError>
        <Button type="submit" size="lg" className="w-full" loading={busy}>Create my gym</Button>
      </form>
      <div className="mt-6 border-t border-line pt-4 text-[13px] leading-relaxed text-ink-muted">
        <b className="text-ink">Member or staff?</b> Do not create a gym. Open the invite link your gym sent you.
        <button onClick={signOut} className="mt-2 block font-semibold text-flame-dark hover:underline">Sign out</button>
      </div>
    </AuthCard>
  );
}
