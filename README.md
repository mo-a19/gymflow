# GymFlow — Gym Management MVP

A lightweight gym management web app for small gyms and fitness studios. It covers members, membership plans, front-desk check-ins, classes and bookings, manual payment tracking, and a live dashboard.

**Stack:** React 18, TypeScript, Vite 6, Tailwind CSS 3, Recharts, Lucide icons, and Supabase (Postgres, Auth, row-level security).

---

## Two ways to run it

| Mode | Where the data lives | When it's used |
|---|---|---|
| **Demo** | The browser's `localStorage` (fictional data) | **Try demo** button, or `/demo`. Always available, no setup. |
| **Supabase** | Your Supabase Postgres, private per admin account via RLS | **Login** page, when `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are set |

If the Supabase variables are not set, the login page says so plainly and points to the demo.

### Demo data (fictional)
The demo loads a fictional gym, *Iron Pulse Fitness*, with:
- 30 members
- 3 plans (Basic $29/mo, Premium $59/mo, Annual $549/yr)
- 5 trainers and 10 upcoming classes, one of them full
- 12 months of payment history, including pending and overdue renewals (references start with `DEMO-`)
- 30 days of attendance, with a few members currently checked in

Dates are generated relative to today, so the demo always looks current. Use **Profile menu → Reset demo data** to restore it.

### Payments are manual records
GymFlow does **not** connect to any payment gateway. **Record payment** logs money collected at the desk or by bank transfer, and no card is charged. The app shows this notice on the Payments page and in the record-payment dialog. The pricing section on the landing page is illustrative too; there is no checkout.

---

## Features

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
  - Paid / pending / overdue tabs; filters by method and month; a 12-month revenue chart; CSV export.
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

1. Create a project at [supabase.com](https://supabase.com).
2. In **SQL Editor**, run `supabase/migrations/0001_gymflow_schema.sql`. It creates the tables, constraints, rule triggers and RLS policies.
3. In **Project Settings → API**, copy the Project URL and the `anon` public key.
4. Create `.env.local` from `.env.example`:
   ```
   VITE_SUPABASE_URL=https://YOUR-PROJECT.supabase.co
   VITE_SUPABASE_ANON_KEY=YOUR-ANON-KEY
   ```
5. Optional: under **Authentication → Providers → Email**, turn off "Confirm email" for instant sign-up while testing.
6. Restart `npm run dev`, then create an account from the login page.

### Security model
- Each table has an `owner_id` column that defaults to `auth.uid()`. One policy per table (`owner_id = auth.uid()`) means each admin sees and edits only their own gym.
- The `anon` role has no table access.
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

## Project structure

```
src/
  App.tsx                  routes: /, /login, /demo, /app/*
  lib/
    types.ts               row types (mirror the SQL tables)
    logic.ts               pure rules: status, expiry, payment state, dashboard stats
    seed.ts                deterministic fictional demo data
    datasource.ts          DemoSource (localStorage) and SupabaseSource
    store.tsx              session + gym state, actions with validation
  components/
    ui/                    buttons, inputs, modal, drawer, dropdown, toast, tables…
    Shell.tsx              sidebar layout, member search, profile menu
    gym.tsx                status badges, member picker, member form
    PaymentModal.tsx
  pages/                   Landing, Login, Dashboard, Members, MemberDetail,
                           Plans, Attendance, Payments, Classes, Settings
supabase/
  migrations/0001_gymflow_schema.sql
  tests/                   local Postgres stub + RLS/rule tests
```

## Testing notes

- **UI:** an end-to-end Playwright suite drove the production build in demo mode. It covered member CRUD and validation, check-in rules, payments and renewal, mark-paid, class booking rules, plans, settings, archive/restore, persistence, reset, route guards and mobile overflow. All checks passed.
- **Database:** `supabase/tests/rls_and_rules_test.sql` runs against plain Postgres 16 with `supabase_stub.sql`. It checks the triggers, constraints and cross-tenant RLS isolation.
- **Supabase adapter:** `SupabaseSource` was exercised through `@supabase/supabase-js` against PostgREST (the REST layer Supabase uses) on that schema, with JWTs for two different admins. Covered: load, bulk sample insert, CRUD, friendly error mapping, DB rule enforcement and RLS isolation.
- **Not tested:** a live hosted Supabase project, including Supabase Auth sign-up and sign-in emails. Do a quick manual check after connecting your project.
