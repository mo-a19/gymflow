/** What members and trainers see. It comes from the database functions in migration 0005. */
import type { SupabaseClient } from '@supabase/supabase-js';
import { friendlyDbError } from './datasource';
import type { DayHours, Member, PaymentMethod, PaymentStatus, Weekday } from './types';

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

export class Portal {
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
  /** Is this member in the gym right now? Asked while the code is on the screen. */
  async isCheckedIn() {
    const { data, error } = await this.sb.from('attendance').select('id').is('check_out', null).limit(1);
    if (error) throw friendlyDbError(error);
    return data.length > 0;
  }
  billing = (action: 'status' | 'checkout' | 'cancel' | 'resume', memberId?: string) => callBilling(this.sb, action, memberId);
}
