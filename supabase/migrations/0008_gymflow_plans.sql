-- GymFlow 0008: gyms buy a GymFlow plan (Starter, Studio or Club) on the website.
--
-- The order is: pay first, then the account. So a purchase is stored under the buyer's email address and
-- belongs to whoever proves that address (the "account ready" email). Only the stripe-webhook function
-- writes here. The first gym of the website is the website owner's own gym and needs no plan.

create table if not exists public.gym_subscriptions (
  subscription_id      text primary key,
  email                text not null check (email = lower(email)),
  owner_id             uuid references auth.users (id) on delete set null,
  plan                 text not null,
  plan_name            text not null,
  price                numeric(10,2) not null,
  member_limit         integer,          -- empty = no limit
  has_classes          boolean not null default true,
  customer_id          text,
  gym_name             text not null default '',
  owner_name           text not null default '',
  status               text not null,
  current_period_end   timestamptz,
  cancel_at_period_end boolean not null default false,
  paid_at              timestamptz,      -- first payment that really arrived
  ready_email_at       timestamptz,      -- when we told the buyer that the account is ready
  last_event_at        timestamptz not null default 'epoch',
  created_at           timestamptz not null default now()
);
create index if not exists gym_subscriptions_email_idx on public.gym_subscriptions (email);
create index if not exists gym_subscriptions_owner_idx on public.gym_subscriptions (owner_id);
alter table public.gym_subscriptions enable row level security;
revoke all on public.gym_subscriptions from public, anon, authenticated;
grant all on public.gym_subscriptions to service_role;

-- Paid, and still running. A late renewal gets a week, so one failed card does not lock a gym out at once.
create or replace function private.plan_runs(s public.gym_subscriptions) returns boolean
language sql stable set search_path = '' as $$
  select s.paid_at is not null and s.status in ('active', 'trialing', 'past_due') and s.current_period_end + interval '7 days' > now()
$$;
-- The plan of a gym (or of a login that has no gym yet): the running one, else the newest.
create or replace function private.plan_of(who uuid) returns public.gym_subscriptions
language sql stable security definer set search_path = '' as $$
  select s from public.gym_subscriptions s
  where s.paid_at is not null and (s.owner_id = who or (s.owner_id is null and s.email = (select lower(u.email) from auth.users u where u.id = who)))
  order by coalesce(private.plan_runs(s), false) desc, s.created_at desc, s.subscription_id limit 1
$$;
-- Gyms that were made before plans were sold keep working without one. Filled only the first time this file runs.
-- To end that for a gym: delete from private.free_gyms where gym_id = '...';
do $$
begin
  if to_regclass('private.free_gyms') is null then
    create table private.free_gyms (gym_id uuid primary key references auth.users (id) on delete cascade);
    insert into private.free_gyms select owner_id from public.gym_settings;
  end if;
end $$;
alter table private.free_gyms enable row level security;
revoke all on private.free_gyms from public, anon, authenticated;

-- The website owner's own gym, an older gym, or a website that has no gym yet.
create or replace function private.needs_no_plan(who uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(who = (select gym_id from private.payment_gym), false) or exists (select 1 from private.free_gyms where gym_id = who) or not exists (select 1 from private.payment_gym)
$$;
revoke all on function private.plan_runs(public.gym_subscriptions), private.plan_of(uuid), private.needs_no_plan(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------- rules
-- No gym without a plan. Also covers a direct insert through the API.
create or replace function private.gym_needs_plan() returns trigger
language plpgsql security definer set search_path = '' as $$
declare s public.gym_subscriptions;
begin
  if auth.uid() is null or private.needs_no_plan(new.owner_id) or exists (select 1 from public.gym_settings where owner_id = new.owner_id) then return new; end if;
  s := private.plan_of(new.owner_id);
  if private.plan_runs(s) is not true then raise exception 'Choose a GymFlow plan first.' using errcode = 'insufficient_privilege'; end if;
  update public.gym_subscriptions set owner_id = new.owner_id where subscription_id = s.subscription_id and owner_id is null;
  return new;
end $$;
drop trigger if exists gym_needs_plan on public.gym_settings;
create trigger gym_needs_plan before insert on public.gym_settings for each row execute function private.gym_needs_plan();

-- New work needs a running plan. Nothing is hidden or deleted when a plan ends: it waits for the owner.
create or replace function private.plan_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare s public.gym_subscriptions; n integer;
begin
  if auth.uid() is null or private.needs_no_plan(new.owner_id) then return new; end if;
  s := private.plan_of(new.owner_id);
  if private.plan_runs(s) is not true then raise exception 'The GymFlow plan of this gym is not active. The owner can choose a plan.' using errcode = 'insufficient_privilege'; end if;
  if tg_table_name in ('classes', 'trainers') and not s.has_classes then
    raise exception 'Classes and trainers are not part of the % plan. Change your plan in Settings.', s.plan_name using errcode = 'insufficient_privilege';
  end if;
  if tg_table_name = 'members' and s.member_limit is not null then
    -- One at a time per gym, so two people at the desk cannot both add the last member.
    perform pg_advisory_xact_lock(hashtextextended('members ' || new.owner_id::text, 0));
    select count(*) into n from public.members where owner_id = new.owner_id and status <> 'archived';
    if n >= s.member_limit then raise exception 'Your % plan includes up to % members. Change your plan in Settings to add more.', s.plan_name, s.member_limit using errcode = 'insufficient_privilege'; end if;
  end if;
  return new;
end $$;
revoke all on function private.gym_needs_plan(), private.plan_guard() from public, anon, authenticated;
do $$
declare t text;
begin
  foreach t in array array['plans','members','trainers','classes','bookings','attendance','payments'] loop
    execute format('drop trigger if exists plan_guard on public.%I', t);
    execute format('create trigger plan_guard before insert on public.%I for each row execute function private.plan_guard()', t);
  end loop;
end $$;
drop trigger if exists plan_guard_unarchive on public.members;
create trigger plan_guard_unarchive before update of status on public.members
  for each row when (old.status = 'archived' and new.status <> 'archived') execute function private.plan_guard();

-- ---------------------------------------------------------------- for the website
-- What the app shows. Front desk people only learn whether the plan runs and what is in it.
create or replace function public.my_gymflow_plan() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare gym uuid := private.my_gym(); s public.gym_subscriptions; o jsonb;
begin
  if auth.uid() is null then raise exception 'Log in first' using errcode = 'insufficient_privilege'; end if;
  if private.needs_no_plan(gym) then return jsonb_build_object('free', true, 'active', true, 'has_classes', true); end if;
  s := private.plan_of(gym);
  o := jsonb_build_object('free', false, 'active', coalesce(private.plan_runs(s), false), 'has_classes', coalesce(s.has_classes, true));
  if gym <> auth.uid() or s.subscription_id is null then return o; end if;
  return o || jsonb_build_object('plan', s.plan, 'plan_name', s.plan_name, 'price', s.price, 'member_limit', s.member_limit, 'status', s.status,
    'current_period_end', s.current_period_end, 'cancel_at_period_end', s.cancel_at_period_end, 'gym_name', s.gym_name, 'owner_name', s.owner_name,
    'members', (select count(*) from public.members where owner_id = gym and status <> 'archived'));
end $$;

-- For the stripe-billing function, asked with the owner's own login.
create or replace function public.gymflow_plan_context() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.gym_subscriptions := private.plan_of(auth.uid());
begin
  if auth.uid() is null or s.subscription_id is null then raise exception 'This login has no GymFlow plan' using errcode = 'insufficient_privilege'; end if;
  return jsonb_build_object('subscription', s.subscription_id, 'customer', s.customer_id, 'plan', s.plan, 'active', private.plan_runs(s),
    'has_classes', s.has_classes, 'members', (select count(*) from public.members where owner_id = auth.uid() and status <> 'archived'));
end $$;

-- May this address buy a plan?  ok | has_plan | other_gym
create or replace function public.gymflow_plan_check(p_email text) returns text
language plpgsql stable security definer set search_path = '' as $$
declare who uuid; mail text := lower(trim(p_email));
begin
  select id into who from auth.users where lower(email) = mail limit 1;
  if exists (select 1 from public.gym_subscriptions s where s.email = mail and private.plan_runs(s))
     or (who is not null and (who = (select gym_id from private.payment_gym) or exists (select 1 from private.free_gyms where gym_id = who) or private.plan_runs(private.plan_of(who)))) then return 'has_plan'; end if;
  if exists (select 1 from public.members where user_id = who) or exists (select 1 from public.staff where user_id = who) then return 'other_gym'; end if;
  return 'ok';
end $$;

-- ---------------------------------------------------------------- called by the stripe-webhook function
-- kind: paid (money arrived) | subscription (its state changed). Safe to call again with the same event:
-- the answer always says whether the "account ready" email still has to be sent.
create or replace function public.apply_gymflow_plan_event(e jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_at timestamptz := to_timestamp((e ->> 'created')::double precision);
  v_end timestamptz := to_timestamp((e ->> 'period_end')::double precision);
  v_paid boolean := e ->> 'kind' = 'paid';
  v_mail text := lower(trim(e ->> 'email'));
  v_new boolean; v_result text;
  s public.gym_subscriptions;
begin
  if e ->> 'kind' not in ('paid', 'subscription') then raise exception 'Unknown event kind %', e ->> 'kind'; end if;
  perform pg_advisory_xact_lock(hashtextextended('plan ' || (e ->> 'subscription'), 0));
  insert into public.stripe_events (id, kind) values (e ->> 'id', 'gymflow plan') on conflict (id) do nothing;
  v_new := found;
  select * into s from public.gym_subscriptions where subscription_id = e ->> 'subscription';
  if not v_new then
    v_result := 'duplicate';
  else
    if s.subscription_id is null then
      insert into public.gym_subscriptions (subscription_id, email, owner_id, plan, plan_name, price, member_limit, has_classes, customer_id, gym_name, owner_name, status, current_period_end, cancel_at_period_end, paid_at, last_event_at)
      values (e ->> 'subscription', v_mail, (select id from auth.users where lower(email) = v_mail limit 1), e ->> 'plan', e ->> 'plan_name', (e ->> 'price')::numeric, (e ->> 'member_limit')::int, (e ->> 'has_classes')::boolean,
        e ->> 'customer', coalesce(e ->> 'gym_name', ''), coalesce(e ->> 'owner_name', ''), case when v_paid then 'active' else e ->> 'status' end, v_end, coalesce((e ->> 'cancel_at_period_end')::boolean, false), case when v_paid then v_at end, v_at);
    else
      if v_paid then
        update public.gym_subscriptions set paid_at = coalesce(paid_at, v_at), current_period_end = greatest(current_period_end, v_end),
          status = case when status = 'incomplete' then 'active' else status end where subscription_id = s.subscription_id;
      end if;
      -- Events can arrive late or out of order: the newest wins, and a finished subscription stays finished.
      if v_at >= s.last_event_at and s.status not in ('canceled', 'incomplete_expired') then
        update public.gym_subscriptions set plan = e ->> 'plan', plan_name = e ->> 'plan_name', price = (e ->> 'price')::numeric, member_limit = (e ->> 'member_limit')::int, has_classes = (e ->> 'has_classes')::boolean,
          customer_id = coalesce(e ->> 'customer', customer_id), last_event_at = v_at,
          status = case when v_paid then 'active' when e ->> 'status' = 'incomplete' then status else e ->> 'status' end,
          cancel_at_period_end = coalesce((e ->> 'cancel_at_period_end')::boolean, cancel_at_period_end),
          current_period_end = coalesce(greatest(v_end, case when v_paid then current_period_end end), current_period_end)
        where subscription_id = s.subscription_id;
      end if;
    end if;
    v_result := 'plan ' || (e ->> 'plan') || ' ' || (e ->> 'kind');
    update public.stripe_events set result = v_result where id = e ->> 'id';
  end if;
  select * into s from public.gym_subscriptions where subscription_id = e ->> 'subscription';
  return jsonb_build_object('result', v_result, 'send_ready_email', coalesce(private.plan_runs(s) and s.ready_email_at is null, false), 'email', s.email);
end $$;

create or replace function public.gymflow_ready_email_sent(p_subscription text) returns void
language sql security definer set search_path = '' as $$
  update public.gym_subscriptions set ready_email_at = now() where subscription_id = p_subscription and ready_email_at is null
$$;

revoke all on function public.my_gymflow_plan(), public.gymflow_plan_context(), public.gymflow_plan_check(text), public.apply_gymflow_plan_event(jsonb), public.gymflow_ready_email_sent(text) from public, anon, authenticated;
grant execute on function public.my_gymflow_plan(), public.gymflow_plan_context() to authenticated;
grant execute on function public.gymflow_plan_check(text), public.apply_gymflow_plan_event(jsonb), public.gymflow_ready_email_sent(text) to service_role;
