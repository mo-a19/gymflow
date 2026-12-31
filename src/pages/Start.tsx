import { useEffect, useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { Check, Lock, Mail } from 'lucide-react';
import { AuthCard, FormError } from '@/components/AuthCard';
import { Button, Field, Input } from '@/components/ui/primitives';
import { loadMyPlan, planBilling, SITE_PLANS, sitePlan, type MyPlan } from '@/lib/gymflowPlan';
import { useSession } from '@/lib/store';
import { cn, isEmail } from '@/lib/utils';

const KEY = 'gymflow-start';

/** Choose a GymFlow plan and pay for it. The account is made after the payment. */
export default function Start() {
  const [params] = useSearchParams();
  const session = useSession();
  const saved = (() => { try { return JSON.parse(sessionStorage.getItem(KEY) ?? '{}') as Record<string, string>; } catch { return {}; } })();
  const [plan, setPlan] = useState(sitePlan(params.get('plan'))?.id ?? sitePlan(saved.plan)?.id ?? 'studio');
  const [form, setForm] = useState({ email: saved.email ?? '', gym_name: saved.gym_name ?? '', owner_name: saved.owner_name ?? '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [test, setTest] = useState(false);
  const [mine, setMine] = useState<MyPlan | null>(null);
  const paid = params.get('paid') === '1';

  useEffect(() => {
    planBilling('plan_status').then((r) => setTest(!!r.test), () => undefined);
  }, []);
  useEffect(() => {
    if (session.signedIn && !paid) loadMyPlan().then(setMine, () => undefined);
  }, [session.signedIn, paid]);

  // The website owner needs no plan. They can still buy one here for another email address.
  const login = mine?.free ? null : session.email;
  if (paid) return <Paid email={saved.email} signedIn={session.signedIn && session.email === saved.email} />;
  if (session.signedIn && mine?.active && !mine.free) return <Navigate to="/app/settings?tab=plan" replace />;

  // The plan belongs to an email address, so somebody who is logged in buys for that login.
  const email = login ?? form.email;
  const chosen = sitePlan(plan)!;
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setForm((f) => ({ ...f, [k]: e.target.value }));
    setErrors({});
  };
  const pay = async (e: React.FormEvent) => {
    e.preventDefault();
    const er: Record<string, string> = {};
    if (!isEmail(email)) er.email = 'Enter a valid email address.';
    if (!form.gym_name.trim()) er.gym_name = 'Enter the name of your gym.';
    if (!form.owner_name.trim()) er.owner_name = 'Enter your name.';
    setErrors(er);
    if (Object.keys(er).length) return;
    setBusy(true);
    try {
      const { url } = await planBilling('plan_checkout', { ...form, email, plan });
      sessionStorage.setItem(KEY, JSON.stringify({ ...form, email, plan }));
      window.location.assign(url!);
    } catch (err) {
      setErrors({ form: (err as Error).message });
      setBusy(false);
    }
  };

  return (
    <AuthCard title="Choose your plan" text="Pay by card, then we email you the link to your account.">
      <form noValidate onSubmit={pay} className="mt-5 space-y-4">
        <fieldset className="space-y-2">
          <legend className="sr-only">Plan</legend>
          {SITE_PLANS.map((p) => (
            <label key={p.id} className={cn('flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition focus-within:ring-2 focus-within:ring-flame/40', plan === p.id ? 'border-flame bg-flame/5' : 'border-line hover:border-line-strong')}>
              <input type="radio" name="plan" value={p.id} checked={plan === p.id} onChange={() => setPlan(p.id)} className="sr-only" />
              <span className={cn('mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border', plan === p.id ? 'border-flame bg-flame text-white' : 'border-line-strong')}>{plan === p.id && <Check className="h-3.5 w-3.5" />}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-[14.5px] font-semibold">{p.name}</span>
                <span className="block text-[12.5px] text-ink-muted">{p.features[0]}{p.classes ? ', classes and trainers' : ''}</span>
              </span>
              <span className="whitespace-nowrap text-[14.5px] font-semibold tabular">${p.price}<span className="text-[12px] font-normal text-ink-muted">/month</span></span>
            </label>
          ))}
        </fieldset>
        <Field label="Your email" htmlFor="b-email" required error={errors.email} hint={login ? 'The email address of this login' : 'We send the link to your account here'}>
          <Input id="b-email" type="email" autoComplete="email" value={email} readOnly={!!login} invalid={!!errors.email} onChange={set('email')} leading={<Mail className="h-4 w-4" />} placeholder="you@yourgym.com" />
        </Field>
        <Field label="Gym name" htmlFor="b-gym" required error={errors.gym_name}>
          <Input id="b-gym" autoComplete="organization" maxLength={80} value={form.gym_name} invalid={!!errors.gym_name} onChange={set('gym_name')} />
        </Field>
        <Field label="Your name" htmlFor="b-name" required error={errors.owner_name}>
          <Input id="b-name" autoComplete="name" maxLength={80} value={form.owner_name} invalid={!!errors.owner_name} onChange={set('owner_name')} />
        </Field>
        <FormError>{errors.form}</FormError>
        <Button type="submit" size="lg" className="w-full" loading={busy}>
          <Lock className="h-4 w-4" /> Pay ${chosen.price} a month
        </Button>
        <p className="text-center text-[12.5px] leading-relaxed text-ink-muted">
          You pay on Stripe’s secure page. It renews every month until you cancel.
          {test && <b className="mt-1 block font-semibold text-ink-2">Payments are in test mode. No real money is taken.</b>}
        </p>
      </form>
      <p className="mt-5 border-t border-line pt-4 text-center text-[13px] text-ink-muted">
        {login ? <button onClick={session.signOut} className="font-semibold text-flame-dark hover:underline">Use another email address</button> : <>Already have an account? <Link to="/login" className="font-semibold text-flame-dark hover:underline">Log in</Link></>}
      </p>
    </AuthCard>
  );
}

function Paid({ email, signedIn }: { email?: string; signedIn: boolean }) {
  return (
    <AuthCard
      title="Thank you. Now check your email"
      text={signedIn ? 'Your plan starts as soon as Stripe confirms the payment. That takes about a minute.' : <>As soon as Stripe confirms the payment, we send the email “Your GymFlow account is ready” to {email ? <b className="text-ink">{email}</b> : 'your address'}. Open the link in it to choose your password.</>}
    >
      {signedIn ? (
        <a href="/app" className="mt-5 block"><Button size="lg" className="w-full">Open my gym</Button></a>
      ) : (
        <p className="mt-5 border-t border-line pt-4 text-[13px] leading-relaxed text-ink-muted">
          No email after five minutes? Look in your spam folder, or <Link to="/login?form=forgot" className="font-semibold text-flame-dark hover:underline">ask for a new link</Link>.
        </p>
      )}
    </AuthCard>
  );
}
