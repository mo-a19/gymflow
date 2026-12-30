import { useEffect, useRef, useState } from 'react';
import { Building2, Clock, ImagePlus, Pencil, Plus, Save, Trash2, User, Users, Dumbbell } from 'lucide-react';
import { useGym, useSession, type TrainerInput } from '@/lib/store';
import { WEEKDAYS, type GymSettings, type Trainer } from '@/lib/types';
import { isEmail } from '@/lib/utils';
import { PageHeader, Tabs } from '@/components/ui/data';
import { Avatar, Badge, Button, Card, Field, Input, Select, Switch } from '@/components/ui/primitives';
import { Modal, useConfirm } from '@/components/ui/overlay';
import { useToast } from '@/components/ui/toast';
import { GymLogo } from '@/components/Shell';
import { Team } from '@/components/Team';

type Tab = 'general' | 'hours' | 'profile' | 'trainers' | 'team';
const DAY_LABEL: Record<(typeof WEEKDAYS)[number], string> = { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' };

export default function SettingsPage() {
  const { data, saveSettings, mode } = useGym();
  const { email } = useSession();
  const toast = useToast();
  const [tab, setTab] = useState<Tab>('general');
  const [form, setForm] = useState<GymSettings>(data.settings);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setForm(data.settings);
  }, [data.settings]);
  const dirty = JSON.stringify(form) !== JSON.stringify(data.settings);
  const set = <K extends keyof GymSettings>(k: K, v: GymSettings[K]) => {
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((e) => ({ ...e, [k]: '' }));
  };

  const onLogo = (file: File | undefined) => {
    if (!file) return;
    if (!/^image\/(png|jpe?g|svg\+xml|webp)$/.test(file.type)) return toast.error('Logo must be a PNG, JPG, SVG or WebP image.');
    if (file.size > 300 * 1024) return toast.error('Logo must be smaller than 300 KB.');
    const reader = new FileReader();
    reader.onload = () => set('logo_url', String(reader.result));
    reader.readAsDataURL(file);
  };

  const save = async () => {
    const e: Record<string, string> = {};
    if (!form.gym_name.trim()) e.gym_name = 'Gym name is required.';
    if (form.business_email && !isEmail(form.business_email)) e.business_email = 'Enter a valid email.';
    if (!form.admin_name.trim()) e.admin_name = 'Your name is required.';
    for (const d of WEEKDAYS) {
      const h = form.hours[d];
      if (!h.closed && h.close <= h.open) e[`hours_${d}`] = 'Closing time must be after opening time.';
    }
    setErrors(e);
    if (Object.values(e).some(Boolean)) {
      if (e.gym_name || e.business_email) setTab('general');
      else if (e.admin_name) setTab('profile');
      else setTab('hours');
      toast.error('Please fix the highlighted fields.');
      return;
    }
    setSaving(true);
    try {
      await saveSettings({ ...form, gym_name: form.gym_name.trim(), admin_name: form.admin_name.trim(), business_email: form.business_email.trim() });
      toast.success('Settings saved');
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const saveBar = tab !== 'trainers' && tab !== 'team' && (
    <div className="flex items-center justify-end gap-2 border-t border-line px-5 py-4">
      {dirty && <span className="mr-auto text-[12.5px] text-ink-muted">You have unsaved changes</span>}
      <Button variant="secondary" disabled={!dirty} onClick={() => setForm(data.settings)}>
        Discard
      </Button>
      <Button onClick={save} loading={saving} disabled={!dirty}>
        <Save className="h-4 w-4" /> Save changes
      </Button>
    </div>
  );

  return (
    <div className="max-w-4xl">
      <PageHeader title="Settings" description="Your gym, opening hours, trainers and who can log in." />
      <Card>
        <Tabs<Tab>
          className="px-4"
          value={tab}
          onChange={setTab}
          tabs={[
            { value: 'general', label: <span className="inline-flex items-center gap-1.5"><Building2 className="h-3.5 w-3.5" /> Gym</span> },
            { value: 'hours', label: <span className="inline-flex items-center gap-1.5"><Clock className="h-3.5 w-3.5" /> Hours</span> },
            { value: 'profile', label: <span className="inline-flex items-center gap-1.5"><User className="h-3.5 w-3.5" /> Your profile</span> },
            { value: 'trainers', label: <span className="inline-flex items-center gap-1.5"><Dumbbell className="h-3.5 w-3.5" /> Trainers</span>, count: data.trainers.length },
            { value: 'team', label: <span className="inline-flex items-center gap-1.5"><Users className="h-3.5 w-3.5" /> Team</span>, count: data.staff.length },
          ]}
        />

        {tab === 'general' && (
          <div className="grid gap-5 p-5 sm:grid-cols-2">
            <div className="flex items-center gap-4 sm:col-span-2">
              <GymLogo size={64} src={form.logo_url} />
              <div>
                <div className="text-[13.5px] font-medium">Gym logo</div>
                <p className="text-[12px] text-ink-muted">PNG, JPG, SVG or WebP, up to 300 KB. Shown in the sidebar.</p>
                <div className="mt-2 flex gap-2">
                  <Button size="sm" variant="secondary" onClick={() => fileRef.current?.click()}>
                    <ImagePlus className="h-3.5 w-3.5" /> Upload logo
                  </Button>
                  {form.logo_url && (
                    <Button size="sm" variant="ghost" onClick={() => set('logo_url', null)}>
                      Remove
                    </Button>
                  )}
                </div>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/png,image/jpeg,image/svg+xml,image/webp"
                  className="hidden"
                  data-testid="logo-input"
                  onChange={(e) => {
                    onLogo(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
              </div>
            </div>
            <Field label="Gym name" htmlFor="s-name" required error={errors.gym_name}>
              <Input id="s-name" value={form.gym_name} invalid={!!errors.gym_name} onChange={(e) => set('gym_name', e.target.value)} />
            </Field>
            <Field label="Business email" htmlFor="s-email" error={errors.business_email}>
              <Input id="s-email" type="email" value={form.business_email} invalid={!!errors.business_email} onChange={(e) => set('business_email', e.target.value)} placeholder="hello@yourgym.com" />
            </Field>
            <Field label="Phone" htmlFor="s-phone">
              <Input id="s-phone" value={form.phone} onChange={(e) => set('phone', e.target.value)} />
            </Field>
            <Field label="Currency" htmlFor="s-cur">
              <Select id="s-cur" value={form.currency} onChange={(e) => set('currency', e.target.value)}>
                {['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'PKR', 'INR', 'AED'].map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </Select>
            </Field>
            <Field label="Time zone" htmlFor="s-tz" className="sm:col-span-2" hint="Decides when a day starts and ends for memberships, classes and check-ins.">
              <Select id="s-tz" value={form.timezone} onChange={(e) => set('timezone', e.target.value)}>
                {[...new Set([form.timezone, 'UTC', ...Intl.supportedValuesOf('timeZone')])].map((z) => (
                  <option key={z}>{z}</option>
                ))}
              </Select>
            </Field>
            <Field label="Address" htmlFor="s-addr" className="sm:col-span-2">
              <Input id="s-addr" value={form.address} onChange={(e) => set('address', e.target.value)} />
            </Field>
          </div>
        )}

        {tab === 'hours' && (
          <div className="divide-y divide-line px-5">
            {WEEKDAYS.map((d) => {
              const h = form.hours[d];
              const setH = (patch: Partial<typeof h>) => {
                setForm((f) => ({ ...f, hours: { ...f.hours, [d]: { ...f.hours[d], ...patch } } }));
                setErrors((e) => ({ ...e, [`hours_${d}`]: '' }));
              };
              return (
                <div key={d} className="flex flex-wrap items-center gap-3 py-3">
                  <span className="w-28 text-[13.5px] font-medium">{DAY_LABEL[d]}</span>
                  <Switch checked={!h.closed} onChange={(v) => setH({ closed: !v })} label={h.closed ? 'Closed' : 'Open'} />
                  {!h.closed && (
                    <div className="flex items-center gap-2">
                      <Input type="time" value={h.open} onChange={(e) => setH({ open: e.target.value })} className="h-8 w-[120px]" aria-label={`${DAY_LABEL[d]} opening time`} />
                      <span className="text-ink-subtle">–</span>
                      <Input type="time" value={h.close} invalid={!!errors[`hours_${d}`]} onChange={(e) => setH({ close: e.target.value })} className="h-8 w-[120px]" aria-label={`${DAY_LABEL[d]} closing time`} />
                    </div>
                  )}
                  {errors[`hours_${d}`] && <span className="text-[12px] text-danger">{errors[`hours_${d}`]}</span>}
                </div>
              );
            })}
          </div>
        )}

        {tab === 'profile' && (
          <div className="grid gap-5 p-5 sm:grid-cols-2">
            <div className="flex items-center gap-4 sm:col-span-2">
              <Avatar name={form.admin_name || 'Admin'} size={56} />
              <div>
                <div className="font-semibold">{form.admin_name || 'Admin'}</div>
                <div className="text-[12.5px] text-ink-muted">Gym owner · {mode === 'demo' ? 'Demo account' : 'Supabase account'}</div>
              </div>
            </div>
            <Field label="Your name" htmlFor="s-admin" required error={errors.admin_name}>
              <Input id="s-admin" value={form.admin_name} invalid={!!errors.admin_name} onChange={(e) => set('admin_name', e.target.value)} />
            </Field>
            <Field label="Login email" htmlFor="s-login" hint={mode === 'demo' ? 'Demo mode has no real login.' : 'Managed by Supabase Auth.'}>
              <Input id="s-login" value={email ?? ''} disabled readOnly />
            </Field>
          </div>
        )}

        {tab === 'trainers' && <Trainers />}
        {tab === 'team' && <Team />}
        {saveBar}
      </Card>
    </div>
  );
}

function Trainers() {
  const { data, updateTrainer, deleteTrainer } = useGym();
  const toast = useToast();
  const confirm = useConfirm();
  const [editing, setEditing] = useState<Trainer | null>(null);
  const [open, setOpen] = useState(false);
  const classCount = (id: string) => data.classes.filter((c) => c.trainer_id === id && c.status === 'scheduled').length;
  return (
    <div className="p-5">
      <div className="mb-3 flex items-center justify-between">
        <p className="text-[13px] text-ink-muted">Trainers can be assigned to classes.</p>
        <Button
          size="sm"
          onClick={() => {
            setEditing(null);
            setOpen(true);
          }}
        >
          <Plus className="h-3.5 w-3.5" /> Add trainer
        </Button>
      </div>
      <ul className="divide-y divide-line rounded-xl border border-line">
        {data.trainers.length === 0 && <li className="px-4 py-8 text-center text-[13px] text-ink-muted">No trainers yet.</li>}
        {data.trainers.map((t) => (
          <li key={t.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
            <Avatar name={t.name} size={36} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 text-[13.5px] font-medium">
                {t.name} {!t.active && <Badge>Inactive</Badge>}
              </div>
              <div className="truncate text-[12px] text-ink-muted">
                {t.specialty || 'No specialty'} · {t.email || 'no email'} · {classCount(t.id)} classes
              </div>
            </div>
            <Switch
              checked={t.active}
              onChange={async (v) => {
                try {
                  await updateTrainer(t.id, { active: v });
                } catch (e) {
                  toast.error((e as Error).message);
                }
              }}
              label={t.active ? 'Active' : 'Inactive'}
            />
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Edit ${t.name}`}
              onClick={() => {
                setEditing(t);
                setOpen(true);
              }}
            >
              <Pencil className="h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Delete ${t.name}`}
              className="hover:bg-danger-soft hover:text-danger"
              onClick={async () => {
                if (!(await confirm({ title: `Remove ${t.name}?`, description: 'Past classes keep their records but will show “No trainer”.', confirmLabel: 'Remove', tone: 'danger' }))) return;
                try {
                  await deleteTrainer(t.id);
                  toast.success(`${t.name} removed`);
                } catch (e) {
                  toast.error({ title: 'Cannot remove trainer', description: (e as Error).message });
                }
              }}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </li>
        ))}
      </ul>
      <TrainerModal open={open} trainer={editing} onClose={() => setOpen(false)} />
    </div>
  );
}

function TrainerModal({ open, trainer, onClose }: { open: boolean; trainer: Trainer | null; onClose: () => void }) {
  const { addTrainer, updateTrainer } = useGym();
  const toast = useToast();
  const [form, setForm] = useState<TrainerInput>({ name: '', specialty: '', email: '', active: true });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!open) return;
    setErrors({});
    setForm(trainer ? { name: trainer.name, specialty: trainer.specialty, email: trainer.email, active: trainer.active } : { name: '', specialty: '', email: '', active: true });
  }, [open, trainer]);
  const save = async () => {
    const e: Record<string, string> = {};
    if (form.name.trim().length < 2) e.name = 'Enter the trainer’s name.';
    if (form.email && !isEmail(form.email)) e.email = 'Enter a valid email.';
    setErrors(e);
    if (Object.keys(e).length) return;
    setSaving(true);
    try {
      const body = { ...form, name: form.name.trim(), email: form.email.trim() };
      if (trainer) await updateTrainer(trainer.id, body);
      else await addTrainer(body);
      toast.success(trainer ? 'Trainer updated' : `${body.name} added`);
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
      title={trainer ? 'Edit trainer' : 'Add trainer'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save} loading={saving}>
            Save
          </Button>
        </>
      }
    >
      <form
        noValidate
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <Field label="Name" htmlFor="t-name" required error={errors.name}>
          <Input id="t-name" value={form.name} invalid={!!errors.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </Field>
        <Field label="Specialty" htmlFor="t-spec">
          <Input id="t-spec" value={form.specialty} onChange={(e) => setForm({ ...form, specialty: e.target.value })} placeholder="e.g. Strength & conditioning" />
        </Field>
        <Field label="Email" htmlFor="t-email" error={errors.email}>
          <Input id="t-email" type="email" value={form.email} invalid={!!errors.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        </Field>
        <Switch checked={form.active} onChange={(v) => setForm({ ...form, active: v })} label="Active" />
        <button type="submit" className="hidden" />
      </form>
    </Modal>
  );
}
