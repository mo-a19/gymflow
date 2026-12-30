import { useMemo, useState } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { CalendarDays, ChevronDown, Clock, History, MapPin } from 'lucide-react';
import { PageLoader, fmtTime } from '@/components/gym';
import { EmptyState, PageHeader } from '@/components/ui/data';
import { Avatar, Badge, Card, Progress } from '@/components/ui/primitives';
import { supabase } from '@/lib/datasource';
import { DemoPortal, SupabasePortal, type PortalSource, type TrainerHome } from '@/lib/portal';
import { useLive } from '@/lib/useLive';
import { cn } from '@/lib/utils';
import { DateTile, PortalError, PortalShell } from './PortalShell';

const TABS = [
  { to: '/app', label: 'My classes', icon: CalendarDays },
  { to: '/app/past', label: 'Past classes', icon: History },
];

export default function TrainerApp({ mode }: { mode: 'demo' | 'supabase' }) {
  const source = useMemo<PortalSource>(() => (mode === 'demo' ? new DemoPortal() : new SupabasePortal(supabase!)), [mode]);
  const { data, error, reload } = useLive(() => source.trainerHome());
  return (
    <PortalShell gym={data?.gym} name={data?.trainer.name ?? ''} tabs={TABS} demo={mode === 'demo'}>
      {data ? (
        <Routes>
          <Route index element={<List home={data} past={false} />} />
          <Route path="past" element={<List home={data} past />} />
          <Route path="*" element={<Navigate to="/app" replace />} />
        </Routes>
      ) : error ? (
        <PortalError message={error} onRetry={reload} />
      ) : (
        <PageLoader />
      )}
    </PortalShell>
  );
}

function List({ home, past }: { home: TrainerHome; past: boolean }) {
  const now = new Date();
  const over = (c: TrainerHome['classes'][number]) => new Date(`${c.class_date}T${c.end_time}`) < now;
  const list = home.classes.filter((c) => over(c) === past);
  if (past) list.reverse();
  const [open, setOpen] = useState<string | null>(past ? null : (list.find((c) => c.status === 'scheduled')?.id ?? null));
  const people = list.filter((c) => c.status === 'scheduled').reduce((n, c) => n + c.people.length, 0);
  return (
    <div>
      <PageHeader title={past ? 'Past classes' : `Hi ${home.trainer.name.replace(/^Coach /, '').split(' ')[0]}`} description={past ? 'The last 30 days.' : `You have ${list.length} class${list.length === 1 ? '' : 'es'} coming up with ${people} booking${people === 1 ? '' : 's'}.`} />
      {list.length === 0 ? (
        <Card>
          <EmptyState icon={<CalendarDays />} title={past ? 'No past classes' : 'No classes coming up'} description={past ? undefined : 'New classes show up here when the gym plans them.'} />
        </Card>
      ) : (
        <ul className="space-y-3">
          {list.map((c) => (
            <Card key={c.id} data-testid="trainer-class">
              <button className="flex w-full items-center gap-4 rounded-xl p-4 text-left outline-none focus-visible:ring-4 focus-visible:ring-accent/20" aria-expanded={open === c.id} onClick={() => setOpen(open === c.id ? null : c.id)}>
                <DateTile iso={c.class_date} />
                <span className="min-w-0 flex-1">
                  <span className={cn('block truncate text-[15px] font-semibold', c.status === 'cancelled' && 'text-ink-muted line-through')}>{c.name}</span>
                  <span className="mt-0.5 flex flex-wrap gap-x-3 text-[12.5px] text-ink-muted">
                    <span className="inline-flex items-center gap-1"><Clock className="h-3 w-3" /> {fmtTime(c.start_time)} – {fmtTime(c.end_time)}</span>
                    {c.location && <span className="inline-flex items-center gap-1"><MapPin className="h-3 w-3" /> {c.location}</span>}
                  </span>
                </span>
                {c.status === 'cancelled' ? (
                  <Badge tone="danger">Cancelled</Badge>
                ) : (
                  <span className="w-20 shrink-0 text-right sm:w-28">
                    <span className="text-[13px] font-semibold tabular">{c.people.length} / {c.capacity}</span>
                    <Progress className="mt-1.5" value={(c.people.length / c.capacity) * 100} />
                  </span>
                )}
                <ChevronDown className={cn('h-4 w-4 shrink-0 text-ink-subtle transition-transform', open === c.id && 'rotate-180')} />
              </button>
              {open === c.id && (
                <div className="border-t border-line px-4 py-4">
                  {c.description && <p className="mb-3 text-[13px] text-ink-muted">{c.description}</p>}
                  {c.people.length === 0 ? (
                    <p className="text-[13px] text-ink-muted">Nobody has booked yet.</p>
                  ) : (
                    <ul className="grid gap-x-6 gap-y-2.5 sm:grid-cols-2 lg:grid-cols-3">
                      {c.people.map((n, i) => (
                        <li key={i} className="flex items-center gap-2.5 text-[13.5px]">
                          <Avatar name={n} size={28} /> <span className="truncate">{n}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </Card>
          ))}
        </ul>
      )}
    </div>
  );
}
