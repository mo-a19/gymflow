-- GymFlow 0004: online payments with Stripe.
-- Nothing here talks to Stripe. The stripe-webhook function checks the signature of an event
-- and then calls apply_stripe_event(), the only place where an online payment is written or
-- a membership is extended by one. Browsers cannot call it.

alter table public.payments drop constraint if exists payments_status_check;
alter table public.payments add constraint payments_status_check check (status in ('paid', 'pending', 'failed'));
alter table public.payments drop constraint if exists payments_method_check;
alter table public.payments add constraint payments_method_check check (method in ('cash', 'card', 'bank_transfer', 'other', 'online'));
alter table public.payments add column if not exists provider_ref text unique; -- Stripe invoice or checkout session
alter table public.payments drop constraint if exists payments_online_ref;
alter table public.payments add constraint payments_online_ref check ((method = 'online') = (provider_ref is not null));
alter table public.payments drop constraint if exists payments_failed_online;
alter table public.payments add constraint payments_failed_online check (status <> 'failed' or method = 'online');

create table if not exists public.member_subscriptions (
  member_id            uuid primary key references public.members (id) on delete cascade,
  owner_id             uuid not null references auth.users (id) on delete cascade,
  customer_id          text,
  subscription_id      text not null unique,
  plan_id              uuid references public.plans (id) on delete set null,
  status               text not null,
  current_period_end   timestamptz,
  cancel_at_period_end boolean not null default false,
  last_event_at        timestamptz not null default 'epoch',
  updated_at           timestamptz not null default now()
);
create table if not exists public.stripe_events (
  id           text primary key,
  kind         text not null,
  result       text,
  received_at  timestamptz not null default now()
);
alter table public.member_subscriptions enable row level security;
alter table public.stripe_events enable row level security;
revoke all on public.member_subscriptions, public.stripe_events from public, anon, authenticated;
grant select (member_id, owner_id, plan_id, status, current_period_end, cancel_at_period_end) on public.member_subscriptions to authenticated;
grant all on public.member_subscriptions, public.stripe_events, public.checkin_codes to service_role;
drop policy if exists subs_owner on public.member_subscriptions;
drop policy if exists subs_desk on public.member_subscriptions;
create policy subs_owner on public.member_subscriptions for select to authenticated using (owner_id = (select auth.uid()));
create policy subs_desk on public.member_subscriptions for select to authenticated using (owner_id = (select private.desk_gym()));

-- A subscription in one of these states can still take money.
create or replace function private.sub_is_live(s text) returns boolean
language sql immutable set search_path = '' as $$ select s in ('active', 'trialing', 'past_due', 'unpaid', 'incomplete', 'paused') $$;
grant execute on function private.sub_is_live(text) to authenticated, service_role;

-- People at the desk record cash by hand. They can never create, change or delete an online payment.
create or replace function private.payments_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not private.is_client() then return coalesce(new, old); end if;
  if tg_op <> 'INSERT' and old.method = 'online' then raise exception 'Online payments come from Stripe and cannot be changed here' using errcode = 'insufficient_privilege'; end if;
  if tg_op = 'DELETE' then return old; end if;
  if new.method = 'online' or new.provider_ref is not null then raise exception 'Online payments come from Stripe and cannot be added by hand' using errcode = 'insufficient_privilege'; end if;
  if tg_op = 'UPDATE' and old.status = 'paid' and auth.uid() is distinct from old.owner_id then raise exception 'Only the owner can change a finished payment' using errcode = 'insufficient_privilege'; end if;
  return new;
end $$;
drop trigger if exists payments_guard on public.payments;
create trigger payments_guard before insert or update or delete on public.payments
  for each row execute function private.payments_guard();

-- Archiving a member while Stripe keeps charging them would be a nasty surprise.
create or replace function private.archive_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.member_subscriptions where member_id = old.id and private.sub_is_live(status) and not cancel_at_period_end) then
    raise exception 'Automatic renewal is on for this member. Turn it off first.';
  end if;
  return coalesce(new, old);
end $$;
drop trigger if exists members_archive_guard on public.members;
create trigger members_archive_guard before update of status on public.members
  for each row when (new.status = 'archived' and old.status <> 'archived') execute function private.archive_guard();
drop trigger if exists members_delete_guard on public.members;
create trigger members_delete_guard before delete on public.members
  for each row execute function private.archive_guard();

-- What the stripe-billing function needs to know about the caller. Runs with the caller's own login:
-- a member gets their own membership; an owner may ask about one of their members.
create or replace function public.billing_context(p_member_id uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m public.members; is_owner boolean := false;
begin
  if p_member_id is null then
    select * into m from public.members where user_id = auth.uid();
  else
    select * into m from public.members where id = p_member_id and owner_id = auth.uid();
    is_owner := true;
  end if;
  if m.id is null then raise exception 'No membership is linked to this login' using errcode = 'insufficient_privilege'; end if;
  return jsonb_build_object(
    'by_owner', is_owner, 'gym_id', m.owner_id, 'member_id', m.id, 'email', m.email, 'status', m.status, 'expiry_date', m.expiry_date,
    'gym_name', (select gym_name from public.gym_settings where owner_id = m.owner_id),
    'currency', coalesce((select currency from public.gym_settings where owner_id = m.owner_id), 'USD'),
    'plan', (select jsonb_build_object('id', id, 'name', name, 'price', price, 'months', duration_months, 'active', active) from public.plans where id = m.plan_id),
    'subscription', (select jsonb_build_object('id', subscription_id, 'customer', customer_id, 'live', private.sub_is_live(status), 'status', status, 'cancel_at_period_end', cancel_at_period_end) from public.member_subscriptions where member_id = m.id));
end $$;

-- One verified event = one transaction. Safe to call again with the same event.
--   kind: payment_succeeded | payment_failed | subscription | ignored
create or replace function public.apply_stripe_event(e jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_event text := e ->> 'id';
  v_kind text := e ->> 'kind';
  v_gym uuid := (e ->> 'gym')::uuid;
  v_plan uuid;
  v_ref text := e ->> 'ref';
  v_sub text := e ->> 'subscription';
  v_months int := (e ->> 'months')::int;
  v_amount numeric(10,2) := (e ->> 'amount')::numeric;
  v_at timestamptz := to_timestamp((e ->> 'created')::double precision);
  v_tz text; v_today date; p_start date; p_end date;
  m public.members; p public.payments; s public.member_subscriptions;
  new_expiry date; v_result text;
begin
  insert into public.stripe_events (id, kind) values (v_event, v_kind) on conflict (id) do nothing;
  if not found then return 'duplicate'; end if;
  if v_kind = 'ignored' then
    update public.stripe_events set result = 'ignored' where id = v_event;
    return 'ignored';
  end if;

  -- Locks the member, so events for the same person are handled one after the other.
  select * into m from public.members where id = (e ->> 'member')::uuid and owner_id = v_gym for update;
  if m.id is null then
    update public.stripe_events set result = 'member not found' where id = v_event;
    if exists (select 1 from public.gym_settings where owner_id = v_gym) and v_kind = 'payment_succeeded' then
      perform private.log(v_gym, 'payment', 'An online payment arrived for a member who no longer exists. Check it in Stripe.');
    end if;
    return 'member not found';
  end if;
  select id into v_plan from public.plans where id = (e ->> 'plan')::uuid and owner_id = v_gym;
  v_tz := coalesce((select timezone from public.gym_settings where owner_id = v_gym), 'UTC');
  v_today := (v_at at time zone v_tz)::date;

  if v_kind = 'subscription' then
    select * into s from public.member_subscriptions where member_id = m.id;
    -- Events can arrive late or out of order: keep the newest, and never let an old
    -- finished subscription replace the one that is running now.
    if s.member_id is not null and (
         (s.subscription_id = v_sub and s.last_event_at > v_at)
      or (s.subscription_id <> v_sub and private.sub_is_live(s.status) and not private.sub_is_live(e ->> 'status'))
    ) then
      v_result := 'older event';
    else
      insert into public.member_subscriptions as ms (member_id, owner_id, customer_id, subscription_id, plan_id, status, current_period_end, cancel_at_period_end, last_event_at, updated_at)
      values (m.id, v_gym, e ->> 'customer', v_sub, v_plan, e ->> 'status', to_timestamp((e ->> 'period_end')::double precision), coalesce((e ->> 'cancel_at_period_end')::boolean, false), v_at, now())
      on conflict (member_id) do update set customer_id = excluded.customer_id, subscription_id = excluded.subscription_id, plan_id = coalesce(excluded.plan_id, ms.plan_id), status = excluded.status,
        current_period_end = coalesce(excluded.current_period_end, ms.current_period_end), cancel_at_period_end = excluded.cancel_at_period_end, last_event_at = excluded.last_event_at, updated_at = now();
      v_result := 'subscription ' || (e ->> 'status');
    end if;

  elsif v_kind in ('payment_succeeded', 'payment_failed') then
    select * into p from public.payments where provider_ref = v_ref for update;
    if p.status = 'paid' then
      v_result := 'already paid'; -- a late "failed" event never undoes a payment
    elsif v_kind = 'payment_failed' then
      if p.id is null then
        insert into public.payments (owner_id, member_id, plan_id, amount, status, method, due_date, provider_ref)
        values (v_gym, m.id, v_plan, v_amount, 'failed', 'online', v_today, v_ref);
      end if;
      perform private.log(v_gym, 'payment', 'Online payment from ' || m.full_name || ' failed');
      v_result := 'payment failed';
    else
      if p.id is not null then
        update public.payments set status = 'paid', paid_date = v_today, amount = v_amount where id = p.id;
      elsif v_amount > 0 then
        -- The desk may already have written down this renewal as "pending". Then the online payment settles that
        -- record, so the member does not look like they still owe money.
        update public.payments set status = 'paid', method = 'online', paid_date = v_today, provider_ref = v_ref
        where id = (select x.id from public.payments x where x.member_id = m.id and x.owner_id = v_gym and x.status = 'pending' and x.plan_id = v_plan and x.amount = v_amount
                    order by x.due_date, x.created_at limit 1 for update);
        if not found then
          insert into public.payments (owner_id, member_id, plan_id, amount, status, method, due_date, paid_date, provider_ref)
          values (v_gym, m.id, v_plan, v_amount, 'paid', 'online', v_today, v_today, v_ref);
        end if;
      end if;
      -- Days the member already has are kept. An automatic renewal never ends before the period Stripe charged for.
      p_start := (to_timestamp((e ->> 'period_start')::double precision) at time zone v_tz)::date;
      p_end := (to_timestamp((e ->> 'period_end')::double precision) at time zone v_tz)::date;
      if v_sub is not null and p_end is not null then
        new_expiry := greatest(p_end, m.expiry_date, case when m.expiry_date >= p_start then (m.expiry_date + make_interval(months => v_months))::date end);
      else
        new_expiry := (greatest(m.expiry_date, v_today) + make_interval(months => v_months))::date;
      end if;
      update public.members set expiry_date = new_expiry, plan_id = coalesce(v_plan, plan_id), status = case when status = 'archived' then 'archived' else 'active' end where id = m.id;
      -- The payment can arrive before the event about the subscription itself. Remember it now, so nobody can subscribe twice.
      if v_sub is not null then
        insert into public.member_subscriptions as ms (member_id, owner_id, customer_id, subscription_id, plan_id, status, current_period_end)
        values (m.id, v_gym, e ->> 'customer', v_sub, v_plan, 'active', to_timestamp((e ->> 'period_end')::double precision))
        on conflict (member_id) do update set customer_id = excluded.customer_id, subscription_id = excluded.subscription_id, plan_id = excluded.plan_id, status = excluded.status,
          current_period_end = excluded.current_period_end, cancel_at_period_end = false, last_event_at = excluded.last_event_at, updated_at = now()
          where ms.subscription_id <> excluded.subscription_id and not private.sub_is_live(ms.status);
      end if;
      perform private.log(v_gym, 'payment', 'Online payment from ' || m.full_name || ' received, membership runs until ' || new_expiry);
      v_result := 'membership until ' || new_expiry;
    end if;
  else
    raise exception 'Unknown event kind %', v_kind;
  end if;

  update public.stripe_events set result = v_result where id = v_event;
  return v_result;
end $$;

revoke all on function public.billing_context(uuid), public.apply_stripe_event(jsonb) from public, anon, authenticated;
grant execute on function public.billing_context(uuid) to authenticated;
grant execute on function public.apply_stripe_event(jsonb) to service_role;
