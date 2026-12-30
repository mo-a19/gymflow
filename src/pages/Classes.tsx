import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Ban, CalendarDays, CalendarPlus, Clock, MapPin, Pencil, RotateCcw, UserPlus, Users, X } from 'lucide-react';
import { useGym, type ClassInput } from '@/lib/store';
import { accessProblem, classStart, isUpcoming, today } from '@/lib/logic';
import type { GymClass } from '@/lib/types';
import { cn } from '@/lib/utils';
import { EmptyState, PageHeader, Tabs } from '@/components/ui/data';
import { Avatar, Badge, Button, Card, Field, Input, Progress, Select, Textarea } from '@/components/ui/primitives';
import { Drawer, Modal, useConfirm } from '@/components/ui/overlay';
import { useToast } from '@/components/ui/toast';
import { MemberPicker, fmtDay, fmtTime } from '@/components/gym';

type View = 'upcoming' | 'past' | 'cancelled';

function dayLabel(iso: string) {
  const diff = Math.round((new Date(iso + 'T00:00:00').getTime() - new Date(today() + 'T00:00:00').getTime()) / 86400000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  return new Date(iso + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

export default function Classes() {
  const { data, setClassStatus, role } = useGym();
  const owner = role === 'owner';
  const toast = useToast();
  const confirm = useConfirm();
  const [view, setView] = useState<View>('upcoming');
  const [trainer, setTrainer] = useState('all');
  const [editing, setEditing] = useState<GymClass | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [managing, setManaging] = useState<string | null>(null);

  const booked = (id: string) => data.bookings.filter((b) => b.class_id === id).length;
  const groups = useMemo(() => {
    const byTrainer = data.classes.filter((c) => trainer === 'all' || c.trainer_id === trainer);
    const asc = (a: GymClass, b: GymClass) => classStart(a).getTime() - classStart(b).getTime();
    return {
      upcoming: byTrainer.filter((c) => c.status === 'scheduled' && isUpcoming(c)).sort(asc),
      past: byTrainer.filter((c) => c.status === 'scheduled' && !isUpcoming(c)).sort((a, b) => asc(b, a)),
      cancelled: byTrainer.filter((c) => c.status === 'cancelled').sort(asc),
    };
  }, [data.classes, trainer]);
  const list = groups[view];
  const trainerName = (id: string | null) => data.trainers.find((t) => t.id === id)?.name ?? 'No trainer';


  return (
    <div>
      <PageHeader
        title="Classes"
        description={owner ? 'Schedule group sessions, assign trainers and manage registrations.' : 'See the schedule and book members into classes.'}
        actions={
          owner && <Button
            onClick={() => {
              setEditing(null);
              setFormOpen(true);
            }}
          >
            <CalendarPlus className="h-4 w-4" /> Schedule class
          </Button>
        }
      />
      <Card>
        <div className="flex flex-col gap-2 border-b border-line sm:flex-row sm:items-end sm:justify-between sm:pr-4">
          <Tabs<View>
            className="px-4 shadow-none"
            value={view}
            onChange={setView}
            tabs={[
              { value: 'upcoming', label: 'Upcoming', count: groups.upcoming.length },
              { value: 'past', label: 'Past', count: groups.past.length },
              { value: 'cancelled', label: 'Cancelled', count: groups.cancelled.length },
            ]}
          />
          <Select value={trainer} onChange={(e) => setTrainer(e.target.value)} className="mx-4 mb-2 h-8 sm:mx-0 sm:w-48" aria-label="Filter by trainer">
            <option value="all">All trainers</option>
            {data.trainers.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </Select>
        </div>
        {list.length === 0 ? (
          <EmptyState icon={<CalendarDays />} title={view === 'upcoming' ? 'No upcoming classes' : view === 'past' ? 'No past classes' : 'No cancelled classes'} description={view === 'upcoming' ? 'Schedule a class to start taking bookings.' : undefined} className="py-14" />
        ) : (
          <div className="grid gap-3 p-4 sm:p-5 md:grid-cols-2 xl:grid-cols-3">
                  {list.map((c) => {
                    const n = booked(c.id);
                    const full = n >= c.capacity;
                    return (
                      <div key={c.id} className={cn('group flex flex-col rounded-xl border border-line bg-white p-4 transition hover:border-line-strong hover:shadow-card', c.status === 'cancelled' && 'bg-canvas')} data-testid="class-card">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h4 className={cn('truncate font-semibold', c.status === 'cancelled' && 'text-ink-muted line-through')}>{c.name}</h4>
                            <p className="mt-0.5 flex items-center gap-1.5 text-[12.5px] text-ink-muted">
                              <Clock className="h-3.5 w-3.5" /> {dayLabel(c.class_date)} · {fmtTime(c.start_time)} – {fmtTime(c.end_time)}
                            </p>
                          </div>
                          {c.status === 'cancelled' ? <Badge tone="danger">Cancelled</Badge> : full ? <Badge tone="warning">Full</Badge> : view === 'past' ? <Badge>Completed</Badge> : <Badge tone="success">Open</Badge>}
                        </div>
                        <div className="mt-3 flex items-center gap-2 text-[12.5px] text-ink-2">
                          <Avatar name={trainerName(c.trainer_id)} size={22} />
                          {trainerName(c.trainer_id)}
                          {c.location && (
                            <span className="ml-auto inline-flex items-center gap-1 text-ink-muted">
                              <MapPin className="h-3 w-3" /> {c.location}
                            </span>
                          )}
                        </div>
                        <div className="mt-3">
                          <div className="mb-1 flex justify-between text-[12px] text-ink-muted">
                            <span>Booked</span>
                            <span className="tabular font-medium text-ink">
                              {n} / {c.capacity}
                            </span>
                          </div>
                          <Progress value={(n / c.capacity) * 100} tone={full ? 'danger' : 'accent'} />
                        </div>
                        <div className="mt-4 flex flex-wrap gap-1.5 border-t border-line pt-3">
                          <Button size="sm" variant={view === 'upcoming' ? 'dark' : 'secondary'} onClick={() => setManaging(c.id)}>
                            <Users className="h-3.5 w-3.5" /> {view === 'upcoming' ? 'Registrations' : 'Attendees'}
                          </Button>
                          {owner && view === 'upcoming' && (
                            <>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => {
                                  setEditing(c);
                                  setFormOpen(true);
                                }}
                              >
                                <Pencil className="h-3.5 w-3.5" /> Edit
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                className="text-danger hover:bg-danger-soft"
                                onClick={async () => {
                                  if (!(await confirm({ title: `Cancel ${c.name}?`, description: n ? `${n} booked member${n === 1 ? '' : 's'} will keep their booking record, but the class will show as cancelled. You can reinstate it later.` : 'The class will be marked as cancelled. You can reinstate it later.', confirmLabel: 'Cancel class', cancelLabel: 'Keep class', tone: 'danger' })))
                                    return;
                                  try {
                                    await setClassStatus(c.id, 'cancelled');
                                    toast.success(`${c.name} cancelled`);
                                  } catch (e) {
                                    toast.error((e as Error).message);
                                  }
                                }}
                              >
                                <Ban className="h-3.5 w-3.5" /> Cancel
                              </Button>
                            </>
                          )}
                          {owner && c.status === 'cancelled' && isUpcoming(c) && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={async () => {
                                try {
                                  await setClassStatus(c.id, 'scheduled');
                                  toast.success(`${c.name} reinstated`);
                                } catch (e) {
                                  toast.error((e as Error).message);
                                }
                              }}
                            >
                              <RotateCcw className="h-3.5 w-3.5" /> Reinstate
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })}
          </div>
        )}
      </Card>
      <ClassModal open={formOpen} cls={editing} onClose={() => setFormOpen(false)} />
      <Registrations classId={managing} onClose={() => setManaging(null)} />
    </div>
  );
}

function Registrations({ classId, onClose }: { classId: string | null; onClose: () => void }) {
  const { data, bookMember, cancelBooking } = useGym();
  const toast = useToast();
  const [memberId, setMemberId] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => {
    setMemberId(null);
  }, [classId]);
  const c = data.classes.find((x) => x.id === classId);
  const bookings = data.bookings.filter((b) => b.class_id === classId);
  const n = bookings.length;
  const editable = !!c && c.status === 'scheduled' && classStart(c) > new Date();
  const full = !!c && n >= c.capacity;
  const pick = data.members.find((m) => m.id === memberId);
  const pickProblem = pick ? (bookings.some((b) => b.member_id === pick.id) ? `${pick.full_name} is already booked for this class.` : accessProblem(pick)) : null;

  const book = async () => {
    if (!c || !memberId) return;
    setBusy('book');
    try {
      await bookMember(c.id, memberId);
      toast.success(`${pick?.full_name} booked into ${c.name}`);
      setMemberId(null);
    } catch (e) {
      toast.error({ title: 'Booking failed', description: (e as Error).message });
    } finally {
      setBusy(null);
    }
  };

  return (
    <Drawer open={!!c} onClose={onClose} title={c ? c.name : ''} width="max-w-lg">
      {c && (
        <div className="space-y-5">
          <div className="rounded-xl bg-charcoal p-4 text-white">
            <div className="text-[12.5px] text-white/60">
              {fmtDay(c.class_date)} · {fmtTime(c.start_time)} – {fmtTime(c.end_time)}
            </div>
            <div className="mt-1 text-[13.5px]">
              with <b>{data.trainers.find((t) => t.id === c.trainer_id)?.name ?? 'No trainer'}</b>
              {c.location ? ` · ${c.location}` : ''}
            </div>
            <div className="mt-3 flex items-center gap-3">
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/15">
                <div className={cn('h-full rounded-full', full ? 'bg-danger' : 'bg-flame')} style={{ width: `${Math.min(100, (n / c.capacity) * 100)}%` }} />
              </div>
              <span className="text-[13px] font-semibold tabular">
                {n}/{c.capacity}
              </span>
            </div>
            {c.description && <p className="mt-3 text-[12.5px] leading-relaxed text-white/70">{c.description}</p>}
          </div>

          {editable ? (
            full ? (
              <div className="rounded-lg border border-warning/30 bg-warning-soft px-3 py-2.5 text-[13px] text-warning-ink">This class is full. Remove a booking or increase the capacity to add more members.</div>
            ) : (
              <div>
                <div className="label-xs mb-1.5">Register a member</div>
                <div className="flex gap-2">
                  <div className="min-w-0 flex-1">
                    <MemberPicker value={memberId} onChange={setMemberId} placeholder="Search for a member…" />
                  </div>
                  <Button onClick={book} disabled={!memberId || !!pickProblem} loading={busy === 'book'} className="h-10">
                    <UserPlus className="h-4 w-4" /> Book
                  </Button>
                </div>
                {pickProblem && (
                  <p className="mt-1.5 text-[12.5px] text-danger-ink" role="alert">
                    {pickProblem}
                  </p>
                )}
              </div>
            )
          ) : (
            <div className="rounded-lg border border-line bg-canvas px-3 py-2.5 text-[13px] text-ink-muted">{c.status === 'cancelled' ? 'This class is cancelled — bookings are closed.' : 'This class has started or finished — bookings are closed.'}</div>
          )}

          <div>
            <div className="label-xs mb-2">Registered members ({n})</div>
            {n === 0 ? (
              <p className="rounded-lg border border-dashed border-line-strong px-3 py-6 text-center text-[13px] text-ink-muted">No one has booked yet.</p>
            ) : (
              <ul className="divide-y divide-line rounded-xl border border-line" data-testid="registrations">
                {bookings.map((b) => {
                  const m = data.members.find((x) => x.id === b.member_id);
                  return (
                    <li key={b.id} className="flex items-center gap-3 px-3 py-2.5">
                      <Avatar name={m?.full_name ?? '?'} size={30} />
                      <Link to={`/app/members/${b.member_id}`} className="min-w-0 flex-1 truncate text-[13px] font-medium hover:underline">
                        {m?.full_name ?? 'Unknown member'}
                      </Link>
                      {editable && (
                        <Button
                          size="icon-sm"
                          variant="ghost"
                          aria-label={`Remove ${m?.full_name}`}
                          loading={busy === b.id}
                          onClick={async () => {
                            setBusy(b.id);
                            try {
                              await cancelBooking(b.id);
                              toast.success(`${m?.full_name} removed from ${c.name}`);
                            } catch (e) {
                              toast.error((e as Error).message);
                            } finally {
                              setBusy(null);
                            }
                          }}
                        >
                          <X className="h-4 w-4" />
                        </Button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      )}
    </Drawer>
  );
}

function ClassModal({ open, cls, onClose }: { open: boolean; cls: GymClass | null; onClose: () => void }) {
  const { data, addClass, updateClass } = useGym();
  const toast = useToast();
  const blank = (): ClassInput => ({ name: '', trainer_id: data.trainers.find((t) => t.active)?.id ?? null, class_date: today(), start_time: '18:00', end_time: '19:00', capacity: 15, location: 'Studio A', description: '' });
  const [form, setForm] = useState<ClassInput>(blank);
  const [cap, setCap] = useState('15');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!open) return;
    setErrors({});
    const f: ClassInput = cls ? { name: cls.name, trainer_id: cls.trainer_id, class_date: cls.class_date, start_time: cls.start_time, end_time: cls.end_time, capacity: cls.capacity, location: cls.location, description: cls.description } : blank();
    setForm(f);
    setCap(String(f.capacity));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, cls]);
  const booked = cls ? data.bookings.filter((b) => b.class_id === cls.id).length : 0;
  const set = <K extends keyof ClassInput>(k: K, v: ClassInput[K]) => {
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((e) => ({ ...e, [k]: '' }));
  };

  const save = async () => {
    const e: Record<string, string> = {};
    const capacity = Number(cap);
    if (form.name.trim().length < 2) e.name = 'Enter a class name.';
    if (!form.class_date) e.class_date = 'Pick a date.';
    else if (!cls && form.class_date < today()) e.class_date = 'Date cannot be in the past.';
    if (!form.start_time) e.start_time = 'Required.';
    if (!form.end_time) e.end_time = 'Required.';
    else if (form.end_time <= form.start_time) e.end_time = 'Must be after the start time.';
    if (!cls && form.class_date === today() && form.start_time && new Date(`${form.class_date}T${form.start_time}`) < new Date()) e.start_time = 'This time has already passed.';
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > 500) e.capacity = 'Capacity must be a whole number from 1 to 500.';
    else if (capacity < booked) e.capacity = booked === 1 ? '1 member is already booked.' : `${booked} members are already booked.`;
    setErrors(e);
    if (Object.values(e).some(Boolean)) return;
    setSaving(true);
    try {
      const body = { ...form, capacity, name: form.name.trim() };
      if (cls) await updateClass(cls.id, body);
      else await addClass(body);
      toast.success(cls ? 'Class updated' : `${body.name} scheduled for ${fmtDay(body.class_date)}`);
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
      size="lg"
      title={cls ? 'Edit class' : 'Schedule a class'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save} loading={saving}>
            {cls ? 'Save changes' : 'Schedule class'}
          </Button>
        </>
      }
    >
      <form
        noValidate
        className="grid gap-4 sm:grid-cols-6"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <Field label="Class name" htmlFor="c-name" required error={errors.name} className="sm:col-span-4">
          <Input id="c-name" value={form.name} invalid={!!errors.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. HIIT Burn" />
        </Field>
        <Field label="Capacity" htmlFor="c-cap" required error={errors.capacity} className="sm:col-span-2">
          <Input id="c-cap" inputMode="numeric" value={cap} invalid={!!errors.capacity} onChange={(e) => setCap(e.target.value.replace(/\D/g, ''))} />
        </Field>
        <Field label="Trainer" htmlFor="c-trainer" className="sm:col-span-3">
          <Select id="c-trainer" value={form.trainer_id ?? ''} onChange={(e) => set('trainer_id', e.target.value || null)}>
            <option value="">No trainer</option>
            {data.trainers
              .filter((t) => t.active || t.id === form.trainer_id)
              .map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                  {t.specialty ? ` — ${t.specialty}` : ''}
                </option>
              ))}
          </Select>
        </Field>
        <Field label="Location" htmlFor="c-loc" className="sm:col-span-3">
          <Input id="c-loc" value={form.location} onChange={(e) => set('location', e.target.value)} placeholder="Studio A" />
        </Field>
        <Field label="Date" htmlFor="c-date" required error={errors.class_date} className="sm:col-span-2">
          <Input id="c-date" type="date" min={cls ? undefined : today()} value={form.class_date} invalid={!!errors.class_date} onChange={(e) => set('class_date', e.target.value)} />
        </Field>
        <Field label="Start" htmlFor="c-start" required error={errors.start_time} className="sm:col-span-2">
          <Input id="c-start" type="time" value={form.start_time} invalid={!!errors.start_time} onChange={(e) => set('start_time', e.target.value)} />
        </Field>
        <Field label="End" htmlFor="c-end" required error={errors.end_time} className="sm:col-span-2">
          <Input id="c-end" type="time" value={form.end_time} invalid={!!errors.end_time} onChange={(e) => set('end_time', e.target.value)} />
        </Field>
        <Field label="Description" htmlFor="c-desc" className="sm:col-span-6">
          <Textarea id="c-desc" value={form.description} onChange={(e) => set('description', e.target.value)} placeholder="What should members expect? (optional)" className="min-h-[64px]" />
        </Field>
        <button type="submit" className="hidden" />
      </form>
    </Modal>
  );
}
