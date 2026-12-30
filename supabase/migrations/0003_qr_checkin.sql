-- GymFlow 0003: QR check-in.
-- A member's phone asks for a code. The code works once, for 60 seconds, and only at that member's gym.
-- The table stores a hash, so reading the table does not give anyone a working code.

create table if not exists public.checkin_codes (
  code_hash   bytea primary key,
  owner_id    uuid not null references auth.users (id) on delete cascade,
  member_id   uuid not null references public.members (id) on delete cascade,
  expires_at  timestamptz not null,
  created_at  timestamptz not null default now()
);
create index if not exists checkin_codes_member_idx on public.checkin_codes (member_id);
alter table public.checkin_codes enable row level security; -- no policies: only the functions below can use it
revoke all on public.checkin_codes from public, anon, authenticated;

create or replace function private.code_hash(c text) returns bytea
language sql immutable set search_path = '' as $$
  select sha256(convert_to(translate(regexp_replace(upper(coalesce(c, '')), '[^A-Z0-9]', '', 'g'), 'ILO', '110'), 'utf8'))
$$;
revoke all on function private.code_hash(text) from public;

create or replace function public.issue_checkin_code() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  alphabet constant text := '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; -- no I, L, O, U
  m record; b bytea := uuid_send(gen_random_uuid()); code text := ''; i int;
begin
  select id, owner_id, status, expiry_date into m from public.members where user_id = auth.uid();
  if m.id is null then raise exception 'No membership is linked to this login' using errcode = 'insufficient_privilege'; end if;
  if m.status <> 'active' then raise exception 'Membership is %', m.status; end if;
  if m.expiry_date < private.gym_today(m.owner_id) then raise exception 'Membership expired on %', m.expiry_date; end if;
  -- bytes 6 and 8 of a random uuid are partly fixed, so they are skipped
  foreach i in array array[0, 1, 2, 3, 4, 5, 9, 10] loop
    code := code || substr(alphabet, (get_byte(b, i) & 31) + 1, 1);
  end loop;
  delete from public.checkin_codes where member_id = m.id and expires_at < now();
  if (select count(*) from public.checkin_codes where member_id = m.id) >= 10 then raise exception 'Too many codes. Wait a minute and try again.'; end if;
  insert into public.checkin_codes (code_hash, owner_id, member_id, expires_at) values (private.code_hash(code), m.owner_id, m.id, now() + interval '60 seconds');
  return jsonb_build_object('code', substr(code, 1, 4) || '-' || substr(code, 5, 4), 'seconds', 60);
end $$;

create or replace function public.checkin_with_code(p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare gym uuid := private.require_desk(); v_member uuid; m record; a public.attendance;
begin
  -- Deleting the row is what makes the code single use: only one request can get it back.
  delete from public.checkin_codes where code_hash = private.code_hash(p_code) and owner_id = gym and expires_at > now() returning member_id into v_member;
  if v_member is null then raise exception 'This code is not valid or is too old. Ask the member to show a new one.'; end if;
  select id, full_name into m from public.members where id = v_member;
  begin
    insert into public.attendance (owner_id, member_id) values (gym, v_member) returning * into a;
  exception when unique_violation then
    raise exception '% is already checked in', m.full_name using errcode = 'unique_violation';
  end;
  delete from public.checkin_codes where member_id = v_member;
  perform private.log(gym, 'checkin', m.full_name || ' checked in with a QR code');
  return to_jsonb(a) || jsonb_build_object('full_name', m.full_name);
end $$;

revoke all on function public.issue_checkin_code(), public.checkin_with_code(text) from public, anon, authenticated;
grant execute on function public.issue_checkin_code(), public.checkin_with_code(text) to authenticated;
