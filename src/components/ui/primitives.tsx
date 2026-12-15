import { forwardRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { ChevronDown, Loader2 } from 'lucide-react';
import { cn, initials } from '@/lib/utils';

/* ------------------------------------------------------------------ Button */
type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'outline' | 'danger' | 'dark' | 'soft';
type ButtonSize = 'xs' | 'sm' | 'md' | 'lg' | 'icon' | 'icon-sm';

const buttonVariants: Record<ButtonVariant, string> = {
  primary: 'bg-accent text-white hover:brightness-110 active:brightness-95 shadow-[0_1px_2px_rgba(0,0,0,.12),inset_0_1px_0_rgba(255,255,255,.12)]',
  dark: 'bg-ink text-white hover:bg-ink-2 shadow-[0_1px_2px_rgba(0,0,0,.2)]',
  secondary: 'bg-white text-ink border border-line-strong hover:bg-[#fafafb] hover:border-[#cfcfd8] shadow-card',
  outline: 'bg-transparent text-ink border border-line-strong hover:bg-white',
  ghost: 'bg-transparent text-ink-2 hover:bg-black/[0.04]',
  soft: 'bg-accent/10 text-accent hover:bg-accent/15',
  danger: 'bg-danger text-white hover:brightness-110',
};
const buttonSizes: Record<ButtonSize, string> = {
  xs: 'h-7 px-2 text-xs gap-1 rounded-md',
  sm: 'h-8 px-3 text-[13px] gap-1.5 rounded-lg',
  md: 'h-9 px-3.5 text-[13.5px] gap-2 rounded-lg',
  lg: 'h-11 px-5 text-[15px] gap-2 rounded-xl',
  icon: 'h-9 w-9 rounded-lg',
  'icon-sm': 'h-7 w-7 rounded-md',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: ReactNode;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { className, variant = 'primary', size = 'md', loading, icon, children, disabled, type = 'button', ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      className={cn(
        'inline-flex items-center justify-center whitespace-nowrap font-medium transition-all duration-150 select-none',
        'outline-none focus-visible:ring-4 focus-visible:ring-accent/20 disabled:opacity-50 disabled:pointer-events-none',
        buttonVariants[variant],
        buttonSizes[size],
        className,
      )}
      {...props}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : icon}
      {children}
    </button>
  );
});

/* ------------------------------------------------------------------ Inputs */
const fieldBase =
  'w-full bg-white border border-line-strong rounded-lg text-[13.5px] text-ink placeholder:text-ink-subtle transition-shadow outline-none focus:border-accent focus:shadow-ring disabled:bg-canvas disabled:text-ink-muted';

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean; leading?: ReactNode; trailing?: ReactNode }>(
  function Input({ className, invalid, leading, trailing, ...props }, ref) {
    if (leading || trailing) {
      return (
        <div className={cn('relative flex items-center', className)}>
          {leading && <span className="pointer-events-none absolute left-3 text-ink-subtle">{leading}</span>}
          <input
            ref={ref}
            className={cn(fieldBase, 'h-9', leading ? 'pl-9' : 'pl-3', trailing ? 'pr-9' : 'pr-3', invalid && 'border-danger focus:border-danger focus:shadow-[0_0_0_4px_rgba(229,72,77,.12)]')}
            aria-invalid={invalid || undefined}
            {...props}
          />
          {trailing && <span className="absolute right-2 text-ink-subtle">{trailing}</span>}
        </div>
      );
    }
    return (
      <input
        ref={ref}
        className={cn(fieldBase, 'h-9 px-3', invalid && 'border-danger focus:border-danger focus:shadow-[0_0_0_4px_rgba(229,72,77,.12)]', className)}
        aria-invalid={invalid || undefined}
        {...props}
      />
    );
  },
);

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }>(function Textarea(
  { className, invalid, ...props },
  ref,
) {
  return <textarea ref={ref} className={cn(fieldBase, 'px-3 py-2 min-h-[80px] resize-y', invalid && 'border-danger', className)} {...props} />;
});

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement> & { invalid?: boolean }>(function Select(
  { className, invalid, children, ...props },
  ref,
) {
  return (
    <div className={cn('relative', className)}>
      <select ref={ref} className={cn(fieldBase, 'h-9 pl-3 pr-8 appearance-none cursor-pointer', invalid && 'border-danger')} {...props}>
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle" />
    </div>
  );
});

export function Label({ children, htmlFor, className, required }: { children: ReactNode; htmlFor?: string; className?: string; required?: boolean }) {
  return (
    <label htmlFor={htmlFor} className={cn('mb-1.5 block text-[12.5px] font-medium text-ink-2', className)}>
      {children}
      {required && <span className="ml-0.5 text-danger">*</span>}
    </label>
  );
}

export function Field({
  label,
  htmlFor,
  error,
  hint,
  required,
  children,
  className,
}: {
  label?: string;
  htmlFor?: string;
  error?: string;
  hint?: string;
  required?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={className}>
      {label && (
        <Label htmlFor={htmlFor} required={required}>
          {label}
        </Label>
      )}
      {children}
      {error ? <p className="mt-1 text-xs text-danger-ink">{error}</p> : hint ? <p className="mt-1 text-xs text-ink-muted">{hint}</p> : null}
    </div>
  );
}

export function Checkbox({ checked, onChange, label, className, id }: { checked: boolean; onChange: (v: boolean) => void; label?: ReactNode; className?: string; id?: string }) {
  return (
    <label className={cn('inline-flex cursor-pointer items-center gap-2 text-[13px] text-ink-2', className)}>
      <input id={id} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 cursor-pointer rounded border-line-strong accent-[rgb(var(--accent))]" />
      {label}
    </label>
  );
}

export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label?: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors focus-visible:ring-4 focus-visible:ring-accent/20 outline-none disabled:opacity-50',
        checked ? 'bg-accent' : 'bg-[#d8d8e0]',
      )}
    >
      <span className={cn('inline-block h-4 w-4 rounded-full bg-white shadow transition-transform', checked ? 'translate-x-[18px]' : 'translate-x-0.5')} />
    </button>
  );
}

/* ------------------------------------------------------------------ Display */
export function Card({ className, children, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn('card', className)} {...props}>
      {children}
    </div>
  );
}

export function CardHeader({ title, subtitle, action, className }: { title: ReactNode; subtitle?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex items-start justify-between gap-3 px-5 pt-4 pb-3', className)}>
      <div className="min-w-0">
        <h3 className="text-[15px] font-semibold text-ink">{title}</h3>
        {subtitle && <p className="mt-0.5 text-[12.5px] text-ink-muted">{subtitle}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

type BadgeTone = 'neutral' | 'accent' | 'success' | 'danger' | 'warning' | 'info' | 'dark';
const badgeTones: Record<BadgeTone, string> = {
  neutral: 'bg-[#f1f1f4] text-ink-2 border-[#e6e6ec]',
  accent: 'bg-accent/10 text-accent border-accent/15',
  success: 'bg-success-soft text-success-ink border-[#cdeed3]',
  danger: 'bg-danger-soft text-danger-ink border-[#f8d3d3]',
  warning: 'bg-warning-soft text-warning-ink border-[#f8e1b5]',
  info: 'bg-[#e9f3ff] text-[#1d5fb8] border-[#cfe2fb]',
  dark: 'bg-ink text-white border-ink',
};
export function Badge({ tone = 'neutral', children, className, dot }: { tone?: BadgeTone; children: ReactNode; className?: string; dot?: boolean }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11.5px] font-medium', badgeTones[tone], className)}>
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current opacity-80" />}
      {children}
    </span>
  );
}

const avatarColors = ['#3A31D5', '#D0370E', '#0f9d58', '#7c3aed', '#0284c7', '#db2777', '#ca8a04', '#0d9488'];
export function Avatar({ name, size = 32, className, src }: { name: string; size?: number; className?: string; src?: string }) {
  const color = avatarColors[Math.abs([...name].reduce((a, c) => a + c.charCodeAt(0), 0)) % avatarColors.length];
  if (src) return <img src={src} alt={name} className={cn('rounded-full object-cover', className)} style={{ width: size, height: size }} />;
  return (
    <span
      className={cn('inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white ring-2 ring-white', className)}
      style={{ width: size, height: size, background: color, fontSize: size * 0.38 }}
      aria-hidden
    >
      {initials(name) || '?'}
    </span>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn('h-5 w-5 animate-spin text-accent', className)} />;
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('skeleton rounded-md', className)} />;
}

export function Progress({ value, className, tone = 'accent' }: { value: number; className?: string; tone?: 'accent' | 'success' | 'danger' }) {
  const color = tone === 'success' ? 'bg-success' : tone === 'danger' ? 'bg-danger' : 'bg-accent';
  return (
    <div className={cn('h-1.5 w-full overflow-hidden rounded-full bg-[#ececf2]', className)} role="progressbar" aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100}>
      <div className={cn('h-full rounded-full transition-[width] duration-300', color)} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="rounded border border-line-strong bg-white px-1.5 py-0.5 font-sans text-[10.5px] font-medium text-ink-muted shadow-card">{children}</kbd>;
}

export function Divider({ className }: { className?: string }) {
  return <div className={cn('h-px w-full bg-line', className)} />;
}
