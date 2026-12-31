-- Buying GymFlow itself: who may open a gym, what each plan allows, and what happens when it ends.
\set ON_ERROR_STOP on
create schema t;
create function t.be(who text) returns void language sql as $$ select set_config('request.jwt.claim.sub', who, false) $$;
create function t.eq(name text, got anyelement, want anyelement) returns void language plpgsql as $$
begin if got is distinct from want then raise exception 'FAIL %: got %, expected %', name, got, want; end if; raise notice 'PASS %', name; end $$;
create function t.no(name text, stmt text, pattern text) returns void language plpgsql as $$
begin
  begin execute stmt; exception when others then
    if sqlerrm !~* pattern then raise exception 'FAIL %: failed for another reason: %', name, sqlerrm; end if;
    raise notice 'PASS % (%)', name, sqlerrm; return;
  end;
  raise exception 'FAIL %: it was allowed', name;
end $$;
-- An event as the webhook function sends it. at = seconds from now.
create function t.ev(id text, kind text, sub text, mail text, at int, more jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('id', id, 'kind', kind, 'subscription', sub, 'email', mail, 'created', extract(epoch from now())::bigint + at, 'plan', 'starter', 'plan_name', 'Starter', 'price', 19,
    'member_limit', 2, 'has_classes', false, 'customer', 'cus_1', 'gym_name', 'Bay Gym', 'owner_name', 'Bo', 'period_end', extract(epoch from now() + interval '30 days')::bigint, 'status', 'active', 'cancel_at_period_end', false) || more $$;
grant usage on schema t to public;

insert into auth.users values ('a0000000-0000-0000-0000-000000000000','site@gym.test'), ('b0000000-0000-0000-0000-000000000000','Bo@gym.test'), ('c0000000-0000-0000-0000-000000000000','thief@x.test'), ('d0000000-0000-0000-0000-000000000000','desk@gym.test');

set role authenticated;
select t.be('a0000000-0000-0000-0000-000000000000');
select t.eq('a website without a gym: the first one needs no plan', (my_gymflow_plan() ->> 'free')::boolean, true);
select create_gym('Site Gym', 'Sam');
select t.eq('the website owner stays free', (my_gymflow_plan() ->> 'active')::boolean, true);

select t.be('b0000000-0000-0000-0000-000000000000');
select t.eq('others need a plan', (my_gymflow_plan() ->> 'active')::boolean, false);
select t.no('no plan, no gym', $$select create_gym('Bay Gym','Bo')$$, 'Choose a GymFlow plan');
select t.no('no plan, no gym through the API', $$insert into gym_settings (owner_id,gym_name) values (auth.uid(),'X')$$, 'Choose a GymFlow plan');
select t.no('no plan, no members through the API', $$insert into plans (name,price,duration_months) values ('M',1,1)$$, 'not active');
select t.no('nobody can read purchases', $$select * from gym_subscriptions$$, 'permission denied');
select t.no('nobody can write a purchase', $$insert into gym_subscriptions (subscription_id,email,plan,plan_name,price,status) values ('s','x@x.test','club','Club',0,'active')$$, 'permission denied');
select t.no('nobody can send a payment event', $$select apply_gymflow_plan_event('{}')$$, 'permission denied');
select t.no('nobody can ask about other addresses', $$select gymflow_plan_check('site@gym.test')$$, 'permission denied');
select t.no('no plan, nothing to change', $$select gymflow_plan_context()$$, 'no GymFlow plan');

-- A gym from before plans were sold.
reset role; select t.be('');
insert into auth.users values ('e0000000-0000-0000-0000-000000000000','early@gym.test');
insert into gym_settings (owner_id,gym_name) values ('e0000000-0000-0000-0000-000000000000','Early Gym');
insert into private.free_gyms values ('e0000000-0000-0000-0000-000000000000');
set role authenticated; select t.be('e0000000-0000-0000-0000-000000000000');
select t.eq('an older gym goes on without a plan', (my_gymflow_plan() ->> 'free')::boolean, true);
insert into trainers (name,email) values ('Tina','');
select t.no('nobody can make a gym free', $$insert into private.free_gyms values (auth.uid())$$, 'permission denied');

reset role; select t.be(''); set role service_role;
select t.eq('an older gym has no need to buy', gymflow_plan_check('early@gym.test'), 'has_plan');
select t.eq('a new address may buy', gymflow_plan_check('new@x.test'), 'ok');
select t.eq('the website owner has no need to', gymflow_plan_check('site@gym.test'), 'has_plan');
select t.eq('a subscription that is not paid yet sends no email', (apply_gymflow_plan_event(t.ev('evt_1','subscription','sub_1','bo@gym.test',-10,'{"status":"incomplete"}')) ->> 'send_ready_email')::boolean, false);
select t.eq('... and may still buy', gymflow_plan_check('bo@gym.test'), 'ok');
select t.eq('paid: send the email', (apply_gymflow_plan_event(t.ev('evt_2','paid','sub_1','bo@gym.test',-9)) ->> 'send_ready_email')::boolean, true);
select t.eq('the same event again: email still open, nothing else', apply_gymflow_plan_event(t.ev('evt_2','paid','sub_1','bo@gym.test',-9)) ->> 'result', 'duplicate');
select t.eq('... so the email is asked for again', (apply_gymflow_plan_event(t.ev('evt_2','paid','sub_1','bo@gym.test',-9)) ->> 'send_ready_email')::boolean, true);
select gymflow_ready_email_sent('sub_1');
select t.eq('after sending it is not asked for again', (apply_gymflow_plan_event(t.ev('evt_2','paid','sub_1','bo@gym.test',-9)) ->> 'send_ready_email')::boolean, false);
select apply_gymflow_plan_event(t.ev('evt_3','subscription','sub_1','bo@gym.test',-9,'{"status":"incomplete"}'));
select t.eq('a late "incomplete" does not undo the payment', gymflow_plan_check('BO@gym.test'), 'has_plan');

reset role; set role authenticated;
select t.be('c0000000-0000-0000-0000-000000000000');
select t.no('the plan is only for the address that paid', $$select create_gym('Stolen','T')$$, 'Choose a GymFlow plan');
select t.be('b0000000-0000-0000-0000-000000000000');
select t.eq('names from the order are ready', my_gymflow_plan() ->> 'gym_name', 'Bay Gym');
select create_gym('Bay Gym', 'Bo');
insert into plans (id,name,price,duration_months) values ('aaaaaaaa-0000-0000-0000-000000000001','Monthly',50,1);
insert into members (id,full_name,email,join_date,expiry_date) values ('bbbbbbbb-0000-0000-0000-000000000001','One','1@x.test',current_date,current_date+30), ('bbbbbbbb-0000-0000-0000-000000000002','Two','2@x.test',current_date,current_date+30);
select t.no('member limit', $$insert into members (full_name,email,join_date,expiry_date) values ('Three','3@x.test',current_date,current_date+30)$$, 'up to 2 members');
update members set status = 'archived' where id = 'bbbbbbbb-0000-0000-0000-000000000001';
insert into members (full_name,email,join_date,expiry_date) values ('Three','3@x.test',current_date,current_date+30);
select t.no('restoring an archived member counts too', $$update members set status = 'active' where id = 'bbbbbbbb-0000-0000-0000-000000000001'$$, 'up to 2 members');
select t.no('Starter has no classes', $$insert into classes (name,class_date,start_time,end_time,capacity) values ('Yoga',current_date+1,'07:00','08:00',5)$$, 'not part of the Starter plan');
select t.no('Starter has no trainers', $$insert into trainers (name,email) values ('Tina','')$$, 'not part of the Starter plan');
create temp table link as select create_invite('front_desk', p_email => 'desk@gym.test', p_name => 'Dee') as token;
grant select on link to authenticated;
select t.be('d0000000-0000-0000-0000-000000000000');
select accept_invite((select token from link));
select t.eq('front desk learns nothing about the price', my_gymflow_plan() ? 'price', false);
select t.eq('... only that the plan runs', (my_gymflow_plan() ->> 'active')::boolean, true);
select t.no('front desk cannot manage the plan', $$select gymflow_plan_context()$$, 'no GymFlow plan');

reset role; select t.be(''); set role service_role;
select t.eq('staff of a gym cannot buy with that login', gymflow_plan_check('desk@gym.test'), 'other_gym');
select apply_gymflow_plan_event(t.ev('evt_4','subscription','sub_1','bo@gym.test',10,'{"plan":"studio","plan_name":"Studio","price":49,"member_limit":500,"has_classes":true}'));
select apply_gymflow_plan_event(t.ev('evt_5','subscription','sub_1','bo@gym.test',5));
reset role; set role authenticated; select t.be('b0000000-0000-0000-0000-000000000000');
select t.eq('upgrade works, an older event does not undo it', my_gymflow_plan() ->> 'plan', 'studio');
insert into classes (name,class_date,start_time,end_time,capacity) values ('Yoga',current_date+1,'07:00','08:00',5);
insert into members (full_name,email,join_date,expiry_date) values ('Four','4@x.test',current_date,current_date+30);

reset role; select t.be('');
select apply_gymflow_plan_event(t.ev('evt_6','subscription','sub_1','bo@gym.test',20,'{"status":"past_due"}'));
select t.eq('one failed renewal does not lock the gym', private.plan_runs(private.plan_of('b0000000-0000-0000-0000-000000000000')), true);
update gym_subscriptions set current_period_end = now() - interval '8 days';
select t.eq('... but after a week it does', private.plan_runs(private.plan_of('b0000000-0000-0000-0000-000000000000')), false);
update gym_subscriptions set current_period_end = now() + interval '3 days';
select apply_gymflow_plan_event(t.ev('evt_7','subscription','sub_1','bo@gym.test',30,'{"status":"canceled"}'));
select apply_gymflow_plan_event(t.ev('evt_8','subscription','sub_1','bo@gym.test',40,'{"status":"active"}'));
set role authenticated; select t.be('b0000000-0000-0000-0000-000000000000');
select t.eq('cancelled is the end of that subscription', (my_gymflow_plan() ->> 'active')::boolean, false);
select t.no('no new members after the end', $$insert into members (full_name,email,join_date,expiry_date) values ('Five','5@x.test',current_date,current_date+30)$$, 'not active');
select t.eq('... but the data is still there', (select count(*)::int from members), 4);
select t.be('d0000000-0000-0000-0000-000000000000');
select t.no('front desk stops too', $$insert into members (full_name,email,join_date,expiry_date) values ('Five','5@x.test',current_date,current_date+30)$$, 'not active');
reset role; select t.be('');
select t.eq('buying again after the end is possible', gymflow_plan_check('bo@gym.test'), 'ok');
select apply_gymflow_plan_event(t.ev('evt_9','paid','sub_2','bo@gym.test',50));
set role authenticated; select t.be('b0000000-0000-0000-0000-000000000000');
select t.eq('... and opens the same gym again', (my_gymflow_plan() ->> 'active')::boolean, true);
reset role;
