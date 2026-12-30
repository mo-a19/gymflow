import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import type { Activity, Attendance, Booking, GymClass, GymData, GymSettings, Member, Payment, Plan, Role, Staff, Trainer } from './types';
import { DEMO_KEY, DemoSource, SupabaseSource, friendlyDbError, supabase, supabaseConfigured, openedFromEmail, type DataSource, type InviteInput } from './datasource';
import { accessProblem, activeVisit, today } from './logic';
import { generateDemoData, newId } from './seed';
import { isEmail, round2 } from './utils';

/* ================================================================== session */
type Mode = 'demo' | 'supabase';
interface SessionState {
  ready: boolean;
  mode: Mode | null;
  email: string | null;
  /** In the demo you can look at the gym as each kind of login. */
  demoRole: Role;
  setDemoRole: (r: Role) => void;
  startDemo: (as?: Role) => void;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string, returnTo?: string) => Promise<'signed-in' | 'confirm-email'>;
  forgotPassword: (email: string) => Promise<void>;
  setPassword: (password: string) => Promise<void>;
  signOut: () => Promise<void>;
}
const SessionCtx = createContext<SessionState | null>(null);
const MODE_KEY = 'gymflow:mode';
const ROLE_KEY = 'gymflow:demo:role';
const ROLES: Role[] = ['owner', 'front_desk', 'trainer', 'member'];

export function SessionProvider({ children }: { children: ReactNode }) {
  const [demo, setDemo] = useState(() => {
    // A link from an email is for a real account, so it must not end up in the demo.
    if (supabaseConfigured && openedFromEmail) localStorage.removeItem(MODE_KEY);
    return localStorage.getItem(MODE_KEY) === 'demo';
  });
  const [demoRole, setRole] = useState<Role>(() => {
    const r = localStorage.getItem(ROLE_KEY) as Role;
    return ROLES.includes(r) ? r : 'owner';
  });
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(!supabaseConfigured);

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setReady(true);
    });
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => {
      data.subscription.unsubscribe();
    };
  }, []);

  const setDemoRole = (r: Role) => {
    localStorage.setItem(ROLE_KEY, r);
    setRole(r);
  };
  const value: SessionState = {
    ready,
    demoRole,
    setDemoRole,
    mode: demo ? 'demo' : session ? 'supabase' : null,
    email: demo ? 'demo@gymflow.app' : (session?.user.email ?? null),
    startDemo: (as = 'owner') => {
      localStorage.setItem(MODE_KEY, 'demo');
      setDemoRole(as);
      setDemo(true);
    },
    async signIn(email, password) {
      if (!supabase) throw new Error('Supabase is not configured for this deployment. Use the demo instead.');
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error) throw new Error(error.message === 'Invalid login credentials' ? 'Incorrect email or password.' : error.message);
      localStorage.removeItem(MODE_KEY);
      setDemo(false);
    },
    async signUp(email, password, returnTo = '/app') {
      if (!supabase) throw new Error('Supabase is not configured for this deployment. Use the demo instead.');
      const { data, error } = await supabase.auth.signUp({ email: email.trim(), password, options: { emailRedirectTo: window.location.origin + returnTo } });
      if (error) throw new Error(error.message === 'User already registered' ? 'This email already has a login. Sign in instead.' : emailProblem(error) ?? error.message);
      localStorage.removeItem(MODE_KEY);
      setDemo(false);
      return data.session ? 'signed-in' : 'confirm-email';
    },
    async forgotPassword(email) {
      if (!supabase) throw new Error('Supabase is not configured for this deployment.');
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/reset-password` });
      if (error) throw new Error(emailProblem(error) ?? error.message);
    },
    async setPassword(password) {
      if (!supabase) throw new Error('Supabase is not configured for this deployment.');
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw new Error(error.message);
    },
    async signOut() {
      localStorage.removeItem(MODE_KEY);
      setDemo(false);
      if (supabase && session) await supabase.auth.signOut();
    },
  };
  return <SessionCtx.Provider value={value}>{children}</SessionCtx.Provider>;
}
/** Clear words for the cases where Supabase cannot send its email yet. */
function emailProblem(e: { code?: string; message: string }): string | null {
  if (e.code === 'over_email_send_rate_limit') return 'Too many emails were sent just now. Please try again in an hour.';
  if (e.code === 'email_address_not_authorized' || /not authorized|error sending/i.test(e.message)) return 'We cannot send emails to new addresses yet. You can try the demo instead.';
  return null;
}
export function useSession() {
  const c = useContext(SessionCtx);
  if (!c) throw new Error('useSession outside SessionProvider');
  return c;
}

/* ================================================================== gym data */
export interface MemberInput {
  full_name: string;
  email: string;
  phone: string;
  plan_id: string | null;
  join_date: string;
  expiry_date: string;
  status: Member['status'];
  notes?: string;
}
export interface PaymentInput {
  member_id: string;
  plan_id: string | null;
  amount: number;
  status: 'paid' | 'pending';
  method: Exclude<Payment['method'], 'online'>;
  due_date: string;
  paid_date: string | null;
  reference: string;
  notes: string;
  renew: boolean;
}
export type ClassInput = Omit<GymClass, 'id' | 'created_at' | 'status'>;
export type PlanInput = Omit<Plan, 'id' | 'created_at'>;
export type TrainerInput = Omit<Trainer, 'id' | 'created_at'>;

interface GymState {
  mode: Mode;
  /** Owners can do everything. The front desk cannot change plans, classes, settings or staff, or delete payments. */
  role: 'owner' | 'front_desk';
  userName: string;
  loading: boolean;
  error: string | null;
  data: GymData;
  reload: () => Promise<void>;
  isEmpty: boolean;
  loadSampleData: () => Promise<void>;
  resetDemo: () => Promise<void>;
  // members
  addMember: (m: MemberInput) => Promise<Member>;
  updateMember: (id: string, m: Partial<MemberInput>) => Promise<Member>;
  archiveMember: (id: string) => Promise<void>;
  restoreMember: (id: string) => Promise<void>;
  // plans
  addPlan: (p: PlanInput) => Promise<Plan>;
  updatePlan: (id: string, p: Partial<PlanInput>) => Promise<Plan>;
  deletePlan: (id: string) => Promise<void>;
  // attendance
  checkIn: (memberId: string) => Promise<Attendance>;
  checkOut: (attendanceId: string) => Promise<Attendance>;
  checkInWithCode: (code: string) => Promise<string>;
  // payments
  recordPayment: (p: PaymentInput) => Promise<Payment>;
  markPaid: (id: string, method: Payment['method'], renew: boolean) => Promise<void>;
  deletePayment: (id: string) => Promise<void>;
  // classes & trainers
  addClass: (c: ClassInput) => Promise<GymClass>;
  updateClass: (id: string, c: Partial<ClassInput>) => Promise<GymClass>;
  setClassStatus: (id: string, status: GymClass['status']) => Promise<void>;
  bookMember: (classId: string, memberId: string) => Promise<Booking>;
  cancelBooking: (bookingId: string) => Promise<void>;
  addTrainer: (t: TrainerInput) => Promise<Trainer>;
  updateTrainer: (id: string, t: Partial<TrainerInput>) => Promise<Trainer>;
  deleteTrainer: (id: string) => Promise<void>;
  // logins
  invite: (i: InviteInput) => Promise<string>;
  cancelInvite: (id: string) => Promise<void>;
  setStaffActive: (s: Staff, active: boolean) => Promise<void>;
  unlinkMember: (memberId: string) => Promise<void>;
  stopRenewal: (memberId: string) => Promise<void>;
  // settings
  saveSettings: (s: GymSettings) => Promise<void>;
}

const GymCtx = createContext<GymState | null>(null);
const EMPTY: GymData = { settings: generateDemoData().settings, plans: [], members: [], trainers: [], classes: [], bookings: [], attendance: [], payments: [], activity: [], staff: [], invites: [], subscriptions: [] };

const fail = (msg: string): never => {
  throw new Error(msg);
};

export function GymProvider({ mode, role = 'owner', name, children }: { mode: Mode; role?: 'owner' | 'front_desk'; name?: string | null; children: ReactNode }) {
  const source = useMemo<DataSource>(() => (mode === 'demo' ? new DemoSource() : new SupabaseSource(supabase!)), [mode]);
  const [data, setData] = useState<GymData>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const dataRef = useRef(data);
  dataRef.current = data;

  const changes = useRef(0);
  const lastLoad = useRef(0);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await source.loadAll());
      lastLoad.current = Date.now();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [source]);
  useEffect(() => {
    reload();
  }, [reload]);

  /** Fetch again without a loading screen. Skipped when something was saved in the meantime. */
  const refresh = useCallback(async () => {
    const before = changes.current;
    lastLoad.current = Date.now();
    try {
      const fresh = await source.loadAll();
      if (before === changes.current) setData(fresh);
    } catch {
      /* keep what is on the screen; the next action will show a real error */
    }
  }, [source]);
  // Members book classes and pay from their own phones, so look again when this window comes back.
  useEffect(() => {
    const onShow = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastLoad.current > 20_000) refresh();
    };
    const onStorage = (e: StorageEvent) => {
      if (mode === 'demo' && e.key === DEMO_KEY && e.newValue) refresh();
    };
    window.addEventListener('focus', onShow);
    document.addEventListener('visibilitychange', onShow);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('focus', onShow);
      document.removeEventListener('visibilitychange', onShow);
      window.removeEventListener('storage', onStorage);
    };
  }, [refresh, mode]);

  const now = () => new Date().toISOString();
  const patch = <K extends keyof GymData>(key: K, fn: (rows: GymData[K]) => GymData[K]) => {
    changes.current++;
    setData((d) => ({ ...d, [key]: fn(d[key]) }));
  };
  const replace = <T extends { id: string }>(rows: T[], row: T) => rows.map((r) => (r.id === row.id ? row : r));

  const log = async (kind: Activity['kind'], message: string) => {
    const a: Activity = { id: newId(), kind, message, created_at: now() };
    patch('activity', (rows) => [a, ...rows].slice(0, 200));
    try {
      await source.insert('activity', a);
    } catch {
      /* activity is best-effort */
    }
  };
  const d = () => dataRef.current;
  const memberName = (id: string) => d().members.find((m) => m.id === id)?.full_name ?? 'Member';

  function validateMember(m: MemberInput, id?: string) {
    if (m.full_name.trim().length < 2) fail('Full name must be at least 2 characters.');
    if (!isEmail(m.email)) fail('Enter a valid email address.');
    if (d().members.some((x) => x.id !== id && x.email.toLowerCase() === m.email.trim().toLowerCase())) fail('A member with this email already exists.');
    if (m.phone && !/^[+\d][\d\s()-]{6,}$/.test(m.phone.trim())) fail('Enter a valid phone number.');
    if (!m.join_date || !m.expiry_date) fail('Joining and expiration dates are required.');
    if (m.expiry_date < m.join_date) fail('Expiration date must be on or after the joining date.');
  }

  const api: GymState = {
    mode,
    role,
    userName: role === 'owner' ? data.settings.admin_name : (name ?? data.staff.find((s) => s.role === 'front_desk')?.full_name ?? 'Front desk'),
    loading,
    error,
    data,
    reload,
    isEmpty: !loading && data.members.length === 0 && data.plans.length === 0,

    async loadSampleData() {
      const demo = generateDemoData();
      demo.members = demo.members.map(({ user_id: _login, ...m }) => m); // logins are made with invites only
      const order = ['plans', 'trainers', 'members', 'classes', 'bookings', 'payments', 'attendance', 'activity'] as const;
      for (const t of order) await source.insertMany(t, demo[t] as never);
      await source.saveSettings({ ...demo.settings, gym_name: d().settings.gym_name || demo.settings.gym_name, admin_name: d().settings.admin_name || demo.settings.admin_name, logo_url: d().settings.logo_url, timezone: d().settings.timezone });
      await reload();
    },
    async resetDemo() {
      DemoSource.reset();
      window.location.reload();
    },

    /* ---------------- members */
    async addMember(m) {
      validateMember(m);
      const row: Member = { id: newId(), notes: '', ...m, full_name: m.full_name.trim(), email: m.email.trim().toLowerCase(), phone: m.phone.trim(), created_at: now() };
      const saved = await source.insert('members', row);
      patch('members', (rows) => [saved, ...rows]);
      await log('member', `New member ${saved.full_name} added`);
      return saved;
    },
    async updateMember(id, m) {
      const cur = d().members.find((x) => x.id === id) ?? fail('Member not found.');
      const next = { ...cur, ...m };
      validateMember(next, id);
      // Send only what was changed, so an old form cannot undo a payment that came in meanwhile.
      const wanted = { ...m, ...(m.email ? { email: m.email.trim().toLowerCase() } : {}) };
      const diff = Object.fromEntries(Object.entries(wanted).filter(([k, v]) => v !== cur[k as keyof Member])) as Partial<Member>;
      if (Object.keys(diff).length === 0) return cur;
      const saved = await source.update('members', id, diff);
      patch('members', (rows) => replace(rows, saved));
      await log('member', `${saved.full_name}'s profile updated`);
      return saved;
    },
    async archiveMember(id) {
      const open = activeVisit(d().attendance, id);
      if (open) await api.checkOut(open.id);
      const saved = await source.update('members', id, { status: 'archived' });
      patch('members', (rows) => replace(rows, saved));
      await log('member', `${saved.full_name} archived`);
    },
    async restoreMember(id) {
      const saved = await source.update('members', id, { status: 'active' });
      patch('members', (rows) => replace(rows, saved));
      await log('member', `${saved.full_name} restored`);
    },

    /* ---------------- plans */
    async addPlan(p) {
      if (!p.name.trim()) fail('Plan name is required.');
      if (d().plans.some((x) => x.name.toLowerCase() === p.name.trim().toLowerCase())) fail('A plan with this name already exists.');
      if (!(p.price >= 0)) fail('Price must be zero or more.');
      if (!(p.duration_months >= 1 && p.duration_months <= 36)) fail('Duration must be between 1 and 36 months.');
      const saved = await source.insert('plans', { id: newId(), ...p, name: p.name.trim(), price: round2(p.price), created_at: now() });
      patch('plans', (rows) => [saved, ...rows]);
      await log('plan', `Plan “${saved.name}” created`);
      return saved;
    },
    async updatePlan(id, p) {
      if (p.name !== undefined && d().plans.some((x) => x.id !== id && x.name.toLowerCase() === p.name!.trim().toLowerCase())) fail('A plan with this name already exists.');
      const saved = await source.update('plans', id, p.price !== undefined ? { ...p, price: round2(p.price) } : p);
      patch('plans', (rows) => replace(rows, saved));
      await log('plan', `Plan “${saved.name}” updated`);
      return saved;
    },
    async deletePlan(id) {
      const used = d().members.filter((m) => m.plan_id === id && m.status !== 'archived').length;
      if (used) fail(`This plan is assigned to ${used} member${used === 1 ? '' : 's'}. Deactivate it instead, or move those members to another plan.`);
      const name = d().plans.find((p) => p.id === id)?.name;
      await source.remove('plans', id);
      patch('plans', (rows) => rows.filter((r) => r.id !== id));
      await log('plan', `Plan “${name}” deleted`);
    },

    /* ---------------- attendance */
    async checkIn(memberId) {
      const m = d().members.find((x) => x.id === memberId);
      const problem = accessProblem(m);
      if (problem) fail(problem);
      if (activeVisit(d().attendance, memberId)) fail(`${m!.full_name} is already checked in.`);
      const saved = await source.insert('attendance', { id: newId(), member_id: memberId, check_in: now(), check_out: null });
      patch('attendance', (rows) => [saved, ...rows]);
      await log('checkin', `${m!.full_name} checked in`);
      return saved;
    },
    async checkOut(attendanceId) {
      const a = d().attendance.find((x) => x.id === attendanceId) ?? fail('Visit not found.');
      if (a.check_out) fail('This member has already checked out.');
      const saved = await source.update('attendance', attendanceId, { check_out: now() });
      patch('attendance', (rows) => replace(rows, saved));
      await log('checkout', `${memberName(a.member_id)} checked out`);
      return saved;
    },

    async checkInWithCode(code) {
      const { full_name } = await source.checkInWithCode(code);
      await refresh();
      return full_name;
    },

    /* ---------------- payments (recorded by hand; online ones are written by the Stripe webhook only) */
    async recordPayment(p) {
      if (!d().members.some((m) => m.id === p.member_id)) fail('Select a member.');
      if (!(p.amount > 0)) fail('Amount must be greater than zero.');
      if (!p.due_date) fail('Due date is required.');
      if (p.status === 'paid' && !p.paid_date) fail('Payment date is required for paid payments.');
      if (p.paid_date && p.paid_date > today()) fail('Payment date cannot be in the future.');
      const { renew, ...rest } = p;
      const row: Payment = { id: newId(), ...rest, amount: round2(p.amount), paid_date: p.status === 'paid' ? p.paid_date : null, created_at: now() };
      const saved = await source.insert('payments', row);
      patch('payments', (rows) => [saved, ...rows]);
      await log('payment', `${p.status === 'paid' ? 'Payment' : 'Pending payment'} of $${saved.amount.toFixed(2)} recorded for ${memberName(p.member_id)}`);
      if (renew && p.status === 'paid') await renewMembership(p.member_id, p.plan_id);
      return saved;
    },
    async markPaid(id, method, renew) {
      const p = d().payments.find((x) => x.id === id) ?? fail('Payment not found.');
      const saved = await source.update('payments', id, { status: 'paid', paid_date: today(), method });
      patch('payments', (rows) => replace(rows, saved));
      await log('payment', `Payment of $${p.amount.toFixed(2)} from ${memberName(p.member_id)} marked as paid`);
      if (renew) await renewMembership(p.member_id, p.plan_id);
    },
    async deletePayment(id) {
      await source.remove('payments', id);
      patch('payments', (rows) => rows.filter((r) => r.id !== id));
      await log('payment', 'Payment record deleted');
    },

    /* ---------------- classes */
    async addClass(c) {
      validateClass(c);
      if (c.class_date < today()) fail('Classes cannot be scheduled in the past.');
      const saved = await source.insert('classes', { id: newId(), ...c, name: c.name.trim(), status: 'scheduled', created_at: now() });
      patch('classes', (rows) => [saved, ...rows]);
      await log('class', `Class “${saved.name}” scheduled for ${saved.class_date}`);
      return saved;
    },
    async updateClass(id, c) {
      const cur = d().classes.find((x) => x.id === id) ?? fail('Class not found.');
      const next = { ...cur, ...c };
      validateClass(next);
      const booked = d().bookings.filter((b) => b.class_id === id).length;
      if (next.capacity < booked) fail(`Capacity can't be lower than the ${booked} members already booked.`);
      const saved = await source.update('classes', id, c);
      patch('classes', (rows) => replace(rows, saved));
      await log('class', `Class “${saved.name}” updated`);
      return saved;
    },
    async setClassStatus(id, status) {
      const saved = await source.update('classes', id, { status });
      patch('classes', (rows) => replace(rows, saved));
      await log('class', `Class “${saved.name}” ${status === 'cancelled' ? 'cancelled' : 'reinstated'}`);
    },
    async bookMember(classId, memberId) {
      const c = d().classes.find((x) => x.id === classId) ?? fail('Class not found.');
      if (c.status === 'cancelled') fail('This class is cancelled.');
      if (new Date(`${c.class_date}T${c.start_time}`) < new Date()) fail('This class has already started.');
      const problem = accessProblem(d().members.find((m) => m.id === memberId));
      if (problem) fail(problem);
      const booked = d().bookings.filter((b) => b.class_id === classId);
      if (booked.some((b) => b.member_id === memberId)) fail(`${memberName(memberId)} is already booked for this class.`);
      if (booked.length >= c.capacity) fail('This class is full.');
      const saved = await source.insert('bookings', { id: newId(), class_id: classId, member_id: memberId, created_at: now() });
      patch('bookings', (rows) => [saved, ...rows]);
      await log('booking', `${memberName(memberId)} booked ${c.name}`);
      return saved;
    },
    async cancelBooking(bookingId) {
      const b = d().bookings.find((x) => x.id === bookingId) ?? fail('Booking not found.');
      await source.remove('bookings', bookingId);
      patch('bookings', (rows) => rows.filter((r) => r.id !== bookingId));
      await log('booking', `${memberName(b.member_id)} removed from ${d().classes.find((c) => c.id === b.class_id)?.name ?? 'class'}`);
    },

    /* ---------------- trainers */
    async addTrainer(t) {
      if (t.name.trim().length < 2) fail('Trainer name must be at least 2 characters.');
      if (t.email && !isEmail(t.email)) fail('Enter a valid email address.');
      const saved = await source.insert('trainers', { id: newId(), ...t, name: t.name.trim(), created_at: now() });
      patch('trainers', (rows) => [saved, ...rows]);
      return saved;
    },
    async updateTrainer(id, t) {
      if (t.name !== undefined && t.name.trim().length < 2) fail('Trainer name must be at least 2 characters.');
      if (t.email && !isEmail(t.email)) fail('Enter a valid email address.');
      const saved = await source.update('trainers', id, t);
      patch('trainers', (rows) => replace(rows, saved));
      return saved;
    },
    async deleteTrainer(id) {
      const upcoming = d().classes.filter((c) => c.trainer_id === id && c.status === 'scheduled' && c.class_date >= today()).length;
      if (upcoming) fail(`This trainer leads ${upcoming} upcoming class${upcoming === 1 ? '' : 'es'}. Reassign them first or mark the trainer inactive.`);
      await source.remove('trainers', id);
      patch('trainers', (rows) => rows.filter((r) => r.id !== id));
    },

    /* ---------------- logins */
    async invite(i) {
      const link = await source.invite(i);
      await refresh();
      return link;
    },
    async cancelInvite(id) {
      await source.cancelInvite(id);
      await refresh();
    },
    async setStaffActive(s, active) {
      await source.updateStaff(s.id, { active });
      await refresh();
    },
    async unlinkMember(memberId) {
      await source.unlinkMember(memberId);
      patch('members', (rows) => rows.map((m) => (m.id === memberId ? { ...m, user_id: null } : m)));
    },
    async stopRenewal(memberId) {
      await source.stopRenewal(memberId);
      patch('subscriptions', (rows) => rows.map((x) => (x.member_id === memberId ? { ...x, cancel_at_period_end: true } : x)));
    },

    /* ---------------- settings */
    async saveSettings(s) {
      if (!s.gym_name.trim()) fail('Gym name is required.');
      if (s.business_email && !isEmail(s.business_email)) fail('Enter a valid business email.');
      for (const [day, h] of Object.entries(s.hours)) if (!h.closed && h.close <= h.open) fail(`Closing time must be after opening time (${day}).`);
      const saved = await source.saveSettings(s);
      setData((x) => ({ ...x, settings: saved }));
      await log('settings', 'Gym settings updated');
    },
  };

  /** Extend membership by the plan's duration from the later of today or the current expiry. */
  async function renewMembership(memberId: string, planId: string | null) {
    const saved = await source.renew(memberId, planId);
    patch('members', (rows) => replace(rows, saved));
    await log('member', `${saved.full_name}'s membership renewed until ${saved.expiry_date}`);
  }

  function validateClass(c: ClassInput) {
    if (c.name.trim().length < 2) fail('Class name must be at least 2 characters.');
    if (!c.class_date || !c.start_time || !c.end_time) fail('Date, start time and end time are required.');
    if (c.end_time <= c.start_time) fail('End time must be after start time.');
    if (!(c.capacity >= 1 && c.capacity <= 500)) fail('Capacity must be between 1 and 500.');
  }

  return <GymCtx.Provider value={api}>{children}</GymCtx.Provider>;
}

export function useGym() {
  const c = useContext(GymCtx);
  if (!c) throw new Error('useGym outside GymProvider');
  return c;
}

/* ================================================================== which login is this? */
export type Access = { role: Role | 'none' | 'disabled'; name: string | null };
/** Asks the database what this login may see. The answer only picks the screen; the database guards the data. */
export async function loadAccess(): Promise<Access> {
  const { data, error } = await supabase!.rpc('my_context');
  if (error) throw friendlyDbError(error);
  return { role: data.role, name: data.name ?? null };
}
export async function dbCall<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase!.rpc(fn, args);
  if (error) throw friendlyDbError(error);
  return data as T;
}
/** Makes the gym first, then stores the logo. A logo problem must not lose the new gym. */
export async function createGym(name: string, adminName: string, timezone: string, logo: string | null): Promise<{ logoSaved: boolean }> {
  await dbCall('create_gym', { p_name: name, p_admin_name: adminName, p_timezone: timezone });
  if (!logo) return { logoSaved: true };
  try {
    const { data: auth } = await supabase!.auth.getSession();
    const { data, error } = await supabase!.from('gym_settings').update({ logo_url: logo }).eq('owner_id', auth.session!.user.id).select('owner_id');
    return { logoSaved: !error && data.length === 1 };
  } catch {
    return { logoSaved: false };
  }
}
