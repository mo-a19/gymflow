import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CreditCard } from 'lucide-react';
import { fmtDay } from './gym';
import { Badge, Button, Card, Progress } from './ui/primitives';
import { useConfirm } from './ui/overlay';
import { useToast } from './ui/toast';
import { planBilling, SITE_PLANS, useMyPlan, type SitePlan } from '@/lib/gymflowPlan';
import { useGym } from '@/lib/store';

/** Settings: the GymFlow plan of this gym. */
export function PlanPanel() {
  const { plan, reload } = useMyPlan();
  const toast = useToast();
  const confirm = useConfirm();
  const [busy, setBusy] = useState('');
  const { data } = useGym();
  const members = data.members.filter((m) => m.status !== 'archived').length;
  const run = async (what: string, f: () => Promise<void>) => {
    setBusy(what);
    try {
      await f();
    } catch (e) {
      toast.error((e as Error).message);
    }
    setBusy('');
  };
  const change = async (p: SitePlan) => {
    const up = p.price > (plan.price ?? 0);
    if (!(await confirm({ title: `Change to ${p.name}?`, description: up ? `You pay the difference for the rest of this month now, and $${p.price} a month from then on.` : `From the next payment you pay $${p.price} a month. What you already paid for this month is taken off.`, confirmLabel: `Change to ${p.name}` }))) return;
    await run(p.id, async () => {
      await planBilling('plan_change', { plan: p.id });
      // Stripe tells our database a moment later.
      for (let i = 0; i < 10; i++) {
        if ((await reload()).plan === p.id) return void toast.success(`You are on ${p.name} now`);
        await new Promise((r) => setTimeout(r, 1500));
      }
      toast.success(`Your change to ${p.name} is on its way. Refresh the page in a minute.`);
    });
  };
  const end = plan.current_period_end ? fmtDay(plan.current_period_end) : null;
  return (
    <div className="space-y-6 p-5">
      <div className="rounded-xl border border-line p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 font-display text-[20px] font-bold">
              {plan.plan_name} {plan.status === 'past_due' ? <Badge tone="danger">Payment failed</Badge> : plan.cancel_at_period_end ? <Badge tone="warning">Stops soon</Badge> : <Badge tone="success">Active</Badge>}
            </div>
            <p className="mt-1 text-[13px] text-ink-muted">
              {plan.status === 'past_due' ? 'Your last payment did not go through. Update your card to keep your gym running.' : plan.cancel_at_period_end ? `Your plan stops${end ? ` on ${end}` : ''}. You are not charged again.` : `$${plan.price} a month${end ? `, renews on ${end}` : ''}`}
            </p>
          </div>
          <Button variant="secondary" loading={busy === 'portal'} disabled={!!busy} onClick={() => run('portal', async () => window.location.assign((await planBilling('plan_portal')).url!))}>
            <CreditCard className="h-4 w-4" /> Card, invoices or cancel
          </Button>
        </div>
        <p className="mt-5 text-[13px]">
          <b className="font-semibold">{members}</b> {plan.member_limit ? `of ${plan.member_limit} members` : 'members, no limit'}
        </p>
        {!!plan.member_limit && <Progress className="mt-2" value={(members / plan.member_limit) * 100} tone={members >= plan.member_limit ? 'danger' : 'accent'} />}
      </div>
      <ul className="divide-y divide-line rounded-xl border border-line">
        {SITE_PLANS.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center gap-3 px-5 py-4">
            <div className="min-w-0 flex-1">
              <div className="text-[14px] font-semibold">{p.name} <span className="font-normal text-ink-muted">${p.price} a month</span></div>
              <div className="text-[12.5px] text-ink-muted">{p.features.join(', ')}</div>
            </div>
            {p.id === plan.plan ? <span className="text-[13px] text-ink-muted">Your plan</span> : (
              <Button size="sm" variant="secondary" loading={busy === p.id} disabled={!!busy} onClick={() => change(p)}>Change to {p.name}</Button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Instead of the app, when the plan of this gym has ended. */
export function PlanEnded({ owner }: { owner: boolean }) {
  return (
    <Card className="mx-auto mt-10 max-w-lg p-8 text-center">
      <h1 className="font-display text-xl font-bold">{owner ? 'Your GymFlow plan has ended' : 'This gym is paused'}</h1>
      <p className="mt-2 text-[13.5px] leading-relaxed text-ink-muted">{owner ? 'Your members, payments and classes are safe. Choose a plan to go on where you stopped.' : 'The GymFlow plan of this gym is not active. Ask the owner to choose a plan.'}</p>
      {owner && <Link to="/start" className="mt-5 inline-block"><Button size="lg">Choose a plan</Button></Link>}
    </Card>
  );
}

/** Instead of classes and trainers, when the plan does not include them. */
export function NotInPlan({ owner }: { owner: boolean }) {
  return (
    <div className="px-6 py-14 text-center">
      <h2 className="font-display text-lg font-bold">Classes and trainers are part of the Studio plan</h2>
      <p className="mx-auto mt-1.5 max-w-md text-[13.5px] leading-relaxed text-ink-muted">Plan sessions, let members book a place and give trainers their own login.</p>
      {owner && <Link to="/app/settings?tab=plan" className="mt-5 inline-block"><Button>See plans</Button></Link>}
    </div>
  );
}
