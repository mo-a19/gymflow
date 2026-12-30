import { pluralize } from '@/lib/utils';
import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Archive, ArchiveRestore, ArrowLeft, CalendarDays, CreditCard, LogIn, LogOut, Mail, Pencil, Phone, RefreshCw, UserX } from 'lucide-react';
import { useGym } from '@/lib/store';
import { activeVisit, classStart, daysUntil, effectiveStatus, paymentState } from '@/lib/logic';
import { EmptyState, Tabs, Td, Th } from '@/components/ui/data';
import { Avatar, Badge, Button, Card } from '@/components/ui/primitives';
import { useConfirm } from '@/components/ui/overlay';
import { useToast } from '@/components/ui/toast';
import { MemberFormModal, PayBadge, StatusBadge, duration, fmtClock, fmtDay, fmtTime, useMoney } from '@/components/gym';
import { MemberAccess } from '@/components/MemberAccess';
import { PaymentModal, methodLabel } from '@/components/PaymentModal';

export default function MemberDetail() {
  const { id } = useParams();
  const { data, checkIn, checkOut, archiveMember, restoreMember } = useGym();
  const navigate = useNavigate();
  const toast = useToast();
  const confirm = useConfirm();
  const money = useMoney();
  const [tab, setTab] = useState<'payments' | 'attendance' | 'classes'>('payments');
  const [editOpen, setEditOpen] = useState(false);
  const [payOpen, setPayOpen] = useState<null | { renew: boolean }>(null);
  const [busy, setBusy] = useState(false);

  const m = data.members.find((x) => x.id === id);
  const payments = useMemo(() => data.payments.filter((p) => p.member_id === id).sort((a, b) => (b.paid_date ?? b.due_date).localeCompare(a.paid_date ?? a.due_date)), [data.payments, id]);
  const visits = useMemo(() => data.attendance.filter((a) => a.member_id === id).sort((a, b) => b.check_in.localeCompare(a.check_in)), [data.attendance, id]);
  const bookings = useMemo(
    () =>
      data.bookings
        .filter((b) => b.member_id === id)
        .map((b) => ({ b, c: data.classes.find((c) => c.id === b.class_id)! }))
        .filter((x) => x.c)
        .sort((a, b) => classStart(b.c).getTime() - classStart(a.c).getTime()),
    [data.bookings, data.classes, id],
  );

  if (!m)
    return (
      <Card>
        <EmptyState
          icon={<UserX />}
          title="Member not found"
          description="This member may have been removed."
          action={
            <Link to="/app/members">
              <Button variant="secondary">Back to members</Button>
            </Link>
          }
          className="py-16"
        />
      </Card>
    );

  const status = effectiveStatus(m);
  const plan = data.plans.find((p) => p.id === m.plan_id);
  const open = activeVisit(data.attendance, m.id);
  const left = daysUntil(m.expiry_date);
  const totalPaid = payments.filter((p) => p.status === 'paid').reduce((a, p) => a + p.amount, 0);
  const visits30 = visits.filter((v) => Date.now() - new Date(v.check_in).getTime() < 30 * 86400000).length;
  const outstanding = payments.filter((p) => p.status === 'pending');
  const totalDays = Math.max(1, (new Date(m.expiry_date).getTime() - new Date(m.join_date).getTime()) / 86400000);
  const progress = Math.min(100, Math.max(0, ((totalDays - Math.max(0, left)) / totalDays) * 100));

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try {
      await fn();
      toast.success(ok);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <button onClick={() => navigate(-1)} className="mb-4 inline-flex items-center gap-1.5 text-[13px] font-medium text-ink-muted hover:text-ink">
        <ArrowLeft className="h-4 w-4" /> Back
      </button>

      <Card className="overflow-hidden">
        <div className="flex flex-col gap-5 p-5 sm:p-6 lg:flex-row lg:items-center">
          <div className="flex min-w-0 flex-1 items-center gap-4">
            <Avatar name={m.full_name} size={64} />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="truncate font-display text-[22px] font-bold">{m.full_name}</h1>
                <StatusBadge status={status} />
                {open && (
                  <Badge tone="success">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-success" /> In gym since {fmtClock(open.check_in)}
                  </Badge>
                )}
              </div>
              <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-ink-muted">
                <a href={`mailto:${m.email}`} className="inline-flex items-center gap-1.5 hover:text-ink">
                  <Mail className="h-3.5 w-3.5" /> {m.email}
                </a>
                {m.phone && (
                  <a href={`tel:${m.phone}`} className="inline-flex items-center gap-1.5 hover:text-ink">
                    <Phone className="h-3.5 w-3.5" /> {m.phone}
                  </a>
                )}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {m.status !== 'archived' &&
              (open ? (
                <Button variant="secondary" loading={busy} onClick={() => run(() => checkOut(open.id), `${m.full_name} checked out`)}>
                  <LogOut className="h-4 w-4" /> Check out
                </Button>
              ) : (
                <Button variant="dark" loading={busy} disabled={status === 'expired' || status === 'inactive'} title={status === 'expired' ? 'Membership expired — renew first' : status === 'inactive' ? 'Membership is inactive' : undefined} onClick={() => run(() => checkIn(m.id), `${m.full_name} checked in`)}>
                  <LogIn className="h-4 w-4" /> Check in
                </Button>
              ))}
            <Button variant="secondary" onClick={() => setPayOpen({ renew: false })}>
              <CreditCard className="h-4 w-4" /> Record payment
            </Button>
            <Button variant="secondary" onClick={() => setEditOpen(true)}>
              <Pencil className="h-4 w-4" /> Edit
            </Button>
            {m.status === 'archived' ? (
              <Button variant="secondary" onClick={() => run(() => restoreMember(m.id), `${m.full_name} restored`)}>
                <ArchiveRestore className="h-4 w-4" /> Restore
              </Button>
            ) : (
              <Button
                variant="ghost"
                className="text-danger hover:bg-danger-soft"
                onClick={async () => {
                  if (await confirm({ title: `Archive ${m.full_name}?`, description: 'They will be hidden from member lists and blocked from checking in. History is kept and you can restore them later.', confirmLabel: 'Archive', tone: 'danger' }))
                    run(() => archiveMember(m.id), `${m.full_name} archived`);
                }}
              >
                <Archive className="h-4 w-4" /> Archive
              </Button>
            )}
          </div>
        </div>
        {status === 'expired' && m.status !== 'archived' && (
          <div className="flex flex-col gap-2 border-t border-danger/15 bg-danger-soft px-6 py-3 text-[13px] text-danger-ink sm:flex-row sm:items-center">
            <span className="flex-1">Membership expired {-left} day{-left === 1 ? '' : 's'} ago. Check-ins and class bookings are blocked until it is renewed.</span>
            <Button size="sm" onClick={() => setPayOpen({ renew: true })}>
              <RefreshCw className="h-3.5 w-3.5" /> Renew now
            </Button>
          </div>
        )}
      </Card>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card className="p-5">
          <div className="label-xs">Membership</div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="font-display text-lg font-bold">{plan?.name ?? 'No plan'}</span>
            {plan && <span className="text-[13px] text-ink-muted">{money(plan.price)} / {plan.duration_months === 1 ? 'mo' : `${plan.duration_months} mo`}</span>}
          </div>
          <div className="mt-4 h-2 overflow-hidden rounded-full bg-[#efeff3]">
            <div className={`h-full rounded-full ${status === 'expired' ? 'bg-danger' : status === 'expiring' ? 'bg-warning' : 'bg-flame'}`} style={{ width: `${progress}%` }} />
          </div>
          <div className="mt-2 flex justify-between text-[12px] text-ink-muted">
            <span>Joined {fmtDay(m.join_date)}</span>
            <span>Expires {fmtDay(m.expiry_date)}</span>
          </div>
          <p className="mt-3 text-[13px] font-medium">{left < 0 ? `Expired ${pluralize(-left, 'day')} ago` : left === 0 ? 'Expires today' : `${pluralize(left, 'day')} remaining`}</p>
          {m.status !== 'archived' && status !== 'expired' && (
            <Button variant="soft" size="sm" className="mt-3" onClick={() => setPayOpen({ renew: true })}>
              <RefreshCw className="h-3.5 w-3.5" /> Renew membership
            </Button>
          )}
        </Card>
        <Card className="grid grid-cols-3 divide-x divide-line p-0 lg:col-span-2">
          {[
            { label: 'Total paid', value: money(totalPaid), sub: pluralize(payments.filter((p) => p.status === 'paid').length, 'payment') },
            { label: 'Visits (30 days)', value: visits30, sub: `${visits.length} all time` },
            { label: 'Outstanding', value: money(outstanding.reduce((a, p) => a + p.amount, 0)), sub: `${outstanding.length} pending` },
          ].map((s) => (
            <div key={s.label} className="p-5">
              <div className="label-xs">{s.label}</div>
              <div className="mt-2 font-display text-[22px] font-bold tabular">{s.value}</div>
              <div className="mt-1 text-[12px] text-ink-muted">{s.sub}</div>
            </div>
          ))}
          {m.notes && <div className="col-span-3 border-t border-line px-5 py-3 text-[13px] text-ink-2"><span className="label-xs mr-2">Notes</span>{m.notes}</div>}
        </Card>
      </div>

      <MemberAccess m={m} />

      <Card className="mt-4">
        <Tabs
          className="px-4"
          value={tab}
          onChange={setTab}
          tabs={[
            { value: 'payments', label: 'Payments', count: payments.length },
            { value: 'attendance', label: 'Attendance', count: visits.length },
            { value: 'classes', label: 'Classes', count: bookings.length },
          ]}
        />
        <div className="overflow-x-auto">
          {tab === 'payments' &&
            (payments.length === 0 ? (
              <EmptyState compact icon={<CreditCard />} title="No payments yet" className="py-10" />
            ) : (
              <table className="w-full min-w-[620px]">
                <thead>
                  <tr>
                    <Th>Date</Th>
                    <Th>Plan</Th>
                    <Th>Method</Th>
                    <Th>Reference</Th>
                    <Th className="text-right">Amount</Th>
                    <Th>Status</Th>
                  </tr>
                </thead>
                <tbody>
                  {payments.map((p) => (
                    <tr key={p.id}>
                      <Td className="whitespace-nowrap">{p.paid_date || p.status === 'failed' ? fmtDay(p.paid_date ?? p.due_date) : `Due ${fmtDay(p.due_date)}`}</Td>
                      <Td>{data.plans.find((x) => x.id === p.plan_id)?.name ?? 'One-off'}</Td>
                      <Td>{methodLabel(p.method)}</Td>
                      <Td className="text-ink-muted">{p.reference || '—'}</Td>
                      <Td className="text-right font-medium tabular">{money(p.amount)}</Td>
                      <Td>
                        <PayBadge state={paymentState(p)} />
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ))}
          {tab === 'attendance' &&
            (visits.length === 0 ? (
              <EmptyState compact icon={<LogIn />} title="No visits recorded" className="py-10" />
            ) : (
              <table className="w-full min-w-[520px]">
                <thead>
                  <tr>
                    <Th>Date</Th>
                    <Th>Check in</Th>
                    <Th>Check out</Th>
                    <Th>Duration</Th>
                  </tr>
                </thead>
                <tbody>
                  {visits.slice(0, 50).map((v) => (
                    <tr key={v.id}>
                      <Td>{fmtDay(v.check_in)}</Td>
                      <Td className="tabular">{fmtClock(v.check_in)}</Td>
                      <Td className="tabular">{v.check_out ? fmtClock(v.check_out) : <Badge tone="success">In gym</Badge>}</Td>
                      <Td className="tabular">{duration(v.check_in, v.check_out)}</Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ))}
          {tab === 'classes' &&
            (bookings.length === 0 ? (
              <EmptyState compact icon={<CalendarDays />} title="No class bookings" description="Book this member into a class from the Classes page." className="py-10" />
            ) : (
              <table className="w-full min-w-[520px]">
                <thead>
                  <tr>
                    <Th>Class</Th>
                    <Th>Date</Th>
                    <Th>Time</Th>
                    <Th>Status</Th>
                  </tr>
                </thead>
                <tbody>
                  {bookings.map(({ b, c }) => (
                    <tr key={b.id}>
                      <Td className="font-medium text-ink">{c.name}</Td>
                      <Td>{fmtDay(c.class_date)}</Td>
                      <Td className="tabular">
                        {fmtTime(c.start_time)} – {fmtTime(c.end_time)}
                      </Td>
                      <Td>{c.status === 'cancelled' ? <Badge tone="danger">Cancelled</Badge> : classStart(c) > new Date() ? <Badge tone="info">Upcoming</Badge> : <Badge>Completed</Badge>}</Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ))}
        </div>
      </Card>

      <MemberFormModal open={editOpen} onClose={() => setEditOpen(false)} member={m} />
      <PaymentModal open={!!payOpen} onClose={() => setPayOpen(null)} memberId={m.id} renewDefault={payOpen?.renew} />
    </div>
  );
}
