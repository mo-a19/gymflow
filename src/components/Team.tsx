import { useState } from 'react';
import { Link2, UserPlus } from 'lucide-react';
import { useGym } from '@/lib/store';
import { isEmail } from '@/lib/utils';
import { InviteLinkModal } from './InviteLink';
import { fmtDay } from './gym';
import { Modal } from './ui/overlay';
import { Avatar, Badge, Button, Field, Input, Select, Switch } from './ui/primitives';
import { useToast } from './ui/toast';

const ROLE = { front_desk: 'Front desk', trainer: 'Trainer', member: 'Member' };

/** Owner only: who works here and can log in. */
export function Team() {
  const { data, setStaffActive, cancelInvite } = useGym();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [made, setMade] = useState<{ link: string; name: string } | null>(null);
  const waiting = data.invites.filter((i) => i.kind !== 'member' && !i.accepted_at && i.expires_at > new Date().toISOString());
  const safe = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn();
      toast.success(ok);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  return (
    <div className="p-5">
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <p className="flex-1 text-[13px] leading-relaxed text-ink-muted">
          <b className="text-ink">Front desk</b> can check people in, manage members and record payments. <b className="text-ink">Trainers</b> only see their own classes and who booked them.
        </p>
        <Button size="sm" onClick={() => setOpen(true)}>
          <UserPlus className="h-3.5 w-3.5" /> Invite staff
        </Button>
      </div>
      <ul className="divide-y divide-line rounded-xl border border-line" data-testid="team-list">
        {data.staff.length + waiting.length === 0 && <li className="px-4 py-8 text-center text-[13px] text-ink-muted">Only you can log in right now.</li>}
        {data.staff.map((s) => (
          <li key={s.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
            <Avatar name={s.full_name || s.email} size={36} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 text-[13.5px] font-medium">
                <span className="truncate">{s.full_name || s.email}</span> <Badge tone={s.role === 'front_desk' ? 'info' : 'neutral'}>{ROLE[s.role]}</Badge>
              </div>
              <div className="truncate text-[12px] text-ink-muted">{s.active ? s.email : 'Login is switched off'}</div>
            </div>
            <Switch checked={s.active} label={`Login of ${s.full_name || s.email}`} onChange={(v) => safe(() => setStaffActive(s, v), v ? 'Login switched on' : 'Login switched off')} />
          </li>
        ))}
        {waiting.map((i) => (
          <li key={i.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-canvas text-ink-subtle">
              <Link2 className="h-4 w-4" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 text-[13.5px] font-medium">
                <span className="truncate">{i.full_name}</span> <Badge tone="warning">Invited · {ROLE[i.kind]}</Badge>
              </div>
              <div className="truncate text-[12px] text-ink-muted">
                {i.email} · link works until {fmtDay(i.expires_at)}
              </div>
            </div>
            <Button size="sm" variant="ghost" onClick={() => safe(() => cancelInvite(i.id), 'Invite cancelled')}>
              Cancel invite
            </Button>
          </li>
        ))}
      </ul>
      <InviteStaff open={open} onClose={() => setOpen(false)} onMade={setMade} />
      <InviteLinkModal link={made?.link ?? null} name={made?.name ?? ''} onClose={() => setMade(null)} />
    </div>
  );
}

function InviteStaff({ open, onClose, onMade }: { open: boolean; onClose: () => void; onMade: (m: { link: string; name: string }) => void }) {
  const { data, invite } = useGym();
  const [kind, setKind] = useState<'front_desk' | 'trainer'>('front_desk');
  const [trainerId, setTrainerId] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const free = data.trainers.filter((t) => t.active && !data.staff.some((s) => s.trainer_id === t.id && s.active));
  const close = () => {
    setName('');
    setEmail('');
    setTrainerId('');
    setError('');
    onClose();
  };
  const save = async () => {
    const who = kind === 'trainer' ? data.trainers.find((t) => t.id === trainerId)?.name : name.trim();
    if (!who) return setError(kind === 'trainer' ? 'Pick a trainer.' : 'Enter a name.');
    if (!isEmail(email)) return setError('Enter a valid email address.');
    setBusy(true);
    setError('');
    try {
      const link = await invite({ kind, email: email.trim(), full_name: who, trainer_id: kind === 'trainer' ? trainerId : undefined });
      close();
      onMade({ link, name: who });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open={open}
      onClose={close}
      title="Invite staff"
      footer={
        <>
          <Button variant="secondary" onClick={close}>Cancel</Button>
          <Button onClick={save} loading={busy}>Create invite link</Button>
        </>
      }
    >
      <form noValidate className="space-y-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <Field label="Job" htmlFor="i-kind">
          <Select id="i-kind" value={kind} onChange={(e) => { setKind(e.target.value as typeof kind); setError(''); }}>
            <option value="front_desk">Front desk</option>
            <option value="trainer">Trainer</option>
          </Select>
        </Field>
        {kind === 'trainer' ? (
          <Field label="Trainer" htmlFor="i-trainer" hint="Add new trainers in the Trainers tab first." required>
            <Select id="i-trainer" value={trainerId} onChange={(e) => { setTrainerId(e.target.value); setEmail(data.trainers.find((t) => t.id === e.target.value)?.email ?? ''); }}>
              <option value="">Pick a trainer…</option>
              {free.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </Select>
          </Field>
        ) : (
          <Field label="Name" htmlFor="i-name" required>
            <Input id="i-name" value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
        )}
        <Field label="Email" htmlFor="i-email" hint="They log in with this address." required>
          <Input id="i-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        {error && <p className="rounded-lg bg-danger-soft px-3 py-2 text-[13px] text-danger-ink" role="alert">{error}</p>}
        <button type="submit" className="hidden" />
      </form>
    </Modal>
  );
}
