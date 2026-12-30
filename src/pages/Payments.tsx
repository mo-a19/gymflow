import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AlertCircle, CheckCircle2, Clock, CreditCard, Download, Info, MoreHorizontal, Plus, Trash2, Wallet } from 'lucide-react';
import { useGym, type PaymentInput } from '@/lib/store';
import { paymentState, revenueByMonth, type PayState } from '@/lib/logic';
import type { Payment } from '@/lib/types';
import { downloadBlob, lastMonths, monthKey, monthLabel } from '@/lib/utils';
import { EmptyState, PageHeader, Pagination, SearchInput, StatCard, Tabs, Td, Th } from '@/components/ui/data';
import { Avatar, Button, Card, CardHeader, Checkbox, Field, Select } from '@/components/ui/primitives';
import { Dropdown, Modal, useConfirm } from '@/components/ui/overlay';
import { useToast } from '@/components/ui/toast';
import { PayBadge, fmtDay, useMoney } from '@/components/gym';
import { METHODS, PaymentModal, methodLabel } from '@/components/PaymentModal';
import { onlinePaymentsOn } from '@/lib/portal';
import { supabase } from '@/lib/datasource';

type Filter = 'all' | PayState;
const PAGE = 15;

export default function Payments() {
  const { data, deletePayment, role, mode } = useGym();
  const owner = role === 'owner';
  const money = useMoney();
  const toast = useToast();
  const confirm = useConfirm();
  const [params] = useSearchParams();
  const [filter, setFilter] = useState<Filter>((params.get('status') as Filter) || 'all');
  const [q, setQ] = useState('');
  const [method, setMethod] = useState('all');
  const [month, setMonth] = useState('all');
  const [page, setPage] = useState(1);
  const [recordOpen, setRecordOpen] = useState(false);
  const [paying, setPaying] = useState<Payment | null>(null);
  const [online, setOnline] = useState(false);

  useEffect(() => {
    if (mode !== 'demo' && supabase) void onlinePaymentsOn(supabase).then(setOnline);
  }, [mode]);

  useEffect(() => {
    setPage(1);
  }, [filter, q, method, month]);

  const memberName = (id: string) => data.members.find((m) => m.id === id)?.full_name ?? 'Deleted member';
  const withState = useMemo(() => data.payments.map((p) => ({ p, s: paymentState(p) })), [data.payments]);
  const months12 = useMemo(() => lastMonths(12), []);
  const chart = useMemo(() => revenueByMonth(data.payments, months12).map((r) => ({ ...r, label: monthLabel(r.month) })), [data.payments, months12]);

  const totals = useMemo(() => {
    const thisMonth = monthKey(new Date());
    const sum = (xs: typeof withState) => xs.reduce((a, x) => a + x.p.amount, 0);
    const paid = withState.filter((x) => x.s === 'paid');
    return {
      month: sum(paid.filter((x) => x.p.paid_date && monthKey(x.p.paid_date + 'T00:00:00') === thisMonth)),
      monthCount: paid.filter((x) => x.p.paid_date && monthKey(x.p.paid_date + 'T00:00:00') === thisMonth).length,
      all: sum(paid),
      pending: withState.filter((x) => x.s === 'pending'),
      overdue: withState.filter((x) => x.s === 'overdue'),
      sum,
    };
  }, [withState]);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return withState
      .filter(({ p, s }) => {
        if (filter !== 'all' && s !== filter) return false;
        if (method !== 'all' && p.method !== method) return false;
        if (month !== 'all' && monthKey((p.paid_date ?? p.due_date) + 'T00:00:00') !== month) return false;
        if (needle && !memberName(p.member_id).toLowerCase().includes(needle) && !p.reference.toLowerCase().includes(needle)) return false;
        return true;
      })
      .sort((a, b) => (b.p.paid_date ?? b.p.due_date).localeCompare(a.p.paid_date ?? a.p.due_date) || b.p.created_at.localeCompare(a.p.created_at));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [withState, filter, method, month, q, data.members]);

  const exportCsv = () => {
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const head = ['Member', 'Plan', 'Amount', 'Status', 'Method', 'Due date', 'Paid date', 'Reference', 'Notes'];
    const lines = rows.map(({ p, s }) => [memberName(p.member_id), data.plans.find((x) => x.id === p.plan_id)?.name ?? 'One-off', p.amount.toFixed(2), s, methodLabel(p.method), p.due_date, p.paid_date ?? '', p.reference, p.notes].map(esc).join(','));
    downloadBlob(new Blob([[head.join(','), ...lines].join('\n')], { type: 'text/csv' }), `payments-${new Date().toISOString().slice(0, 10)}.csv`);
    toast.success(`Exported ${rows.length} payment${rows.length === 1 ? '' : 's'}`);
  };

  return (
    <div>
      <PageHeader
        title="Payments"
        description="See what is paid, pending, overdue or failed."
        actions={
          <>
            <Button variant="secondary" onClick={exportCsv} disabled={rows.length === 0}>
              <Download className="h-4 w-4" /> Export CSV
            </Button>
            <Button onClick={() => setRecordOpen(true)}>
              <Plus className="h-4 w-4" /> Record payment
            </Button>
          </>
        }
      />
      <div className="mb-4 flex gap-2.5 rounded-xl border border-line bg-white px-4 py-3 text-[12.5px] text-ink-muted">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-flame" />
        <span>
          {online ? (
            <>
              <b className="text-ink">Members can pay online with Stripe.</b> Those payments appear here by themselves. Record cash, card and bank payments by hand.
            </>
          ) : (
            <>
              <b className="text-ink">Online payment is off.</b> You record every payment here by hand{data.payments.some((p) => p.reference.startsWith('DEMO-')) ? '. Payments with a DEMO- reference are fictional' : ''}.
            </>
          )}
        </span>
      </div>
      <div className={owner ? 'grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4' : 'grid grid-cols-2 gap-3 sm:gap-4'}>
        {owner && <StatCard label="Revenue this month" value={money(totals.month)} icon={<Wallet />} hint={`${totals.monthCount} completed payment${totals.monthCount === 1 ? '' : 's'}`} />}
        <StatCard label="Pending" value={money(totals.sum(totals.pending))} icon={<Clock />} hint={`${totals.pending.length} not yet due`} />
        <StatCard label="Overdue" value={money(totals.sum(totals.overdue))} icon={<AlertCircle />} hint={`${totals.overdue.length} past due date`} />
        {owner && <StatCard label="Collected all time" value={money(totals.all, { compact: totals.all >= 100000 })} icon={<CheckCircle2 />} hint="Completed payments only" />}
      </div>

      {owner && (
      <Card className="mt-4">
        <CardHeader title="Monthly revenue" subtitle="Completed payments by month paid, last 12 months" />
        <div className="h-[200px] px-2 pb-4">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chart} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="#ececf0" />
              <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: '#8a8a94' }} />
              <YAxis tickLine={false} axisLine={false} width={56} tick={{ fontSize: 12, fill: '#8a8a94' }} tickFormatter={(v) => money(v, { compact: true })} />
              <Tooltip cursor={{ fill: 'rgba(255,90,31,.06)' }} contentStyle={{ borderRadius: 10, border: '1px solid #e6e6ec', fontSize: 12.5 }} formatter={(v) => [money(Number(v)), 'Revenue']} />
              <Bar dataKey="revenue" fill="#141416" activeBar={{ fill: '#FF5A1F' }} radius={[5, 5, 0, 0]} maxBarSize={34} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>
      )}

      <Card className="mt-4">
        <Tabs<Filter>
          className="px-4"
          value={filter}
          onChange={setFilter}
          tabs={[
            { value: 'all', label: 'All', count: withState.length },
            { value: 'paid', label: 'Paid', count: withState.filter((x) => x.s === 'paid').length },
            { value: 'pending', label: 'Pending', count: totals.pending.length },
            { value: 'overdue', label: 'Overdue', count: totals.overdue.length },
            ...(withState.some((x) => x.s === 'failed') || filter === 'failed' ? [{ value: 'failed' as const, label: 'Failed', count: withState.filter((x) => x.s === 'failed').length }] : []),
          ]}
        />
        <div className="flex flex-col gap-2 p-4 sm:flex-row">
          <SearchInput value={q} onChange={setQ} placeholder="Search member or reference" className="sm:max-w-xs sm:flex-1" />
          <Select value={method} onChange={(e) => setMethod(e.target.value)} className="h-9 sm:w-44" aria-label="Filter by method">
            <option value="all">All methods</option>
            {METHODS.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
            <option value="online">Online</option>
          </Select>
          <Select value={month} onChange={(e) => setMonth(e.target.value)} className="h-9 sm:w-44" aria-label="Filter by month">
            <option value="all">All months</option>
            {[...months12].reverse().map((m) => (
              <option key={m} value={m}>
                {new Date(m + '-01T00:00:00').toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
              </option>
            ))}
          </Select>
        </div>
        {rows.length === 0 ? (
          <EmptyState icon={<CreditCard />} title="No payments match" description="Try another filter, or record a new payment." className="pb-12" />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px]" data-testid="payments-table">
                <thead>
                  <tr>
                    <Th>Member</Th>
                    <Th>Plan</Th>
                    <Th className="text-right">Amount</Th>
                    <Th>Due</Th>
                    <Th>Paid on</Th>
                    <Th>Method</Th>
                    <Th>Status</Th>
                    <Th className="w-12" />
                  </tr>
                </thead>
                <tbody>
                  {rows.slice((page - 1) * PAGE, page * PAGE).map(({ p, s }) => (
                    <tr key={p.id} className="hover:bg-[#fafafb]">
                      <Td>
                        <Link to={`/app/members/${p.member_id}`} className="flex items-center gap-2.5 hover:underline">
                          <Avatar name={memberName(p.member_id)} size={28} />
                          <span className="min-w-0">
                            <span className="block truncate font-medium text-ink">{memberName(p.member_id)}</span>
                            {p.reference && <span className="block text-[11.5px] text-ink-subtle">{p.reference}</span>}
                          </span>
                        </Link>
                      </Td>
                      <Td>{data.plans.find((x) => x.id === p.plan_id)?.name ?? 'One-off'}</Td>
                      <Td className="text-right font-semibold tabular text-ink">{money(p.amount)}</Td>
                      <Td className="whitespace-nowrap">{fmtDay(p.due_date)}</Td>
                      <Td className="whitespace-nowrap">{p.paid_date ? fmtDay(p.paid_date) : '—'}</Td>
                      <Td>{methodLabel(p.method)}</Td>
                      <Td>
                        <PayBadge state={s} />
                      </Td>
                      <Td>
                        {p.method !== 'online' && (owner || p.status === 'pending') && <Dropdown
                          trigger={({ toggle }) => (
                            <Button variant="ghost" size="icon-sm" onClick={toggle} aria-label="Payment actions">
                              <MoreHorizontal className="h-4 w-4" />
                            </Button>
                          )}
                          items={[
                            ...(p.status === 'pending' ? [{ label: 'Mark as paid', icon: <CheckCircle2 />, onClick: () => setPaying(p) }] : []),
                            ...(owner ? [{
                              label: 'Delete record',
                              icon: <Trash2 />,
                              danger: true,
                              onClick: async () => {
                                if (!(await confirm({ title: 'Delete this payment record?', description: `${money(p.amount)} from ${memberName(p.member_id)}. Revenue totals will update. Membership dates are not changed.`, confirmLabel: 'Delete', tone: 'danger' }))) return;
                                try {
                                  await deletePayment(p.id);
                                  toast.success('Payment record deleted');
                                } catch (e) {
                                  toast.error((e as Error).message);
                                }
                              },
                            }] : []),
                          ]}
                        />}
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={page} pageSize={PAGE} total={rows.length} onPage={setPage} />
          </>
        )}
      </Card>
      <PaymentModal open={recordOpen} onClose={() => setRecordOpen(false)} />
      <MarkPaidModal payment={paying} onClose={() => setPaying(null)} />
    </div>
  );
}

function MarkPaidModal({ payment, onClose }: { payment: Payment | null; onClose: () => void }) {
  const { data, markPaid } = useGym();
  const toast = useToast();
  const money = useMoney();
  const [method, setMethod] = useState<PaymentInput['method']>('cash');
  const [renew, setRenew] = useState(true);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (payment) {
      setMethod(payment.method === 'online' ? 'card' : payment.method);
      setRenew(!!payment.plan_id);
    }
  }, [payment]);
  const member = data.members.find((m) => m.id === payment?.member_id);
  return (
    <Modal
      open={!!payment}
      onClose={onClose}
      size="sm"
      title="Mark payment as paid"
      description={payment ? `${money(payment.amount)} from ${member?.full_name ?? 'member'}, recorded as received today.` : undefined}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            loading={saving}
            onClick={async () => {
              if (!payment) return;
              setSaving(true);
              try {
                await markPaid(payment.id, method, renew && !!payment.plan_id);
                toast.success({ title: 'Marked as paid', description: renew && payment.plan_id ? 'Membership renewed.' : undefined });
                onClose();
              } catch (e) {
                toast.error((e as Error).message);
              } finally {
                setSaving(false);
              }
            }}
          >
            Confirm
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Payment method" htmlFor="mp-method">
          <Select id="mp-method" value={method} onChange={(e) => setMethod(e.target.value as PaymentInput['method'])}>
            {METHODS.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </Select>
        </Field>
        {payment?.plan_id && <Checkbox checked={renew} onChange={setRenew} label="Also renew the membership for one plan term" />}
      </div>
    </Modal>
  );
}
