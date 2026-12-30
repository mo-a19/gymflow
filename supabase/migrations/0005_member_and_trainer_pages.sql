-- GymFlow 0005: what each login gets to see.
-- These functions return exactly the fields a page needs, so staff notes, phone numbers and other
-- members' names never reach a phone they do not belong to.

create or replace function private.gym_card(gym uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('gym_name', gym_name, 'logo_url', logo_url, 'currency', currency, 'timezone', timezone, 'phone', phone, 'address', address, 'hours', hours, 'today', private.gym_today(gym))
  from public.gym_settings where owner_id = gym
$$;
revoke all on function private.gym_card(uuid) from public;

-- Which screen should this login open?
create or replace function public.my_context() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.staff; m record; me uuid := auth.uid();
begin
  select * into s from public.staff where user_id = me;
  if s.id is not null then
    return jsonb_build_object('role', case when s.active then s.role else 'disabled' end, 'name', s.full_name, 'gym', case when s.active then private.gym_card(s.owner_id) end);
  end if;
  select full_name, owner_id into m from public.members where user_id = me;
  if m.owner_id is not null then return jsonb_build_object('role', 'member', 'name', m.full_name, 'gym', private.gym_card(m.owner_id)); end if;
  if exists (select 1 from public.gym_settings where owner_id = me) then
    return jsonb_build_object('role', 'owner', 'name', (select admin_name from public.gym_settings where owner_id = me), 'gym', private.gym_card(me));
  end if;
  return jsonb_build_object('role', 'none');
end $$;

create or replace function public.member_home() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m public.members; t date;
begin
  select * into m from public.members where user_id = auth.uid();
  if m.id is null then raise exception 'No membership is linked to this login' using errcode = 'insufficient_privilege'; end if;
  t := private.gym_today(m.owner_id);
  return jsonb_build_object(
    'gym', private.gym_card(m.owner_id),
    'member', jsonb_build_object('id', m.id, 'full_name', m.full_name, 'email', m.email, 'phone', m.phone, 'join_date', m.join_date, 'expiry_date', m.expiry_date, 'status', m.status),
    'plan', (select jsonb_build_object('name', name, 'price', price, 'duration_months', duration_months, 'description', description, 'active', active) from public.plans where id = m.plan_id),
    'subscription', (select jsonb_build_object('status', status, 'live', private.sub_is_live(status), 'current_period_end', current_period_end, 'cancel_at_period_end', cancel_at_period_end) from public.member_subscriptions where member_id = m.id),
    'classes', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'trainer', tr.name, 'class_date', c.class_date, 'start_time', to_char(c.start_time, 'HH24:MI'), 'end_time', to_char(c.end_time, 'HH24:MI'),
          'capacity', c.capacity, 'booked', (select count(*) from public.bookings b where b.class_id = c.id), 'location', c.location, 'description', c.description, 'status', c.status,
          'booking_id', (select b.id from public.bookings b where b.class_id = c.id and b.member_id = m.id)) order by c.class_date, c.start_time)
      from public.classes c left join public.trainers tr on tr.id = c.trainer_id
      where c.owner_id = m.owner_id and c.class_date between t and t + 60
        and (c.status = 'scheduled' or exists (select 1 from public.bookings b where b.class_id = c.id and b.member_id = m.id))), '[]'),
    'payments', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'plan', pl.name, 'amount', p.amount, 'status', p.status, 'method', p.method, 'due_date', p.due_date, 'paid_date', p.paid_date, 'reference', p.reference) order by coalesce(p.paid_date, p.due_date) desc, p.created_at desc)
      from public.payments p left join public.plans pl on pl.id = p.plan_id where p.member_id = m.id), '[]'),
    'visits', coalesce((
      select jsonb_agg(jsonb_build_object('id', v.id, 'check_in', v.check_in, 'check_out', v.check_out) order by v.check_in desc)
      from (select * from public.attendance where member_id = m.id order by check_in desc limit 100) v), '[]'));
end $$;

create or replace function public.book_class(p_class_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare m public.members; c record; v_id uuid;
begin
  select * into m from public.members where user_id = auth.uid();
  if m.id is null then raise exception 'No membership is linked to this login' using errcode = 'insufficient_privilege'; end if;
  select name, class_date into c from public.classes where id = p_class_id and owner_id = m.owner_id;
  if c is null then raise exception 'Class not found'; end if;
  if m.status = 'active' and m.expiry_date >= private.gym_today(m.owner_id) and m.expiry_date < c.class_date then
    raise exception 'Your membership ends before this class. Renew it first.';
  end if;
  insert into public.bookings (owner_id, class_id, member_id) values (m.owner_id, p_class_id, m.id) returning id into v_id;
  perform private.log(m.owner_id, 'booking', m.full_name || ' booked ' || c.name);
  return v_id;
end $$;

create or replace function public.cancel_my_booking(p_booking_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.members; c record;
begin
  select * into m from public.members where user_id = auth.uid();
  select cl.name, cl.class_date + cl.start_time as starts into c
    from public.bookings b join public.classes cl on cl.id = b.class_id where b.id = p_booking_id and b.member_id = m.id;
  if c.name is null then raise exception 'Booking not found'; end if;
  if c.starts <= private.gym_now(m.owner_id) then raise exception 'This class has already started'; end if;
  delete from public.bookings where id = p_booking_id and member_id = m.id;
  perform private.log(m.owner_id, 'booking', m.full_name || ' cancelled their place in ' || c.name);
end $$;

create or replace function public.trainer_home() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare tid uuid := private.my_trainer(); t public.trainers; d date;
begin
  select * into t from public.trainers where id = tid;
  if t.id is null then raise exception 'No trainer profile is linked to this login' using errcode = 'insufficient_privilege'; end if;
  d := private.gym_today(t.owner_id);
  return jsonb_build_object(
    'gym', private.gym_card(t.owner_id),
    'trainer', jsonb_build_object('name', t.name, 'specialty', t.specialty),
    'classes', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'class_date', c.class_date, 'start_time', to_char(c.start_time, 'HH24:MI'), 'end_time', to_char(c.end_time, 'HH24:MI'), 'capacity', c.capacity, 'location', c.location, 'description', c.description, 'status', c.status,
          'people', coalesce((select jsonb_agg(m.full_name order by m.full_name) from public.bookings b join public.members m on m.id = b.member_id where b.class_id = c.id), '[]')) order by c.class_date, c.start_time)
      from public.classes c where c.trainer_id = tid and c.class_date between d - 30 and d + 90), '[]'));
end $$;

revoke all on function public.my_context(), public.member_home(), public.book_class(uuid), public.cancel_my_booking(uuid), public.trainer_home() from public, anon, authenticated;
grant execute on function public.my_context(), public.member_home(), public.book_class(uuid), public.cancel_my_booking(uuid), public.trainer_home() to authenticated;
