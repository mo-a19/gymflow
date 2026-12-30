import type { Attendance, EffectiveStatus, GymClass, GymData, Member, Payment } from './types';
import { isoDay, monthKey } from './utils';

export const today = () => isoDay(new Date());
export const EXPIRING_DAYS = 7;

/** Days from today until a yyyy-mm-dd date (negative = in the past). */
export function daysUntil(date: string, from = today()) {
  return Math.round((Date.parse(date + 'T00:00:00') - Date.parse(from + 'T00:00:00')) / 86400000);
}

export function addMonthsIso(date: string, months: number) {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const target = new Date(y, m - 1 + months, 1);
  const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(d, last));
  return isoDay(target);
}

export function effectiveStatus(m: Member, on = today()): EffectiveStatus {
  if (m.status === 'archived') return 'archived';
  if (m.status === 'inactive') return 'inactive';
  const left = daysUntil(m.expiry_date, on);
  if (left < 0) return 'expired';
  if (left <= EXPIRING_DAYS) return 'expiring';
  return 'active';
}

/** Can this member use the gym (check in / book) right now? Returns a reason when not. */
export function accessProblem(m: Member | undefined): string | null {
  if (!m) return 'Member not found.';
  const s = effectiveStatus(m);
  if (s === 'archived') return `${m.full_name} is archived.`;
  if (s === 'inactive') return `${m.full_name}'s membership is inactive.`;
  if (s === 'expired') return `${m.full_name}'s membership expired on ${m.expiry_date}. Renew it before checking in.`;
  return null;
}

export type PayState = 'paid' | 'pending' | 'overdue' | 'failed';
export function paymentState(p: Pick<Payment, 'status' | 'due_date'>, on = today()): PayState {
  if (p.status === 'paid' || p.status === 'failed') return p.status;
  return p.due_date < on ? 'overdue' : 'pending';
}

export const activeVisit = (attendance: Attendance[], memberId: string) => attendance.find((a) => a.member_id === memberId && !a.check_out);

export function classStart(c: GymClass) {
  return new Date(`${c.class_date}T${c.start_time}`);
}
export const isUpcoming = (c: GymClass) => new Date(`${c.class_date}T${c.end_time}`) >= new Date();

/** Revenue = completed (paid) payments, grouped by month of paid_date. */
export function revenueByMonth(payments: Payment[], months: string[]) {
  const map = new Map(months.map((m) => [m, 0]));
  for (const p of payments) if (p.status === 'paid' && p.paid_date) {
    const k = monthKey(p.paid_date + 'T00:00:00');
    if (map.has(k)) map.set(k, map.get(k)! + p.amount);
  }
  return months.map((m) => ({ month: m, revenue: Math.round(map.get(m)! * 100) / 100 }));
}

export function checkinsByDay(attendance: Attendance[], days: string[]) {
  const map = new Map(days.map((d) => [d, 0]));
  for (const a of attendance) {
    const d = isoDay(new Date(a.check_in));
    if (map.has(d)) map.set(d, map.get(d)! + 1);
  }
  return days.map((d) => ({ day: d, checkins: map.get(d)! }));
}

export function dashboardStats(data: GymData) {
  const t = today();
  const nonArchived = data.members.filter((m) => m.status !== 'archived');
  const statuses = nonArchived.map((m) => effectiveStatus(m, t));
  const thisMonth = monthKey(new Date());
  const lastMonthDate = new Date();
  lastMonthDate.setDate(1);
  lastMonthDate.setMonth(lastMonthDate.getMonth() - 1);
  const lastMonth = monthKey(lastMonthDate);
  const rev = (k: string) => data.payments.filter((p) => p.status === 'paid' && p.paid_date && monthKey(p.paid_date + 'T00:00:00') === k).reduce((s, p) => s + p.amount, 0);
  const revenue = rev(thisMonth);
  const prevRevenue = rev(lastMonth);
  return {
    totalMembers: nonArchived.length,
    activeMemberships: statuses.filter((s) => s === 'active' || s === 'expiring').length,
    expiring: nonArchived.filter((m) => effectiveStatus(m, t) === 'expiring').sort((a, b) => a.expiry_date.localeCompare(b.expiry_date)),
    expired: statuses.filter((s) => s === 'expired').length,
    monthlyRevenue: revenue,
    revenueDelta: prevRevenue > 0 ? ((revenue - prevRevenue) / prevRevenue) * 100 : null,
    todayCheckins: data.attendance.filter((a) => isoDay(new Date(a.check_in)) === t).length,
    inGymNow: data.attendance.filter((a) => !a.check_out && isoDay(new Date(a.check_in)) === t).length,
    pendingAmount: data.payments.filter((p) => p.status === 'pending').reduce((s, p) => s + p.amount, 0),
    overdueCount: data.payments.filter((p) => paymentState(p, t) === 'overdue').length,
  };
}
