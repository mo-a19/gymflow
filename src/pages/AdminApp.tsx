import { Link, Navigate, Route, Routes } from 'react-router-dom';
import { AlertTriangle, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { GymProvider, useGym } from '@/lib/store';
import { FormError } from '@/components/AuthCard';
import { Shell } from '@/components/Shell';
import { PageLoader } from '@/components/gym';
import { NotInPlan, PlanEnded } from '@/components/PlanPanel';
import { useMyPlan } from '@/lib/gymflowPlan';
import { Button, Card, Field, Input } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/toast';
import Dashboard from './Dashboard';
import Members from './Members';
import MemberDetail from './MemberDetail';
import Plans from './Plans';
import AttendancePage from './Attendance';
import Payments from './Payments';
import Classes from './Classes';
import SettingsPage from './Settings';

export default function AdminApp({ role, name }: { role: 'owner' | 'front_desk'; name: string | null }) {
  return (
    <GymProvider role={role} name={name}>
      <Shell>
        <Body />
      </Shell>
    </GymProvider>
  );
}

function Body() {
  const { loading, error, reload, isEmpty, data, role } = useGym();
  const owner = role === 'owner';
  const { plan } = useMyPlan();
  if (!plan.active) return <PlanEnded owner={owner} />;
  if (loading && data.members.length === 0) return <PageLoader />;
  if (error)
    return (
      <Card className="mx-auto mt-10 max-w-lg p-8 text-center">
        <AlertTriangle className="mx-auto h-8 w-8 text-danger" />
        <h1 className="mt-3 text-lg font-bold">Could not load your gym</h1>
        <p className="mt-1 text-[13.5px] text-ink-muted">{error}</p>
        <Button className="mt-5" onClick={reload}>
          Try again
        </Button>
      </Card>
    );
  if (isEmpty && owner) return <EmptyGym />;
  return (
    <>
    {plan.status === 'past_due' && (
      <p className="mb-4 rounded-xl bg-danger-soft px-4 py-3 text-[13px] text-danger-ink" role="alert">
        The last payment for your GymFlow plan did not go through. <Link to="/app/settings?tab=plan" className="font-semibold underline">Update your card</Link>
      </p>
    )}
    <Routes>
      <Route index element={<Dashboard />} />
      <Route path="members" element={<Members />} />
      <Route path="members/:id" element={<MemberDetail />} />
      {owner && <Route path="plans" element={<Plans />} />}
      <Route path="attendance" element={<AttendancePage />} />
      <Route path="payments" element={<Payments />} />
      <Route path="classes" element={plan.has_classes ? <Classes /> : <Card><NotInPlan owner={owner} /></Card>} />
      {owner && <Route path="settings" element={<SettingsPage />} />}
      <Route path="*" element={<Navigate to="/app" replace />} />
    </Routes>
    </>
  );
}

/** Shown to a new owner: a gym needs one plan before its first member. */
function EmptyGym() {
  const { addPlan, data } = useGym();
  const toast = useToast();
  const [name, setName] = useState('Monthly');
  const [price, setPrice] = useState('40');
  const [months, setMonths] = useState('1');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Card className="mx-auto mt-6 max-w-xl animate-fade-up overflow-hidden">
      <div className="bg-charcoal px-8 py-7 text-white">
        <Sparkles className="h-6 w-6 text-flame" />
        <h1 className="mt-3 font-display text-2xl font-bold">Welcome to GymFlow</h1>
        <p className="mt-1 text-[14px] text-white/65">{data.settings.gym_name} is ready. Start with your first membership plan. You can change it or add more later.</p>
      </div>
      <form
        noValidate
        className="grid gap-4 p-6 sm:grid-cols-2"
        onSubmit={async (e) => {
          e.preventDefault();
          setError('');
          setBusy(true);
          try {
            await addPlan({ name, price: price.trim() ? Number(price) : NaN, duration_months: Number(months), description: '', active: true });
            toast.success('Your first plan is ready. Now add a member.');
          } catch (err) {
            setError((err as Error).message);
            setBusy(false);
          }
        }}
      >
        <Field label="Plan name" htmlFor="f-name" required className="sm:col-span-2">
          <Input id="f-name" value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label={`Price (${data.settings.currency})`} htmlFor="f-price" required>
          <Input id="f-price" type="number" min="0" step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} />
        </Field>
        <Field label="Length in months" htmlFor="f-months" required>
          <Input id="f-months" type="number" min="1" max="36" step="1" value={months} onChange={(e) => setMonths(e.target.value)} />
        </Field>
        <div className="sm:col-span-2">
          <FormError>{error}</FormError>
          <Button type="submit" size="lg" className="mt-3 w-full" loading={busy}>
            Create my first plan
          </Button>
        </div>
      </form>
    </Card>
  );
}
