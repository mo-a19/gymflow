/** Row types mirror the Supabase tables in supabase/migrations (snake_case on purpose). */
export type MemberStatus = 'active' | 'inactive' | 'archived';
export type EffectiveStatus = 'active' | 'expiring' | 'expired' | 'inactive' | 'archived';
export type PaymentStatus = 'paid' | 'pending' | 'failed';
export type PaymentMethod = 'cash' | 'card' | 'bank_transfer' | 'other' | 'online';
export type Role = 'owner' | 'front_desk' | 'trainer' | 'member';

export interface Plan {
  id: string;
  name: string;
  price: number;
  duration_months: number;
  description: string;
  active: boolean;
  created_at: string;
}
export interface Member {
  id: string;
  full_name: string;
  email: string;
  phone: string;
  plan_id: string | null;
  join_date: string; // yyyy-mm-dd
  expiry_date: string;
  status: MemberStatus;
  notes: string;
  created_at: string;
  /** The login that belongs to this member. Set by the database when an invite is accepted. */
  user_id?: string | null;
}
export interface Trainer {
  id: string;
  name: string;
  specialty: string;
  email: string;
  active: boolean;
  created_at: string;
}
export interface GymClass {
  id: string;
  name: string;
  trainer_id: string | null;
  class_date: string;
  start_time: string; // HH:MM
  end_time: string;
  capacity: number;
  location: string;
  description: string;
  status: 'scheduled' | 'cancelled';
  created_at: string;
}
export interface Booking {
  id: string;
  class_id: string;
  member_id: string;
  created_at: string;
}
export interface Attendance {
  id: string;
  member_id: string;
  check_in: string; // ISO timestamp
  check_out: string | null;
}
export interface Payment {
  id: string;
  member_id: string;
  plan_id: string | null;
  amount: number;
  status: PaymentStatus;
  method: PaymentMethod;
  due_date: string;
  paid_date: string | null;
  reference: string;
  notes: string;
  created_at: string;
}
export interface Activity {
  id: string;
  kind: 'member' | 'payment' | 'checkin' | 'checkout' | 'class' | 'booking' | 'plan' | 'settings';
  message: string;
  created_at: string;
}
export interface DayHours {
  open: string;
  close: string;
  closed: boolean;
}
export const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
export type Weekday = (typeof WEEKDAYS)[number];
export interface GymSettings {
  gym_name: string;
  logo_url: string | null;
  business_email: string;
  phone: string;
  address: string;
  currency: string;
  hours: Record<Weekday, DayHours>;
  admin_name: string;
  timezone: string;
}
export interface Staff {
  id: string;
  user_id: string;
  email: string;
  full_name: string;
  role: 'front_desk' | 'trainer';
  trainer_id: string | null;
  active: boolean;
  created_at: string;
}
export interface Invite {
  id: string;
  kind: 'member' | 'front_desk' | 'trainer';
  member_id: string | null;
  trainer_id: string | null;
  full_name: string;
  email: string;
  expires_at: string;
  accepted_at: string | null;
  created_at: string;
}
/** Automatic monthly renewal through Stripe. */
export interface Subscription {
  member_id: string;
  plan_id: string | null;
  status: string;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
}

export interface GymData {
  settings: GymSettings;
  plans: Plan[];
  members: Member[];
  trainers: Trainer[];
  classes: GymClass[];
  bookings: Booking[];
  attendance: Attendance[];
  payments: Payment[];
  activity: Activity[];
  staff: Staff[];
  invites: Invite[];
  subscriptions: Subscription[];
}
export type TableName = Exclude<keyof GymData, 'settings' | 'staff' | 'invites' | 'subscriptions'>;
export type RowOf<T extends TableName> = GymData[T][number];
