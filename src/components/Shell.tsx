import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { DemoViewSwitch } from './DemoViewSwitch';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { supabaseConfigured } from '@/lib/datasource';
import { BrandIcon } from './Brand';
import { CalendarDays, CreditCard, FlaskConical, Home, LayoutDashboard, LogOut, Menu, RotateCcw, ScanLine, Search, Settings, Tags, Users, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useGym, useSession } from '@/lib/store';
import { effectiveStatus } from '@/lib/logic';
import { Avatar } from './ui/primitives';
import { Dropdown, useConfirm } from './ui/overlay';
import { StatusBadge } from './gym';

const NAV = [
  { to: '/app', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/app/members', label: 'Members', icon: Users },
  { to: '/app/attendance', label: 'Attendance', icon: ScanLine },
  { to: '/app/classes', label: 'Classes', icon: CalendarDays },
  { to: '/app/payments', label: 'Payments', icon: CreditCard },
  { to: '/app/plans', label: 'Plans', icon: Tags, ownerOnly: true },
  { to: '/app/settings', label: 'Settings', icon: Settings, ownerOnly: true },
];

/** A gym's own logo, or the GymFlow icon when it has none. */
export function GymLogo({ size = 34, src }: { size?: number; src?: string | null }) {
  if (src) return <img src={src} alt="Gym logo" className="shrink-0 rounded-[10px] object-cover" style={{ width: size, height: size }} />;
  return <BrandIcon size={size} />;
}

export function Shell({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const { data, mode, role } = useGym();
  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  const sidebar = (
    <div className="flex h-full flex-col bg-charcoal text-white">
      <div className="flex h-16 items-center gap-2.5 px-5">
        <GymLogo src={data.settings.logo_url} />
        <div className="min-w-0">
          <div className="truncate font-display text-[15px] font-bold leading-tight">{data.settings.gym_name || 'GymFlow'}</div>
          <div className="text-[11px] text-white/45">Powered by GymFlow</div>
        </div>
      </div>
      <nav className="flex-1 space-y-1 px-3 py-4" aria-label="Main">
        {NAV.filter((n) => role === 'owner' || !n.ownerOnly).map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              cn(
                'group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13.5px] font-medium transition-all',
                isActive ? 'bg-white/[0.08] text-white' : 'text-white/60 hover:bg-white/[0.04] hover:text-white',
              )
            }
          >
            {({ isActive }) => (
              <>
                {isActive && <span className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-flame" />}
                <Icon className={cn('h-[18px] w-[18px] transition-colors', isActive ? 'text-flame' : 'text-white/50 group-hover:text-white/80')} />
                {label}
              </>
            )}
          </NavLink>
        ))}
      </nav>
      {mode === 'demo' && (
        <div className="mx-3 mb-3 rounded-xl border border-flame/30 bg-flame/10 p-3 text-[12px] leading-relaxed text-white/80">
          <div className="mb-1 flex items-center gap-1.5 font-semibold text-flame-2">
            <FlaskConical className="h-3.5 w-3.5" /> Demo mode
          </div>
          Fictional people and payments, stored in this browser.
          {supabaseConfigured && (
            <Link to="/login?form=signup" className="mt-1.5 block font-semibold text-flame-2 hover:underline">
              Create your own gym
            </Link>
          )}
        </div>
      )}
      <div className="border-t border-white/10 p-3">
        <Link to="/" className="flex items-center gap-3 rounded-xl px-3 py-2 text-[13px] text-white/55 hover:bg-white/[0.04] hover:text-white">
          <Home className="h-4 w-4" /> GymFlow website
        </Link>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-canvas">
      <aside className="sticky top-0 hidden h-screen w-[244px] shrink-0 lg:block">{sidebar}</aside>
      {open && (
        <div className="fixed inset-0 z-[70] lg:hidden">
          <div className="absolute inset-0 animate-fade-in bg-black/50" onClick={() => setOpen(false)} />
          <aside className="absolute left-0 top-0 h-full w-[264px] animate-slide-in-left">
            <button onClick={() => setOpen(false)} className="absolute right-3 top-4 z-10 rounded-lg p-1.5 text-white/60 hover:bg-white/10" aria-label="Close navigation">
              <X className="h-4 w-4" />
            </button>
            {sidebar}
          </aside>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar onMenu={() => setOpen(true)} />
        <main className="mx-auto w-full max-w-[1360px] flex-1 animate-fade-in px-4 py-6 sm:px-6 lg:px-8">{children}</main>
      </div>
    </div>
  );
}

function TopBar({ onMenu }: { onMenu: () => void }) {
  const { mode, resetDemo, role, userName } = useGym();
  const session = useSession();
  const navigate = useNavigate();
  const confirm = useConfirm();
  const name = userName || session.email || 'Owner';
  return (
    <header className="sticky top-0 z-40 flex h-16 items-center gap-3 border-b border-line bg-white/85 px-4 backdrop-blur-md sm:px-6 lg:px-8">
      <button onClick={onMenu} className="rounded-lg p-2 text-ink-2 hover:bg-black/5 lg:hidden" aria-label="Open navigation">
        <Menu className="h-5 w-5" />
      </button>
      <MemberSearch />
      <div className="ml-auto flex items-center gap-2">
        {mode === 'demo' && <DemoViewSwitch />}
        <Dropdown
          width="w-60"
          header={
            <div className="mb-1 border-b border-line px-2.5 pb-2.5 pt-1.5">
              <div className="truncate text-[13.5px] font-semibold">{name}</div>
              <div className="truncate text-[12px] text-ink-muted">
                {role === 'owner' ? 'Owner' : 'Front desk'} · {session.email}
              </div>
            </div>
          }
          items={[
            ...(role === 'owner' ? [{ label: 'Settings', icon: <Settings />, onClick: () => navigate('/app/settings') }] : []),
            ...(mode === 'demo'
              ? [
                  {
                    label: 'Reset demo data',
                    icon: <RotateCcw />,
                    onClick: async () => {
                      if (await confirm({ title: 'Reset demo data?', description: 'All changes are discarded and the original fictional gym is restored.', confirmLabel: 'Reset', tone: 'danger' })) resetDemo();
                    },
                  },
                ]
              : []),
            { divider: true, label: '' },
            {
              label: mode === 'demo' ? 'Exit demo' : 'Sign out',
              icon: <LogOut />,
              onClick: async () => {
                await session.signOut();
                navigate('/');
              },
            },
          ]}
          trigger={({ toggle }) => (
            <button onClick={toggle} className="flex items-center gap-2.5 rounded-full py-1 pl-1 pr-3 outline-none hover:bg-black/[0.04] focus-visible:ring-4 focus-visible:ring-accent/20" aria-label="Open profile menu">
              <Avatar name={name} size={32} />
              <span className="hidden text-[13px] font-medium md:inline">{name}</span>
            </button>
          )}
        />
      </div>
    </header>
  );
}

function MemberSearch() {
  const { data } = useGym();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const navigate = useNavigate();
  const box = useRef<HTMLDivElement>(null);
  const results = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return [];
    return data.members.filter((m) => m.full_name.toLowerCase().includes(s) || m.email.includes(s) || m.phone.replace(/\s/g, '').includes(s.replace(/\s/g, ''))).slice(0, 7);
  }, [q, data.members]);
  useEffect(() => {
    const h = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);
  useEffect(() => {
    setActive(0);
  }, [q]);
  const go = (id: string) => {
    navigate(`/app/members/${id}`);
    setQ('');
    setOpen(false);
  };
  return (
    <div ref={box} className="relative w-full max-w-[340px]">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle" />
      <input
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') setActive((a) => Math.min(a + 1, results.length - 1));
          if (e.key === 'ArrowUp') setActive((a) => Math.max(a - 1, 0));
          if (e.key === 'Enter' && results[active]) go(results[active]!.id);
          if (e.key === 'Escape') setOpen(false);
        }}
        placeholder="Search members…"
        aria-label="Search members"
        className="h-9 w-full rounded-lg border border-line bg-canvas pl-9 pr-3 text-[13px] outline-none placeholder:text-ink-subtle focus:border-accent focus:bg-white focus:shadow-ring"
      />
      {open && q.trim() && (
        <div className="absolute left-0 top-full z-[60] mt-1.5 w-full min-w-[280px] animate-scale-in rounded-xl border border-line bg-white p-1 shadow-pop">
          {results.length === 0 ? (
            <p className="px-3 py-5 text-center text-[13px] text-ink-muted">No members match “{q}”</p>
          ) : (
            results.map((m, i) => (
              <button key={m.id} onMouseEnter={() => setActive(i)} onClick={() => go(m.id)} className={cn('flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left', i === active && 'bg-[#f4f4f7]')}>
                <Avatar name={m.full_name} size={28} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-medium">{m.full_name}</span>
                  <span className="block truncate text-[11.5px] text-ink-muted">{m.email}</span>
                </span>
                <StatusBadge status={effectiveStatus(m)} />
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
