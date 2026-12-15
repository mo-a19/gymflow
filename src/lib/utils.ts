import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function uid(prefix = '') {
  const rand = Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
  return prefix ? `${prefix}_${rand}` : rand;
}

/** Round to 2 decimals without floating point drift. */
export function round2(n: number) {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

const currencyCache = new Map<string, Intl.NumberFormat>();
export function formatCurrency(value: number, currency = 'USD', opts: { compact?: boolean; decimals?: boolean } = {}) {
  const key = `${currency}-${opts.compact}-${opts.decimals}`;
  let f = currencyCache.get(key);
  if (!f) {
    f = new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      notation: opts.compact ? 'compact' : 'standard',
      minimumFractionDigits: opts.compact ? 0 : opts.decimals === false ? 0 : 2,
      maximumFractionDigits: opts.compact ? 1 : opts.decimals === false ? 0 : 2,
    });
    currencyCache.set(key, f);
  }
  return f.format(value);
}

export function formatNumber(n: number, digits = 0) {
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: digits, minimumFractionDigits: digits }).format(n);
}

export function formatPercent(n: number, digits = 1) {
  return `${formatNumber(n, digits)}%`;
}

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function formatDate(d: string | number | Date, style: 'short' | 'medium' | 'long' = 'medium') {
  const date = new Date(d);
  if (Number.isNaN(date.getTime())) return '—';
  if (style === 'short') return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  if (style === 'long') return date.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function formatDateTime(d: string | number | Date) {
  const date = new Date(d);
  return `${formatDate(date)} · ${date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`;
}

export function timeAgo(d: string | number | Date) {
  const diff = Date.now() - new Date(d).getTime();
  const s = Math.round(diff / 1000);
  if (s < 0) return formatDate(d);
  if (s < 45) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  const days = Math.round(h / 24);
  if (days < 7) return `${days}d ago`;
  return formatDate(d);
}

/** ISO date string (yyyy-mm-dd) in local time. */
export function isoDay(d: Date = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function addDays(d: Date | string, days: number) {
  const date = new Date(d);
  date.setDate(date.getDate() + days);
  return date;
}

export function addMonths(d: Date | string, months: number) {
  const date = new Date(d);
  const day = date.getDate();
  date.setDate(1);
  date.setMonth(date.getMonth() + months);
  const last = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  date.setDate(Math.min(day, last));
  return date;
}

export function daysBetween(a: Date | string, b: Date | string) {
  const ms = new Date(b).setHours(0, 0, 0, 0) - new Date(a).setHours(0, 0, 0, 0);
  return Math.round(ms / 86400000);
}

export function monthKey(d: Date | string) {
  const date = new Date(d);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export function monthLabel(key: string) {
  const [y, m] = key.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-US', { month: 'short' });
}

/** Last n month keys ending with the current month. */
export function lastMonths(n: number, from = new Date()) {
  const out: string[] = [];
  for (let i = n - 1; i >= 0; i--) out.push(monthKey(new Date(from.getFullYear(), from.getMonth() - i, 1)));
  return out;
}

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('');
}

export function pluralize(n: number, word: string, plural = `${word}s`) {
  return `${formatNumber(n)} ${n === 1 ? word : plural}`;
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export async function copyToClipboard(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}

export function escapeRegExp(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const isEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s.trim());

export function sortBy<T>(arr: T[], key: (t: T) => string | number, dir: 'asc' | 'desc' = 'asc') {
  const m = dir === 'asc' ? 1 : -1;
  return [...arr].sort((a, b) => {
    const ka = key(a);
    const kb = key(b);
    if (typeof ka === 'number' && typeof kb === 'number') return (ka - kb) * m;
    return String(ka).localeCompare(String(kb)) * m;
  });
}
