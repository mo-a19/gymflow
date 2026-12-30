import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { BrandLogo } from './Brand';
import { GymLogo } from './Shell';

/** Small centred page used for invites, a new password and a new gym. */
export function AuthCard({ logo, title, text, children }: { logo?: string | null; title: string; text?: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex min-h-screen items-start justify-center bg-canvas px-4 py-10 sm:items-center">
      <div className="w-full max-w-md animate-fade-up">
        <Link to="/" className="mb-5 flex items-center justify-center gap-2.5">
          {logo && <GymLogo src={logo} size={38} />}
          <BrandLogo height={32} />
        </Link>
        <div className="card p-6 sm:p-8">
          <h1 className="font-display text-[22px] font-bold leading-tight">{title}</h1>
          {text && <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink-muted">{text}</p>}
          {children}
        </div>
      </div>
    </div>
  );
}
export function FormError({ children }: { children?: string }) {
  if (!children) return null;
  return (
    <p className="rounded-lg bg-danger-soft px-3 py-2 text-[13px] text-danger-ink" role="alert">
      {children}
    </p>
  );
}
