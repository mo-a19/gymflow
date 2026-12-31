-- Roles, member accounts, QR check-in and online payments. Every check raises on failure.
\set ON_ERROR_STOP on
create schema t;
-- Run as a login. Empty string = logged in as nobody.
create function t.be(who text) returns void language sql as $$ select set_config('request.jwt.claim.sub', who, false) $$;
create function t.eq(name text, got anyelement, want anyelement) returns void language plpgsql as $$
begin if got is distinct from want then raise exception 'FAIL %: got %, expected %', name, got, want; end if; raise notice 'PASS %', name; end $$;
-- The statement must fail, and for the reason we expect.
create function t.no(name text, stmt text, pattern text) returns void language plpgsql as $$
begin
  begin execute stmt; exception when others then
    if sqlerrm !~* pattern then raise exception 'FAIL %: failed for another reason: %', name, sqlerrm; end if;
    raise notice 'PASS % (%)', name, sqlerrm; return;
  end;
  raise exception 'FAIL %: it was allowed', name;
end $$;
-- The statement must change no rows.
create function t.none(name text, stmt text) returns void language plpgsql as $$
declare n int; begin execute stmt; get diagnostics n = row_count; if n <> 0 then raise exception 'FAIL %: % rows', name, n; end if; raise notice 'PASS %', name; end $$;
create table t.v (k text primary key, v text);
grant usage on schema t to public; grant all on t.v to public;
create function t.put(kk text, vv text) returns void language sql as $$ insert into t.v values (kk, vv) on conflict (k) do update set v = excluded.v $$;
create function t.get(kk text) returns text language sql as $$ select v from t.v where k = kk $$;

insert into auth.users values
 ('a0000000-0000-0000-0000-000000000000','owner-a@gym.test'), ('b0000000-0000-0000-0000-000000000000','owner-b@gym.test'),
 ('a0000000-0000-0000-0000-00000000000d','desk@gym.test'),    ('a0000000-0000-0000-0000-00000000000e','tina@gym.test'),
 ('a0000000-0000-0000-0000-0000000000a1','ann@x.test'),       ('a0000000-0000-0000-0000-0000000000a2','ed@x.test'),
 ('b0000000-0000-0000-0000-0000000000b1','bob@x.test'),       ('f0000000-0000-0000-0000-000000000000','stranger@x.test');

set role authenticated;
-- ================================================================ two gyms
select t.be('a0000000-0000-0000-0000-000000000000');
select t.eq('a new login has no gym yet', my_context() ->> 'role', 'none');
select t.no('unknown time zone refused', $$select create_gym('A','Al','Mars/Olympus')$$, 'time zone');
select create_gym('Gym A', 'Al Owner', 'America/New_York', 'USD');
select t.eq('after setup the login is an owner', my_context() ->> 'role', 'owner');
insert into plans (id,name,price,duration_months) values ('aaaaaaaa-0000-0000-0000-000000000001','Monthly',50,1), ('aaaaaaaa-0000-0000-0000-000000000003','Quarter',120,3);
insert into trainers (id,name,email) values ('dddddddd-0000-0000-0000-000000000001','Tina','tina@gym.test'), ('dddddddd-0000-0000-0000-000000000002','Tom','');
insert into members (id,full_name,email,phone,plan_id,join_date,expiry_date,notes) values
 ('bbbbbbbb-0000-0000-0000-0000000000a1','Ann Active','ann@x.test','111','aaaaaaaa-0000-0000-0000-000000000001', current_date-10, current_date+20, 'secret staff note'),
 ('bbbbbbbb-0000-0000-0000-0000000000a2','Ed Expired','ed@x.test','222','aaaaaaaa-0000-0000-0000-000000000001', current_date-60, current_date-3, ''),
 ('bbbbbbbb-0000-0000-0000-0000000000a3','Cy Other','cy@x.test','333','aaaaaaaa-0000-0000-0000-000000000001', current_date-10, current_date+90, '');
insert into classes (id,name,trainer_id,class_date,start_time,end_time,capacity) values
 ('cccccccc-0000-0000-0000-000000000001','Tina HIIT','dddddddd-0000-0000-0000-000000000001',current_date+3,'07:00','08:00',5),
 ('cccccccc-0000-0000-0000-000000000002','Tom Yoga','dddddddd-0000-0000-0000-000000000002',current_date+3,'09:00','10:00',5),
 ('cccccccc-0000-0000-0000-000000000003','Late class','dddddddd-0000-0000-0000-000000000001',current_date+40,'09:00','10:00',5),
 ('cccccccc-0000-0000-0000-000000000004','Past class','dddddddd-0000-0000-0000-000000000001',current_date-3,'09:00','10:00',5);
insert into bookings (id,class_id,member_id) values
 ('eeeeeeee-0000-0000-0000-000000000001','cccccccc-0000-0000-0000-000000000001','bbbbbbbb-0000-0000-0000-0000000000a3'),
 ('eeeeeeee-0000-0000-0000-000000000002','cccccccc-0000-0000-0000-000000000002','bbbbbbbb-0000-0000-0000-0000000000a3');
insert into payments (id,member_id,plan_id,amount,status,due_date,paid_date,notes) values
 ('ffffffff-0000-0000-0000-000000000001','bbbbbbbb-0000-0000-0000-0000000000a1','aaaaaaaa-0000-0000-0000-000000000001',50,'paid',current_date,current_date,'private'),
 ('ffffffff-0000-0000-0000-000000000003','bbbbbbbb-0000-0000-0000-0000000000a3','aaaaaaaa-0000-0000-0000-000000000001',50,'paid',current_date,current_date,'');
select t.put('desk',    create_invite('front_desk', p_email => 'Desk@gym.test', p_name => 'Dee Desk'));
select t.put('trainer', create_invite('trainer', p_trainer_id => 'dddddddd-0000-0000-0000-000000000001'));
select t.put('ann',     create_invite('member', p_member_id => 'bbbbbbbb-0000-0000-0000-0000000000a1'));

select t.be('b0000000-0000-0000-0000-000000000000');
select t.no('a second gym needs a GymFlow plan', $$select create_gym('Gym B', 'Bo Owner')$$, 'Choose a GymFlow plan');
reset role;
insert into gym_subscriptions (subscription_id,email,plan,plan_name,price,status,current_period_end,paid_at) values ('sub_gym_b','owner-b@gym.test','club','Club',99,'active',now()+interval '30 days',now());
set role authenticated;
select create_gym('Gym B', 'Bo Owner');
insert into members (id,full_name,email,join_date,expiry_date) values ('bbbbbbbb-0000-0000-0000-0000000000b1','Bob B','bob@x.test',current_date,current_date+30);
insert into classes (id,name,class_date,start_time,end_time,capacity) values ('cccccccc-0000-0000-0000-0000000000b1','B class',current_date+3,'07:00','08:00',5);
insert into trainers (id,name) values ('dddddddd-0000-0000-0000-0000000000b1','B trainer');
select t.put('bob', create_invite('member', p_member_id => 'bbbbbbbb-0000-0000-0000-0000000000b1'));

-- ================================================================ gym B owner against gym A
select t.eq('owner B sees only own members', (select count(*)::int from members), 1);
select t.eq('owner B sees no payments, staff or invites of A', (select (select count(*) from payments) + (select count(*) from staff) + (select count(*) from invites where email <> 'bob@x.test'))::int, 0);
select t.no('B cannot invite a member of A', $$select create_invite('member', p_member_id => 'bbbbbbbb-0000-0000-0000-0000000000a1')$$, 'not found');
select t.no('B cannot book a member of A into a B class', $$insert into bookings (class_id,member_id) values ('cccccccc-0000-0000-0000-0000000000b1','bbbbbbbb-0000-0000-0000-0000000000a1')$$, 'not found');
select t.no('B cannot use a plan of A', $$update members set plan_id='aaaaaaaa-0000-0000-0000-000000000001' where id='bbbbbbbb-0000-0000-0000-0000000000b1'$$, 'Plan not found');
select t.no('B cannot renew a member of A', $$select renew_membership('bbbbbbbb-0000-0000-0000-0000000000a1')$$, 'not found');
select t.eq('the second gym cannot take online payments', (billing_status() ->> 'takes_payments')::boolean, false);
select t.no('B cannot ask about billing of a member of A', $$select billing_context('bbbbbbbb-0000-0000-0000-0000000000a1')$$, 'no membership');
select t.no('nobody can link a login by hand', $$update members set user_id = auth.uid()$$, 'invite');
select t.no('nobody can add a member with a login by hand', $$insert into members (full_name,email,join_date,expiry_date,user_id) values ('Me','me@x.test',current_date,current_date+9,auth.uid())$$, 'invite');
select t.no('nobody can add staff by hand', $$insert into staff (owner_id,user_id,email,full_name,role) values ('a0000000-0000-0000-0000-000000000000',auth.uid(),'x@x.co','X','front_desk')$$, 'permission denied');
select t.no('invite tokens cannot be read', $$select token_hash from invites$$, 'permission denied');

-- ================================================================ invites
select t.be('f0000000-0000-0000-0000-000000000000');
select t.no('a stranger cannot use a leaked invite', format('select accept_invite(%L)', t.get('ann')), 'This invite is for ann@x.test');
select t.no('a made-up token fails', $$select accept_invite('abc')$$, 'not valid');
select t.no('a stranger cannot make invites', $$select create_invite('front_desk', p_email=>'s@x.test', p_name=>'S')$$, 'permission');
reset role; set role anon;
select t.eq('join page shows the gym before login', invite_info(t.get('ann')) ->> 'gym_name', 'Gym A');
select t.eq('join page shows nothing for a wrong token', invite_info('nope'), null::jsonb);
select t.no('anon cannot accept', format('select accept_invite(%L)', t.get('ann')), 'permission denied');
select t.no('anon cannot open the member page', 'select member_home()', 'permission denied');
select t.no('anon cannot read staff', 'select * from staff', 'permission denied');
reset role; set role authenticated;
select t.be('a0000000-0000-0000-0000-00000000000d'); select t.eq('front desk joins', accept_invite(t.get('desk')), 'front_desk');
select t.be('a0000000-0000-0000-0000-00000000000e'); select t.eq('trainer joins', accept_invite(t.get('trainer')), 'trainer');
select t.be('a0000000-0000-0000-0000-0000000000a1'); select t.eq('member joins', accept_invite(t.get('ann')), 'member');
select t.no('an invite works once', format('select accept_invite(%L)', t.get('ann')), 'not valid');
select t.no('a member cannot open a gym with the same login', $$select create_gym('X','Y')$$, 'already belongs');
select t.be('b0000000-0000-0000-0000-0000000000b1'); select accept_invite(t.get('bob'));

-- ================================================================ front desk
select t.be('a0000000-0000-0000-0000-00000000000d');
select t.eq('front desk role', my_context() ->> 'role', 'front_desk');
select t.eq('front desk sees members of A only', (select count(*)::int from members), 3);
insert into members (id,full_name,email,join_date,expiry_date) values ('bbbbbbbb-0000-0000-0000-0000000000a9','New Nora','nora@x.test',current_date,current_date+30);
select t.eq('a member added by the desk belongs to gym A', (select owner_id::text from members where email='nora@x.test'), 'a0000000-0000-0000-0000-000000000000');
insert into payments (id,member_id,amount,status,method,due_date,paid_date) values ('ffffffff-0000-0000-0000-000000000009','bbbbbbbb-0000-0000-0000-0000000000a9',50,'paid','cash',current_date,current_date);
select t.eq('front desk can record cash', (select count(*)::int from payments where id='ffffffff-0000-0000-0000-000000000009'), 1);
select t.no('front desk cannot change a finished payment', $$update payments set amount=1 where id='ffffffff-0000-0000-0000-000000000009'$$, 'Only the owner');
select t.no('front desk cannot fake an online payment', $$insert into payments (member_id,amount,status,method,due_date,paid_date,provider_ref) values ('bbbbbbbb-0000-0000-0000-0000000000a9',50,'paid','online',current_date,current_date,'cs_fake')$$, 'by hand');
select t.none('front desk cannot delete payments', 'delete from payments');
select t.none('front desk cannot delete members', 'delete from members');
select t.none('front desk cannot change prices', 'update plans set price = 1');
select t.no('front desk cannot add plans', $$insert into plans (name,price,duration_months) values ('Free',0,1)$$, 'row-level security');
select t.no('front desk cannot add classes', $$insert into classes (name,class_date,start_time,end_time,capacity) values ('Mine',current_date,'01:00','02:00',5)$$, 'row-level security');
select t.none('front desk cannot change gym settings', $$update gym_settings set gym_name='Mine'$$);
select t.eq('front desk cannot see the staff list', (select count(*)::int from staff), 0);
select t.none('front desk cannot give itself another role', $$update staff set role='trainer'$$);
select t.no('front desk cannot invite staff', $$select create_invite('front_desk', p_email=>'pal@x.test', p_name=>'Pal')$$, 'Only the owner');
select t.no('front desk cannot write into gym B', $$insert into members (owner_id,full_name,email,join_date,expiry_date) values ('b0000000-0000-0000-0000-000000000000','Evil','evil@x.test',current_date,current_date+1)$$, 'row-level security');
select t.no('front desk cannot check in an expired member', $$insert into attendance (member_id) values ('bbbbbbbb-0000-0000-0000-0000000000a2')$$, 'expired');
select t.no('... not even with an old check-in time', $$insert into attendance (member_id,check_in) values ('bbbbbbbb-0000-0000-0000-0000000000a2', now() - interval '20 days')$$, 'expired');
select t.eq('renewing an expired member counts from today', (renew_membership('bbbbbbbb-0000-0000-0000-0000000000a9','aaaaaaaa-0000-0000-0000-000000000003') ->> 'expiry_date')::date, ((current_date+30) + interval '3 months')::date);
select t.no('front desk cannot call the payment function', $$select apply_stripe_event('{}')$$, 'permission denied');

-- ================================================================ trainer
select t.be('a0000000-0000-0000-0000-00000000000e');
select t.eq('trainer sees own classes only', (select string_agg(distinct name, ',' order by name) from classes), 'Late class,Past class,Tina HIIT');
select t.eq('trainer sees bookings of own classes only', (select string_agg(id::text, ',') from bookings), 'eeeeeeee-0000-0000-0000-000000000001');
select t.eq('trainer sees no members, payments, visits, plans, settings or activity', (select (select count(*) from members)+(select count(*) from payments)+(select count(*) from attendance)+(select count(*) from plans)+(select count(*) from gym_settings)+(select count(*) from activity))::int, 0);
select t.eq('trainer page lists names in own class', (select c -> 'people' ->> 0 from jsonb_array_elements(trainer_home() -> 'classes') c where c ->> 'name' = 'Tina HIIT'), 'Cy Other');
select t.eq('trainer page has no email or phone', trainer_home()::text ~ 'cy@x.test|333', false);
select t.none('trainer cannot change a class', $$update classes set capacity = 99$$);
select t.none('trainer cannot remove a booking', 'delete from bookings');
select t.no('trainer cannot scan codes', $$select checkin_with_code('AAAA-AAAA')$$, 'permission');
select t.no('trainer cannot open the member page', 'select member_home()', 'no membership');

-- ================================================================ member
select t.be('a0000000-0000-0000-0000-0000000000a1');
select t.eq('member page shows own name', member_home() -> 'member' ->> 'full_name', 'Ann Active');
select t.eq('member page shows only own payments', jsonb_array_length(member_home() -> 'payments'), 1);
select t.eq('member page hides staff notes, other names and other emails', member_home()::text ~* 'secret|private|Cy Other|cy@x|Ed Expired', false);
select t.eq('member cannot read the tables behind it', (select (select count(*) from members)+(select count(*) from payments)+(select count(*) from classes)+(select count(*) from plans)+(select count(*) from activity)+(select count(*) from bookings)+(select count(*) from staff))::int, 0);
select t.no('member cannot make themself paid', $$insert into payments (owner_id,member_id,amount,status,due_date,paid_date) values ('a0000000-0000-0000-0000-000000000000','bbbbbbbb-0000-0000-0000-0000000000a1',50,'paid',current_date,current_date)$$, 'row-level security');
select t.none('member cannot extend their own membership', $$update members set expiry_date = current_date + 999$$);
select t.no('member cannot renew themself', $$select renew_membership('bbbbbbbb-0000-0000-0000-0000000000a1')$$, 'permission');
select t.no('member cannot check in by table', $$insert into attendance (owner_id,member_id) values ('a0000000-0000-0000-0000-000000000000','bbbbbbbb-0000-0000-0000-0000000000a1')$$, 'row-level security');
select t.no('member cannot book another gym', $$select book_class('cccccccc-0000-0000-0000-0000000000b1')$$, 'not found');
select t.no('member cannot book a past class', $$select book_class('cccccccc-0000-0000-0000-000000000004')$$, 'already started');
select t.no('member cannot book past their expiry date', $$select book_class('cccccccc-0000-0000-0000-000000000003')$$, 'ends before');
select t.put('booking', book_class('cccccccc-0000-0000-0000-000000000001')::text);
select t.eq('member books and sees the booking', (select count(*)::int from bookings), 1);
select t.no('member cannot book twice', $$select book_class('cccccccc-0000-0000-0000-000000000001')$$, 'already booked');
select t.no('member cannot cancel somebody else''s booking', $$select cancel_my_booking('eeeeeeee-0000-0000-0000-000000000001')$$, 'not found');
select cancel_my_booking(t.get('booking')::uuid);
select t.eq('member cancels own booking', (select count(*)::int from bookings), 0);

-- ================================================================ QR check-in
select t.put('code', issue_checkin_code() ->> 'code');
select t.no('a member cannot check in with their own code', format('select checkin_with_code(%L)', t.get('code')), 'permission');
select t.no('codes cannot be read from the table', 'select * from checkin_codes', 'permission denied');
select t.be('b0000000-0000-0000-0000-000000000000');
select t.no('a code of gym A does not work in gym B', format('select checkin_with_code(%L)', t.get('code')), 'not valid');
select t.be('a0000000-0000-0000-0000-00000000000d');
select t.eq('front desk scans the code (typed small, no dash)', checkin_with_code(lower(replace(t.get('code'), '-', ''))) ->> 'full_name', 'Ann Active');
select t.no('the same code does not work twice', format('select checkin_with_code(%L)', t.get('code')), 'not valid');
select t.be('a0000000-0000-0000-0000-0000000000a1'); select t.put('code', issue_checkin_code() ->> 'code');
select t.be('a0000000-0000-0000-0000-00000000000d');
select t.no('a second check-in is blocked', format('select checkin_with_code(%L)', t.get('code')), 'already checked in');
select t.no('a visit cannot be moved to another member', $$update attendance set member_id='bbbbbbbb-0000-0000-0000-0000000000a3'$$, 'cannot be changed');
update attendance set check_out = now();
reset role; update checkin_codes set expires_at = now() - interval '1 second'; set role authenticated;
select t.no('an old code is refused', format('select checkin_with_code(%L)', t.get('code')), 'too old');
-- a login whose membership has expired
select t.put('ed', create_invite('member', p_member_id => 'bbbbbbbb-0000-0000-0000-0000000000a2'));
select t.be('a0000000-0000-0000-0000-0000000000a2'); select accept_invite(t.get('ed'));
select t.no('an expired member gets no code', 'select issue_checkin_code()', 'expired');
select t.no('an expired member cannot book', $$select book_class('cccccccc-0000-0000-0000-000000000002')$$, 'expired');

-- ================================================================ online payments (called by the webhook only)
select t.eq('a member of the first gym can pay online', billing_status(), jsonb_build_object('gym_id', 'a0000000-0000-0000-0000-000000000000', 'takes_payments', true));
select t.no('nobody can read or change which gym takes payments', $$update private.payment_gym set gym_id = auth.uid()$$, 'permission denied');
select t.no('a member cannot apply a payment', $$select apply_stripe_event('{}')$$, 'permission denied');
select t.eq('billing uses the price in the database', (billing_context() -> 'plan' ->> 'price')::numeric, 50::numeric);
reset role;
create function t.ev(id text, kind text, extra jsonb) returns text language sql as $$
  select public.apply_stripe_event(jsonb_build_object('id', id, 'kind', kind, 'gym', 'a0000000-0000-0000-0000-000000000000', 'member', 'bbbbbbbb-0000-0000-0000-0000000000a2',
    'plan', 'aaaaaaaa-0000-0000-0000-000000000001', 'months', 1, 'amount', 50, 'created', extract(epoch from now())::bigint) || extra) $$;
create function t.ed() returns date language sql as $$ select expiry_date from public.members where id = 'bbbbbbbb-0000-0000-0000-0000000000a2' $$;
create function t.d() returns date language sql as $$ select private.gym_today('a0000000-0000-0000-0000-000000000000') $$;
set role service_role;
select t.eq('a failed payment is stored as failed', t.ev('evt_1','payment_failed','{"ref":"in_1"}'), 'payment failed');
select t.eq('... and does not extend the membership', t.ed() < t.d(), true);
select t.ev('evt_2','payment_succeeded','{"ref":"in_1"}');
select t.eq('paying later turns the same record to paid', (select string_agg(status, ',') from payments where provider_ref = 'in_1'), 'paid');
select t.eq('... and gives one month from today', t.ed(), (t.d() + interval '1 month')::date);
select t.eq('the same event again changes nothing', t.ev('evt_2','payment_succeeded','{"ref":"in_1"}'), 'duplicate');
select t.eq('another event for the same payment changes nothing', t.ev('evt_3','payment_succeeded','{"ref":"in_1"}'), 'already paid');
select t.eq('a late "failed" event does not undo a payment', t.ev('evt_4','payment_failed','{"ref":"in_1"}'), 'already paid');
select t.eq('still one month', t.ed(), (t.d() + interval '1 month')::date);
select t.eq('an unknown member is reported, not lost', t.ev('evt_5','payment_succeeded','{"ref":"in_9","member":"00000000-0000-0000-0000-000000000001"}'), 'member not found');
select t.eq('gym id and member id must match', t.ev('evt_6','payment_succeeded','{"ref":"in_9","gym":"b0000000-0000-0000-0000-000000000000"}'), 'member not found');
-- automatic renewal: keeps bonus days, covers the period Stripe charged for
select t.ev('evt_7','payment_succeeded', jsonb_build_object('ref','in_2','subscription','sub_1','period_start', extract(epoch from now())::bigint, 'period_end', extract(epoch from now() + interval '1 month')::bigint));
select t.eq('first automatic payment adds a month to the days left', t.ed(), ((t.d() + interval '1 month')::date + interval '1 month')::date);
select t.eq('subscription saved', t.ev('evt_8','subscription','{"subscription":"sub_1","customer":"cus_1","status":"active"}'), 'subscription active');
select t.eq('an older event does not overwrite it', t.ev('evt_9','subscription','{"subscription":"sub_1","status":"incomplete","created":1000}'), 'older event');
select t.eq('the end of an old subscription does not end the new one', t.ev('evt_10','subscription','{"subscription":"sub_0","status":"canceled"}'), 'older event');
set role authenticated; select t.be('a0000000-0000-0000-0000-000000000000');
select t.eq('owner sees the renewal status', (select status from member_subscriptions), 'active');
select t.no('owner cannot archive a member with automatic renewal on', $$update members set status='archived' where id='bbbbbbbb-0000-0000-0000-0000000000a2'$$, 'Automatic renewal is on');
select t.no('owner cannot delete an online payment', $$delete from payments where provider_ref='in_1'$$, 'from Stripe');
select t.no('owner cannot edit the subscription row', $$update member_subscriptions set status='canceled'$$, 'permission denied');
select t.be('a0000000-0000-0000-0000-0000000000a2');
select t.eq('member sees that renewal is on', member_home() -> 'subscription' ->> 'live', 'true');
select t.eq('member sees the online payments', (select count(*)::int from jsonb_array_elements(member_home() -> 'payments') p where p ->> 'method' = 'online'), 2);
select t.be('b0000000-0000-0000-0000-000000000000');
select t.eq('owner B sees no subscriptions of A', (select count(*)::int from member_subscriptions), 0);

-- ================================================================ taking access away
select t.be('a0000000-0000-0000-0000-000000000000');
update staff set active = false where role = 'front_desk';
select unlink_member('bbbbbbbb-0000-0000-0000-0000000000a1');
select t.be('a0000000-0000-0000-0000-00000000000d');
select t.eq('a switched-off login says so', my_context() ->> 'role', 'disabled');
select t.eq('... and sees nothing', (select (select count(*) from members)+(select count(*) from payments))::int, 0);
select t.no('... and cannot scan', $$select checkin_with_code('AAAA-AAAA')$$, 'permission');
select t.be('a0000000-0000-0000-0000-0000000000a1');
select t.eq('an unlinked member has no access', my_context() ->> 'role', 'none');
reset role;

-- ================================================================ nothing left open by accident
select t.eq('every public table has row level security', (select coalesce(string_agg(relname, ','), '') from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity), '');
select t.eq('anon can call invite_info only', (select string_agg(proname, ',') from pg_proc where pronamespace = 'public'::regnamespace and prorettype <> 'trigger'::regtype and has_function_privilege('anon', oid, 'execute')), 'invite_info');
select t.eq('anon has no table rights', (select count(*)::int from information_schema.role_table_grants where grantee = 'anon' and table_schema = 'public'), 0);
select t.eq('functions that skip row level security all fix their search path', (select coalesce(string_agg(proname, ','), '') from pg_proc where pronamespace in ('public'::regnamespace, 'private'::regnamespace) and prosecdef and proconfig is null), '');
