/**
 * Fictional demo data. Every name, email and payment here is made up.
 * Dates are generated relative to "today" so the dashboard always looks current.
 * Deterministic (seeded RNG) so every visitor sees the same demo gym.
 */
import type { Activity, Attendance, Booking, GymClass, GymData, GymSettings, Member, Payment, Plan, Staff, Trainer } from './types';
import { addMonthsIso, today } from './logic';
import { isoDay } from './utils';

export const newId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
      });

function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const browserTimezone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
};

export const defaultSettings = (): GymSettings => ({
  gym_name: 'Iron Pulse Fitness',
  logo_url: null,
  business_email: 'hello@ironpulse.example',
  phone: '+1 (555) 014-2290',
  address: '214 Harbor Street, Springfield',
  currency: 'USD',
  admin_name: 'Jordan Blake',
  timezone: browserTimezone(),
  hours: {
    mon: { open: '06:00', close: '22:00', closed: false },
    tue: { open: '06:00', close: '22:00', closed: false },
    wed: { open: '06:00', close: '22:00', closed: false },
    thu: { open: '06:00', close: '22:00', closed: false },
    fri: { open: '06:00', close: '21:00', closed: false },
    sat: { open: '08:00', close: '18:00', closed: false },
    sun: { open: '09:00', close: '14:00', closed: false },
  },
});

export const emptySettings = (): GymSettings => ({ ...defaultSettings(), gym_name: 'My Gym', business_email: '', phone: '', address: '', admin_name: '' });

const FIRST = ['Ava', 'Liam', 'Maya', 'Noah', 'Zara', 'Ethan', 'Leila', 'Omar', 'Sofia', 'Lucas', 'Hana', 'Mateo', 'Priya', 'Daniel', 'Chloe', 'Yusuf', 'Grace', 'Ryan', 'Amara', 'Kai', 'Elena', 'Jamal', 'Nora', 'Tariq', 'Isla', 'Marcus', 'Aisha', 'Felix', 'Mila', 'Diego'];
const LAST = ['Thompson', 'Okafor', 'Chen', 'Rivera', 'Malik', 'Novak', 'Haddad', 'Fischer', 'Patel', 'Moreau', 'Kowalski', 'Santos', 'Ibrahim', 'Larsen', 'Nguyen', 'Brooks', 'Reyes', 'Kaur', 'Adeyemi', 'Lindqvist', 'Rossi', 'Mensah', 'Farouk', 'Bennett', 'Sato', 'Duarte', 'Hassan', 'Becker', 'Petrov', 'Ortega'];

export function generateDemoData(): GymData {
  const r = rng(20260601);
  const t = today();
  const now = Date.now();
  const ts = (d: string, hh: number, mm: number) => new Date(`${d}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00`).toISOString();
  const dayOffset = (n: number) => isoDay(new Date(new Date(t + 'T12:00:00').getTime() + n * 86400000));
  const created = new Date(now - 200 * 86400000).toISOString();

  const plans: Plan[] = [
    { id: newId(), name: 'Basic', price: 29, duration_months: 1, description: 'Gym floor access during staffed hours. Locker room included.', active: true, created_at: created },
    { id: newId(), name: 'Premium', price: 59, duration_months: 1, description: 'Unlimited gym access, all group classes and one monthly coaching session.', active: true, created_at: created },
    { id: newId(), name: 'Annual', price: 549, duration_months: 12, description: 'Twelve months of Premium benefits at a discount of about 22% versus monthly.', active: true, created_at: created },
  ];

  const trainers: Trainer[] = [
    ['Coach Rafael Ortiz', 'Strength & Conditioning'],
    ['Sienna Walsh', 'Yoga & Mobility'],
    ['Marcus Reid', 'HIIT & Boxing'],
    ['Priya Desai', 'Pilates & Core'],
    ['Tom Becker', 'Spin & Endurance'],
  ].map(([name, specialty]) => ({ id: newId(), name: name!, specialty: specialty!, email: `${name!.split(' ').at(-1)!.toLowerCase()}@ironpulse.example`, active: true, created_at: created }));

  // 30 members with a realistic spread of statuses
  const members: Member[] = FIRST.map((first, i) => {
    const plan = i % 5 === 0 ? plans[2]! : i % 2 === 0 ? plans[1]! : plans[0]!;
    let expiry: string;
    let join: string;
    if (i < 4) expiry = dayOffset(1 + i * 2); // expiring within 7 days
    else if (i < 7) expiry = dayOffset(-(3 + i * 4)); // expired
    else expiry = dayOffset(8 + Math.floor(r() * (plan.duration_months * 30)));
    join = addMonthsIso(expiry, -plan.duration_months * (plan.duration_months === 1 ? 2 + Math.floor(r() * 11) : 1 + Math.floor(r() * 2)));
    if (join > t) join = dayOffset(-5);
    const status = i === 27 ? 'archived' : i === 28 ? 'inactive' : 'active';
    return {
      id: newId(),
      full_name: `${first} ${LAST[i]}`,
      email: `${first.toLowerCase()}.${LAST[i]!.toLowerCase()}@example.com`,
      phone: `+1 555 ${String(100 + Math.floor(r() * 899))} ${String(1000 + Math.floor(r() * 8999))}`,
      plan_id: plan.id,
      join_date: join,
      expiry_date: expiry,
      status,
      notes: '',
      created_at: new Date(join + 'T09:00:00').toISOString(),
    } as Member;
  });

  // Payments: one per billing period over the last ~12 months (paid), plus pending/overdue
  const payments: Payment[] = [];
  const sixMonthsAgo = dayOffset(-365);
  members.forEach((m, i) => {
    const plan = plans.find((p) => p.id === m.plan_id)!;
    let period = m.join_date;
    while (period <= t && period < m.expiry_date) {
      if (period >= sixMonthsAgo) {
        const paid = isoDay(new Date(new Date(period + 'T12:00:00').getTime() + Math.floor(r() * 3) * 86400000));
        payments.push({
          id: newId(),
          member_id: m.id,
          plan_id: plan.id,
          amount: plan.price,
          status: 'paid',
          method: (['card', 'cash', 'bank_transfer'] as const)[Math.floor(r() * 3)]!,
          due_date: period,
          paid_date: paid > t ? t : paid,
          reference: `DEMO-${1000 + payments.length}`,
          notes: '',
          created_at: new Date(period + 'T10:00:00').toISOString(),
        });
      }
      period = addMonthsIso(period, plan.duration_months);
    }
    // renewals awaiting payment
    if (i < 4) payments.push({ id: newId(), member_id: m.id, plan_id: plan.id, amount: plan.price, status: 'pending', method: 'card', due_date: m.expiry_date, paid_date: null, reference: `DEMO-${1000 + payments.length}`, notes: 'Renewal', created_at: new Date().toISOString() });
    if (i >= 4 && i < 7) payments.push({ id: newId(), member_id: m.id, plan_id: plan.id, amount: plan.price, status: 'pending', method: 'cash', due_date: m.expiry_date, paid_date: null, reference: `DEMO-${1000 + payments.length}`, notes: 'Renewal overdue', created_at: new Date(m.expiry_date + 'T10:00:00').toISOString() });
  });

  // Attendance: last 30 days for active members (only on days their membership was valid)
  const attendance: Attendance[] = [];
  const usable = members.filter((m) => m.status === 'active');
  for (let d = 30; d >= 1; d--) {
    const day = dayOffset(-d);
    const weekend = [0, 6].includes(new Date(day + 'T12:00:00').getDay());
    for (const m of usable) {
      if (day < m.join_date || day > m.expiry_date) continue;
      if (r() > (weekend ? 0.18 : 0.34)) continue;
      const hh = 6 + Math.floor(r() * 14);
      const mm = Math.floor(r() * 60);
      const inTs = ts(day, hh, mm);
      attendance.push({ id: newId(), member_id: m.id, check_in: inTs, check_out: new Date(new Date(inTs).getTime() + (45 + Math.floor(r() * 60)) * 60000).toISOString() });
    }
  }
  // Today: a few completed visits and a few people currently in the gym
  const valid = usable.filter((m) => m.expiry_date >= t);
  valid.slice(7, 15).forEach((m, i) => {
    const minutesAgo = 20 + i * 25;
    const inTime = new Date(now - minutesAgo * 60000);
    if (isoDay(inTime) !== t) return; // just after midnight: skip
    const open = i < 3; // still in the gym
    attendance.push({ id: newId(), member_id: m.id, check_in: inTime.toISOString(), check_out: open ? null : new Date(inTime.getTime() + 15 * 60000).toISOString() });
  });

  // 10 upcoming classes across the next 12 days
  const classDefs: [string, number, string, string, number, string][] = [
    ['Morning HIIT', 2, '07:00', '07:45', 16, 'Studio A'],
    ['Vinyasa Flow', 1, '08:30', '09:30', 14, 'Yoga Room'],
    ['Strength Foundations', 0, '18:00', '19:00', 12, 'Gym Floor'],
    ['Power Spin', 4, '19:00', '19:45', 20, 'Spin Studio'],
    ['Core Pilates', 3, '12:15', '13:00', 10, 'Studio B'],
    ['Boxing Bootcamp', 2, '18:30', '19:30', 14, 'Studio A'],
    ['Mobility & Stretch', 1, '17:00', '17:45', 15, 'Yoga Room'],
    ['Olympic Lifting', 0, '10:00', '11:15', 8, 'Gym Floor'],
    ['Endurance Ride', 4, '07:30', '08:30', 20, 'Spin Studio'],
    ['Weekend Warrior Circuit', 2, '09:00', '10:00', 18, 'Studio A'],
  ];
  const classes: GymClass[] = classDefs.map(([name, tr, start, end, cap, loc], i) => ({
    id: newId(),
    name,
    trainer_id: trainers[tr]!.id,
    class_date: dayOffset(1 + Math.floor(i * 1.2)),
    start_time: start,
    end_time: end,
    capacity: cap,
    location: loc,
    description: '',
    status: 'scheduled',
    created_at: created,
  }));

  // Bookings: valid members only, never over capacity; Olympic Lifting is full
  const bookings: Booking[] = [];
  classes.forEach((c, i) => {
    const n = c.name === 'Olympic Lifting' ? c.capacity : Math.min(c.capacity - 2, 3 + Math.floor(r() * (c.capacity - 4)));
    const pool = [...valid].sort(() => r() - 0.5).slice(0, n);
    pool.forEach((m) => bookings.push({ id: newId(), class_id: c.id, member_id: m.id, created_at: new Date(now - (i + 1) * 3600000).toISOString() }));
  });

  const activity: Activity[] = [
    { kind: 'checkin', message: `${valid[7]?.full_name} checked in`, mins: 20 },
    { kind: 'payment', message: `Payment of $59.00 recorded for ${members[8]!.full_name}`, mins: 75 },
    { kind: 'booking', message: `${valid[2]?.full_name} booked Morning HIIT`, mins: 140 },
    { kind: 'member', message: `New member ${members[29]!.full_name} joined (Basic)`, mins: 300 },
    { kind: 'class', message: 'Class “Weekend Warrior Circuit” scheduled', mins: 1500 },
  ].map((a) => ({ id: newId(), kind: a.kind as Activity['kind'], message: a.message, created_at: new Date(now - a.mins * 60000).toISOString() }));

  // Logins that already exist in the demo gym
  members.forEach((m, i) => {
    if (i % 3 === 2) m.user_id = newId();
  });
  const staff: Staff[] = [
    { id: newId(), user_id: newId(), email: 'casey@ironpulse.example', full_name: 'Casey Monroe', role: 'front_desk', trainer_id: null, active: true, created_at: created },
    { id: newId(), user_id: newId(), email: trainers[2]!.email, full_name: trainers[2]!.name, role: 'trainer', trainer_id: trainers[2]!.id, active: true, created_at: created },
  ];

  return { settings: defaultSettings(), plans, members, trainers, classes, bookings, attendance, payments, activity, staff, invites: [], subscriptions: [] };
}
