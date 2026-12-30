-- GymFlow 0007: Stripe needs only one setting, the secret key.
-- One Stripe account belongs to one gym. It used to be written in a setting; now the database remembers
-- it: the first gym that was made on this website. Later gyms can never take money on that account.
create table if not exists private.payment_gym (
  only_row boolean primary key default true check (only_row),
  -- Kept as an empty row when that gym is deleted, so payments stop and do not move to somebody else.
  gym_id   uuid references auth.users (id) on delete set null
);
alter table private.payment_gym enable row level security;
revoke all on private.payment_gym from public, anon, authenticated;

insert into private.payment_gym (gym_id)
  select g.owner_id from public.gym_settings g join auth.users u on u.id = g.owner_id order by u.created_at, u.id limit 1
  on conflict do nothing;

create or replace function private.remember_payment_gym() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into private.payment_gym (gym_id) values (new.owner_id) on conflict do nothing;
  return new;
end $$;
revoke all on function private.remember_payment_gym() from public, anon, authenticated;
drop trigger if exists remember_payment_gym on public.gym_settings;
create trigger remember_payment_gym after insert on public.gym_settings
  for each row execute function private.remember_payment_gym();

-- The gym of the person who is logged in, and whether it may take online payments.
create or replace function public.billing_status() returns jsonb
language sql stable security definer set search_path = '' as $$
  with g as (select coalesce((select owner_id from public.members where user_id = auth.uid()), private.my_gym()) as id)
  select jsonb_build_object('gym_id', g.id, 'takes_payments', coalesce(g.id = (select gym_id from private.payment_gym), false)) from g
$$;
revoke all on function public.billing_status() from public, anon, authenticated;
grant execute on function public.billing_status() to authenticated;
