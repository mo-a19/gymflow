import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, BarChart3, CalendarCheck, Check, CreditCard, Menu, ScanLine, ShieldCheck, Sparkles, Users, X, Zap } from 'lucide-react';
import { useSession } from '@/lib/store';
import { cn } from '@/lib/utils';
import { GymLogo } from '@/components/Shell';

const FEATURES = [
  { icon: Users, title: 'Member management', text: 'Profiles, plans, joining and expiry dates, statuses and archive — searchable in a second.' },
  { icon: ScanLine, title: 'Front-desk check-in', text: 'Search, tap, done. Expired memberships and double check-ins are blocked automatically.' },
  { icon: CalendarCheck, title: 'Classes & bookings', text: 'Schedule sessions with trainers and capacity. No overbooking, no duplicate bookings.' },
  { icon: CreditCard, title: 'Payment tracking', text: 'Record payments, renew memberships and see paid, pending and overdue at a glance.' },
  { icon: BarChart3, title: 'Live dashboard', text: 'Revenue, attendance and expiring memberships calculated from your real records.' },
  { icon: ShieldCheck, title: 'Private by design', text: 'Each gym’s data is isolated with Supabase row-level security on every table.' },
];

const STEPS = [
  { n: '01', title: 'Set up your gym', text: 'Add your logo, opening hours and membership plans in a couple of minutes.' },
  { n: '02', title: 'Add your members', text: 'Create profiles and assign plans — expiry dates are calculated for you.' },
  { n: '03', title: 'Run the floor', text: 'Check members in, fill classes and log payments. The dashboard updates instantly.' },
];

const PRICING = [
  { name: 'Starter', price: 19, blurb: 'For personal trainers and small studios.', features: ['Up to 75 members', 'Check-ins & attendance', 'Payment records', 'Email support'] },
  { name: 'Studio', price: 49, blurb: 'For growing gyms with group classes.', features: ['Up to 500 members', 'Classes & bookings', 'Trainer management', 'Revenue analytics'], featured: true },
  { name: 'Club', price: 99, blurb: 'For busy multi-room facilities.', features: ['Unlimited members', 'Everything in Studio', 'Priority support', 'Data export'] },
];

export default function Landing() {
  const { startDemo, mode } = useSession();
  const navigate = useNavigate();
  const [menu, setMenu] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 12);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  const demo = () => {
    startDemo();
    navigate('/app');
  };

  const nav = (
    <>
      <a href="#features" onClick={() => setMenu(false)} className="hover:text-white">
        Features
      </a>
      <a href="#how" onClick={() => setMenu(false)} className="hover:text-white">
        How it works
      </a>
      <a href="#pricing" onClick={() => setMenu(false)} className="hover:text-white">
        Pricing
      </a>
    </>
  );

  return (
    <div className="min-h-screen bg-white text-ink">
      {/* ------------------------------------------------ nav */}
      <header className={cn('fixed inset-x-0 top-0 z-50 transition-all', scrolled ? 'bg-charcoal/90 shadow-lg backdrop-blur-md' : 'bg-transparent')}>
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-8 px-5 text-white">
          <Link to="/" className="flex items-center gap-2.5">
            <GymLogo size={32} />
            <span className="font-display text-lg font-bold">GymFlow</span>
          </Link>
          <nav className="hidden items-center gap-7 text-[14px] text-white/70 md:flex">{nav}</nav>
          <div className="ml-auto hidden items-center gap-2 md:flex">
            <Link to={mode ? '/app' : '/login'} className="rounded-lg px-3.5 py-2 text-[14px] font-medium text-white/80 hover:text-white">
              {mode ? 'Open dashboard' : 'Login'}
            </Link>
            <button onClick={demo} className="rounded-lg bg-flame px-4 py-2 text-[14px] font-semibold text-white shadow-[0_8px_24px_-8px_rgba(255,90,31,.8)] transition hover:bg-flame-2">
              Try demo
            </button>
          </div>
          <button className="ml-auto rounded-lg p-2 md:hidden" onClick={() => setMenu(!menu)} aria-label="Toggle menu">
            {menu ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
        {menu && (
          <div className="animate-fade-in border-t border-white/10 bg-charcoal px-5 pb-5 pt-3 text-white md:hidden">
            <nav className="flex flex-col gap-3 text-[15px] text-white/75">{nav}</nav>
            <div className="mt-4 flex gap-2">
              <Link to="/login" className="flex-1 rounded-lg border border-white/20 py-2.5 text-center text-[14px] font-medium">
                Login
              </Link>
              <button onClick={demo} className="flex-1 rounded-lg bg-flame py-2.5 text-[14px] font-semibold">
                Try demo
              </button>
            </div>
          </div>
        )}
      </header>

      {/* ------------------------------------------------ hero */}
      <section className="relative overflow-hidden bg-charcoal pb-24 pt-32 text-white sm:pt-36">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(255,90,31,.22),transparent_60%)]" />
        <div className="pointer-events-none absolute inset-0 opacity-[0.07] [background-image:linear-gradient(rgba(255,255,255,.6)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,.6)_1px,transparent_1px)] [background-size:56px_56px] [mask-image:radial-gradient(ellipse_at_center,black,transparent_75%)]" />
        <Kettlebell className="pointer-events-none absolute -left-10 top-40 hidden h-44 w-44 animate-float text-white/[0.05] lg:block" />
        <DumbbellArt className="pointer-events-none absolute -right-8 top-28 hidden h-40 w-72 rotate-[-18deg] animate-float text-white/[0.05] [animation-delay:1.5s] lg:block" />

        <div className="relative mx-auto max-w-6xl px-5 text-center">
          <span className="inline-flex animate-fade-up items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3.5 py-1.5 text-[12.5px] text-white/80">
            <Sparkles className="h-3.5 w-3.5 text-flame" /> Gym management for small gyms & studios
          </span>
          <h1 className="mx-auto mt-6 max-w-4xl animate-fade-up font-display text-[40px] font-extrabold leading-[1.05] tracking-tight [animation-delay:80ms] sm:text-6xl lg:text-[68px]">
            Less admin. <span className="bg-gradient-to-r from-flame to-flame-2 bg-clip-text text-transparent">More reps.</span>
          </h1>
          <p className="mx-auto mt-5 max-w-2xl animate-fade-up text-[16px] leading-relaxed text-white/65 [animation-delay:160ms] sm:text-[18px]">
            GymFlow keeps members, check-ins, classes and payments in one fast dashboard — so you spend your time coaching, not chasing spreadsheets.
          </p>
          <div className="mt-8 flex animate-fade-up flex-col justify-center gap-3 [animation-delay:240ms] sm:flex-row">
            <button onClick={demo} className="group inline-flex items-center justify-center gap-2 rounded-xl bg-flame px-6 py-3.5 text-[15px] font-semibold shadow-[0_12px_32px_-10px_rgba(255,90,31,.9)] transition hover:bg-flame-2">
              Try the live demo <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" />
            </button>
            <Link to="/login" className="inline-flex items-center justify-center rounded-xl border border-white/15 bg-white/5 px-6 py-3.5 text-[15px] font-semibold transition hover:bg-white/10">
              Admin login
            </Link>
          </div>
          <p className="mt-4 animate-fade-up text-[12.5px] text-white/40 [animation-delay:300ms]">No sign-up needed · demo uses fictional data</p>

          <div className="relative mx-auto mt-14 max-w-5xl animate-fade-up [animation-delay:380ms]">
            <div className="absolute -inset-x-10 -bottom-10 top-10 rounded-[40px] bg-flame/20 blur-3xl" />
            <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-charcoal-2 shadow-[0_40px_80px_-20px_rgba(0,0,0,.7)]">
              <div className="flex items-center gap-1.5 border-b border-white/10 px-4 py-3">
                <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
                <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
                <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
                <span className="ml-3 rounded-md bg-white/5 px-3 py-0.5 text-[11px] text-white/40">gymflow.app/dashboard</span>
              </div>
              <img src="/preview-dashboard.png" alt="GymFlow dashboard showing member, revenue and attendance stats" className="block w-full" width={1440} height={900} />
            </div>
            <div className="absolute -left-6 top-1/3 hidden animate-float rounded-xl border border-line bg-white p-3 text-left text-ink shadow-pop md:block">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-success-soft text-success">
                  <ScanLine className="h-4 w-4" />
                </span>
                <div>
                  <div className="text-[12.5px] font-semibold">Checked in</div>
                  <div className="text-[11.5px] text-ink-muted">Active membership · 6:02 AM</div>
                </div>
              </div>
            </div>
            <div className="absolute -right-6 bottom-16 hidden animate-float rounded-xl border border-line bg-white p-3 text-left text-ink shadow-pop [animation-delay:1.2s] md:block">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-flame/10 text-flame">
                  <CalendarCheck className="h-4 w-4" />
                </span>
                <div>
                  <div className="text-[12.5px] font-semibold">HIIT Burn · 14/16</div>
                  <div className="text-[11.5px] text-ink-muted">2 spots left</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------ features */}
      <section id="features" className="scroll-mt-16 py-24">
        <div className="mx-auto max-w-6xl px-5">
          <SectionTitle eyebrow="Features" title="Everything the front desk needs" text="Built around the daily workflow of a small gym — nothing more, nothing less." />
          <div className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(({ icon: Icon, title, text }) => (
              <div key={title} className="group rounded-2xl border border-line bg-white p-6 transition duration-300 hover:-translate-y-1 hover:border-flame/30 hover:shadow-[0_20px_40px_-20px_rgba(255,90,31,.35)]">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-charcoal text-flame transition group-hover:bg-flame group-hover:text-white">
                  <Icon className="h-5 w-5" />
                </span>
                <h3 className="mt-5 font-display text-[17px] font-bold">{title}</h3>
                <p className="mt-2 text-[14px] leading-relaxed text-ink-muted">{text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ------------------------------------------------ how it works */}
      <section id="how" className="scroll-mt-16 bg-canvas py-24">
        <div className="mx-auto max-w-6xl px-5">
          <SectionTitle eyebrow="How it works" title="Up and running before your next class" />
          <div className="mt-14 grid gap-6 md:grid-cols-3">
            {STEPS.map((s, i) => (
              <div key={s.n} className="relative rounded-2xl bg-white p-7 shadow-card">
                <div className="font-display text-5xl font-extrabold text-flame/20">{s.n}</div>
                <h3 className="mt-3 font-display text-lg font-bold">{s.title}</h3>
                <p className="mt-2 text-[14px] leading-relaxed text-ink-muted">{s.text}</p>
                {i < STEPS.length - 1 && <ArrowRight className="absolute -right-5 top-1/2 z-10 hidden h-5 w-5 -translate-y-1/2 text-flame md:block" />}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ------------------------------------------------ pricing */}
      <section id="pricing" className="scroll-mt-16 py-24">
        <div className="mx-auto max-w-6xl px-5">
          <SectionTitle eyebrow="Pricing" title="Simple plans that grow with you" text="Illustrative pricing for this MVP — there is no checkout or billing in this demo." />
          <div className="mt-14 grid items-start gap-5 md:grid-cols-3">
            {PRICING.map((p) => (
              <div key={p.name} className={cn('relative rounded-2xl border p-7', p.featured ? 'border-charcoal bg-charcoal text-white shadow-[0_30px_60px_-25px_rgba(0,0,0,.6)] md:-translate-y-3' : 'border-line bg-white')}>
                {p.featured && <span className="absolute -top-3 left-7 rounded-full bg-flame px-3 py-1 text-[11.5px] font-semibold text-white">Most popular</span>}
                <h3 className="font-display text-lg font-bold">{p.name}</h3>
                <p className={cn('mt-1 text-[13.5px]', p.featured ? 'text-white/60' : 'text-ink-muted')}>{p.blurb}</p>
                <div className="mt-5 flex items-baseline gap-1">
                  <span className="font-display text-5xl font-extrabold tracking-tight">${p.price}</span>
                  <span className={p.featured ? 'text-white/50' : 'text-ink-muted'}>/month</span>
                </div>
                <ul className="mt-6 space-y-2.5 text-[14px]">
                  {p.features.map((f) => (
                    <li key={f} className="flex items-center gap-2.5">
                      <Check className={cn('h-4 w-4', p.featured ? 'text-flame' : 'text-success')} /> {f}
                    </li>
                  ))}
                </ul>
                <button onClick={demo} className={cn('mt-7 w-full rounded-xl py-3 text-[14px] font-semibold transition', p.featured ? 'bg-flame text-white hover:bg-flame-2' : 'border border-line-strong hover:bg-canvas')}>
                  Try it in the demo
                </button>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ------------------------------------------------ CTA */}
      <section className="px-5 pb-24">
        <div className="relative mx-auto max-w-6xl overflow-hidden rounded-3xl bg-charcoal px-8 py-14 text-center text-white sm:px-14">
          <div className="pointer-events-none absolute -right-20 -top-20 h-72 w-72 rounded-full bg-flame/30 blur-3xl" />
          <Zap className="relative mx-auto h-9 w-9 text-flame" />
          <h2 className="relative mt-4 font-display text-3xl font-bold sm:text-4xl">See it with a real gym’s worth of data</h2>
          <p className="relative mx-auto mt-3 max-w-xl text-white/60">The demo loads a fictional gym with 30 members, 3 plans, 5 trainers, 10 classes and months of payments and visits.</p>
          <button onClick={demo} className="relative mt-8 inline-flex items-center gap-2 rounded-xl bg-flame px-7 py-3.5 font-semibold transition hover:bg-flame-2">
            Launch demo <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </section>

      {/* ------------------------------------------------ footer */}
      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-5 py-8 text-[13px] text-ink-muted sm:flex-row">
          <div className="flex items-center gap-2">
            <GymLogo size={24} />
            <span className="font-display font-bold text-ink">GymFlow</span>
            <span>· Gym management MVP</span>
          </div>
          <div className="flex gap-6">
            <a href="#features" className="hover:text-ink">
              Features
            </a>
            <a href="#pricing" className="hover:text-ink">
              Pricing
            </a>
            <Link to="/login" className="hover:text-ink">
              Login
            </Link>
          </div>
          <span>© {new Date().getFullYear()} GymFlow. Demo product.</span>
        </div>
      </footer>
    </div>
  );
}

function SectionTitle({ eyebrow, title, text }: { eyebrow: string; title: string; text?: string }) {
  return (
    <div className="mx-auto max-w-2xl text-center">
      <div className="text-[12.5px] font-bold uppercase tracking-[0.16em] text-flame">{eyebrow}</div>
      <h2 className="mt-3 font-display text-3xl font-bold tracking-tight sm:text-[40px] sm:leading-tight">{title}</h2>
      {text && <p className="mt-4 text-[16px] text-ink-muted">{text}</p>}
    </div>
  );
}

function Kettlebell({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" fill="currentColor" className={className} aria-hidden>
      <path d="M30 34a20 20 0 0 1 40 0h-9a11 11 0 0 0-22 0z" />
      <circle cx="50" cy="64" r="30" />
    </svg>
  );
}
function DumbbellArt({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 200 80" fill="currentColor" className={className} aria-hidden>
      <rect x="10" y="15" width="18" height="50" rx="5" />
      <rect x="30" y="5" width="18" height="70" rx="5" />
      <rect x="48" y="34" width="104" height="12" rx="4" />
      <rect x="152" y="5" width="18" height="70" rx="5" />
      <rect x="172" y="15" width="18" height="50" rx="5" />
    </svg>
  );
}
