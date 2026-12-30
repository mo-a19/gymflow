import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronsUpDown, Search } from 'lucide-react';
import { cn, formatCurrency, isoDay } from '@/lib/utils';
import type { EffectiveStatus, Member } from '@/lib/types';
import { addMonthsIso, effectiveStatus, daysUntil, type PayState } from '@/lib/logic';
import { useGym, type MemberInput } from '@/lib/store';
import { Avatar, Badge, Button, Field, Input, Select, Textarea } from './ui/primitives';
import { Modal } from './ui/overlay';
import { useToast } from './ui/toast';

export function useMoney() {
  const { data } = useGym();
  const cur = data.settings.currency || 'USD';
  return (n: number, opts?: { compact?: boolean }) => formatCurrency(n, cur, opts);
}

const STATUS: Record<EffectiveStatus, { label: string; tone: 'success' | 'warning' | 'danger' | 'neutral' | 'dark' }> = {
  active: { label: 'Active', tone: 'success' },
  expiring: { label: 'Expiring soon', tone: 'warning' },
  expired: { label: 'Expired', tone: 'danger' },
  inactive: { label: 'Inactive', tone: 'neutral' },
  archived: { label: 'Archived', tone: 'neutral' },
};
export function StatusBadge({ status }: { status: EffectiveStatus }) {
  return (
    <Badge tone={STATUS[status].tone} dot>
      {STATUS[status].label}
    </Badge>
  );
}
export function PayBadge({ state }: { state: PayState }) {
  const map = { paid: ['Paid', 'success'], pending: ['Pending', 'warning'], overdue: ['Overdue', 'danger'], failed: ['Failed', 'danger'] } as const;
  return (
    <Badge tone={map[state][1]} dot>
      {map[state][0]}
    </Badge>
  );
}

export function ExpiryText({ m }: { m: Member }) {
  const left = daysUntil(m.expiry_date);
  const s = effectiveStatus(m);
  return (
    <span className={cn('tabular', s === 'expired' && 'text-danger-ink', s === 'expiring' && 'text-warning-ink')}>
      {fmtDay(m.expiry_date)}
      <span className="ml-1 text-[11.5px] text-ink-subtle">
        {left < 0 ? `(${-left}d ago)` : left === 0 ? '(today)' : `(${left}d left)`}
      </span>
    </span>
  );
}

export function PageLoader() {
  return (
    <div className="space-y-4">
      <div className="skeleton h-8 w-56 rounded-lg" />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="skeleton h-[110px] rounded-xl" />
        ))}
      </div>
      <div className="skeleton h-72 rounded-xl" />
    </div>
  );
}

/** Searchable member combobox. */
export function MemberPicker({
  value,
  onChange,
  filter,
  placeholder = 'Search for a member…',
  invalid,
  id,
}: {
  value: string | null;
  onChange: (id: string) => void;
  filter?: (m: Member) => boolean;
  placeholder?: string;
  invalid?: boolean;
  id?: string;
}) {
  const { data } = useGym();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const selected = data.members.find((m) => m.id === value);
  const list = useMemo(
    () =>
      data.members
        .filter((m) => m.status !== 'archived' && (!filter || filter(m)))
        .filter((m) => !q.trim() || m.full_name.toLowerCase().includes(q.toLowerCase()) || m.email.includes(q.toLowerCase()) || m.phone.replace(/\s/g, '').includes(q.replace(/\s/g, '')))
        .sort((a, b) => a.full_name.localeCompare(b.full_name))
        .slice(0, 50),
    [data.members, q, filter],
  );
  useEffect(() => {
    const h = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);
  useEffect(() => {
    setActive(0);
  }, [q]);
  const pick = (m: Member) => {
    onChange(m.id);
    setOpen(false);
    setQ('');
  };
  return (
    <div ref={ref} className="relative">
      <button
        id={id}
        type="button"
        onClick={() => {
          setOpen((o) => !o);
          setTimeout(() => inputRef.current?.focus(), 10);
        }}
        className={cn(
          'flex h-10 w-full items-center gap-2.5 rounded-lg border bg-white px-3 text-left text-[13.5px] outline-none transition focus:border-accent focus:shadow-ring',
          invalid ? 'border-danger' : 'border-line-strong',
        )}
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        {selected ? (
          <>
            <Avatar name={selected.full_name} size={24} />
            <span className="flex-1 truncate">{selected.full_name}</span>
            <StatusBadge status={effectiveStatus(selected)} />
          </>
        ) : (
          <span className="flex-1 text-ink-subtle">{placeholder}</span>
        )}
        <ChevronsUpDown className="h-4 w-4 shrink-0 text-ink-subtle" />
      </button>
      {open && (
        <div className="absolute left-0 right-0 top-full z-[90] mt-1.5 animate-scale-in overflow-hidden rounded-xl border border-line bg-white shadow-pop">
          <div className="relative border-b border-line">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle" />
            <input
              ref={inputRef}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setActive((a) => Math.min(a + 1, list.length - 1));
                }
                if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setActive((a) => Math.max(a - 1, 0));
                }
                if (e.key === 'Enter') {
                  e.preventDefault();
                  if (list[active]) pick(list[active]!);
                }
                if (e.key === 'Escape') setOpen(false);
              }}
              placeholder="Name, email or phone"
              aria-label="Filter members"
              className="h-10 w-full pl-9 pr-3 text-[13px] outline-none"
            />
          </div>
          <ul role="listbox" className="max-h-64 overflow-y-auto p-1">
            {list.length === 0 && <li className="px-3 py-5 text-center text-[13px] text-ink-muted">No members found</li>}
            {list.map((m, i) => (
              <li key={m.id} role="option" aria-selected={m.id === value}>
                <button type="button" onMouseEnter={() => setActive(i)} onClick={() => pick(m)} className={cn('flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left', i === active && 'bg-[#f4f4f7]')}>
                  <Avatar name={m.full_name} size={26} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-medium">{m.full_name}</span>
                    <span className="block truncate text-[11.5px] text-ink-muted">{m.email}</span>
                  </span>
                  <StatusBadge status={effectiveStatus(m)} />
                  {m.id === value && <Check className="h-4 w-4 text-accent" />}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- member form */
export function MemberFormModal({ open, onClose, member, onSaved }: { open: boolean; onClose: () => void; member?: Member | null; onSaved?: (m: Member) => void }) {
  const { data, addMember, updateMember } = useGym();
  const toast = useToast();
  const activePlans = data.plans.filter((p) => p.active || p.id === member?.plan_id);
  const blank = (): MemberInput => {
    const plan = activePlans[0];
    const join = isoDay();
    return { full_name: '', email: '', phone: '', plan_id: plan?.id ?? null, join_date: join, expiry_date: plan ? addMonthsIso(join, plan.duration_months) : join, status: 'active', notes: '' };
  };
  const [form, setForm] = useState<MemberInput>(blank);
  const [errors, setErrors] = useState<Partial<Record<keyof MemberInput, string>>>({});
  const [saving, setSaving] = useState(false);
  const [autoExpiry, setAutoExpiry] = useState(true);

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setAutoExpiry(!member);
    setForm(member ? { full_name: member.full_name, email: member.email, phone: member.phone, plan_id: member.plan_id, join_date: member.join_date, expiry_date: member.expiry_date, status: member.status, notes: member.notes } : blank());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, member?.id]);

  const set = <K extends keyof MemberInput>(k: K, v: MemberInput[K]) => {
    setForm((f) => {
      const next = { ...f, [k]: v };
      // keep expiry in sync with plan duration until the admin edits it manually
      if (autoExpiry && (k === 'plan_id' || k === 'join_date')) {
        const plan = data.plans.find((p) => p.id === next.plan_id);
        if (plan && next.join_date) next.expiry_date = addMonthsIso(next.join_date, plan.duration_months);
      }
      return next;
    });
    setErrors((e) => ({ ...e, [k]: undefined }));
  };

  const validate = () => {
    const e: typeof errors = {};
    if (form.full_name.trim().length < 2) e.full_name = 'Enter the member’s full name.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email.trim())) e.email = 'Enter a valid email address.';
    else if (data.members.some((m) => m.id !== member?.id && m.email.toLowerCase() === form.email.trim().toLowerCase())) e.email = 'A member with this email already exists.';
    if (!form.phone.trim()) e.phone = 'Phone number is required.';
    else if (!/^[+\d][\d\s()-]{6,}$/.test(form.phone.trim())) e.phone = 'Enter a valid phone number.';
    if (!form.plan_id) e.plan_id = 'Choose a membership plan.';
    if (!form.join_date) e.join_date = 'Joining date is required.';
    if (!form.expiry_date) e.expiry_date = 'Expiration date is required.';
    else if (form.expiry_date < form.join_date) e.expiry_date = 'Must be on or after the joining date.';
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const save = async () => {
    if (!validate()) return;
    setSaving(true);
    try {
      const saved = member ? await updateMember(member.id, form) : await addMember(form);
      toast.success(member ? 'Member updated' : `${saved.full_name} added`);
      onSaved?.(saved);
      onClose();
    } catch (e) {
      toast.error({ title: 'Could not save member', description: (e as Error).message });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={member ? 'Edit member' : 'Add member'}
      description={member ? 'Update profile and membership details.' : 'Create a member profile and assign a membership plan.'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={save} loading={saving}>{member ? 'Save changes' : 'Add member'}</Button>
        </>
      }
    >
      <form
        className="grid gap-4 sm:grid-cols-2"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <Field label="Full name" htmlFor="m-name" required error={errors.full_name} className="sm:col-span-2">
          <Input id="m-name" value={form.full_name} invalid={!!errors.full_name} onChange={(e) => set('full_name', e.target.value)} placeholder="e.g. Ava Thompson" />
        </Field>
        <Field label="Email" htmlFor="m-email" required error={errors.email}>
          <Input id="m-email" type="email" value={form.email} invalid={!!errors.email} onChange={(e) => set('email', e.target.value)} placeholder="ava@example.com" />
        </Field>
        <Field label="Phone number" htmlFor="m-phone" required error={errors.phone}>
          <Input id="m-phone" type="tel" value={form.phone} invalid={!!errors.phone} onChange={(e) => set('phone', e.target.value)} placeholder="+1 555 123 4567" />
        </Field>
        <Field label="Membership plan" htmlFor="m-plan" required error={errors.plan_id}>
          <Select id="m-plan" value={form.plan_id ?? ''} invalid={!!errors.plan_id} onChange={(e) => set('plan_id', e.target.value || null)}>
            <option value="">Select a plan…</option>
            {activePlans.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} — {formatCurrency(p.price, data.settings.currency)} / {p.duration_months === 1 ? 'month' : `${p.duration_months} months`}
                {!p.active ? ' (inactive)' : ''}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Status" htmlFor="m-status">
          <Select id="m-status" value={form.status} onChange={(e) => set('status', e.target.value as MemberInput['status'])}>
            <option value="active">Active</option>
            <option value="inactive">Inactive (paused)</option>
            {member?.status === 'archived' && <option value="archived">Archived</option>}
          </Select>
        </Field>
        <Field label="Joining date" htmlFor="m-join" required error={errors.join_date}>
          <Input id="m-join" type="date" value={form.join_date} invalid={!!errors.join_date} onChange={(e) => set('join_date', e.target.value)} />
        </Field>
        <Field label="Expiration date" htmlFor="m-exp" required error={errors.expiry_date} hint={autoExpiry ? 'Calculated from the plan duration. You can change it.' : undefined}>
          <Input
            id="m-exp"
            type="date"
            value={form.expiry_date}
            invalid={!!errors.expiry_date}
            onChange={(e) => {
              setAutoExpiry(false);
              set('expiry_date', e.target.value);
            }}
          />
        </Field>
        <Field label="Notes" htmlFor="m-notes" className="sm:col-span-2">
          <Textarea id="m-notes" value={form.notes ?? ''} onChange={(e) => set('notes', e.target.value)} placeholder="Goals, injuries, preferences… (optional)" className="min-h-[64px]" />
        </Field>
        <button type="submit" className="hidden" />
      </form>
    </Modal>
  );
}

/** Format a yyyy-mm-dd date in local time (avoids the UTC off-by-one of `new Date('yyyy-mm-dd')`). */
export function fmtDay(iso: string | null | undefined, style: 'short' | 'medium' = 'medium') {
  if (!iso) return '—';
  const d = new Date(iso.length === 10 ? iso + 'T00:00:00' : iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-US', style === 'short' ? { month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' });
}
export function fmtTime(hhmm: string) {
  const [h, m] = hhmm.split(':').map(Number);
  const d = new Date(2000, 0, 1, h, m);
  return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}
export function fmtClock(iso: string) {
  return new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}
export function duration(fromIso: string, toIso: string | null) {
  const mins = Math.max(0, Math.round(((toIso ? new Date(toIso) : new Date()).getTime() - new Date(fromIso).getTime()) / 60000));
  return mins < 60 ? `${mins}m` : `${Math.floor(mins / 60)}h ${String(mins % 60).padStart(2, '0')}m`;
}
