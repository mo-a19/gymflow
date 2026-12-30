import type { ReactNode } from 'react';
import { ChevronLeft, ChevronRight, Search, TrendingDown, TrendingUp, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from './primitives';

export function PageHeader({ title, description, actions, eyebrow }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; eyebrow?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {eyebrow && <div className="mb-1.5">{eyebrow}</div>}
        <h1 className="text-[22px] font-bold leading-tight text-ink sm:text-[26px]">{title}</h1>
        {description && <p className="mt-1 text-[13.5px] text-ink-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
  compact,
}: {
  icon: ReactNode;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
  compact?: boolean;
}) {
  return (
    <div className={cn('flex flex-col items-center justify-center text-center', compact ? 'px-4 py-8' : 'px-6 py-14', className)}>
      <div className="relative mb-4">
        <div className="absolute inset-0 -m-3 rounded-full bg-accent/5" />
        <div className="relative flex h-12 w-12 items-center justify-center rounded-2xl border border-line bg-white text-accent shadow-card [&>svg]:h-5 [&>svg]:w-5">{icon}</div>
      </div>
      <h3 className="text-[15px] font-semibold text-ink">{title}</h3>
      {description && <p className="mt-1 max-w-sm text-[13px] leading-relaxed text-ink-muted">{description}</p>}
      {action && <div className="mt-5 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

export function StatCard({
  label,
  value,
  icon,
  delta,
  deltaLabel,
  hint,
  invertDelta,
}: {
  label: string;
  value: ReactNode;
  icon?: ReactNode;
  delta?: number | null;
  deltaLabel?: string;
  hint?: ReactNode;
  invertDelta?: boolean;
}) {
  const positive = delta != null && (invertDelta ? delta < 0 : delta > 0);
  const negative = delta != null && (invertDelta ? delta > 0 : delta < 0);
  return (
    <div className="card p-4">
      <div className="flex items-center gap-2 text-[12.5px] font-medium text-ink-muted">
        {icon && <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-line bg-canvas text-ink-2 [&>svg]:h-3.5 [&>svg]:w-3.5">{icon}</span>}
        {label}
      </div>
      <div className="mt-3 flex flex-wrap items-end justify-between gap-2">
        <div className="tabular text-[26px] font-bold leading-none tracking-tight text-ink font-display">{value}</div>
        {delta != null && Number.isFinite(delta) && (
          <span
            className={cn(
              'inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[11.5px] font-semibold',
              positive && 'bg-success-soft text-success-ink',
              negative && 'bg-danger-soft text-danger-ink',
              !positive && !negative && 'bg-[#f1f1f4] text-ink-muted',
            )}
          >
            {delta > 0 ? <TrendingUp className="h-3 w-3" /> : delta < 0 ? <TrendingDown className="h-3 w-3" /> : null}
            {Math.abs(delta).toFixed(1)}%
          </span>
        )}
      </div>
      {(hint || deltaLabel) && <p className="mt-2 text-[12px] text-ink-subtle">{hint ?? deltaLabel}</p>}
    </div>
  );
}

export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
  className,
}: {
  tabs: { value: T; label: ReactNode; count?: number }[];
  value: T;
  onChange: (v: T) => void;
  className?: string;
}) {
  return (
    <div className={cn('flex gap-1 overflow-x-auto shadow-[inset_0_-1px_0_#ececf0]', className)} role="tablist">
      {tabs.map((t) => (
        <button
          key={t.value}
          role="tab"
          aria-selected={value === t.value}
          onClick={() => onChange(t.value)}
          className={cn(
            'flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2.5 text-[13px] font-medium transition-colors',
            value === t.value ? 'border-ink text-ink' : 'border-transparent text-ink-muted hover:text-ink',
          )}
        >
          {t.label}
          {t.count != null && (
            <span className={cn('rounded-full px-1.5 text-[11px] font-semibold', value === t.value ? 'bg-ink text-white' : 'bg-[#efeff3] text-ink-muted')}>{t.count}</span>
          )}
        </button>
      ))}
    </div>
  );
}

export function Segmented<T extends string>({ options, value, onChange, className }: { options: { value: T; label: ReactNode }[]; value: T; onChange: (v: T) => void; className?: string }) {
  return (
    <div className={cn('inline-flex rounded-lg border border-line bg-[#f4f4f7] p-0.5', className)}>
      {options.map((o) => (
        <button
          key={o.value}
          onClick={() => onChange(o.value)}
          aria-pressed={value === o.value}
          className={cn(
            'flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[12.5px] font-medium transition-all',
            value === o.value ? 'bg-white text-ink shadow-card' : 'text-ink-muted hover:text-ink',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function SearchInput({ value, onChange, placeholder = 'Search…', className }: { value: string; onChange: (v: string) => void; placeholder?: string; className?: string }) {
  return (
    <div className={cn('relative', className)}>
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle" />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="h-9 w-full rounded-lg border border-line-strong bg-white pl-9 pr-8 text-[13.5px] outline-none placeholder:text-ink-subtle focus:border-accent focus:shadow-ring"
      />
      {value && (
        <button onClick={() => onChange('')} className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-ink-subtle hover:bg-black/5 hover:text-ink" aria-label="Clear search">
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}

export function Pagination({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (total <= pageSize) return null;
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  return (
    <div className="flex items-center justify-between gap-3 border-t border-line px-4 py-3 text-[12.5px] text-ink-muted">
      <span>
        Showing <b className="font-semibold text-ink">{from}–{to}</b> of <b className="font-semibold text-ink">{total}</b>
      </span>
      <div className="flex items-center gap-1">
        <Button variant="secondary" size="icon-sm" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page">
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <span className="px-2 tabular">
          {page} / {pages}
        </span>
        <Button variant="secondary" size="icon-sm" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="Next page">
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}

/** Table helpers keep data tables visually consistent across apps. */
export function Th({ children, className, onClick, sorted }: { children?: ReactNode; className?: string; onClick?: () => void; sorted?: 'asc' | 'desc' | false }) {
  return (
    <th
      onClick={onClick}
      className={cn(
        'relative whitespace-nowrap border-b border-line bg-[#fafafb] px-4 py-2.5 text-left text-[11.5px] font-semibold uppercase tracking-[0.05em] text-ink-subtle',
        onClick && 'cursor-pointer select-none hover:text-ink',
        className,
      )}
      aria-sort={sorted === 'asc' ? 'ascending' : sorted === 'desc' ? 'descending' : undefined}
    >
      <span className="inline-flex items-center gap-1">
        {children}
        {sorted && <span className="text-[10px]">{sorted === 'asc' ? '▲' : '▼'}</span>}
      </span>
    </th>
  );
}
export function Td({ children, className, colSpan }: { children?: ReactNode; className?: string; colSpan?: number }) {
  return (
    <td colSpan={colSpan} className={cn('border-b border-line px-4 py-3 align-middle text-[13px] text-ink-2', className)}>
      {children}
    </td>
  );
}
