import { useEffect, useMemo, useState } from 'react';
import { Navigate, Route, Routes, useSearchParams } from 'react-router-dom';
import { CalendarDays, CheckCircle2, Clock, CreditCard, History, Home, Info, MapPin, RefreshCw, User } from 'lucide-react';
import { CheckinQr } from '@/components/CheckinQr';
import { PayBadge, StatusBadge, PageLoader, duration, fmtClock, fmtDay, fmtTime } from '@/components/gym';
import { methodLabel } from '@/components/PaymentModal';
import { EmptyState, PageHeader } from '@/components/ui/data';
import { Badge, Button, Card, CardHeader, Progress } from '@/components/ui/primitives';
import { useConfirm } from '@/components/ui/overlay';
import { useToast } from '@/components/ui/toast';
import { supabase } from '@/lib/datasource';
import { daysUntil, effectiveStatus, paymentState } from '@/lib/logic';
import { DemoPortal, SupabasePortal, onlinePaymentsBuiltIn, type MemberHome, type PortalClass, type PortalSource } from '@/lib/portal';
import { WEEKDAYS, type Member } from '@/lib/types';
import { useLive } from '@/lib/useLive';
import { formatCurrency } from '@/lib/utils';
import { DateTile, PortalError, PortalShell } from './PortalShell';

const TABS = [
  { to: '/app', label: 'Home', icon: Home },
  { to: '/app/classes', label: 'Classes', icon: CalendarDays },
  { to: '/app/payments', label: 'Payments', icon: CreditCard },
  { to: '/app/visits', label: 'Visits', icon: History },
];
interface PageProps {
  home: MemberHome;
  source: PortalSource;
  reload: () => Promise<MemberHome | null>;
}

export default function MemberApp({ mode }: { mode: 'demo' | 'supabase' }) {
  const source = useMemo<PortalSource>(() => (mode === 'demo' ? new DemoPortal() : new SupabasePortal(supabase!)), [mode]);
  const { data, error, reload } = useLive(() => source.memberHome());
  const p = data && { home: data, source, reload };
  return (
    <PortalShell gym={data?.gym} name={data?.member.full_name ?? ''} tabs={TABS} demo={mode === 'demo'}>
      {p ? (
        <Routes>
          <Route index element={<HomePage {...p} />} />
          <Route path="classes" element={<ClassesPage {...p} />} />
          <Route path="payments" element={<PaymentsPage {...p} />} />
          <Route path="visits" element={<VisitsPage {...p} />} />
          <Route path="*" element={<Navigate to="/app" replace />} />
        </Routes>
      ) : error ? (
        <PortalError message={error} onRetry={reload} />
      ) : (
        <PageLoader />
      )}
    </PortalShell>
  );
}

const statusOf = (h: MemberHome) => effectiveStatus(h.member as Member, h.gym.today);
const blockedReason = (h: MemberHome) => {
  const s = statusOf(h);
  if (s === 'expired') return 'Your membership has ended. Renew it to check in and book classes.';
  if (s === 'inactive') return 'Your membership is paused. Please talk to the front desk.';
  if (s === 'archived') return 'Your membership is closed. Please talk to the front desk.';
  return null;
};

/* ------------------------------------------------------------------ home */
function HomePage({ home, source, reload }: PageProps) {
  const { member, plan, gym } = home;
  const status = statusOf(home);
  const left = daysUntil(member.expiry_date, gym.today);
  const open = home.visits.find((v) => !v.check_out);
  const mine = home.classes.filter((c) => c.booking_id && c.status === 'scheduled').slice(0, 3);
  const span = (plan?.duration_months ?? 1) * 30;
  const hours = gym.hours[WEEKDAYS[(new Date(gym.today + 'T00:00:00').getDay() + 6) % 7]!];
  return (
    <div>
      <PageHeader title={`Hi ${member.full_name.split(' ')[0]}`} description={hours ? (hours.closed ? `${gym.gym_name} is closed today.` : `${gym.gym_name} is open today from ${fmtTime(hours.open)} to ${fmtTime(hours.close)}.`) : undefined} />
      <PaymentReturn home={home} reload={reload} />
      <div className="grid gap-4 md:grid-cols-2">
        <Card className="flex flex-col p-5 sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="label-xs">Your membership</div>
              <div className="mt-1 font-display text-[22px] font-bold">{plan?.name ?? 'No plan'}</div>
            </div>
            <StatusBadge status={status} />
          </div>
          <div className="mt-6 flex items-baseline gap-2">
            <span className="font-display text-[44px] font-bold leading-none tabular">{Math.abs(left)}</span>
            <span className="text-[14px] text-ink-muted">{left < 0 ? `day${left === -1 ? '' : 's'} since it ended` : `day${left === 1 ? '' : 's'} left`}</span>
          </div>
          <Progress className="mt-4 h-2" value={left < 0 ? 100 : Math.min(100, (left / span) * 100)} tone={left < 0 ? 'danger' : 'accent'} />
          <p className="mt-2 text-[13px] text-ink-muted">
            {left < 0 ? 'Ended' : 'Runs until'} <b className="font-semibold text-ink">{fmtDay(member.expiry_date)}</b>
          </p>
          <Renewal home={home} source={source} reload={reload} />
        </Card>
        <Card>
          <CardHeader title="Check in" />
          <CheckinQr source={source} inGymSince={open ? fmtClock(open.check_in) : null} blocked={blockedReason(home)} onCheckedIn={reload} />
        </Card>
      </div>
      <Card className="mt-4">
        <CardHeader title="Your next classes" />
        {mine.length === 0 ? <p className="px-5 pb-6 text-[13px] text-ink-muted">You have not booked a class yet. Open Classes to pick one.</p> : <ul className="divide-y divide-line px-5 pb-2">{mine.map((c) => <ClassRow key={c.id} c={c} home={home} source={source} reload={reload} />)}</ul>}
      </Card>
    </div>
  );
}

/** Pay online, or a clear note that this happens at the desk. */
function Renewal({ home, source, reload }: PageProps) {
  const { plan, subscription: sub, gym } = home;
  const toast = useToast();
  const confirm = useConfirm();
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (onlinePaymentsBuiltIn) source.billing('status').then((r) => setReady(!!r.enabled), () => setReady(false));
  }, [source]);
  const run = async (action: 'checkout' | 'cancel' | 'resume') => {
    setBusy(true);
    try {
      const r = await source.billing(action);
      if (r.url) return window.location.assign(r.url);
      toast.success(action === 'cancel' ? 'Automatic renewal will stop' : 'Automatic renewal is on again');
      setTimeout(reload, 1500);
    } catch (e) {
      toast.error((e as Error).message);
    }
    setBusy(false);
  };
  if (!plan) return null;
  const price = formatCurrency(plan.price, gym.currency);
  if (sub?.live) {
    const bad = sub.status === 'past_due' || sub.status === 'unpaid';
    const end = sub.current_period_end ? fmtDay(sub.current_period_end) : null;
    return (
      <div className="mt-auto pt-5">
        <div className={`rounded-xl px-4 py-3 text-[13px] ${bad ? 'bg-danger-soft text-danger-ink' : 'bg-canvas text-ink-2'}`}>
          {bad ? 'Your last automatic payment did not go through. We will try again. You can also pay at the front desk.' : sub.cancel_at_period_end ? `Automatic renewal stops${end ? ` on ${end}` : ''}.` : `Renews automatically${end ? ` on ${end}` : ''} for ${price}.`}
        </div>
        <Button
          variant="ghost"
          size="sm"
          className="mt-2"
          loading={busy}
          disabled={!ready}
          onClick={async () => {
            if (sub.cancel_at_period_end) return run('resume');
            if (await confirm({ title: 'Turn off automatic renewal?', description: 'You keep your membership until the end of the time you paid for.', confirmLabel: 'Turn off', cancelLabel: 'Keep it on' })) run('cancel');
          }}
        >
          <RefreshCw className="h-3.5 w-3.5" /> {sub.cancel_at_period_end ? 'Turn automatic renewal on again' : 'Turn off automatic renewal'}
        </Button>
      </div>
    );
  }
  const payable = ready && plan.active && plan.price > 0 && home.member.status === 'active';
  return (
    <div className="mt-auto pt-5">
      <Button size="lg" className="w-full" disabled={!payable} loading={busy} onClick={() => run('checkout')}>
        <CreditCard className="h-4 w-4" /> {plan.duration_months === 1 ? `Pay ${price} a month` : `Pay ${price} for ${plan.duration_months} months`}
      </Button>
      <p className="mt-2 text-center text-[12.5px] text-ink-muted">
        {payable ? (plan.duration_months === 1 ? 'Renews every month until you turn it off.' : 'One payment. It does not renew by itself.') : 'Online payment is off. Please pay at the front desk.'}
      </p>
    </div>
  );
}

/** After the payment page. This only waits: the membership changes when Stripe tells our server. */
function PaymentReturn({ home, reload }: Pick<PageProps, 'home' | 'reload'>) {
  const [params, setParams] = useSearchParams();
  const state = params.get('payment');
  const [start] = useState(Date.now());
  const [slow, setSlow] = useState(false);
  const paid = home.payments.some((p) => p.method === 'online' && p.status === 'paid' && p.paid_date === home.gym.today);
  const failed = !paid && home.payments.some((p) => p.status === 'failed' && p.due_date === home.gym.today);
  useEffect(() => {
    if (state !== 'done' || paid) return;
    const t = setInterval(() => {
      if (Date.now() - start > 60_000) {
        setSlow(true);
        clearInterval(t);
      } else reload();
    }, 2500);
    return () => clearInterval(t);
  }, [state, paid, start, reload]);
  if (!state) return null;
  const close = (
    <button className="ml-auto shrink-0 font-semibold underline" onClick={() => setParams({}, { replace: true })}>
      Close
    </button>
  );
  if (state !== 'done')
    return (
      <Note tone={failed ? 'bg-danger-soft text-danger-ink' : 'bg-canvas border border-line text-ink-2'} icon={<Info />}>
        {failed ? 'The payment did not go through. You were not charged.' : 'You left the payment page. Nothing was charged.'} {close}
      </Note>
    );
  if (paid)
    return (
      <Note tone="bg-success-soft text-success-ink" icon={<CheckCircle2 />}>
        Payment received. Your membership runs until {fmtDay(home.member.expiry_date)}. {close}
      </Note>
    );
  return (
    <Note tone="bg-warning-soft text-warning-ink" icon={<Clock />}>
      {slow ? 'This takes longer than usual. Your membership will update by itself when the payment is confirmed. If not, ask the front desk.' : 'Waiting for the payment to be confirmed…'} {slow && close}
    </Note>
  );
}
const Note = ({ tone, icon, children }: { tone: string; icon: React.ReactNode; children: React.ReactNode }) => (
  <div role="status" className={`mb-4 flex items-center gap-3 rounded-xl px-4 py-3 text-[13px] [&>svg]:h-4 [&>svg]:w-4 [&>svg]:shrink-0 ${tone}`}>
    {icon}
    {children}
  </div>
);

/* ------------------------------------------------------------------ classes */
function ClassRow({ c, home, source, reload }: { c: PortalClass } & PageProps) {
  const toast = useToast();
  const confirm = useConfirm();
  const [busy, setBusy] = useState(false);
  const started = new Date(`${c.class_date}T${c.start_time}`) <= new Date();
  const full = c.booked >= c.capacity;
  const problem = blockedReason(home) ? 'Membership not active' : home.member.expiry_date < c.class_date ? 'After your membership ends' : null;
  const run = async (fn: () => Promise<void>, ok: string) => {
    setBusy(true);
    try {
      await fn();
      toast.success(ok);
    } catch (e) {
      toast.error((e as Error).message);
    }
    await reload();
    setBusy(false);
  };
  return (
    <li className="flex items-center gap-3 py-3.5 sm:gap-4" data-testid="portal-class">
      <DateTile iso={c.class_date} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-[14px] font-semibold">{c.name}</div>
        <div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[12.5px] text-ink-muted">
          <span className="inline-flex items-center gap-1"><Clock className="h-3 w-3" /> {fmtTime(c.start_time)} – {fmtTime(c.end_time)}</span>
          {c.trainer && <span className="inline-flex items-center gap-1"><User className="h-3 w-3" /> {c.trainer}</span>}
          {c.location && <span className="hidden items-center gap-1 sm:inline-flex"><MapPin className="h-3 w-3" /> {c.location}</span>}
        </div>
        {!c.booking_id && !started && <div className="mt-0.5 text-[12px] text-ink-subtle">{problem ?? (full ? 'No places left' : `${c.capacity - c.booked} place${c.capacity - c.booked === 1 ? '' : 's'} left`)}</div>}
      </div>
      {c.status === 'cancelled' ? (
        <Badge tone="danger">Cancelled</Badge>
      ) : started ? (
        <Badge>Started</Badge>
      ) : c.booking_id ? (
        <div className="flex flex-col items-end gap-1 sm:flex-row sm:items-center sm:gap-2">
          <Badge tone="success" dot>Booked</Badge>
          <Button
            size="sm"
            variant="ghost"
            className="text-danger hover:bg-danger-soft"
            loading={busy}
            aria-label={`Cancel ${c.name}`}
            onClick={async () => {
              if (await confirm({ title: `Give up your place in ${c.name}?`, description: 'Somebody else can then take it.', confirmLabel: 'Cancel booking', cancelLabel: 'Keep my place', tone: 'danger' })) run(() => source.cancelBooking(c.booking_id!), 'Booking cancelled');
            }}
          >
            Cancel
          </Button>
        </div>
      ) : (
        <Button size="sm" variant={full || problem ? 'secondary' : 'primary'} disabled={full || !!problem} loading={busy} aria-label={`Book ${c.name}`} onClick={() => run(() => source.book(c.id), `You are booked into ${c.name}`)}>
          {full ? 'Full' : 'Book'}
        </Button>
      )}
    </li>
  );
}
function ClassesPage(p: PageProps) {
  const [mine, setMine] = useState(false);
  const list = p.home.classes.filter((c) => !mine || c.booking_id);
  return (
    <div>
      <PageHeader title="Classes" description="Pick a class and book your place." actions={<Button variant={mine ? 'dark' : 'secondary'} aria-pressed={mine} onClick={() => setMine(!mine)}>My bookings ({p.home.classes.filter((c) => c.booking_id).length})</Button>} />
      {blockedReason(p.home) && <Note tone="bg-danger-soft text-danger-ink" icon={<Info />}>{blockedReason(p.home)}</Note>}
      <Card>{list.length ? <ul className="divide-y divide-line px-4 sm:px-5">{list.map((c) => <ClassRow key={c.id} c={c} {...p} />)}</ul> : <EmptyState icon={<CalendarDays />} title={mine ? 'No bookings yet' : 'No classes planned'} description={mine ? 'Book a class and it shows up here.' : 'Look again later.'} />}</Card>
    </div>
  );
}

/* ------------------------------------------------------------------ payments and visits */
function PaymentsPage({ home }: PageProps) {
  const cur = home.gym.currency;
  return (
    <div>
      <PageHeader title="Payments" description="Everything you paid, and what is still open." />
      <Card>
        {home.payments.length === 0 ? (
          <EmptyState icon={<CreditCard />} title="No payments yet" />
        ) : (
          <ul className="divide-y divide-line px-4 sm:px-5" data-testid="portal-payments">
            {home.payments.map((p) => (
              <li key={p.id} className="flex items-center gap-3 py-3.5">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[14px] font-medium">{p.plan ?? 'One-off payment'}</div>
                  <div className="text-[12.5px] text-ink-muted">
                    {p.paid_date ? fmtDay(p.paid_date) : p.status === 'failed' ? `Tried on ${fmtDay(p.due_date)}` : `Due ${fmtDay(p.due_date)}`} · {methodLabel(p.method)}
                  </div>
                </div>
                <span className="font-semibold tabular">{formatCurrency(p.amount, cur)}</span>
                <PayBadge state={paymentState(p, home.gym.today)} />
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
function VisitsPage({ home }: PageProps) {
  const last30 = home.visits.filter((v) => Date.now() - new Date(v.check_in).getTime() < 30 * 86400000).length;
  return (
    <div>
      <PageHeader title="Visits" description={`${last30} visit${last30 === 1 ? '' : 's'} in the last 30 days.`} />
      <Card>
        {home.visits.length === 0 ? (
          <EmptyState icon={<History />} title="No visits yet" description="Your check-ins show up here." />
        ) : (
          <ul className="divide-y divide-line px-4 sm:px-5">
            {home.visits.map((v) => (
              <li key={v.id} className="flex items-center gap-3 py-3 text-[13.5px]">
                <span className="flex-1 font-medium">{fmtDay(v.check_in)}</span>
                <span className="text-ink-muted tabular">{fmtClock(v.check_in)}{v.check_out ? ` – ${fmtClock(v.check_out)}` : ''}</span>
                {v.check_out ? <span className="w-16 text-right text-ink-muted tabular">{duration(v.check_in, v.check_out)}</span> : <Badge tone="success">In gym</Badge>}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
