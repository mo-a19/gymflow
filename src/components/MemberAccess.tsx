import { useState } from 'react';
import { KeyRound, RefreshCw } from 'lucide-react';
import { useGym } from '@/lib/store';
import type { Member } from '@/lib/types';
import { InviteLinkModal } from './InviteLink';
import { fmtDay } from './gym';
import { useConfirm } from './ui/overlay';
import { Badge, Button, Card } from './ui/primitives';
import { useToast } from './ui/toast';

const LIVE = ['active', 'trialing', 'past_due', 'unpaid', 'incomplete'];

/** On a member's page: their own login, and automatic renewal when they pay online. */
export function MemberAccess({ m }: { m: Member }) {
  const { data, invite, cancelInvite, unlinkMember, stopRenewal, role } = useGym();
  const toast = useToast();
  const confirm = useConfirm();
  const [link, setLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const pending = data.invites.find((i) => i.member_id === m.id && !i.accepted_at && i.expires_at > new Date().toISOString());
  const sub = data.subscriptions.find((s) => s.member_id === m.id && LIVE.includes(s.status));
  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true);
    try {
      await fn();
      if (ok) toast.success(ok);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const makeLink = () => run(async () => setLink(await invite({ kind: 'member', member_id: m.id })));
  return (
    <Card className="mt-4 divide-y divide-line">
      <div className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-canvas text-ink-2">
          <KeyRound className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-[14px] font-semibold">
            Member login {m.user_id ? <Badge tone="success">Has a login</Badge> : pending ? <Badge tone="warning">Invited</Badge> : <Badge>No login</Badge>}
          </div>
          <p className="mt-0.5 text-[12.5px] text-ink-muted">
            {m.user_id ? `${m.full_name.split(' ')[0]} can book classes, show a check-in code and see payments.` : pending ? `The link for ${pending.email} works until ${fmtDay(pending.expires_at)}.` : 'Send an invite link so the member can book classes and check in with a phone.'}
          </p>
        </div>
        <div className="flex gap-2">
          {m.user_id ? (
            <Button
              size="sm"
              variant="secondary"
              loading={busy}
              onClick={async () => {
                if (await confirm({ title: `Remove the login of ${m.full_name}?`, description: 'They can no longer open your gym. Their membership and history stay. You can invite them again.', confirmLabel: 'Remove login', tone: 'danger' })) run(() => unlinkMember(m.id), 'Login removed');
              }}
            >
              Remove login
            </Button>
          ) : (
            m.status !== 'archived' && (
              <>
                {pending && (
                  <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(() => cancelInvite(pending.id), 'Invite cancelled')}>
                    Cancel invite
                  </Button>
                )}
                <Button size="sm" variant={pending ? 'secondary' : 'dark'} loading={busy} onClick={makeLink}>
                  {pending ? 'New link' : 'Create invite link'}
                </Button>
              </>
            )
          )}
        </div>
      </div>
      {sub && (
        <div className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-canvas text-ink-2">
            <RefreshCw className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 text-[14px] font-semibold">
              Automatic renewal {sub.cancel_at_period_end ? <Badge tone="warning">Stops soon</Badge> : sub.status === 'active' || sub.status === 'trialing' ? <Badge tone="success">On</Badge> : <Badge tone="danger">Payment failed</Badge>}
            </div>
            <p className="mt-0.5 text-[12.5px] text-ink-muted">
              {sub.current_period_end ? `${sub.cancel_at_period_end ? 'Stops on' : 'Next online payment on'} ${fmtDay(sub.current_period_end)}.` : 'Paid online by the member.'}
            </p>
          </div>
          {role === 'owner' && !sub.cancel_at_period_end && (
            <Button
              size="sm"
              variant="secondary"
              loading={busy}
              onClick={async () => {
                if (await confirm({ title: 'Turn off automatic renewal?', description: `${m.full_name} will not be charged again and keeps the time already paid for.`, confirmLabel: 'Turn off', tone: 'danger' })) run(() => stopRenewal(m.id), 'Automatic renewal turned off');
              }}
            >
              Turn off
            </Button>
          )}
        </div>
      )}
      <InviteLinkModal link={link} name={m.full_name} onClose={() => setLink(null)} />
    </Card>
  );
}
