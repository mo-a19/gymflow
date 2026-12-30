import type { ReactNode } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { LogOut, type LucideIcon } from 'lucide-react';
import { DemoViewSwitch } from '@/components/DemoViewSwitch';
import { GymLogo } from '@/components/Shell';
import { Avatar, Button, Card } from '@/components/ui/primitives';
import { Dropdown } from '@/components/ui/overlay';
import { useSession } from '@/lib/store';
import type { GymCard } from '@/lib/portal';
import { cn } from '@/lib/utils';

export interface PortalTab {
  to: string;
  label: string;
  icon: LucideIcon;
}

/** Page frame for members and trainers: tabs at the bottom on a phone, at the top on a laptop. */
export function PortalShell({ gym, name, tabs, demo, children }: { gym?: GymCard; name: string; tabs: PortalTab[]; demo: boolean; children: ReactNode }) {
  const session = useSession();
  const navigate = useNavigate();
  return (
    <div className="flex min-h-screen flex-col bg-canvas">
      <header className="sticky top-0 z-40 bg-charcoal text-white">
        <div className="mx-auto flex h-16 max-w-5xl items-center gap-3 px-4 sm:px-6">
          <GymLogo src={gym?.logo_url} />
          <span className="min-w-0 flex-1 truncate font-display text-[15px] font-bold md:flex-none">{gym?.gym_name ?? 'GymFlow'}</span>
          <nav className="ml-6 hidden flex-1 gap-1 md:flex" aria-label="Main">
            {tabs.map((t) => (
              <NavLink key={t.to} to={t.to} end className={({ isActive }) => cn('rounded-lg px-3 py-2 text-[13.5px] font-medium transition-colors', isActive ? 'bg-white/10 text-white' : 'text-white/60 hover:text-white')}>
                {t.label}
              </NavLink>
            ))}
          </nav>
          {demo && (
            <div className="rounded-lg bg-white">
              <DemoViewSwitch />
            </div>
          )}
          <Dropdown
            width="w-56"
            header={
              <div className="mb-1 border-b border-line px-2.5 pb-2.5 pt-1.5 text-ink">
                <div className="truncate text-[13.5px] font-semibold">{name}</div>
                <div className="truncate text-[12px] text-ink-muted">{session.email}</div>
              </div>
            }
            items={[
              {
                label: demo ? 'Exit demo' : 'Sign out',
                icon: <LogOut />,
                onClick: async () => {
                  await session.signOut();
                  navigate('/');
                },
              },
            ]}
            trigger={({ toggle }) => (
              <button onClick={toggle} className="rounded-full outline-none focus-visible:ring-4 focus-visible:ring-white/30" aria-label="Open profile menu">
                <Avatar name={name || '?'} size={32} className="ring-white/20" />
              </button>
            )}
          />
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 animate-fade-in px-4 pb-28 pt-6 sm:px-6 md:pb-12">{children}</main>
      <nav className="fixed inset-x-0 bottom-0 z-40 grid border-t border-line bg-white pb-[env(safe-area-inset-bottom)] md:hidden" style={{ gridTemplateColumns: `repeat(${tabs.length}, 1fr)` }} aria-label="Main">
        {tabs.map(({ to, label, icon: Icon }) => (
          <NavLink key={to} to={to} end className={({ isActive }) => cn('flex flex-col items-center gap-1 py-2.5 text-[11.5px] font-medium', isActive ? 'text-flame-dark' : 'text-ink-muted')}>
            <Icon className="h-5 w-5" />
            {label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

export function PortalError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <Card className="mx-auto mt-6 max-w-md p-8 text-center">
      <h1 className="text-lg font-bold">Could not load this page</h1>
      <p className="mt-1 text-[13.5px] text-ink-muted">{message}</p>
      <Button className="mt-5" onClick={onRetry}>Try again</Button>
    </Card>
  );
}

export function DateTile({ iso }: { iso: string }) {
  const d = new Date(iso + 'T00:00:00');
  return (
    <div className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl bg-charcoal text-white">
      <span className="text-[10px] font-semibold uppercase text-white/60">{d.toLocaleDateString('en-US', { weekday: 'short' })}</span>
      <span className="text-[16px] font-bold leading-none">{d.getDate()}</span>
    </div>
  );
}

