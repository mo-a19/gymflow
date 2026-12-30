import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { copyToClipboard } from '@/lib/utils';
import { Modal } from './ui/overlay';
import { Button, Input } from './ui/primitives';

/** Shows a new invite link once. GymFlow does not send it; the person at the desk does. */
export function InviteLinkModal({ link, name, onClose }: { link: string | null; name: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <Modal
      open={!!link}
      onClose={() => {
        setCopied(false);
        onClose();
      }}
      size="sm"
      title={`Invite link for ${name}`}
      description="Send this link by email or chat. It works once, for 7 days. You will not see it again, but you can always make a new one."
    >
      <div className="flex gap-2">
        <Input readOnly value={link ?? ''} onFocus={(e) => e.target.select()} aria-label="Invite link" className="flex-1" />
        <Button
          onClick={async () => {
            await copyToClipboard(link ?? '');
            setCopied(true);
          }}
        >
          {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} {copied ? 'Copied' : 'Copy'}
        </Button>
      </div>
    </Modal>
  );
}
