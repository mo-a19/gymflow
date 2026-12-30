-- GymFlow 0002: logins for front desk, trainers and members.
--
-- owner_id stays the id of the gym on every table (it is the owner's user id).
--   owner       everything in their own gym (policy "owner_all" from 0001)
--   front desk  members, check-ins, bookings and manual payments of that gym
--   trainer     only the classes they teach and the bookings in them
--   member      only their own data (mostly through the functions in 0005)
--
-- Helper functions live in the "private" schema, which the API does not expose.

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

-- ---------------------------------------------------------------- tables
-- Dates such as "expires today" are judged in the gym's own time zone.
alter table public.gym_settings add column if not exists timezone text not null default 'UTC';

-- The login that belongs to a member profile. Set only by accept_invite().
alter table public.members add column if not exists user_id uuid unique references auth.users (id) on delete set null;

create table if not exists public.staff (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references auth.users (id) on delete cascade,
  user_id     uuid not null unique references auth.users (id) on delete cascade,
  email       text not null,
  full_name   text not null check (char_length(full_name) between 1 and 80),
  role        text not null check (role in ('front_desk', 'trainer')),
  trainer_id  uuid references public.trainers (id) on delete set null,
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  constraint staff_trainer_link check (role = 'trainer' or trainer_id is null)
);
create index if not exists staff_owner_idx on public.staff (owner_id);

-- Invitations are links with a random token. Only a hash of the token is stored.
create table if not exists public.invites (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references auth.users (id) on delete cascade,
  token_hash  bytea not null unique,
  kind        text not null check (kind in ('member', 'front_desk', 'trainer')),
  member_id   uuid references public.members (id) on delete cascade,
  trainer_id  uuid references public.trainers (id) on delete cascade,
  full_name   text not null,
  email       text not null,
  expires_at  timestamptz not null default now() + interval '7 days',
  accepted_at timestamptz,
  created_at  timestamptz not null default now(),
  constraint invites_target check (
    (kind = 'member' and member_id is not null and trainer_id is null) or
    (kind = 'trainer' and trainer_id is not null and member_id is null) or
    (kind = 'front_desk' and trainer_id is null and member_id is null))
);
create index if not exists invites_owner_idx on public.invites (owner_id, created_at desc);
create index if not exists bookings_member_idx on public.bookings (member_id);
create index if not exists attendance_member_idx on public.attendance (member_id, check_in desc);
create index if not exists payments_member_idx on public.payments (member_id);
create index if not exists classes_trainer_idx on public.classes (trainer_id, class_date);

-- ---------------------------------------------------------------- who is asking?
-- security definer: these read staff/members without going through row level security.
create or replace function private.desk_gym() returns uuid
language sql stable security definer set search_path = '' as $$
  select owner_id from public.staff where user_id = auth.uid() and active and role = 'front_desk'
$$;
create or replace function private.my_trainer() returns uuid
language sql stable security definer set search_path = '' as $$
  select trainer_id from public.staff where user_id = auth.uid() and active and role = 'trainer'
$$;
create or replace function private.my_member() returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.members where user_id = auth.uid()
$$;
-- The gym that new rows belong to when the caller does not say.
create or replace function private.my_gym() returns uuid
language sql stable security definer set search_path = '' as $$
  select coalesce(private.desk_gym(), auth.uid())
$$;
-- Raises unless the caller is the owner or front desk of a gym. Returns that gym.
create or replace function private.require_desk() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare g uuid := private.desk_gym();
begin
  if g is not null then return g; end if;
  if exists (select 1 from public.gym_settings where owner_id = auth.uid())
     and not exists (select 1 from public.staff where user_id = auth.uid())
     and private.my_member() is null then
    return auth.uid();
  end if;
  raise exception 'You do not have permission to do this' using errcode = 'insufficient_privilege';
end $$;
create or replace function private.gym_now(gym uuid) returns timestamp
language sql stable security definer set search_path = '' as $$
  select now() at time zone coalesce((select timezone from public.gym_settings where owner_id = gym), 'UTC')
$$;
create or replace function private.gym_today(gym uuid) returns date
language sql stable security definer set search_path = '' as $$
  select private.gym_now(gym)::date
$$;
-- True when the statement comes straight from the API and not from one of our own functions.
create or replace function private.is_client() returns boolean
language sql stable set search_path = '' as $$
  select current_user in ('authenticated', 'anon')
$$;
create or replace function private.log(gym uuid, k text, msg text) returns void
language sql security definer set search_path = '' as $$
  insert into public.activity (owner_id, kind, message) values (gym, k, msg)
$$;

revoke all on all functions in schema private from public;
grant execute on function private.desk_gym(), private.my_trainer(), private.my_member(), private.my_gym(), private.is_client(), private.gym_now(uuid), private.gym_today(uuid) to authenticated, service_role;

do $$
declare t text;
begin
  foreach t in array array['plans','members','trainers','classes','bookings','attendance','payments','activity'] loop
    execute format('alter table public.%I alter column owner_id set default private.my_gym()', t);
  end loop;
end $$;

-- ---------------------------------------------------------------- rules
create or replace function private.check_timezone() returns trigger
language plpgsql set search_path = '' as $$
begin
  perform now() at time zone new.timezone;
  return new;
exception when invalid_parameter_value then
  raise exception 'Unknown time zone: %', new.timezone;
end $$;
drop trigger if exists gym_settings_timezone on public.gym_settings;
create trigger gym_settings_timezone before insert or update of timezone on public.gym_settings
  for each row execute function private.check_timezone();

-- Every row a record points to must belong to the same gym, and a record never moves to another gym.
create or replace function private.same_gym() returns trigger
language plpgsql security definer set search_path = '' as $$
declare j jsonb := to_jsonb(new); bad text;
begin
  if tg_op = 'UPDATE' and new.owner_id is distinct from old.owner_id then
    raise exception 'A record cannot be moved to another gym' using errcode = 'insufficient_privilege';
  end if;
  if j ->> 'member_id' is not null and not exists (select 1 from public.members where id = (j ->> 'member_id')::uuid and owner_id = new.owner_id) then bad := 'Member'; end if;
  if j ->> 'plan_id' is not null and not exists (select 1 from public.plans where id = (j ->> 'plan_id')::uuid and owner_id = new.owner_id) then bad := 'Plan'; end if;
  if j ->> 'class_id' is not null and not exists (select 1 from public.classes where id = (j ->> 'class_id')::uuid and owner_id = new.owner_id) then bad := 'Class'; end if;
  if j ->> 'trainer_id' is not null and not exists (select 1 from public.trainers where id = (j ->> 'trainer_id')::uuid and owner_id = new.owner_id) then bad := 'Trainer'; end if;
  if bad is not null then raise exception '% not found', bad using errcode = 'foreign_key_violation'; end if;
  return new;
end $$;
do $$
declare t text;
begin
  foreach t in array array['plans','members','trainers','classes','bookings','attendance','payments','activity','staff','invites'] loop
    execute format('drop trigger if exists a_same_gym on public.%I', t);
    execute format('create trigger a_same_gym before insert or update on public.%I for each row execute function private.same_gym()', t);
  end loop;
end $$;

-- The API can never connect a member profile to a login. Only accept_invite() and unlink_member() can.
create or replace function private.members_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if private.is_client() and new.user_id is distinct from (case when tg_op = 'UPDATE' then old.user_id end) then
    raise exception 'The login of a member can only be changed with an invite' using errcode = 'insufficient_privilege';
  end if;
  return new;
end $$;
drop trigger if exists members_guard on public.members;
create trigger members_guard before insert or update on public.members
  for each row execute function private.members_guard();

-- Check-ins: same rules as 0001, now judged on the gym's own date.
create or replace function public.enforce_checkin_rules() returns trigger
language plpgsql security definer set search_path = '' as $$
declare m record; tz text;
begin
  select status, expiry_date into m from public.members where id = new.member_id;
  if m is null then raise exception 'Member not found'; end if;
  -- Only the owner may add visits with another time (importing old records).
  if auth.uid() is distinct from new.owner_id then new.check_in := now(); end if;
  tz := coalesce((select timezone from public.gym_settings where owner_id = new.owner_id), 'UTC');
  if m.status <> 'active' then raise exception 'Membership is %', m.status; end if;
  if m.expiry_date < (new.check_in at time zone tz)::date then raise exception 'Membership expired on %', m.expiry_date; end if;
  return new;
end $$;

-- After a check-in only the check-out time can change.
create or replace function private.attendance_update_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.member_id <> old.member_id or new.check_in <> old.check_in then
    raise exception 'A visit cannot be changed after check-in' using errcode = 'insufficient_privilege';
  end if;
  if old.check_out is not null and new.check_out is null then
    raise exception 'This visit is already finished';
  end if;
  -- A front desk computer with a slow clock must not break the check-out.
  if new.check_out < new.check_in then new.check_out := now(); end if;
  return new;
end $$;
drop trigger if exists attendance_update_guard on public.attendance;
create trigger attendance_update_guard before update on public.attendance
  for each row execute function private.attendance_update_guard();

-- Bookings: the class row is locked, so two people can never take the last place together.
create or replace function public.enforce_booking_rules() returns trigger
language plpgsql security definer set search_path = '' as $$
declare c record; m record; booked integer; started boolean;
begin
  select status, capacity, class_date, start_time into c from public.classes where id = new.class_id for update;
  if c is null then raise exception 'Class not found'; end if;
  if c.status <> 'scheduled' then raise exception 'Class is cancelled'; end if;
  if exists (select 1 from public.bookings where class_id = new.class_id and member_id = new.member_id) then
    raise exception 'Member is already booked for this class' using errcode = 'unique_violation';
  end if;
  select count(*) into booked from public.bookings where class_id = new.class_id;
  if booked >= c.capacity then raise exception 'Class is full'; end if;

  started := (c.class_date + c.start_time) <= private.gym_now(new.owner_id);
  if started then
    -- Only the owner may add bookings to a past class (importing old records).
    if auth.uid() is distinct from new.owner_id then raise exception 'This class has already started'; end if;
    return new;
  end if;
  select status, expiry_date into m from public.members where id = new.member_id;
  if m.status <> 'active' then raise exception 'Membership is %', m.status; end if;
  if m.expiry_date < private.gym_today(new.owner_id) then raise exception 'Membership expired on %', m.expiry_date; end if;
  return new;
end $$;

-- ---------------------------------------------------------------- row level security
alter table public.staff enable row level security;
alter table public.invites enable row level security;

-- Supabase grants new tables to the API roles by default, so take everything back first.
revoke all on public.staff, public.invites from public, anon, authenticated;
grant select, delete on public.staff to authenticated;
grant update (full_name, role, trainer_id, active) on public.staff to authenticated;
grant select (id, owner_id, kind, member_id, trainer_id, full_name, email, expires_at, accepted_at, created_at) on public.invites to authenticated;
grant all on all tables in schema public to service_role;

do $$
declare p record;
begin
  for p in select policyname, tablename from pg_policies where schemaname = 'public' and (policyname like 'desk_%' or policyname like 'trainer_%' or policyname like 'member_%' or policyname like 'staff_%' or policyname like 'invites_%') loop
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
  end loop;
end $$;

create policy staff_owner on public.staff for all to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy invites_owner on public.invites for select to authenticated using (owner_id = (select auth.uid()));
create policy invites_desk on public.invites for select to authenticated using (kind = 'member' and owner_id = (select private.desk_gym()));

-- Front desk: reads what it needs, changes only members, visits, bookings and manual payments.
create policy desk_read on public.gym_settings for select to authenticated using (owner_id = (select private.desk_gym()));
create policy desk_read on public.plans        for select to authenticated using (owner_id = (select private.desk_gym()));
create policy desk_read on public.trainers     for select to authenticated using (owner_id = (select private.desk_gym()));
create policy desk_read on public.classes      for select to authenticated using (owner_id = (select private.desk_gym()));
create policy desk_read on public.members      for select to authenticated using (owner_id = (select private.desk_gym()));
create policy desk_read on public.bookings     for select to authenticated using (owner_id = (select private.desk_gym()));
create policy desk_read on public.attendance   for select to authenticated using (owner_id = (select private.desk_gym()));
create policy desk_read on public.payments     for select to authenticated using (owner_id = (select private.desk_gym()));
create policy desk_read on public.activity     for select to authenticated using (owner_id = (select private.desk_gym()));
create policy desk_add  on public.members      for insert to authenticated with check (owner_id = (select private.desk_gym()));
create policy desk_add  on public.bookings     for insert to authenticated with check (owner_id = (select private.desk_gym()));
create policy desk_add  on public.attendance   for insert to authenticated with check (owner_id = (select private.desk_gym()));
create policy desk_add  on public.payments     for insert to authenticated with check (owner_id = (select private.desk_gym()));
create policy desk_add  on public.activity     for insert to authenticated with check (owner_id = (select private.desk_gym()));
create policy desk_edit on public.members      for update to authenticated using (owner_id = (select private.desk_gym())) with check (owner_id = (select private.desk_gym()));
create policy desk_edit on public.attendance   for update to authenticated using (owner_id = (select private.desk_gym())) with check (owner_id = (select private.desk_gym()));
create policy desk_edit on public.payments     for update to authenticated using (owner_id = (select private.desk_gym())) with check (owner_id = (select private.desk_gym()));
create policy desk_drop on public.bookings     for delete to authenticated using (owner_id = (select private.desk_gym()));

-- Trainers: their own classes and the bookings in those classes. Nothing else.
create policy trainer_read on public.classes  for select to authenticated using (trainer_id = (select private.my_trainer()));
create policy trainer_read on public.bookings for select to authenticated
  using (class_id in (select c.id from public.classes c where c.trainer_id = (select private.my_trainer())));

-- Members: their own bookings and visits. Profile and payments come from member_home(), which leaves out staff notes.
create policy member_read on public.bookings   for select to authenticated using (member_id = (select private.my_member()));
create policy member_read on public.attendance for select to authenticated using (member_id = (select private.my_member()));

-- ---------------------------------------------------------------- invites
create or replace function private.my_email() returns text
language sql stable security definer set search_path = '' as $$
  select lower(email) from auth.users where id = auth.uid()
$$;
revoke all on function private.my_email() from public;

-- Makes a new link and cancels older open links for the same person. Returns the token once.
create or replace function public.create_invite(p_kind text, p_member_id uuid default null, p_trainer_id uuid default null, p_email text default null, p_name text default null)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  gym uuid := private.require_desk();
  token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  v_email text := lower(trim(coalesce(p_email, '')));
  v_name text := trim(coalesce(p_name, ''));
  m record; t record;
begin
  if p_kind = 'member' then
    select full_name, email, user_id, status into m from public.members where id = p_member_id and owner_id = gym;
    if m is null then raise exception 'Member not found'; end if;
    if m.user_id is not null then raise exception 'This member already has a login'; end if;
    if m.status = 'archived' then raise exception 'This member is archived'; end if;
    v_email := lower(m.email); v_name := m.full_name;
  else
    if gym <> auth.uid() then raise exception 'Only the owner can invite staff' using errcode = 'insufficient_privilege'; end if;
    if p_kind = 'trainer' then
      select name, email into t from public.trainers where id = p_trainer_id and owner_id = gym;
      if t is null then raise exception 'Trainer not found'; end if;
      if v_email = '' then v_email := lower(trim(t.email)); end if;
      v_name := t.name;
    elsif p_kind = 'front_desk' then
      if v_name = '' then raise exception 'Enter a name'; end if;
    else
      raise exception 'Unknown invite type';
    end if;
    if exists (select 1 from public.staff where owner_id = gym and lower(email) = v_email and active) then raise exception 'This person already has a staff login'; end if;
  end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]{2,}$' then raise exception 'Enter a valid email address'; end if;

  delete from public.invites where owner_id = gym and accepted_at is null and kind = p_kind
    and case when p_kind = 'member' then member_id = p_member_id when p_kind = 'trainer' then trainer_id = p_trainer_id else email = v_email end;
  insert into public.invites (owner_id, token_hash, kind, member_id, trainer_id, full_name, email)
  values (gym, sha256(convert_to(token, 'utf8')), p_kind, case when p_kind = 'member' then p_member_id end, case when p_kind = 'trainer' then p_trainer_id end, v_name, v_email);
  return token;
end $$;

create or replace function public.cancel_invite(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare gym uuid := private.require_desk();
begin
  delete from public.invites where id = p_id and owner_id = gym and accepted_at is null and (kind = 'member' or gym = auth.uid());
end $$;

-- What the join page shows before the person has logged in.
create or replace function public.invite_info(p_token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('kind', i.kind, 'email', i.email, 'full_name', i.full_name, 'gym_name', coalesce(s.gym_name, 'Your gym'), 'logo_url', s.logo_url)
  from public.invites i left join public.gym_settings s on s.owner_id = i.owner_id
  where i.token_hash = sha256(convert_to(coalesce(p_token, ''), 'utf8')) and i.accepted_at is null and i.expires_at > now()
$$;

create or replace function public.accept_invite(p_token text) returns text
language plpgsql security definer set search_path = '' as $$
declare i public.invites; me uuid := auth.uid();
begin
  if me is null then raise exception 'Log in first' using errcode = 'insufficient_privilege'; end if;
  perform pg_advisory_xact_lock(hashtextextended(me::text, 0));
  select * into i from public.invites where token_hash = sha256(convert_to(coalesce(p_token, ''), 'utf8')) and accepted_at is null and expires_at > now() for update;
  if i.id is null then raise exception 'This invite link is not valid any more. Ask the gym for a new one.'; end if;
  if private.my_email() is distinct from i.email then raise exception 'This invite is for %. Log in with that email address.', i.email; end if;
  if exists (select 1 from public.gym_settings where owner_id = me)
     or private.my_member() is not null
     or exists (select 1 from public.staff where user_id = me and (active or owner_id <> i.owner_id)) then
    raise exception 'This login is already used for a gym. Use another email address.';
  end if;

  if i.kind = 'member' then
    update public.members set user_id = me where id = i.member_id and user_id is null and status <> 'archived';
    if not found then raise exception 'This membership already has a login'; end if;
  else
    insert into public.staff (owner_id, user_id, email, full_name, role, trainer_id) values (i.owner_id, me, i.email, i.full_name, i.kind, i.trainer_id)
    on conflict (user_id) do update set active = true, role = excluded.role, trainer_id = excluded.trainer_id, full_name = excluded.full_name, email = excluded.email;
  end if;
  update public.invites set accepted_at = now() where id = i.id;
  perform private.log(i.owner_id, 'member', i.full_name || case i.kind when 'member' then ' set up their member login' else ' joined the team' end);
  return i.kind;
end $$;

create or replace function public.unlink_member(p_member_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare gym uuid := private.require_desk();
begin
  update public.members set user_id = null where id = p_member_id and owner_id = gym;
  if not found then raise exception 'Member not found'; end if;
end $$;

-- A new owner sets up a gym. Accounts that already belong to a gym cannot.
create or replace function public.create_gym(p_name text, p_admin_name text, p_timezone text default 'UTC', p_currency text default 'USD') returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Log in first' using errcode = 'insufficient_privilege'; end if;
  perform pg_advisory_xact_lock(hashtextextended(me::text, 0));
  if private.my_member() is not null or exists (select 1 from public.staff where user_id = me) then raise exception 'This login already belongs to a gym'; end if;
  insert into public.gym_settings (owner_id, gym_name, admin_name, timezone, currency, business_email)
  values (me, trim(p_name), trim(p_admin_name), p_timezone, p_currency, '') on conflict (owner_id) do nothing;
end $$;

-- Extends a membership in one step on the server, so an old browser tab can never undo a newer renewal.
create or replace function public.renew_membership(p_member_id uuid, p_plan_id uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare gym uuid := private.require_desk(); m public.members; p record;
begin
  select * into m from public.members where id = p_member_id and owner_id = gym for update;
  if m.id is null then raise exception 'Member not found'; end if;
  select id, duration_months into p from public.plans where id = coalesce(p_plan_id, m.plan_id) and owner_id = gym;
  if p is null then raise exception 'Plan not found'; end if;
  update public.members set
    expiry_date = (greatest(expiry_date, private.gym_today(gym)) + make_interval(months => p.duration_months))::date,
    plan_id = p.id,
    status = case when status = 'archived' then 'archived' else 'active' end
  where id = m.id returning * into m;
  return to_jsonb(m);
end $$;

revoke all on function public.create_invite(text, uuid, uuid, text, text), public.cancel_invite(uuid), public.invite_info(text), public.accept_invite(text), public.unlink_member(uuid), public.create_gym(text, text, text, text), public.renew_membership(uuid, uuid) from public, anon, authenticated;
grant execute on function public.create_invite(text, uuid, uuid, text, text), public.cancel_invite(uuid), public.accept_invite(text), public.unlink_member(uuid), public.create_gym(text, text, text, text), public.renew_membership(uuid, uuid) to authenticated;
grant execute on function public.invite_info(text) to anon, authenticated;
