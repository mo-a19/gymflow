import { Navigate, Route, Routes } from 'react-router-dom';
import { AlertTriangle, Database, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { GymProvider, useGym, useSession } from '@/lib/store';
import { Shell } from '@/components/Shell';
import { PageLoader } from '@/components/gym';
import { Button, Card } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/toast';
import Dashboard from './Dashboard';
import Members from './Members';
import MemberDetail from './MemberDetail';
import Plans from './Plans';
import AttendancePage from './Attendance';
import Payments from './Payments';
import Classes from './Classes';
import SettingsPage from './Settings';

export default function AdminApp({ mode, role, name }: { mode: 'demo' | 'supabase'; role: 'owner' | 'front_desk'; name: string | null }) {
  return (
    <GymProvider mode={mode} role={role} name={name}>
      <Shell>
        <Body />
      </Shell>
    </GymProvider>
  );
}

function Body() {
  const { loading, error, reload, isEmpty, data, role } = useGym();
  const owner = role === 'owner';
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
    <Routes>
      <Route index element={<Dashboard />} />
      <Route path="members" element={<Members />} />
      <Route path="members/:id" element={<MemberDetail />} />
      {owner && <Route path="plans" element={<Plans />} />}
      <Route path="attendance" element={<AttendancePage />} />
      <Route path="payments" element={<Payments />} />
      <Route path="classes" element={<Classes />} />
      {owner && <Route path="settings" element={<SettingsPage />} />}
      <Route path="*" element={<Navigate to="/app" replace />} />
    </Routes>
  );
}

/** Shown to a brand-new Supabase account with no plans and no members yet. */
function EmptyGym() {
  const { loadSampleData, addPlan } = useGym();
  const { email } = useSession();
  const toast = useToast();
  const [busy, setBusy] = useState<'sample' | 'blank' | null>(null);
  return (
    <div className="mx-auto mt-6 max-w-2xl animate-fade-up">
      <Card className="overflow-hidden">
        <div className="bg-charcoal px-8 py-7 text-white">
          <Sparkles className="h-6 w-6 text-flame" />
          <h1 className="mt-3 font-display text-2xl font-bold">Welcome to GymFlow</h1>
          <p className="mt-1 text-[14px] text-white/65">Signed in as {email}. Your gym database is empty. How would you like to start?</p>
        </div>
        <div className="grid gap-4 p-6 sm:grid-cols-2">
          <div className="rounded-xl border border-line p-5">
            <Database className="h-5 w-5 text-flame" />
            <h2 className="mt-2 font-semibold">Load sample data</h2>
            <p className="mt-1 text-[13px] text-ink-muted">30 fictional members, 3 plans, 5 trainers, 10 classes, plus sample payments and attendance. You can delete or edit everything later.</p>
            <Button
              className="mt-4 w-full"
              loading={busy === 'sample'}
              disabled={!!busy}
              onClick={async () => {
                setBusy('sample');
                try {
                  await loadSampleData();
                  toast.success('Sample data loaded — all records are fictional');
                } catch (e) {
                  toast.error({ title: 'Could not load sample data', description: (e as Error).message });
                } finally {
                  setBusy(null);
                }
              }}
            >
              Load sample data
            </Button>
          </div>
          <div className="rounded-xl border border-line p-5">
            <Sparkles className="h-5 w-5 text-ink-2" />
            <h2 className="mt-2 font-semibold">Start from scratch</h2>
            <p className="mt-1 text-[13px] text-ink-muted">We’ll create one starter “Monthly” plan so you can add your first member right away.</p>
            <Button
              variant="secondary"
              className="mt-4 w-full"
              loading={busy === 'blank'}
              disabled={!!busy}
              onClick={async () => {
                setBusy('blank');
                try {
                  await addPlan({ name: 'Monthly', price: 40, duration_months: 1, description: 'Standard monthly membership', active: true });
                  toast.success('Starter plan created');
                } catch (e) {
                  toast.error({ title: 'Could not create plan', description: (e as Error).message });
                } finally {
                  setBusy(null);
                }
              }}
            >
              Start empty
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
}
