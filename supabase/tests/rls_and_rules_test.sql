-- Run after supabase_stub.sql + migrations. Every check raises on failure.
\set ON_ERROR_STOP on
insert into auth.users values ('11111111-1111-1111-1111-111111111111','a@gym.test'),('22222222-2222-2222-2222-222222222222','b@gym.test');

set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111', false);
insert into plans (id,name,price,duration_months) values ('aaaaaaaa-0000-0000-0000-000000000001','Basic',29,1);
insert into members (id,full_name,email,plan_id,join_date,expiry_date) values
  ('bbbbbbbb-0000-0000-0000-000000000001','Active Ann','ann@x.test','aaaaaaaa-0000-0000-0000-000000000001', current_date - 10, current_date + 20),
  ('bbbbbbbb-0000-0000-0000-000000000002','Expired Ed','ed@x.test','aaaaaaaa-0000-0000-0000-000000000001', current_date - 60, current_date - 1);
insert into classes (id,name,class_date,start_time,end_time,capacity) values ('cccccccc-0000-0000-0000-000000000001','HIIT',current_date+1,'07:00','08:00',1);

do $$ begin
  -- 1. check-in ok, duplicate active check-in rejected
  insert into attendance (member_id) values ('bbbbbbbb-0000-0000-0000-000000000001');
  begin insert into attendance (member_id) values ('bbbbbbbb-0000-0000-0000-000000000001'); raise exception 'FAIL duplicate check-in allowed';
  exception when unique_violation then raise notice 'PASS duplicate active check-in blocked'; end;
  -- 2. expired member rejected
  begin insert into attendance (member_id) values ('bbbbbbbb-0000-0000-0000-000000000002'); raise exception 'FAIL expired check-in allowed';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'PASS expired check-in blocked (%)', sqlerrm; end;
  -- 3. booking ok, duplicate booking rejected, overbooking rejected
  insert into bookings (class_id, member_id) values ('cccccccc-0000-0000-0000-000000000001','bbbbbbbb-0000-0000-0000-000000000001');
  begin insert into bookings (class_id, member_id) values ('cccccccc-0000-0000-0000-000000000001','bbbbbbbb-0000-0000-0000-000000000001'); raise exception 'FAIL duplicate booking allowed';
  exception when unique_violation then raise notice 'PASS duplicate booking blocked'; end;
  begin insert into bookings (class_id, member_id) values ('cccccccc-0000-0000-0000-000000000001','bbbbbbbb-0000-0000-0000-000000000002'); raise exception 'FAIL overbooking allowed';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'PASS overbooking blocked (%)', sqlerrm; end;
  -- 4. invalid data rejected by constraints
  begin insert into payments (member_id, amount, status, due_date) values ('bbbbbbbb-0000-0000-0000-000000000001', 29, 'paid', current_date); raise exception 'FAIL paid payment without paid_date allowed';
  exception when check_violation then raise notice 'PASS paid payment requires paid_date'; end;
  begin insert into classes (name,class_date,start_time,end_time,capacity) values ('Bad',current_date,'09:00','08:00',5); raise exception 'FAIL end before start allowed';
  exception when check_violation then raise notice 'PASS class end must be after start'; end;
end $$;

-- 5. RLS: second admin sees nothing of the first and cannot write into it
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222', false);
do $$ declare n int; begin
  select count(*) into n from members; if n <> 0 then raise exception 'FAIL RLS leak: % members visible', n; end if;
  raise notice 'PASS other admin sees 0 members';
  update members set full_name = 'hacked' where id = 'bbbbbbbb-0000-0000-0000-000000000001';
  begin insert into bookings (class_id, member_id) values ('cccccccc-0000-0000-0000-000000000001','bbbbbbbb-0000-0000-0000-000000000001'); raise exception 'FAIL cross-tenant booking';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'PASS cross-tenant booking blocked (%)', sqlerrm; end;
  begin insert into plans (owner_id,name,price,duration_months) values ('11111111-1111-1111-1111-111111111111','Evil',1,1); raise exception 'FAIL wrote row for another owner';
  exception when insufficient_privilege then raise notice 'PASS cannot insert rows owned by another admin'; end;
end $$;
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111', false);
do $$ begin
  if (select full_name from members where id='bbbbbbbb-0000-0000-0000-000000000001') <> 'Active Ann' then raise exception 'FAIL cross-tenant update succeeded'; end if;
  raise notice 'PASS cross-tenant update had no effect';
end $$;
-- 6. anon has no access
reset role; set role anon;
do $$ begin
  begin perform 1 from members; raise exception 'FAIL anon can read';
  exception when insufficient_privilege then raise notice 'PASS anon cannot read members'; end;
end $$;
reset role;
