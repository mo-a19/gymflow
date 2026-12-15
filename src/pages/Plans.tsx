import { useEffect, useState } from 'react';
import { Check, Pencil, Plus, Tags, Trash2, Users } from 'lucide-react';
import { useGym, type PlanInput } from '@/lib/store';
import { effectiveStatus } from '@/lib/logic';
import type { Plan } from '@/lib/types';
import { EmptyState, PageHeader } from '@/components/ui/data';
import { Badge, Button, Card, Field, Input, Select, Switch, Textarea } from '@/components/ui/primitives';
import { Modal, useConfirm } from '@/components/ui/overlay';
import { useToast } from '@/components/ui/toast';
import { useMoney } from '@/components/gym';

const DURATIONS = [1, 3, 6, 12];

export default function Plans() {
  const { data, updatePlan, deletePlan } = useGym();
  const money = useMoney();
  const toast = useToast();
  const confirm = useConfirm();
  const [editing, setEditing] = useState<Plan | null>(null);
  const [open, setOpen] = useState(false);

  const stats = (p: Plan) => {
    const ms = data.members.filter((m) => m.plan_id === p.id && m.status !== 'archived');
    return { total: ms.length, active: ms.filter((m) => ['active', 'expiring'].includes(effectiveStatus(m))).length };
  };
  const sorted = [...data.plans].sort((a, b) => Number(b.active) - Number(a.active) || a.price - b.price);

  return (
    <div>
      <PageHeader
        title="Membership plans"
        description="Pricing and duration used when adding members and recording renewals."
        actions={
          <Button
            onClick={() => {
              setEditing(null);
              setOpen(true);
            }}
          >
            <Plus className="h-4 w-4" /> New plan
          </Button>
        }
      />
      {sorted.length === 0 ? (
        <Card>
          <EmptyState icon={<Tags />} title="No plans yet" description="Create your first membership plan." className="py-16" />
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {sorted.map((p) => {
            const s = stats(p);
            return (
              <Card key={p.id} className={`flex flex-col p-5 transition hover:-translate-y-0.5 hover:shadow-pop ${p.active ? '' : 'opacity-70'}`} data-testid="plan-card">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="font-display text-lg font-bold">{p.name}</h2>
                    <div className="mt-1 text-[12.5px] text-ink-muted">{p.duration_months === 1 ? 'Billed monthly' : `${p.duration_months}-month term`}</div>
                  </div>
                  <Badge tone={p.active ? 'success' : 'neutral'} dot>
                    {p.active ? 'Active' : 'Inactive'}
                  </Badge>
                </div>
                <div className="mt-4 flex items-baseline gap-1">
                  <span className="font-display text-[32px] font-extrabold tracking-tight tabular">{money(p.price)}</span>
                  <span className="text-[13px] text-ink-muted">/ {p.duration_months === 1 ? 'month' : `${p.duration_months} months`}</span>
                </div>
                {p.duration_months > 1 && <div className="text-[12px] text-ink-subtle">≈ {money(p.price / p.duration_months)} per month</div>}
                <p className="mt-3 flex-1 text-[13px] leading-relaxed text-ink-2">{p.description || <span className="text-ink-subtle">No description</span>}</p>
                <div className="mt-4 flex items-center gap-2 rounded-lg bg-canvas px-3 py-2 text-[12.5px] text-ink-muted">
                  <Users className="h-3.5 w-3.5" /> {s.total} member{s.total === 1 ? '' : 's'} · {s.active} active
                </div>
                <div className="mt-4 flex items-center justify-between border-t border-line pt-4">
                  <Switch
                    checked={p.active}
                    label={p.active ? 'Available' : 'Hidden'}
                    onChange={async (v) => {
                      try {
                        await updatePlan(p.id, { active: v });
                        toast.success(`${p.name} ${v ? 'activated' : 'deactivated'}`);
                      } catch (e) {
                        toast.error((e as Error).message);
                      }
                    }}
                  />
                  <div className="flex gap-1">
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Edit ${p.name}`}
                      onClick={() => {
                        setEditing(p);
                        setOpen(true);
                      }}
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Delete ${p.name}`}
                      className="hover:bg-danger-soft hover:text-danger"
                      onClick={async () => {
                        if (s.total > 0 || data.members.some((m) => m.plan_id === p.id)) {
                          toast.warning({ title: 'Plan is in use', description: 'Members are assigned to this plan. Deactivate it instead, or move those members to another plan first.' });
                          return;
                        }
                        if (!(await confirm({ title: `Delete ${p.name}?`, description: 'This plan will be removed permanently. Past payments keep their amounts.', confirmLabel: 'Delete', tone: 'danger' }))) return;
                        try {
                          await deletePlan(p.id);
                          toast.success('Plan deleted');
                        } catch (e) {
                          toast.error((e as Error).message);
                        }
                      }}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
      <PlanModal open={open} plan={editing} onClose={() => setOpen(false)} />
    </div>
  );
}

function PlanModal({ open, plan, onClose }: { open: boolean; plan: Plan | null; onClose: () => void }) {
  const { addPlan, updatePlan, data } = useGym();
  const toast = useToast();
  const [form, setForm] = useState<PlanInput>({ name: '', price: 0, duration_months: 1, description: '', active: true });
  const [price, setPrice] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!open) return;
    setErrors({});
    const f = plan ? { name: plan.name, price: plan.price, duration_months: plan.duration_months, description: plan.description, active: plan.active } : { name: '', price: 0, duration_months: 1, description: '', active: true };
    setForm(f);
    setPrice(plan ? String(plan.price) : '');
  }, [open, plan]);

  const save = async () => {
    const e: Record<string, string> = {};
    const n = Number(price);
    if (form.name.trim().length < 2) e.name = 'Plan name must be at least 2 characters.';
    else if (data.plans.some((p) => p.id !== plan?.id && p.name.trim().toLowerCase() === form.name.trim().toLowerCase())) e.name = 'A plan with this name already exists.';
    if (!price.trim() || !Number.isFinite(n) || n <= 0) e.price = 'Enter a price greater than zero.';
    if (!(form.duration_months >= 1 && form.duration_months <= 36)) e.duration = 'Duration must be 1–36 months.';
    setErrors(e);
    if (Object.keys(e).length) return;
    setSaving(true);
    try {
      const body = { ...form, name: form.name.trim(), price: n };
      if (plan) await updatePlan(plan.id, body);
      else await addPlan(body);
      toast.success(plan ? 'Plan updated' : `${body.name} plan created`);
      onClose();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={plan ? 'Edit plan' : 'New plan'}
      description="Changes apply to new sign-ups and renewals. Existing expiry dates are not changed."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save} loading={saving}>
            <Check className="h-4 w-4" /> {plan ? 'Save plan' : 'Create plan'}
          </Button>
        </>
      }
    >
      <form
        noValidate
        className="grid gap-4 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <Field label="Plan name" htmlFor="pl-name" required error={errors.name} className="sm:col-span-2">
          <Input id="pl-name" value={form.name} invalid={!!errors.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Student" />
        </Field>
        <Field label="Price" htmlFor="pl-price" required error={errors.price}>
          <Input id="pl-price" inputMode="decimal" value={price} invalid={!!errors.price} onChange={(e) => setPrice(e.target.value.replace(/[^\d.]/g, ''))} placeholder="0.00" />
        </Field>
        <Field label="Duration" htmlFor="pl-dur" required error={errors.duration}>
          <Select id="pl-dur" value={form.duration_months} onChange={(e) => setForm({ ...form, duration_months: Number(e.target.value) })}>
            {[...new Set([...DURATIONS, form.duration_months])]
              .sort((a, b) => a - b)
              .map((d) => (
                <option key={d} value={d}>
                  {d === 1 ? '1 month' : `${d} months`}
                </option>
              ))}
          </Select>
        </Field>
        <Field label="Description" htmlFor="pl-desc" className="sm:col-span-2">
          <Textarea id="pl-desc" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="What’s included?" />
        </Field>
        <div className="sm:col-span-2">
          <Switch checked={form.active} onChange={(v) => setForm({ ...form, active: v })} label="Active — available for new members" />
        </div>
        <button type="submit" className="hidden" />
      </form>
    </Modal>
  );
}
