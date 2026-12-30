import { useRef, useState } from 'react';
import { ImagePlus } from 'lucide-react';
import { GymLogo } from './Shell';
import { Button } from './ui/primitives';

const SIZE = 256;

/** Turns the chosen picture into a small square, so a big phone photo works and a wide logo is not cut off. */
export async function readLogo(file: File): Promise<string> {
  if (!/^image\/(png|jpeg|svg\+xml|webp)$/.test(file.type)) throw new Error('Logo must be a PNG, JPG, SVG or WebP image.');
  if (file.size > 10 * 1024 * 1024) throw new Error('Logo must be smaller than 10 MB.');
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    // An SVG without a size has no natural width: use the full square.
    const w = img.naturalWidth || SIZE;
    const h = img.naturalHeight || SIZE;
    const scale = SIZE / Math.max(w, h);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIZE;
    const ctx = canvas.getContext('2d')!;
    // White behind it: a dark logo with a see-through background stays readable on the dark menu.
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, SIZE, SIZE);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, (SIZE - w * scale) / 2, (SIZE - h * scale) / 2, w * scale, h * scale);
    const png = canvas.toDataURL('image/png');
    return png.length < 80_000 ? png : canvas.toDataURL('image/jpeg', 0.9);
  } catch {
    throw new Error('This picture could not be opened. Try another file.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function LogoPicker({ value, onChange, onError, label = 'Gym logo', hint }: { value: string | null; onChange: (v: string | null) => void; onError: (message: string) => void; label?: string; hint: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="flex items-center gap-4">
      <div className={value ? 'rounded-[10px] ring-1 ring-line' : ''}>
        <GymLogo size={64} src={value} />
      </div>
      <div>
        <div className="text-[13.5px] font-medium">{label}</div>
        <p className="text-[12px] text-ink-muted">{hint}</p>
        <div className="mt-2 flex gap-2">
          <Button type="button" size="sm" variant="secondary" loading={busy} onClick={() => input.current?.click()}>
            <ImagePlus className="h-3.5 w-3.5" /> {value ? 'Change logo' : 'Upload logo'}
          </Button>
          {value && (
            <Button type="button" size="sm" variant="ghost" onClick={() => onChange(null)}>
              Remove
            </Button>
          )}
        </div>
        <input
          ref={input}
          type="file"
          accept="image/png,image/jpeg,image/svg+xml,image/webp"
          className="hidden"
          aria-label={label}
          data-testid="logo-input"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (!file) return;
            setBusy(true);
            try {
              onChange(await readLogo(file));
            } catch (err) {
              onError((err as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        />
      </div>
    </div>
  );
}
