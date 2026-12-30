import { useCallback, useEffect, useRef, useState } from 'react';
import { CameraOff, CheckCircle2, XCircle } from 'lucide-react';
import { useGym } from '@/lib/store';
import { Modal } from './ui/overlay';
import { Button, Input, Spinner } from './ui/primitives';

type Result = { ok: boolean; text: string } | null;

/** Front desk side of check-in: camera first, typing the code as the backup. */
export function QrScanner({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} title="Scan check-in code" description="Hold the member’s phone in front of the camera, or type the code.">
      {open && <Scanner />}
    </Modal>
  );
}

function cameraError(e: unknown) {
  const name = (e as DOMException)?.name;
  if (name === 'NotAllowedError') return 'The camera is blocked. Allow it in the browser’s address bar, or type the code below.';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'No camera found on this device. Type the code below.';
  if (name === 'NotReadableError') return 'Another program is using the camera. Close it, or type the code below.';
  return 'The camera cannot be opened here. Type the code below.';
}

function Scanner() {
  const { checkInWithCode } = useGym();
  const video = useRef<HTMLVideoElement>(null);
  const [camera, setCamera] = useState<'starting' | 'on' | string>('starting');
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result>(null);
  const working = useRef(false);
  const lastSeen = useRef({ code: '', at: 0 });

  const submit = useCallback(
    async (code: string) => {
      if (working.current) return false;
      working.current = true;
      setBusy(true);
      try {
        const name = await checkInWithCode(code);
        setResult({ ok: true, text: `${name} is checked in` });
        return true;
      } catch (e) {
        setResult({ ok: false, text: (e as Error).message });
        return false;
      } finally {
        working.current = false;
        setBusy(false);
      }
    },
    [checkInWithCode],
  );
  const send = useRef(submit);
  send.current = submit;

  useEffect(() => {
    let stream: MediaStream | null = null;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('no camera api');
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } }, audio: false });
        if (stopped) return stream.getTracks().forEach((t) => t.stop());
        const v = video.current!;
        v.srcObject = stream;
        await v.play();
        setCamera('on');
        const jsQR = (await import('jsqr')).default;
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
        const look = () => {
          if (stopped) return;
          if (v.videoWidth && !working.current) {
            const scale = Math.min(1, 640 / v.videoWidth);
            canvas.width = Math.round(v.videoWidth * scale);
            canvas.height = Math.round(v.videoHeight * scale);
            ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
            const hit = jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height)?.data ?? '';
            const seen = lastSeen.current;
            // The same code stays in front of the camera for a while. Send it only once.
            if (/^GYMFLOW:/i.test(hit) && (hit !== seen.code || Date.now() - seen.at > 15_000)) {
              lastSeen.current = { code: hit, at: Date.now() };
              send.current(hit);
            }
          }
          timer = setTimeout(look, 150);
        };
        look();
      } catch (e) {
        if (!stopped) setCamera(cameraError(e));
      }
    })();
    return () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  return (
    <div className="space-y-4">
      {camera === 'starting' || camera === 'on' ? (
        <div className="relative mx-auto aspect-[4/3] w-full overflow-hidden rounded-xl bg-charcoal">
          <video ref={video} playsInline muted className="h-full w-full object-cover" />
          {camera === 'starting' && (
            <div className="absolute inset-0 flex items-center justify-center text-[13px] text-white/70">
              <Spinner className="mr-2" /> Opening the camera…
            </div>
          )}
          <div className="pointer-events-none absolute left-1/2 top-1/2 h-[70%] aspect-square -translate-x-1/2 -translate-y-1/2 rounded-2xl border-[3px] border-flame/90" />
        </div>
      ) : (
        <div className="flex items-center gap-3 rounded-xl border border-dashed border-line-strong bg-canvas px-4 py-4 text-[13px] text-ink-muted">
          <CameraOff className="h-5 w-5 shrink-0" /> {camera}
        </div>
      )}
      {result && (
        <div role="alert" className={`flex items-center gap-3 rounded-xl px-4 py-3 text-[14px] font-medium ${result.ok ? 'bg-success-soft text-success-ink' : 'bg-danger-soft text-danger-ink'}`} data-testid="scan-result">
          {result.ok ? <CheckCircle2 className="h-5 w-5 shrink-0" /> : <XCircle className="h-5 w-5 shrink-0" />}
          {result.text}
        </div>
      )}
      <form
        className="flex gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (typed.replace(/[^a-z0-9]/gi, '').length !== 8) return setResult({ ok: false, text: 'The code has 8 letters and numbers.' });
          if (await submit(typed)) setTyped('');
        }}
      >
        <Input value={typed} onChange={(e) => setTyped(e.target.value.toUpperCase())} placeholder="XXXX-XXXX" aria-label="Check-in code" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={9} className="flex-1 font-medium tracking-[0.12em]" />
        <Button type="submit" variant="dark" loading={busy}>Check in</Button>
      </form>
    </div>
  );
}
