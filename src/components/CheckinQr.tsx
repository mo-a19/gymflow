import { useCallback, useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { CheckCircle2, QrCode, RefreshCw } from 'lucide-react';
import type { PortalSource } from '@/lib/portal';
import { Button, Spinner } from './ui/primitives';

const MAX_CODES = 6; // stop after about five minutes, so a forgotten phone does not ask forever

/** The member's side of check-in. A new code appears before the old one stops working. */
export function CheckinQr({ source, inGymSince, blocked, onCheckedIn }: { source: PortalSource; inGymSince: string | null; blocked: string | null; onCheckedIn: () => void }) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState<string | null>(null);
  const [left, setLeft] = useState(0);
  const [error, setError] = useState('');
  const box = useRef<HTMLDivElement>(null);
  const until = useRef(0);
  const used = useRef(0);
  const done = useRef(onCheckedIn);
  done.current = onCheckedIn;

  const next = useCallback(async () => {
    if (used.current >= MAX_CODES) return setOpen(false);
    used.current++;
    try {
      const c = await source.issueCode();
      setCode(c.code);
      setError('');
      until.current = Date.now() + c.seconds * 1000;
      setLeft(c.seconds);
    } catch (e) {
      setError((e as Error).message);
      setOpen(false);
    }
  }, [source]);

  useEffect(() => {
    if (open) box.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [open]);
  useEffect(() => {
    if (!open) return;
    let asking = false;
    const tick = setInterval(() => {
      const s = Math.max(0, Math.ceil((until.current - Date.now()) / 1000));
      setLeft(s);
      if (s <= 8 && !asking && until.current && document.visibilityState === 'visible') {
        asking = true;
        next().finally(() => (asking = false));
      }
    }, 500);
    const watch = setInterval(async () => {
      if (document.visibilityState !== 'visible') return;
      if (await source.isCheckedIn().catch(() => false)) {
        setOpen(false);
        done.current();
      }
    }, 2500);
    return () => {
      clearInterval(tick);
      clearInterval(watch);
    };
  }, [open, next, source]);

  if (inGymSince)
    return (
      <div className="flex flex-col items-center px-4 py-8 text-center" data-testid="checked-in">
        <span className="flex h-16 w-16 items-center justify-center rounded-full bg-success-soft text-success-ink">
          <CheckCircle2 className="h-8 w-8" />
        </span>
        <div className="mt-4 font-display text-lg font-bold">You are checked in</div>
        <p className="mt-1 text-[13px] text-ink-muted">Since {inGymSince}. Have a good workout.</p>
      </div>
    );
  if (!open)
    return (
      <div className="flex flex-col items-center px-4 py-6 text-center">
        <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-flame/10 text-flame-dark">
          <QrCode className="h-8 w-8" />
        </span>
        <p className="mt-4 max-w-[260px] text-[13px] text-ink-muted">{blocked ?? 'Show your code at the front desk. They scan it and you are in.'}</p>
        {error && <p className="mt-2 text-[13px] text-danger-ink" role="alert">{error}</p>}
        <Button
          size="lg"
          className="mt-4 w-full max-w-[260px]"
          disabled={!!blocked}
          onClick={() => {
            used.current = 0;
            until.current = 0;
            setCode(null);
            setOpen(true);
            next();
          }}
        >
          <QrCode className="h-4 w-4" /> Show my check-in code
        </Button>
      </div>
    );
  return (
    <div ref={box} className="flex flex-col items-center px-4 py-5 text-center">
      <div className="flex h-[216px] w-[216px] items-center justify-center rounded-2xl border border-line bg-white p-3">
        {code ? <QRCodeSVG value={`GYMFLOW:${code}`} size={190} level="M" title="Check-in code" /> : <Spinner />}
      </div>
      <div className="mt-3 font-display text-[24px] font-bold tracking-[0.12em] tabular" data-testid="checkin-code">{code ?? '····-····'}</div>
      <p className="mt-1 text-[12.5px] text-ink-muted" aria-live="off">
        New code in {Math.max(0, left - 8)} s · works once
      </p>
      <Button variant="ghost" size="sm" className="mt-2" onClick={() => setOpen(false)}>
        <RefreshCw className="h-3.5 w-3.5" /> Hide code
      </Button>
    </div>
  );
}
