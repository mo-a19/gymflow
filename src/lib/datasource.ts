import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { GymData, GymSettings, Invite, Member, RowOf, Staff, TableName } from './types';
import { emptySettings } from './defaults';
import { callBilling } from './portal';

export interface InviteInput {
  kind: Invite['kind'];
  member_id?: string;
  trainer_id?: string;
  email?: string;
  full_name?: string;
}
const inviteLink = (token: string) => `${window.location.origin}/join/${token}`;

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
export const supabaseConfigured = Boolean(url && anonKey);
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

/**
 * The gym's data in Supabase Postgres, protected by row-level security.
 * Business rules live in the store (and are also enforced by database triggers/constraints).
 */
export class SupabaseSource {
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
  /** Extends a membership by the length of a plan, counted from the later of today and the current expiry date. */
  async renew(memberId: string, planId: string | null) {
    return fromDb<Member>(await this.rpc('renew_membership', { p_member_id: memberId, p_plan_id: planId }));
  }
  /** Uses up a QR code and checks the member in. */
  checkInWithCode(code: string) {
    return this.rpc<{ full_name: string }>('checkin_with_code', { p_code: code.replace(/^gymflow:/i, '') });
  }
  /** Returns the link to send to the person. */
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
