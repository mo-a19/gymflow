import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ChevronLeft, ChevronRight, Clock, LogIn, LogOut, ScanLine, Users } from 'lucide-react';
import { useGym } from '@/lib/store';
import { accessProblem, activeVisit, effectiveStatus, today } from '@/lib/logic';
import { addDays, isoDay } from '@/lib/utils';
import { EmptyState, PageHeader, SearchInput, Td, Th } from '@/components/ui/data';
import { Avatar, Badge, Button, Card, CardHeader, Input } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/toast';
import { QrScanner } from '@/components/QrScanner';
import { MemberPicker, StatusBadge, duration, fmtClock, fmtDay } from '@/components/gym';

export default function AttendancePage() {
  const { data, checkIn, checkOut } = useGym();
  const toast = useToast();
  const [memberId, setMemberId] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [day, setDay] = useState(today());
  const [q, setQ] = useState('');
  const [scan, setScan] = useState(false);

  const member = data.members.find((m) => m.id === memberId);
  const problem = member ? accessProblem(member) : null;
  const open = member ? activeVisit(data.attendance, member.id) : undefined;
  const name = (id: string) => data.members.find((m) => m.id === id)?.full_name ?? 'Unknown member';

  const inGym = useMemo(() => data.attendance.filter((a) => !a.check_out).sort((a, b) => b.check_in.localeCompare(a.check_in)), [data.attendance]);
  const history = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return data.attendance
      .filter((a) => isoDay(new Date(a.check_in)) === day)
      .filter((a) => !needle || name(a.member_id).toLowerCase().includes(needle))
      .sort((a, b) => b.check_in.localeCompare(a.check_in));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.attendance, data.members, day, q]);

  const doCheckIn = async () => {
    if (!member) return toast.error('Select a member first.');
    setBusy('in');
    try {
      await checkIn(member.id);
      toast.success(`${member.full_name} checked in`);
      setMemberId(null);
    } catch (e) {
      toast.error({ title: 'Check-in blocked', description: (e as Error).message });
    } finally {
      setBusy(null);
    }
  };
  const doCheckOut = async (id: string, who: string) => {
    setBusy(id);
    try {
      await checkOut(id);
      toast.success(`${who} checked out`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const shift = (n: number) => {
    const next = isoDay(addDays(day + 'T00:00:00', n));
    if (next <= today()) setDay(next);
  };

  return (
    <div>
      <PageHeader title="Attendance" description="Check members in and out at the front desk and review daily visit history."
        actions={
          <Button onClick={() => setScan(true)}>
            <ScanLine className="h-4 w-4" /> Scan check-in code
          </Button>
        }
      />
      <QrScanner open={scan} onClose={() => setScan(false)} />
      <div className="grid gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader title="Front desk check-in" subtitle="Find a member by name, email or phone" />
          <div className="space-y-4 px-5 pb-5">
            <MemberPicker value={memberId} onChange={setMemberId} placeholder="Search for a member to check in…" />
            {member && (
              <div className="animate-fade-in rounded-xl border border-line bg-canvas p-4">
                <div className="flex items-center gap-3">
                  <Avatar name={member.full_name} size={44} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold">{member.full_name}</div>
                    <div className="text-[12.5px] text-ink-muted">
                      {data.plans.find((p) => p.id === member.plan_id)?.name ?? 'No plan'} · expires {fmtDay(member.expiry_date)}
                    </div>
                  </div>
                  <StatusBadge status={effectiveStatus(member)} />
                </div>
                {problem ? (
                  <div className="mt-3 flex gap-2 rounded-lg border border-danger/20 bg-danger-soft px-3 py-2.5 text-[13px] text-danger-ink" role="alert">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span className="flex-1">
                      {problem}{' '}
                      <Link to={`/app/members/${member.id}`} className="font-semibold underline">
                        Open profile
                      </Link>
                    </span>
                  </div>
                ) : open ? (
                  <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-success/25 bg-success-soft px-3 py-2.5 text-[13px] text-success-ink">
                    <Clock className="h-4 w-4" />
                    <span className="flex-1">Already checked in at {fmtClock(open.check_in)}.</span>
                    <Button size="sm" variant="secondary" loading={busy === open.id} onClick={() => doCheckOut(open.id, member.full_name)}>
                      <LogOut className="h-3.5 w-3.5" /> Check out
                    </Button>
                  </div>
                ) : null}
                <div className="mt-4 flex gap-2">
                  <Button size="lg" className="flex-1" disabled={!!problem || !!open} loading={busy === 'in'} onClick={doCheckIn}>
                    <LogIn className="h-4 w-4" /> Check in {member.full_name.split(' ')[0]}
                  </Button>
                  <Button size="lg" variant="secondary" onClick={() => setMemberId(null)}>
                    Clear
                  </Button>
                </div>
              </div>
            )}
            {!member && (
              <div className="flex items-center gap-3 rounded-xl border border-dashed border-line-strong px-4 py-6 text-[13px] text-ink-muted">
                <ScanLine className="h-5 w-5 text-flame" />
                Pick a member above, or scan the code on their phone. Expired, inactive and archived memberships are blocked automatically, and a member can only have one active check-in.
              </div>
            )}
          </div>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader title="In the gym now" subtitle="Open visits without a check-out" action={<Badge tone={inGym.length ? 'success' : 'neutral'}>{inGym.length}</Badge>} />
          <ul className="max-h-[360px] overflow-y-auto px-2 pb-3" data-testid="in-gym">
            {inGym.length === 0 && <li className="px-3 py-10 text-center text-[13px] text-ink-muted">Nobody is checked in right now.</li>}
            {inGym.map((a) => (
              <li key={a.id} className="flex items-center gap-3 rounded-lg px-3 py-2 hover:bg-[#f6f6f8]">
                <Avatar name={name(a.member_id)} size={32} />
                <span className="min-w-0 flex-1">
                  <Link to={`/app/members/${a.member_id}`} className="block truncate text-[13px] font-medium hover:underline">
                    {name(a.member_id)}
                  </Link>
                  <span className="text-[11.5px] text-ink-muted">
                    {isoDay(new Date(a.check_in)) === today() ? '' : `${fmtDay(a.check_in, 'short')} · `}in at {fmtClock(a.check_in)} · {duration(a.check_in, null)}
                  </span>
                </span>
                <Button size="xs" variant="secondary" loading={busy === a.id} onClick={() => doCheckOut(a.id, name(a.member_id))}>
                  Check out
                </Button>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <Card className="mt-4">
        <div className="flex flex-col gap-3 border-b border-line p-4 sm:flex-row sm:items-center">
          <div className="flex-1">
            <h3 className="text-[15px] font-semibold">Visit history</h3>
            <p className="text-[12.5px] text-ink-muted">
              {history.length} visit{history.length === 1 ? '' : 's'} on {fmtDay(day)}
            </p>
          </div>
          <SearchInput value={q} onChange={setQ} placeholder="Filter by name" className="sm:w-52" />
          <div className="flex items-center gap-1">
            <Button variant="secondary" size="icon-sm" onClick={() => shift(-1)} aria-label="Previous day">
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Input type="date" value={day} max={today()} onChange={(e) => e.target.value && setDay(e.target.value)} className="h-8 w-[150px]" aria-label="Filter by date" />
            <Button variant="secondary" size="icon-sm" onClick={() => shift(1)} disabled={day >= today()} aria-label="Next day">
              <ChevronRight className="h-4 w-4" />
            </Button>
            {day !== today() && (
              <Button variant="ghost" size="sm" onClick={() => setDay(today())}>
                Today
              </Button>
            )}
          </div>
        </div>
        {history.length === 0 ? (
          <EmptyState compact icon={<Users />} title="No visits on this day" description={q ? 'No visits match that name.' : 'Pick another date to see past check-ins.'} className="py-10" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px]" data-testid="history-table">
              <thead>
                <tr>
                  <Th>Member</Th>
                  <Th>Check in</Th>
                  <Th>Check out</Th>
                  <Th>Duration</Th>
                  <Th className="w-28" />
                </tr>
              </thead>
              <tbody>
                {history.map((a) => (
                  <tr key={a.id}>
                    <Td>
                      <Link to={`/app/members/${a.member_id}`} className="flex items-center gap-2.5 font-medium text-ink hover:underline">
                        <Avatar name={name(a.member_id)} size={28} /> {name(a.member_id)}
                      </Link>
                    </Td>
                    <Td className="tabular">{fmtClock(a.check_in)}</Td>
                    <Td className="tabular">{a.check_out ? fmtClock(a.check_out) : <Badge tone="success">In gym</Badge>}</Td>
                    <Td className="tabular">{duration(a.check_in, a.check_out)}</Td>
                    <Td className="text-right">
                      {!a.check_out && (
                        <Button size="xs" variant="secondary" loading={busy === a.id} onClick={() => doCheckOut(a.id, name(a.member_id))}>
                          Check out
                        </Button>
                      )}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
