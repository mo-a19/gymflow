import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { GymData, GymSettings, Invite, Member, RowOf, Staff, TableName } from './types';
import { generateDemoData, emptySettings, newId } from './seed';
import { accessProblem, activeVisit, addMonthsIso, today } from './logic';
import { callBilling, takeDemoCode } from './portal';

/**
 * Two interchangeable back ends behind one small interface:
 *  - DemoSource: fictional data kept in this browser's localStorage (no setup needed)
 *  - SupabaseSource: the gym's real data in Supabase Postgres, protected by RLS
 * Business rules live in the store (and are also enforced by database triggers/constraints).
 */
export interface DataSource {
  mode: 'demo' | 'supabase';
  loadAll(): Promise<GymData>;
  insert<T extends TableName>(table: T, row: RowOf<T>): Promise<RowOf<T>>;
  insertMany<T extends TableName>(table: T, rows: RowOf<T>[]): Promise<void>;
  update<T extends TableName>(table: T, id: string, patch: Partial<RowOf<T>>): Promise<RowOf<T>>;
  remove(table: TableName, id: string): Promise<void>;
  saveSettings(s: GymSettings): Promise<GymSettings>;
  /** Extends a membership by the length of a plan, counted from the later of today and the current expiry date. */
  renew(memberId: string, planId: string | null): Promise<Member>;
  /** Uses up a QR code and checks the member in. */
  checkInWithCode(code: string): Promise<{ full_name: string }>;
  /** Returns the link to send to the person. */
  invite(i: InviteInput): Promise<string>;
  cancelInvite(id: string): Promise<void>;
  updateStaff(id: string, patch: Partial<Pick<Staff, 'active' | 'full_name'>>): Promise<void>;
  unlinkMember(memberId: string): Promise<void>;
  stopRenewal(memberId: string): Promise<void>;
}
export interface InviteInput {
  kind: Invite['kind'];
  member_id?: string;
  trainer_id?: string;
  email?: string;
  full_name?: string;
}
const inviteLink = (token: string) => `${window.location.origin}/join/${token}`;

/* ------------------------------------------------------------------ demo (localStorage) */
export const DEMO_KEY = 'gymflow:demo:v2';

export class DemoSource implements DataSource {
  mode = 'demo' as const;
  private data: GymData;
  constructor() {
    const saved = DemoSource.read();
    this.data = saved ?? generateDemoData();
    if (!saved) this.persist();
  }
  private static read(): GymData | null {
    try {
      return JSON.parse(localStorage.getItem(DEMO_KEY) ?? 'null');
    } catch {
      return null;
    }
  }
  /** Another tab (or another demo login) may have changed something since we last looked. */
  private fresh() {
    this.data = DemoSource.read() ?? this.data;
  }
  private persist() {
    try {
      localStorage.setItem(DEMO_KEY, JSON.stringify(this.data));
    } catch (e) {
      throw new Error('Browser storage is full or unavailable. Changes could not be saved.');
    }
  }
  static reset() {
    localStorage.removeItem(DEMO_KEY);
  }
  async loadAll() {
    this.fresh();
    return structuredClone(this.data);
  }
  async insert<T extends TableName>(table: T, row: RowOf<T>) {
    this.fresh();
    (this.data[table] as RowOf<T>[]).unshift(row);
    this.persist();
    return row;
  }
  async insertMany<T extends TableName>(table: T, rows: RowOf<T>[]) {
    this.fresh();
    (this.data[table] as RowOf<T>[]).unshift(...rows);
    this.persist();
  }
  async update<T extends TableName>(table: T, id: string, patch: Partial<RowOf<T>>) {
    this.fresh();
    const list = this.data[table] as RowOf<T>[];
    const i = list.findIndex((r) => r.id === id);
    if (i < 0) throw new Error('Record not found.');
    list[i] = { ...list[i]!, ...patch };
    this.persist();
    return list[i]!;
  }
  async remove(table: TableName, id: string) {
    this.fresh();
    (this.data[table] as { id: string }[]) = (this.data[table] as { id: string }[]).filter((r) => r.id !== id);
    if (table === 'classes') this.data.bookings = this.data.bookings.filter((b) => b.class_id !== id);
    if (table === 'members') {
      for (const t of ['bookings', 'attendance', 'payments'] as const) (this.data[t] as { member_id: string }[]) = (this.data[t] as { member_id: string }[]).filter((r) => r.member_id !== id);
    }
    this.persist();
  }
  async saveSettings(s: GymSettings) {
    this.fresh();
    this.data.settings = s;
    this.persist();
    return s;
  }
  async renew(memberId: string, planId: string | null) {
    this.fresh();
    const m = this.data.members.find((x) => x.id === memberId);
    const plan = this.data.plans.find((p) => p.id === (planId ?? m?.plan_id));
    if (!m) throw new Error('Member not found.');
    if (!plan) throw new Error('Plan not found.');
    const base = m.expiry_date >= today() ? m.expiry_date : today();
    return this.update('members', memberId, { expiry_date: addMonthsIso(base, plan.duration_months), plan_id: plan.id, status: m.status === 'archived' ? 'archived' : 'active' });
  }
  async checkInWithCode(code: string) {
    this.fresh();
    const id = takeDemoCode(code); // works once, so read it once
    const m = this.data.members.find((x) => x.id === id);
    const problem = accessProblem(m);
    if (!m || problem) throw new Error(problem ?? 'Member not found.');
    if (activeVisit(this.data.attendance, m.id)) throw new Error(`${m.full_name} is already checked in`);
    const now = new Date().toISOString();
    await this.insert('attendance', { id: newId(), member_id: m.id, check_in: now, check_out: null });
    await this.insert('activity', { id: newId(), kind: 'checkin', message: `${m.full_name} checked in with a QR code`, created_at: now });
    return { full_name: m.full_name };
  }
  async invite(i: InviteInput) {
    this.fresh();
    const target = i.kind === 'member' ? this.data.members.find((m) => m.id === i.member_id) : i.kind === 'trainer' ? this.data.trainers.find((t) => t.id === i.trainer_id) : null;
    const email = (i.email || target?.email || '').trim().toLowerCase();
    if (!email) throw new Error('Enter a valid email address');
    if (i.kind !== 'member' && this.data.staff.some((s) => s.email === email && s.active)) throw new Error('This person already has a staff login');
    const full_name = i.full_name || (target && ('full_name' in target ? target.full_name : target.name)) || email;
    this.data.invites = this.data.invites.filter((x) => x.accepted_at || x.email !== email || x.kind !== i.kind);
    this.data.invites.unshift({ id: newId(), kind: i.kind, member_id: i.member_id ?? null, trainer_id: i.trainer_id ?? null, full_name, email, expires_at: new Date(Date.now() + 7 * 86400000).toISOString(), accepted_at: null, created_at: new Date().toISOString() });
    this.persist();
    return inviteLink('demo-' + newId().slice(0, 8));
  }
  async cancelInvite(id: string) {
    this.fresh();
    this.data.invites = this.data.invites.filter((x) => x.id !== id);
    this.persist();
  }
  async updateStaff(id: string, patch: Partial<Pick<Staff, 'active' | 'full_name'>>) {
    this.fresh();
    this.data.staff = this.data.staff.map((s) => (s.id === id ? { ...s, ...patch } : s));
    this.persist();
  }
  async unlinkMember(memberId: string) {
    await this.update('members', memberId, { user_id: null });
  }
  async stopRenewal() {
    throw new Error('Online payment is off in the demo.');
  }
}

/* ------------------------------------------------------------------ supabase */
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
export const supabaseConfigured = Boolean(url && anonKey);
/** True when this page was opened from a link in an email (confirm, new password). Read before Supabase cleans the address. */
export const openedFromEmail = /[#&?](access_token|code|error_code)=/.test(window.location.hash + window.location.search);
export const supabase: SupabaseClient | null = supabaseConfigured ? createClient(url!, anonKey!, { auth: { persistSession: true, autoRefreshToken: true } }) : null;

/** Turn Postgres / PostgREST errors into messages an admin can act on. */
export function friendlyDbError(e: { message?: string; code?: string } | null): Error {
  const msg = e?.message ?? 'Unknown database error';
  if (e?.code === '23505') {
    if (/attendance_one_active/.test(msg)) return new Error('This member is already checked in.');
    if (/members_email_unique/.test(msg)) return new Error('A member with this email already exists.');
    if (/bookings_unique|already booked/.test(msg)) return new Error('This member is already booked for this class.');
    if (/already/.test(msg)) return new Error(msg);
    return new Error('This record already exists.');
  }
  if (e?.code === '23514') return new Error('Some values are invalid. Please check the form.');
  if (/row-level security|permission denied/i.test(msg)) return new Error('You do not have permission to change this record.');
  if (/Failed to fetch|NetworkError/i.test(msg)) return new Error('Could not reach the server. Check your connection and try again.');
  return new Error(msg);
}

export class SupabaseSource implements DataSource {
  mode = 'supabase' as const;
  constructor(private sb: SupabaseClient) {}

  async loadAll(): Promise<GymData> {
    const lists: [keyof GymData, string, string, number][] = [
      ['plans', '*', 'created_at', Infinity],
      ['members', '*', 'created_at', Infinity],
      ['trainers', '*', 'created_at', Infinity],
      ['classes', '*', 'created_at', Infinity],
      ['bookings', '*', 'created_at', Infinity],
      ['attendance', '*', 'check_in', 5000],
      ['payments', '*', 'created_at', Infinity],
      ['activity', '*', 'created_at', 100],
      ['staff', '*', 'created_at', Infinity],
      ['invites', 'id,kind,member_id,trainer_id,full_name,email,expires_at,accepted_at,created_at', 'created_at', 200],
      ['subscriptions', 'member_id,plan_id,status,current_period_end,cancel_at_period_end', 'member_id', Infinity],
    ];
    const [settings, ...rows] = await Promise.all([this.sb.from('gym_settings').select('*').maybeSingle(), ...lists.map(([t, cols, by, max]) => this.all(t === 'subscriptions' ? 'member_subscriptions' : t, cols, by, max))]);
    if (settings.error) throw friendlyDbError(settings.error);
    const data = { settings: settings.data ? normaliseSettings(settings.data) : emptySettings() } as GymData;
    rows.forEach((r, i) => ((data as unknown as Record<string, unknown>)[lists[i]![0]] = r.map(fromDb)));
    return data;
  }
  /** The API sends at most 1000 rows at a time, so ask until everything is here. */
  private async all(table: string, cols: string, by: string, max: number) {
    const out: Record<string, unknown>[] = [];
    const size = Math.min(1000, max);
    for (;;) {
      let q = this.sb.from(table).select(cols).order(by, { ascending: false });
      if (table !== 'member_subscriptions') q = q.order('id');
      const { data, error } = await q.range(out.length, out.length + size - 1);
      if (error) throw friendlyDbError(error);
      out.push(...(data as unknown as Record<string, unknown>[]));
      if (data.length < size || out.length >= max) return out;
    }
  }
  private async rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
    const { data, error } = await this.sb.rpc(fn, args);
    if (error) throw friendlyDbError(error);
    return data as T;
  }
  async renew(memberId: string, planId: string | null) {
    return fromDb<Member>(await this.rpc('renew_membership', { p_member_id: memberId, p_plan_id: planId }));
  }
  checkInWithCode(code: string) {
    return this.rpc<{ full_name: string }>('checkin_with_code', { p_code: code.replace(/^gymflow:/i, '') });
  }
  async invite(i: InviteInput) {
    return inviteLink(await this.rpc<string>('create_invite', { p_kind: i.kind, p_member_id: i.member_id ?? null, p_trainer_id: i.trainer_id ?? null, p_email: i.email ?? null, p_name: i.full_name ?? null }));
  }
  async cancelInvite(id: string) {
    await this.rpc('cancel_invite', { p_id: id });
  }
  async updateStaff(id: string, patch: Partial<Pick<Staff, 'active' | 'full_name'>>) {
    const { error } = await this.sb.from('staff').update(patch).eq('id', id);
    if (error) throw friendlyDbError(error);
  }
  async unlinkMember(memberId: string) {
    await this.rpc('unlink_member', { p_member_id: memberId });
  }
  async stopRenewal(memberId: string) {
    await callBilling(this.sb, 'cancel', memberId);
  }
  async insert<T extends TableName>(table: T, row: RowOf<T>) {
    const { data, error } = await this.sb.from(table).insert(row).select().single();
    if (error) throw friendlyDbError(error);
    return fromDb(data) as RowOf<T>;
  }
  async insertMany<T extends TableName>(table: T, rows: RowOf<T>[]) {
    for (let i = 0; i < rows.length; i += 500) {
      const { error } = await this.sb.from(table).insert(rows.slice(i, i + 500));
      if (error) throw friendlyDbError(error);
    }
  }
  async update<T extends TableName>(table: T, id: string, patch: Partial<RowOf<T>>) {
    const { data, error } = await this.sb.from(table).update(patch as never).eq('id', id).select().single();
    if (error) throw friendlyDbError(error);
    return fromDb(data) as RowOf<T>;
  }
  async remove(table: TableName, id: string) {
    const { error } = await this.sb.from(table).delete().eq('id', id);
    if (error) throw friendlyDbError(error);
  }
  async saveSettings(s: GymSettings) {
    const { data, error } = await this.sb.from('gym_settings').upsert(s).select().single();
    if (error) throw friendlyDbError(error);
    return normaliseSettings(data);
  }
}

/** Postgres returns numerics as strings and times as HH:MM:SS. */
function fromDb<T>(row: Record<string, unknown>): T {
  const out: Record<string, unknown> = { ...row };
  delete out.owner_id;
  for (const k of ['price', 'amount']) if (typeof out[k] === 'string') out[k] = Number(out[k]);
  for (const k of ['start_time', 'end_time']) if (typeof out[k] === 'string') out[k] = (out[k] as string).slice(0, 5);
  return out as T;
}
function normaliseSettings(row: Record<string, unknown>): GymSettings {
  const base = emptySettings();
  const r = fromDb<Partial<GymSettings>>(row);
  delete (r as Record<string, unknown>).updated_at;
  return { ...base, ...r, hours: { ...base.hours, ...(r.hours ?? {}) } } as GymSettings;
}
