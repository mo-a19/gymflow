import { CalendarDays, ChevronDown, Crown, ScanLine, User } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useSession } from '@/lib/store';
import type { Role } from '@/lib/types';
import { Dropdown } from './ui/overlay';

const VIEWS: { role: Role; label: string; icon: React.ReactNode }[] = [
  { role: 'owner', label: 'Owner', icon: <Crown /> },
  { role: 'front_desk', label: 'Front desk', icon: <ScanLine /> },
  { role: 'trainer', label: 'Trainer', icon: <CalendarDays /> },
  { role: 'member', label: 'Member', icon: <User /> },
];

/** Demo only: look at the same gym through each kind of login. */
export function DemoViewSwitch() {
  const { demoRole, setDemoRole } = useSession();
  const navigate = useNavigate();
  const current = VIEWS.find((v) => v.role === demoRole)!;
  return (
    <Dropdown
      width="w-56"
      header={<div className="mb-1 border-b border-line px-2.5 pb-2 pt-1.5 text-[12px] text-ink-muted">Demo: see the gym as</div>}
      items={VIEWS.map((v) => ({
        label: v.label,
        icon: v.icon,
        onClick: () => {
          navigate('/app');
          setDemoRole(v.role);
        },
      }))}
      trigger={({ toggle }) => (
        <button onClick={toggle} className="flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-flame/25 bg-flame/10 px-2.5 text-[12.5px] font-semibold text-flame-dark outline-none hover:bg-flame/15 focus-visible:ring-4 focus-visible:ring-accent/20" aria-label={`Demo view: ${current.label}. Change view`}>
          <span className="hidden font-medium sm:inline">View as</span> {current.label}
          <ChevronDown className="h-3.5 w-3.5" />
        </button>
      )}
    />
  );
}
