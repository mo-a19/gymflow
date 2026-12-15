-- GymFlow schema for Supabase (PostgreSQL 15+)
-- Every row belongs to the admin who created it (owner_id = auth.uid()).
-- Row Level Security ensures an admin can only read and write their own gym's data.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- tables
create table if not exists public.gym_settings (
  owner_id        uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  gym_name        text not null default 'My Gym' check (char_length(gym_name) between 1 and 80),
  logo_url        text,
  business_email  text,
  phone           text,
  address         text,
  currency        text not null default 'USD',
  -- { "mon": {"open":"06:00","close":"22:00","closed":false}, ... }
  hours           jsonb not null default '{}'::jsonb,
  admin_name      text,
  updated_at      timestamptz not null default now()
);

create table if not exists public.plans (
  id              uuid primary key default gen_random_uuid(),
  owner_id        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name            text not null check (char_length(name) between 1 and 60),
  price           numeric(10,2) not null check (price >= 0),
  duration_months integer not null check (duration_months between 1 and 36),
  description     text not null default '',
  active          boolean not null default true,
  created_at      timestamptz not null default now()
);

create table if not exists public.members (
  id              uuid primary key default gen_random_uuid(),
  owner_id        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  full_name       text not null check (char_length(full_name) between 2 and 80),
  email           text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]{2,}$'),
  phone           text not null default '',
  plan_id         uuid references public.plans (id) on delete set null,
  join_date       date not null,
  expiry_date     date not null,
  status          text not null default 'active' check (status in ('active', 'inactive', 'archived')),
  notes           text not null default '',
  created_at      timestamptz not null default now(),
  constraint members_dates check (expiry_date >= join_date),
  constraint members_email_unique unique (owner_id, email)
);

create table if not exists public.trainers (
  id              uuid primary key default gen_random_uuid(),
  owner_id        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name            text not null check (char_length(name) between 2 and 80),
  specialty       text not null default '',
  email           text not null default '',
  active          boolean not null default true,
  created_at      timestamptz not null default now()
);

create table if not exists public.classes (
  id              uuid primary key default gen_random_uuid(),
  owner_id        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name            text not null check (char_length(name) between 2 and 60),
  trainer_id      uuid references public.trainers (id) on delete set null,
  class_date      date not null,
  start_time      time not null,
  end_time        time not null,
  capacity        integer not null check (capacity between 1 and 500),
  location        text not null default '',
  description     text not null default '',
  status          text not null default 'scheduled' check (status in ('scheduled', 'cancelled')),
  created_at      timestamptz not null default now(),
  constraint classes_times check (end_time > start_time)
);

create table if not exists public.bookings (
  id              uuid primary key default gen_random_uuid(),
  owner_id        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  class_id        uuid not null references public.classes (id) on delete cascade,
  member_id       uuid not null references public.members (id) on delete cascade,
  created_at      timestamptz not null default now(),
  -- a member can only be booked once per class
  constraint bookings_unique unique (class_id, member_id)
);

create table if not exists public.attendance (
  id              uuid primary key default gen_random_uuid(),
  owner_id        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  member_id       uuid not null references public.members (id) on delete cascade,
  check_in        timestamptz not null default now(),
  check_out       timestamptz,
  constraint attendance_order check (check_out is null or check_out >= check_in)
);
-- at most one open (not checked-out) visit per member
create unique index if not exists attendance_one_active on public.attendance (member_id) where check_out is null;

create table if not exists public.payments (
  id              uuid primary key default gen_random_uuid(),
  owner_id        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  member_id       uuid not null references public.members (id) on delete cascade,
  plan_id         uuid references public.plans (id) on delete set null,
  amount          numeric(10,2) not null check (amount > 0),
  status          text not null check (status in ('paid', 'pending')),
  method          text not null default 'cash' check (method in ('cash', 'card', 'bank_transfer', 'other')),
  due_date        date not null,
  paid_date       date,
  reference       text not null default '',
  notes           text not null default '',
  created_at      timestamptz not null default now(),
  constraint payments_paid_date check ((status = 'paid') = (paid_date is not null))
);

create table if not exists public.activity (
  id              uuid primary key default gen_random_uuid(),
  owner_id        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind            text not null,
  message         text not null,
  created_at      timestamptz not null default now()
);

create index if not exists members_owner_idx    on public.members (owner_id);
create index if not exists attendance_owner_idx on public.attendance (owner_id, check_in desc);
create index if not exists payments_owner_idx   on public.payments (owner_id, due_date desc);
create index if not exists classes_owner_idx    on public.classes (owner_id, class_date);
create index if not exists activity_owner_idx   on public.activity (owner_id, created_at desc);

-- ---------------------------------------------------------------- business rules enforced in the database
-- Check-ins are only allowed for members whose membership is active and not expired.
create or replace function public.enforce_checkin_rules() returns trigger
language plpgsql security invoker as $$
declare m record;
begin
  select status, expiry_date into m from public.members where id = new.member_id;
  if m is null then raise exception 'Member not found'; end if;
  if m.status <> 'active' then raise exception 'Membership is %', m.status; end if;
  if m.expiry_date < (new.check_in at time zone 'utc')::date then raise exception 'Membership expired on %', m.expiry_date; end if;
  return new;
end $$;
drop trigger if exists attendance_checkin_rules on public.attendance;
create trigger attendance_checkin_rules before insert on public.attendance
  for each row execute function public.enforce_checkin_rules();

-- Bookings: class must be scheduled and not full.
create or replace function public.enforce_booking_rules() returns trigger
language plpgsql security invoker as $$
declare c record; booked integer;
begin
  select status, capacity into c from public.classes where id = new.class_id for update;
  if c is null then raise exception 'Class not found'; end if;
  if c.status <> 'scheduled' then raise exception 'Class is cancelled'; end if;
  if exists (select 1 from public.bookings where class_id = new.class_id and member_id = new.member_id) then
    raise exception 'Member is already booked for this class' using errcode = 'unique_violation';
  end if;
  select count(*) into booked from public.bookings where class_id = new.class_id;
  if booked >= c.capacity then raise exception 'Class is full'; end if;
  return new;
end $$;
drop trigger if exists bookings_rules on public.bookings;
create trigger bookings_rules before insert on public.bookings
  for each row execute function public.enforce_booking_rules();

-- ---------------------------------------------------------------- row level security
do $$
declare t text;
begin
  foreach t in array array['gym_settings','plans','members','trainers','classes','bookings','attendance','payments','activity'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "owner_all" on public.%I', t);
    execute format(
      'create policy "owner_all" on public.%I for all to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid())', t);
  end loop;
end $$;

-- anon users get nothing; authenticated users only their own rows (via the policies above)
revoke all on all tables in schema public from anon;
grant select, insert, update, delete on all tables in schema public to authenticated;
