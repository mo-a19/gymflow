import { useEffect, useState } from 'react';
import { Info } from 'lucide-react';
import { useGym, type PaymentInput } from '@/lib/store';
import { addMonthsIso, today } from '@/lib/logic';
import type { Payment } from '@/lib/types';
import { Button, Checkbox, Field, Input, Select, Textarea } from './ui/primitives';
import { Modal } from './ui/overlay';
import { useToast } from './ui/toast';
import { MemberPicker, fmtDay, useMoney } from './gym';

type ManualMethod = PaymentInput['method'];
/** Ways to pay that people at the desk can record. Online payments come from Stripe only. */
export const METHODS: { value: ManualMethod; label: string }[] = [
  { value: 'cash', label: 'Cash' },
  { value: 'card', label: 'Card (in person)' },
  { value: 'bank_transfer', label: 'Bank transfer' },
  { value: 'other', label: 'Other' },
];
export const methodLabel = (m: Payment['method']) => (m === 'online' ? 'Online' : undefined) ?? METHODS.find((x) => x.value === m)?.label ?? m;

/** Manual payment entry. Nothing is charged — this only records money collected outside the app. */
export function PaymentModal({ open, onClose, memberId, renewDefault = false }: { open: boolean; onClose: () => void; memberId?: string | null; renewDefault?: boolean }) {
  const { data, recordPayment } = useGym();
  const toast = useToast();
  const money = useMoney();
  const blank = (): PaymentInput => {
    const m = data.members.find((x) => x.id === memberId);
    const plan = data.plans.find((p) => p.id === m?.plan_id);
    return { member_id: memberId ?? '', plan_id: plan?.id ?? null, amount: plan?.price ?? 0, status: 'paid', method: 'cash', due_date: today(), paid_date: today(), reference: '', notes: '', renew: renewDefault };
  };
  const [form, setForm] = useState<PaymentInput>(blank);
  const [amountText, setAmountText] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    const b = blank();
    setForm(b);
    setAmountText(b.amount ? String(b.amount) : '');
    setErrors({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, memberId]);

  const member = data.members.find((m) => m.id === form.member_id);
  const plan = data.plans.find((p) => p.id === form.plan_id);
  const set = <K extends keyof PaymentInput>(k: K, v: PaymentInput[K]) => {
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((e) => ({ ...e, [k]: '' }));
  };
  const pickMember = (id: string) => {
    const m = data.members.find((x) => x.id === id);
    const p = data.plans.find((x) => x.id === m?.plan_id);
    setForm((f) => ({ ...f, member_id: id, plan_id: p?.id ?? f.plan_id, amount: p?.price ?? f.amount }));
    if (p) setAmountText(String(p.price));
    setErrors((e) => ({ ...e, member_id: '' }));
  };
  const pickPlan = (id: string) => {
    const p = data.plans.find((x) => x.id === id);
    setForm((f) => ({ ...f, plan_id: id || null, amount: p?.price ?? f.amount }));
    if (p) setAmountText(String(p.price));
  };

  const newExpiry = member && plan ? addMonthsIso(member.expiry_date >= today() ? member.expiry_date : today(), plan.duration_months) : null;

  const save = async () => {
    const amount = Number(amountText);
    const e: Record<string, string> = {};
    if (!form.member_id) e.member_id = 'Select a member.';
    if (!amountText.trim() || !Number.isFinite(amount) || amount <= 0) e.amount = 'Enter an amount greater than zero.';
    else if (amount > 100000) e.amount = 'Amount looks too large.';
    if (!form.due_date) e.due_date = 'Due date is required.';
    if (form.status === 'paid' && !form.paid_date) e.paid_date = 'Payment date is required.';
    if (form.status === 'paid' && form.paid_date && form.paid_date > today()) e.paid_date = 'Payment date cannot be in the future.';
    if (form.renew && form.status === 'paid' && !plan) e.plan_id = 'Choose a plan to renew the membership.';
    setErrors(e);
    if (Object.values(e).some(Boolean)) return;
    setSaving(true);
    try {
      await recordPayment({ ...form, amount, renew: form.status === 'paid' && form.renew });
      toast.success({ title: form.status === 'paid' ? 'Payment recorded' : 'Pending payment added', description: form.status === 'paid' && form.renew && newExpiry ? `Membership extended to ${fmtDay(newExpiry)}.` : undefined });
      onClose();
    } catch (err) {
      toast.error({ title: 'Could not record payment', description: (err as Error).message });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title="Record payment"
      description="Log a payment collected at the front desk or by bank transfer."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save} loading={saving}>
            {form.status === 'paid' ? 'Record payment' : 'Add pending payment'}
          </Button>
        </>
      }
    >
      <div className="mb-4 flex gap-2.5 rounded-lg border border-line bg-canvas px-3 py-2.5 text-[12.5px] text-ink-muted">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-ink-subtle" />
        <span>This only writes down money you already received. No card is charged and no money moves.</span>
      </div>
      <form
        noValidate
        className="grid gap-4 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <Field label="Member" htmlFor="p-member" required error={errors.member_id} className="sm:col-span-2">
          <MemberPicker id="p-member" value={form.member_id || null} onChange={pickMember} invalid={!!errors.member_id} />
        </Field>
        <Field label="Plan" htmlFor="p-plan" error={errors.plan_id}>
          <Select id="p-plan" value={form.plan_id ?? ''} onChange={(e) => pickPlan(e.target.value)} invalid={!!errors.plan_id}>
            <option value="">No plan (one-off)</option>
            {data.plans.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} — {money(p.price)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Amount" htmlFor="p-amount" required error={errors.amount}>
          <Input
            id="p-amount"
            inputMode="decimal"
            value={amountText}
            invalid={!!errors.amount}
            onChange={(e) => {
              setAmountText(e.target.value.replace(/[^\d.]/g, ''));
              setErrors((x) => ({ ...x, amount: '' }));
            }}
            leading={<span className="text-[13px] text-ink-subtle">{money(0).replace(/[\d.,\s]/g, '')}</span>}
            placeholder="0.00"
          />
        </Field>
        <Field label="Status" htmlFor="p-status">
          <Select
            id="p-status"
            value={form.status}
            onChange={(e) => {
              const st = e.target.value as PaymentInput['status'];
              setForm((f) => ({ ...f, status: st, paid_date: st === 'paid' ? (f.paid_date ?? today()) : null }));
            }}
          >
            <option value="paid">Paid</option>
            <option value="pending">Pending (not yet received)</option>
          </Select>
        </Field>
        <Field label="Method" htmlFor="p-method">
          <Select id="p-method" value={form.method} onChange={(e) => set('method', e.target.value as ManualMethod)}>
            {METHODS.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Due date" htmlFor="p-due" required error={errors.due_date}>
          <Input id="p-due" type="date" value={form.due_date} invalid={!!errors.due_date} onChange={(e) => set('due_date', e.target.value)} />
        </Field>
        {form.status === 'paid' ? (
          <Field label="Payment date" htmlFor="p-paid" required error={errors.paid_date}>
            <Input id="p-paid" type="date" max={today()} value={form.paid_date ?? ''} invalid={!!errors.paid_date} onChange={(e) => set('paid_date', e.target.value)} />
          </Field>
        ) : (
          <div className="hidden sm:block" />
        )}
        <Field label="Reference" htmlFor="p-ref" hint="Receipt number or transfer reference (optional)">
          <Input id="p-ref" value={form.reference} onChange={(e) => set('reference', e.target.value)} placeholder="e.g. RCPT-1042" />
        </Field>
        <Field label="Notes" htmlFor="p-notes">
          <Textarea id="p-notes" value={form.notes} onChange={(e) => set('notes', e.target.value)} className="min-h-[40px]" placeholder="Optional" />
        </Field>
        {form.status === 'paid' && (
          <div className="rounded-lg border border-line p-3 sm:col-span-2">
            <Checkbox id="p-renew" checked={form.renew} onChange={(v) => set('renew', v)} label="Renew membership with this payment" />
            {form.renew && (
              <p className="mt-1.5 pl-6 text-[12px] text-ink-muted">
                {member && plan && newExpiry ? (
                  <>
                    {member.full_name}’s membership will be extended from {fmtDay(member.expiry_date >= today() ? member.expiry_date : today())} to <b className="text-ink">{fmtDay(newExpiry)}</b> ({plan.name}).
                  </>
                ) : (
                  'Select a member and a plan to see the new expiry date.'
                )}
              </p>
            )}
          </div>
        )}
        <button type="submit" className="hidden" />
      </form>
    </Modal>
  );
}
