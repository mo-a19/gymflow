import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Activity as ActivityIcon, AlertCircle, ArrowRight, CalendarDays, CreditCard, DollarSign, ScanLine, Tags, UserCheck, UserPlus, Users } from 'lucide-react';
import { useGym } from '@/lib/store';
import { checkinsByDay, classStart, dashboardStats, isUpcoming, revenueByMonth } from '@/lib/logic';
import { addDays, isoDay, lastMonths, monthLabel, timeAgo, pluralize } from '@/lib/utils';
import type { Activity } from '@/lib/types';
import { PageHeader, StatCard } from '@/components/ui/data';
import { Avatar, Badge, Button, Card, CardHeader } from '@/components/ui/primitives';
import { fmtDay, fmtTime, useMoney } from '@/components/gym';

const ACT_ICON: Record<Activity['kind'], typeof Users> = {
  member: UserPlus,
  payment: CreditCard,
  checkin: ScanLine,
  checkout: ScanLine,
  class: CalendarDays,
  booking: CalendarDays,
  plan: Tags,
  settings: ActivityIcon,
};

export default function Dashboard() {
  const { data, mode, role, userName } = useGym();
  const owner = role === 'owner';
  const money = useMoney();
  const s = useMemo(() => dashboardStats(data), [data]);
  const months = useMemo(() => lastMonths(6), []);
  const revenue = useMemo(() => revenueByMonth(data.payments, months).map((r) => ({ ...r, label: monthLabel(r.month) })), [data.payments, months]);
  const days = useMemo(() => Array.from({ length: 14 }, (_, i) => isoDay(addDays(new Date(), i - 13))), []);
  const visits = useMemo(() => checkinsByDay(data.attendance, days).map((r) => ({ ...r, label: fmtDay(r.day, 'short') })), [data.attendance, days]);
  const upcoming = useMemo(
    () =>
      data.classes
        .filter((c) => c.status === 'scheduled' && isUpcoming(c))
        .sort((a, b) => classStart(a).getTime() - classStart(b).getTime())
        .slice(0, 4),
    [data.classes],
  );
  const hour = new Date().getHours();
  const greet = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const totalVisits14 = visits.reduce((a, v) => a + v.checkins, 0);

  return (
    <div>
      <PageHeader
        eyebrow={<span className="text-[12px] font-semibold uppercase tracking-[0.12em] text-flame">{new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}</span>}
        title={`${greet}${userName && userName !== 'Front desk' ? `, ${userName.split(' ')[0]}` : ''}`}
        description={`Here’s what’s happening at ${data.settings.gym_name} today.`}
        actions={
          <>
            <Link to="/app/attendance">
              <Button variant="secondary">
                <ScanLine className="h-4 w-4" /> Check in
              </Button>
            </Link>
            <Link to="/app/members?new=1">
              <Button>
                <UserPlus className="h-4 w-4" /> Add member
              </Button>
            </Link>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard label="Total members" value={s.totalMembers} icon={<Users />} hint={`${s.expired} expired · archived excluded`} />
        <StatCard label="Active memberships" value={s.activeMemberships} icon={<UserCheck />} hint={`${s.expiring.length} expiring within 7 days`} />
        {owner ? (
          <StatCard label="Revenue this month" value={money(s.monthlyRevenue, { compact: s.monthlyRevenue >= 100000 })} icon={<DollarSign />} delta={s.revenueDelta} hint={s.revenueDelta == null ? 'Completed payments only' : 'vs last month · completed payments'} />
        ) : (
          <StatCard label="Open payments" value={money(s.pendingAmount)} icon={<DollarSign />} hint={`${s.overdueCount} overdue`} />
        )}
        <StatCard label="Today’s check-ins" value={s.todayCheckins} icon={<ScanLine />} hint={`${s.inGymNow} currently in the gym`} />
      </div>

      {(s.overdueCount > 0 || s.pendingAmount > 0) && (
        <Link to="/app/payments?status=overdue" className="mt-4 flex items-center gap-3 rounded-xl border border-danger/20 bg-danger-soft px-4 py-3 text-[13px] text-danger-ink transition hover:border-danger/40">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span className="flex-1">
            <b>{s.overdueCount} overdue</b> payment{s.overdueCount === 1 ? '' : 's'} · {money(s.pendingAmount)} outstanding in total
          </span>
          <ArrowRight className="h-4 w-4" />
        </Link>
      )}

      <div className="mt-4 grid gap-4 xl:grid-cols-5">
        {owner && (
        <Card className="xl:col-span-3">
          <CardHeader title="Revenue" subtitle="Completed payments, last 6 months" action={<Badge tone="neutral">{money(revenue.reduce((a, r) => a + r.revenue, 0))} total</Badge>} />
          <div className="h-[260px] px-2 pb-4 pt-2" data-testid="revenue-chart">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={revenue} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke="#ececf0" />
                <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: '#8a8a94' }} />
                <YAxis tickLine={false} axisLine={false} width={56} tick={{ fontSize: 12, fill: '#8a8a94' }} tickFormatter={(v) => money(v, { compact: true })} />
                <Tooltip cursor={{ fill: 'rgba(255,90,31,.06)' }} contentStyle={{ borderRadius: 10, border: '1px solid #e6e6ec', fontSize: 12.5 }} formatter={(v) => [money(Number(v)), 'Revenue']} />
                <Bar dataKey="revenue" fill="#FF5A1F" radius={[6, 6, 0, 0]} maxBarSize={44} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
        )}
        <Card className={owner ? 'xl:col-span-2' : 'xl:col-span-5'}>
          <CardHeader title="Attendance" subtitle="Check-ins, last 14 days" action={<Badge tone="neutral">{pluralize(totalVisits14, 'visit')}</Badge>} />
          <div className="h-[260px] px-2 pb-4 pt-2" data-testid="attendance-chart">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={visits} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <defs>
                  <linearGradient id="att" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#141416" stopOpacity={0.22} />
                    <stop offset="100%" stopColor="#141416" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke="#ececf0" />
                <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: '#8a8a94' }} interval={2} />
                <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: '#8a8a94' }} />
                <Tooltip contentStyle={{ borderRadius: 10, border: '1px solid #e6e6ec', fontSize: 12.5 }} formatter={(v) => [v, 'Check-ins']} />
                <Area type="monotone" dataKey="checkins" stroke="#141416" strokeWidth={2} fill="url(#att)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader title="Expiring soon" subtitle="Memberships ending within 7 days" action={<Badge tone={s.expiring.length ? 'warning' : 'neutral'}>{s.expiring.length}</Badge>} />
          <ul className="px-2 pb-3">
            {s.expiring.length === 0 && <li className="px-3 py-8 text-center text-[13px] text-ink-muted">No memberships expire this week.</li>}
            {s.expiring.slice(0, 6).map((m) => {
              const left = Math.round((new Date(m.expiry_date + 'T00:00:00').getTime() - new Date(isoDay() + 'T00:00:00').getTime()) / 86400000);
              return (
                <li key={m.id}>
                  <Link to={`/app/members/${m.id}`} className="flex items-center gap-3 rounded-lg px-3 py-2 hover:bg-[#f6f6f8]">
                    <Avatar name={m.full_name} size={30} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-medium">{m.full_name}</span>
                      <span className="block text-[11.5px] text-ink-muted">Expires {fmtDay(m.expiry_date)}</span>
                    </span>
                    <Badge tone="warning">{left === 0 ? 'Today' : `${left}d`}</Badge>
                  </Link>
                </li>
              );
            })}
          </ul>
        </Card>

        <Card>
          <CardHeader
            title="Upcoming classes"
            subtitle="Next scheduled sessions"
            action={
              <Link to="/app/classes" className="text-[12.5px] font-medium text-flame-dark hover:underline">
                View all
              </Link>
            }
          />
          <ul className="px-2 pb-3">
            {upcoming.length === 0 && <li className="px-3 py-8 text-center text-[13px] text-ink-muted">No upcoming classes scheduled.</li>}
            {upcoming.map((c) => {
              const booked = data.bookings.filter((b) => b.class_id === c.id).length;
              const full = booked >= c.capacity;
              return (
                <li key={c.id} className="flex items-center gap-3 rounded-lg px-3 py-2">
                  <div className="flex h-10 w-10 shrink-0 flex-col items-center justify-center rounded-lg bg-charcoal text-white">
                    <span className="text-[9.5px] font-semibold uppercase text-white/60">{fmtDay(c.class_date, 'short').split(' ')[0]}</span>
                    <span className="text-[14px] font-bold leading-none">{c.class_date.slice(8)}</span>
                  </div>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-medium">{c.name}</span>
                    <span className="block truncate text-[11.5px] text-ink-muted">
                      {fmtTime(c.start_time)} · {data.trainers.find((t) => t.id === c.trainer_id)?.name ?? 'No trainer'}
                    </span>
                  </span>
                  <Badge tone={full ? 'danger' : 'neutral'}>{full ? 'Full' : `${booked}/${c.capacity}`}</Badge>
                </li>
              );
            })}
          </ul>
        </Card>

        <Card>
          <CardHeader title="Recent activity" subtitle={mode === 'demo' ? 'Includes fictional demo events' : 'Latest changes in your gym'} />
          <ul className="max-h-[320px] overflow-y-auto px-4 pb-4">
            {data.activity.length === 0 && <li className="py-8 text-center text-[13px] text-ink-muted">No activity yet.</li>}
            {[...data.activity]
              .sort((a, b) => b.created_at.localeCompare(a.created_at))
              .slice(0, 12)
              .map((a) => {
                const Icon = ACT_ICON[a.kind] ?? ActivityIcon;
                return (
                  <li key={a.id} className="flex gap-3 py-2">
                    <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-flame/10 text-flame-dark">
                      <Icon className="h-3.5 w-3.5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13px] leading-snug text-ink-2">{a.message}</span>
                      <span className="text-[11.5px] text-ink-subtle">{timeAgo(a.created_at)}</span>
                    </span>
                  </li>
                );
              })}
          </ul>
        </Card>
      </div>
    </div>
  );
}
