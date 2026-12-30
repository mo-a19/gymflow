/**
 * What members and trainers see. Two versions with the same answers:
 * the Supabase one calls the database functions in migration 0005, the demo one works on the demo data.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { DemoSource, friendlyDbError } from './datasource';
import { accessProblem, activeVisit, today } from './logic';
import { newId } from './seed';
import type { DayHours, GymData, Member, PaymentMethod, PaymentStatus, Weekday } from './types';
import { addDays, isoDay } from './utils';

export interface GymCard {
  gym_name: string;
  logo_url: string | null;
  currency: string;
  timezone: string;
  phone: string | null;
  address: string | null;
  hours: Partial<Record<Weekday, DayHours>>;
  today: string;
}
export interface PortalClass {
  id: string;
  name: string;
  trainer: string | null;
  class_date: string;
  start_time: string;
  end_time: string;
  capacity: number;
  booked: number;
  location: string;
  description: string;
  status: 'scheduled' | 'cancelled';
  booking_id: string | null;
}
export interface PortalPayment {
  id: string;
  plan: string | null;
  amount: number;
  status: PaymentStatus;
  method: PaymentMethod;
  due_date: string;
  paid_date: string | null;
  reference: string;
}
export interface MemberHome {
  gym: GymCard;
  member: Pick<Member, 'id' | 'full_name' | 'email' | 'phone' | 'join_date' | 'expiry_date' | 'status'>;
  plan: { name: string; price: number; duration_months: number; description: string; active: boolean } | null;
  subscription: { status: string; live: boolean; current_period_end: string | null; cancel_at_period_end: boolean } | null;
  classes: PortalClass[];
  payments: PortalPayment[];
  visits: { id: string; check_in: string; check_out: string | null }[];
}
export interface TrainerHome {
  gym: GymCard;
  trainer: { name: string; specialty: string };
  classes: (Omit<PortalClass, 'trainer' | 'booked' | 'booking_id'> & { people: string[] })[];
}
export interface CheckinCode {
  code: string;
  seconds: number;
}

export interface PortalSource {
  memberHome(): Promise<MemberHome>;
  trainerHome(): Promise<TrainerHome>;
  book(classId: string): Promise<void>;
  cancelBooking(bookingId: string): Promise<void>;
  issueCode(): Promise<CheckinCode>;
  /** Is this member in the gym right now? Asked while the code is on the screen. */
  isCheckedIn(): Promise<boolean>;
  billing(action: 'status' | 'checkout' | 'cancel' | 'resume', memberId?: string): Promise<{ enabled?: boolean; url?: string }>;
}

/* ------------------------------------------------------------------ supabase */
export async function callBilling(sb: SupabaseClient, action: string, memberId?: string) {
  const { data, error } = await sb.functions.invoke('stripe-billing', { body: { action, member_id: memberId } });
  if (error) {
    const body = await (error as { context?: Response }).context?.json?.().catch(() => null);
    throw new Error(body?.error ?? 'The payment service did not answer. Please try again.');
  }
  return data as { enabled?: boolean; url?: string };
}
/** The server knows if a Stripe key is set. No answer (for example: functions not uploaded) means off. */
export const onlinePaymentsOn = (sb: SupabaseClient) => callBilling(sb, 'status').then((r) => !!r?.enabled, () => false);

export class SupabasePortal implements PortalSource {
  constructor(private sb: SupabaseClient) {}
  private async rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
    const { data, error } = await this.sb.rpc(fn, args);
    if (error) throw friendlyDbError(error);
    return data as T;
  }
  memberHome = () => this.rpc<MemberHome>('member_home');
  trainerHome = () => this.rpc<TrainerHome>('trainer_home');
  book = async (id: string) => void (await this.rpc('book_class', { p_class_id: id }));
  cancelBooking = async (id: string) => void (await this.rpc('cancel_my_booking', { p_booking_id: id }));
  issueCode = () => this.rpc<CheckinCode>('issue_checkin_code');
  async isCheckedIn() {
    const { data, error } = await this.sb.from('attendance').select('id').is('check_out', null).limit(1);
    if (error) throw friendlyDbError(error);
    return data.length > 0;
  }
  billing = (action: 'status' | 'checkout' | 'cancel' | 'resume', memberId?: string) => callBilling(this.sb, action, memberId);
}

/* ------------------------------------------------------------------ demo */
const CODES_KEY = 'gymflow:demo:codes';
type DemoCode = { code: string; member_id: string; expires: number };
const readCodes = (): DemoCode[] => {
  try {
    return (JSON.parse(localStorage.getItem(CODES_KEY) ?? '[]') as DemoCode[]).filter((c) => c.expires > Date.now());
  } catch {
    return [];
  }
};
export const cleanCode = (s: string) =>
  s
    .toUpperCase()
    .replace(/^GYMFLOW:/, '')
    .replace(/[^A-Z0-9]/g, '')
    .replace(/[IL]/g, '1')
    .replace(/O/g, '0');
/** Front desk side of the demo code. Works once, like the real one. */
export function takeDemoCode(input: string): string {
  const all = readCodes();
  const hit = all.find((c) => cleanCode(c.code) === cleanCode(input));
  if (!hit) throw new Error('This code is not valid or is too old. Ask the member to show a new one.');
  localStorage.setItem(CODES_KEY, JSON.stringify(all.filter((c) => c.member_id !== hit.member_id)));
  return hit.member_id;
}

/** The fictional people the demo logs in as. */
export function demoMember(d: GymData): Member | undefined {
  const usable = d.members.filter((m) => m.status !== 'archived');
  return usable.find((m) => m.email === 'maya.chen@example.com') ?? usable.find((m) => !accessProblem(m)) ?? usable[0];
}
export function demoTrainer(d: GymData) {
  return d.trainers.find((t) => t.id === d.staff.find((s) => s.role === 'trainer' && s.active)?.trainer_id) ?? d.trainers.find((t) => t.active);
}

function card(d: GymData): GymCard {
  const s = d.settings;
  return { gym_name: s.gym_name, logo_url: s.logo_url, currency: s.currency, timezone: s.timezone, phone: s.phone, address: s.address, hours: s.hours, today: today() };
}
const byStart = (a: { class_date: string; start_time: string }, b: { class_date: string; start_time: string }) => (a.class_date + a.start_time).localeCompare(b.class_date + b.start_time);
const started = (c: { class_date: string; start_time: string }) => new Date(`${c.class_date}T${c.start_time}`) <= new Date();

export class DemoPortal implements PortalSource {
  constructor(private src = new DemoSource()) {}
  private async me() {
    const data = await this.src.loadAll();
    const m = demoMember(data);
    if (!m) throw new Error('The demo gym has no members. Reset the demo data to continue.');
    return { data, m };
  }
  private log(kind: 'booking', message: string) {
    return this.src.insert('activity', { id: newId(), kind, message, created_at: new Date().toISOString() });
  }
  async memberHome(): Promise<MemberHome> {
    const { data, m } = await this.me();
    const t = today();
    const until = isoDay(addDays(t + 'T00:00:00', 60));
    const plan = data.plans.find((p) => p.id === m.plan_id);
    const count = (id: string) => data.bookings.filter((b) => b.class_id === id).length;
    return {
      gym: card(data),
      member: m,
      plan: plan ? { name: plan.name, price: plan.price, duration_months: plan.duration_months, description: plan.description, active: plan.active } : null,
      subscription: null,
      classes: data.classes
        .map((c) => ({ ...c, trainer: data.trainers.find((x) => x.id === c.trainer_id)?.name ?? null, booked: count(c.id), booking_id: data.bookings.find((b) => b.class_id === c.id && b.member_id === m.id)?.id ?? null }))
        .filter((c) => c.class_date >= t && c.class_date <= until && (c.status === 'scheduled' || c.booking_id))
        .sort(byStart),
      payments: data.payments
        .filter((p) => p.member_id === m.id)
        .map((p) => ({ id: p.id, plan: data.plans.find((x) => x.id === p.plan_id)?.name ?? null, amount: p.amount, status: p.status, method: p.method, due_date: p.due_date, paid_date: p.paid_date, reference: p.reference }))
        .sort((a, b) => (b.paid_date ?? b.due_date).localeCompare(a.paid_date ?? a.due_date)),
      visits: data.attendance.filter((a) => a.member_id === m.id).sort((a, b) => b.check_in.localeCompare(a.check_in)).slice(0, 100),
    };
  }
  async trainerHome(): Promise<TrainerHome> {
    const data = await this.src.loadAll();
    const t = demoTrainer(data);
    if (!t) throw new Error('The demo gym has no trainers. Reset the demo data to continue.');
    return {
      gym: card(data),
      trainer: { name: t.name, specialty: t.specialty },
      classes: data.classes
        .filter((c) => c.trainer_id === t.id)
        .map((c) => ({
          ...c,
          people: data.bookings
            .filter((b) => b.class_id === c.id)
            .map((b) => data.members.find((m) => m.id === b.member_id)?.full_name ?? 'Member')
            .sort(),
        }))
        .sort(byStart),
    };
  }
  async book(classId: string) {
    const { data, m } = await this.me();
    const c = data.classes.find((x) => x.id === classId);
    const problem = accessProblem(m);
    if (!c) throw new Error('Class not found.');
    if (problem) throw new Error('Your membership is not active. Please talk to the front desk.');
    if (started(c)) throw new Error('This class has already started.');
    if (m.expiry_date < c.class_date) throw new Error('Your membership ends before this class. Renew it first.');
    if (data.bookings.filter((b) => b.class_id === classId).length >= c.capacity) throw new Error('Class is full.');
    await this.src.insert('bookings', { id: newId(), class_id: classId, member_id: m.id, created_at: new Date().toISOString() });
    await this.log('booking', `${m.full_name} booked ${c.name}`);
  }
  async cancelBooking(id: string) {
    const { data, m } = await this.me();
    const c = data.classes.find((x) => x.id === data.bookings.find((b) => b.id === id)?.class_id);
    if (c && started(c)) throw new Error('This class has already started.');
    await this.src.remove('bookings', id);
    await this.log('booking', `${m.full_name} cancelled their place in ${c?.name ?? 'a class'}`);
  }
  async issueCode(): Promise<CheckinCode> {
    const { m } = await this.me();
    const problem = accessProblem(m);
    if (problem) throw new Error('Your membership is not active. Please talk to the front desk.');
    const alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
    const c = [...crypto.getRandomValues(new Uint8Array(8))].map((b) => alphabet[b & 31]).join('');
    const code = `${c.slice(0, 4)}-${c.slice(4)}`;
    localStorage.setItem(CODES_KEY, JSON.stringify([...readCodes(), { code, member_id: m.id, expires: Date.now() + 60_000 }]));
    return { code, seconds: 60 };
  }
  async isCheckedIn() {
    const { data, m } = await this.me();
    return !!activeVisit(data.attendance, m.id);
  }
  async billing(action: string) {
    if (action === 'status') return { enabled: false };
    throw new Error('Online payment is off in the demo.');
  }
}
