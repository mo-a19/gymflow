import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { GymData, GymSettings, RowOf, TableName } from './types';
import { generateDemoData, emptySettings } from './seed';

/**
 * Two interchangeable back ends behind one small interface:
 *  - DemoSource: fictional data kept in this browser's localStorage (no setup needed)
 *  - SupabaseSource: the admin's real data in Supabase Postgres, protected by RLS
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
}

/* ------------------------------------------------------------------ demo (localStorage) */
const DEMO_KEY = 'gymflow:demo:v1';

export class DemoSource implements DataSource {
  mode = 'demo' as const;
  private data: GymData;
  constructor() {
    let d: GymData | null = null;
    try {
      const raw = localStorage.getItem(DEMO_KEY);
      if (raw) d = JSON.parse(raw);
    } catch {
      d = null;
    }
    this.data = d ?? generateDemoData();
    this.persist();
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
    return structuredClone(this.data);
  }
  async insert<T extends TableName>(table: T, row: RowOf<T>) {
    (this.data[table] as RowOf<T>[]).unshift(row);
    this.persist();
    return row;
  }
  async insertMany<T extends TableName>(table: T, rows: RowOf<T>[]) {
    (this.data[table] as RowOf<T>[]).unshift(...rows);
    this.persist();
  }
  async update<T extends TableName>(table: T, id: string, patch: Partial<RowOf<T>>) {
    const list = this.data[table] as RowOf<T>[];
    const i = list.findIndex((r) => r.id === id);
    if (i < 0) throw new Error('Record not found.');
    list[i] = { ...list[i]!, ...patch };
    this.persist();
    return list[i]!;
  }
  async remove(table: TableName, id: string) {
    (this.data[table] as { id: string }[]) = (this.data[table] as { id: string }[]).filter((r) => r.id !== id);
    if (table === 'classes') this.data.bookings = this.data.bookings.filter((b) => b.class_id !== id);
    if (table === 'members') {
      for (const t of ['bookings', 'attendance', 'payments'] as const) (this.data[t] as { member_id: string }[]) = (this.data[t] as { member_id: string }[]).filter((r) => r.member_id !== id);
    }
    this.persist();
  }
  async saveSettings(s: GymSettings) {
    this.data.settings = s;
    this.persist();
    return s;
  }
}

/* ------------------------------------------------------------------ supabase */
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
    return new Error('This record already exists.');
  }
  if (e?.code === '23514') return new Error('Some values are invalid. Please check the form.');
  if (e?.code === '42501' || /row-level security/i.test(msg)) return new Error('You do not have permission to change this record.');
  if (/Failed to fetch|NetworkError/i.test(msg)) return new Error('Could not reach the server. Check your connection and try again.');
  return new Error(msg);
}

export class SupabaseSource implements DataSource {
  mode = 'supabase' as const;
  constructor(private sb: SupabaseClient) {}

  async loadAll(): Promise<GymData> {
    const tables: TableName[] = ['plans', 'members', 'trainers', 'classes', 'bookings', 'attendance', 'payments', 'activity'];
    const [settingsRes, ...res] = await Promise.all([
      this.sb.from('gym_settings').select('*').maybeSingle(),
      ...tables.map((t) => {
        const q = this.sb.from(t).select('*');
        if (t === 'activity') return q.order('created_at', { ascending: false }).limit(100);
        if (t === 'attendance') return q.order('check_in', { ascending: false }).limit(5000);
        return q.order('created_at', { ascending: false });
      }),
    ]);
    if (settingsRes.error) throw friendlyDbError(settingsRes.error);
    const data = { settings: settingsRes.data ? normaliseSettings(settingsRes.data) : emptySettings() } as GymData;
    res.forEach((r, i) => {
      if (r.error) throw friendlyDbError(r.error);
      (data as unknown as Record<string, unknown>)[tables[i]!] = (r.data ?? []).map(fromDb);
    });
    if (!settingsRes.data) await this.saveSettings(data.settings);
    return data;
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
