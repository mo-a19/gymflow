# GymFlow — Gym Management MVP

A gym management web app for small gyms and fitness studios, with a login for the owner, the front desk, trainers and members. It covers members, plans, QR check-in, classes and bookings, payments and a live dashboard.

**To put it online (Supabase, Hostinger, Stripe): see [docs/SETUP.md](docs/SETUP.md).**

**Stack:** React 18, TypeScript, Vite 6, Tailwind CSS 3, Recharts, Lucide icons, Supabase (Postgres, Auth, row-level security, Edge Functions) and Stripe Checkout.

---

## Two ways to run it

| Mode | Where the data lives | When it's used |
|---|---|---|
| **Demo** | The browser's `localStorage` (fictional data) | **Try demo** button, or `/demo`. Always available, no setup. |
| **Supabase** | Your Supabase Postgres, private per gym and per role via RLS | **Login** page, when `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are set |

If the Supabase variables are not set, the login page says so plainly and points to the demo.

### Demo data (fictional)
The demo loads a fictional gym, *Iron Pulse Fitness*, with:
- 30 members
- 3 plans (Basic $29/mo, Premium $59/mo, Annual $549/yr)
- 5 trainers and 10 upcoming classes, one of them full
- 12 months of payment history, including pending and overdue renewals (references start with `DEMO-`)
- 30 days of attendance, with a few members currently checked in

Dates are generated relative to today, so the demo always looks current. Use **Profile menu → Reset demo data** to restore it. **View as** (top right) shows the same gym as the owner, front desk, trainer or member. `/demo?as=member` opens a view directly.

### Payments
- **By hand:** *Record payment* writes down money you received at the desk or by bank. No card is charged.
- **Online (off by default):** members pay with Stripe Checkout. It needs one setting, `STRIPE_SECRET_KEY` in the Supabase function secrets, and stays off until that is there. The demo never takes payments, and the prices on the landing page are only an example.

---

## Features

- **Logins and roles**

  | | Owner | Front desk | Trainer | Member |
  |---|---|---|---|---|
  | Members, check-in, bookings | ✓ | ✓ | | own only |
  | Record payments | ✓ | ✓ | | |
  | Revenue on the screen, delete payments | ✓ | | | |
  | Plans, class schedule, settings, staff | ✓ | | | |
  | See classes | all | all | own, with names | all, own bookings |

  People get in with an invite link (works once, 7 days, one email address). Front desk staff do not see revenue totals, but they can open the payment list they work with.
- **QR check-in** — the member shows a code that works once and for 60 seconds. The front desk scans it with a phone or laptop camera, or types it.
- **Member page** — plan and days left, check-in code, book and cancel classes, payments, visits, and automatic renewal when online payment is on.
- **Dashboard** — total members, active memberships, monthly revenue (completed payments only, with change vs last month), today's check-ins, overdue alert, 6-month revenue chart, 14-day attendance chart, memberships expiring within 7 days, upcoming classes and recent activity. Every number is computed from the stored records.
- **Members**
  - Add, edit, view, archive and restore members.
  - Search by name, email or phone; filter by status tab and by plan; sort; paginate.
  - Each profile shows the membership progress bar, payments, visits and class bookings.
  - Expiry is calculated from the plan's duration, and you can override it.
- **Plans** — create, edit, activate/deactivate or delete plans (name, price, duration, description). A plan with members assigned can't be deleted.
- **Attendance**
  - Search a member, then check them in or out.
  - Blocked automatically: a second active check-in, and expired, inactive or archived memberships.
  - "In the gym now" panel, plus daily history with a date picker and name filter.
- **Payments**
  - Record a payment as paid or pending, with method, reference, notes and an optional **renew membership**. Renewal extends the expiry from the later of today or the current expiry.
  - Mark pending payments as paid; delete records.
  - Paid / pending / overdue / failed tabs; filters by method and month; a 12-month revenue chart; CSV export.
- **Classes**
  - Schedule, edit, cancel and reinstate classes (trainer, date, time, capacity, location).
  - Register members from a side panel. Duplicate bookings, overbooking, booking expired members and booking started or cancelled classes are all blocked.
- **Settings** — gym name, logo upload (≤300 KB), business email, phone, address, currency, opening hours per day, admin profile, and trainer management.
- **Auth** — Supabase email/password sign-in and sign-up, guarded `/app` routes, and a prompt to load sample data (or start empty) for a new account.

Validation, toasts, confirmation dialogs, loading skeletons, empty states and a responsive layout (mobile drawer sidebar) are used throughout.

---

## Local development

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # type-check + production build to dist/
npm run preview    # serve the production build
```

Node 18+ (20 recommended).

## Connecting Supabase

Follow part 1 of [docs/SETUP.md](docs/SETUP.md): run the files in `supabase/migrations` in order, then put the two public values in `.env.local`.

### Security model
- Every row belongs to one gym (`owner_id`). Row-level security decides per role what a login can read and change. The screens hide what a role cannot use, but the database is what stops it.
- Members and trainers have almost no direct table access. They use database functions that only return their own data.
- Members can only change their own bookings. Memberships change only through staff or a payment that Stripe confirms.
- Invite links and check-in codes work once and are stored only as hashes. Links stop after 7 days, codes after 60 seconds.
- The Stripe webhook reads every event back from Stripe with the secret key before it believes it (or checks the signature, if you set your own signing secret). An event that arrives twice counts once.
- The database enforces the business rules as well as the UI:
  - a partial unique index allows one open check-in per member;
  - triggers block check-ins on expired or inactive memberships, overbooking and bookings for cancelled classes;
  - unique constraints cover member email and class bookings;
  - check constraints cover payment status vs paid date, class times and capacity.
- Only the public anon key goes in the frontend. Never put the `service_role` key in a `VITE_*` variable.

## Deploying to Netlify

`netlify.toml` is included: build `npm run build`, publish `dist`, Node 20, plus the SPA redirect for deep links.

- **Git:** push to GitHub → Netlify → *Add new site → Import from Git*. Add the two `VITE_SUPABASE_*` variables in *Site settings → Environment variables* if you want real accounts. Leave them out for a demo-only site.
- **Manual:** `npm run build`, then drag `dist/` into Netlify's deploy dropzone.

## Hostinger or other static hosting

Upload the contents of `dist/`, including `.htaccess`. Steps are in [docs/SETUP.md](docs/SETUP.md).

## Project structure

```
src/
  App.tsx                  routes, and which app opens for which role
  lib/
    types.ts               row types (mirror the SQL tables)
    logic.ts               pure rules: status, expiry, payment state, dashboard stats
    seed.ts                deterministic fictional demo data
    datasource.ts          DemoSource (localStorage) and SupabaseSource
    store.tsx              session + gym state, actions with validation
    portal.ts              data for the member and trainer pages (demo and Supabase)
  components/
    ui/                    buttons, inputs, modal, drawer, dropdown, toast, tables…
    Shell.tsx              sidebar layout, member search, profile menu
    gym.tsx                status badges, member picker, member form
    PaymentModal.tsx
  pages/                   Landing, Login, Dashboard, Members, MemberDetail,
                           Plans, Attendance, Payments, Classes, Settings,
                           Join, NewGym, ResetPassword, portal/ (member, trainer)
supabase/
  migrations/              0001 to 0007, run in order
  functions/               stripe-billing and stripe-webhook + tests
  tests/                   SQL tests for rules, roles and gyms
  local/                   test backend for this computer
```

## Tests

```bash
cd supabase/local
npm install
npm run test:sql      # roles, rules and gym separation on a real PostgreSQL
npm run test:stripe   # payments with a pretend Stripe
npm start             # local backend for the app; set PAYMENTS=1 for a pretend payment page
```

**Also checked by hand on a hosted Supabase project:** owner sign-up with the confirmation email, a member, a check-in, a payment record, an invite link, a trainer, a class and a booking.

**Not tested yet:** member and staff logins on the hosted project, custom email sending, and payments with a real Stripe key.
