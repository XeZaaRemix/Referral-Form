-- Database tests. Run with supabase/tests/run.sh against a throwaway Postgres.
\set ON_ERROR_STOP on

create function pg_temp.expect_error(sql text, label text) returns void language plpgsql as $$
begin
  execute sql;
  raise exception 'FAIL: % (no error raised)', label;
exception when others then
  if sqlerrm like 'FAIL:%' then raise; end if;
end;
$$;
create function pg_temp.check(ok boolean, label text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception 'FAIL: %', label; end if;
end;
$$;
grant execute on all functions in schema pg_temp to public;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'staff@example.test'),
  ('00000000-0000-0000-0000-000000000002', 'outsider@example.test');
insert into public.staff_members (user_id) values ('00000000-0000-0000-0000-000000000001');

create temp table clinical as select jsonb_build_object(
  'sender', 'รพ.สต. ทดสอบ', 'referral_date', '2026-12-07', 'destination', 'โรงพยาบาลทดสอบ',
  'patient_hn', '', 'patient_sex', '', 'reason', 'ต้องการแพทย์เฉพาะทาง', 'findings', '',
  'diagnosis', '', 'treatment', '', 'drug_allergies', 'ไม่มี', 'doctor_name', 'นพ.ทดสอบ', 'doctor_license', 'ว.12345'
) as value;
grant select on clinical to public;

-- Anonymous visitors ------------------------------------------------------
set role anon;
select pg_temp.expect_error($$select * from public.referrals$$, 'anon cannot read referrals');
select pg_temp.expect_error($$select public.submit_verified_referral('ip:0123456789abcdef', gen_random_uuid(), null, null, 'x', null, null, null, '0812345678', '{}')$$, 'anon cannot submit directly');
select pg_temp.expect_error($$select * from public.referral_events$$, 'anon cannot read events');
reset role;
select pg_temp.check(not exists (select 1 from pg_proc where proname in ('submit_referral', 'submit_public_referral', 'submit_clinical_referral')), 'old submit functions removed');

-- Submission through the Edge Function role --------------------------------
set role service_role;
select pg_temp.check(public.submit_verified_referral('ip:0123456789abcdef', '10000000-0000-0000-0000-000000000001',
  ' สมชาย ', 40, ' ล้ม ', null, null, '', '081-234-5678', (select value from clinical)) like 'RF-%', 'valid submission returns a reference');
select pg_temp.check(
  public.submit_verified_referral('ip:0123456789abcdef', '10000000-0000-0000-0000-000000000001', 'อื่น', 1, 'อื่น', null, null, null, '0812345678', (select value from clinical))
  = (select reference from public.referrals where client_key = '10000000-0000-0000-0000-000000000001'),
  'retry with the same client key returns the same reference');
select pg_temp.check((select count(*) from public.referrals) = 1, 'retry does not create a duplicate');
select pg_temp.check((select patient_name from public.referrals) = 'สมชาย' and (select contact_name from public.referrals) is null, 'names are trimmed and blanks stored as null');
select pg_temp.expect_error($$select public.submit_verified_referral('ip:0123456789abcdef', gen_random_uuid(), null, null, 'x', null, null, null, '0812345678', (select value - 'doctor_name' from clinical))$$, 'missing required clinical field');
select pg_temp.expect_error($$select public.submit_verified_referral('ip:0123456789abcdef', gen_random_uuid(), null, null, 'x', null, null, null, '0812345678', (select value || '{"extra": "x"}' from clinical))$$, 'unknown clinical field');
select pg_temp.expect_error($$select public.submit_verified_referral('ip:0123456789abcdef', gen_random_uuid(), null, null, 'x', null, null, null, '0812345678', (select value || '{"referral_date": "2026-02-30"}' from clinical))$$, 'impossible date');
select pg_temp.expect_error($$select public.submit_verified_referral('ip:0123456789abcdef', gen_random_uuid(), null, null, 'x', null, null, null, 'abc', (select value from clinical))$$, 'invalid phone');
select pg_temp.expect_error($$select public.submit_verified_referral('bad bucket', gen_random_uuid(), null, null, 'x', null, null, null, '0812345678', (select value from clinical))$$, 'invalid bucket');
-- 5 per minute per sender: 1 used above, 4 more pass, the 6th is refused.
select pg_temp.check(public.submit_verified_referral('ip:0123456789abcdef', gen_random_uuid(), null, null, 'x', null, null, null, '0812345678', (select value from clinical)) is not null, 'second submission') from generate_series(1, 4);
select pg_temp.check(public.submit_verified_referral('ip:0123456789abcdef', gen_random_uuid(), null, null, 'x', null, null, null, '0812345678', (select value from clinical)) is null, 'sixth submission in a minute is limited');
select pg_temp.check(public.submit_verified_referral('ip:fedcba9876543210', gen_random_uuid(), null, null, 'x', null, null, null, '0812345678', (select value from clinical)) is not null, 'another sender is not affected');
reset role;

-- Staff without MFA --------------------------------------------------------
set role authenticated;
set request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000001", "aal": "aal1"}';
select pg_temp.check((select count(*) from public.staff_members) = 1, 'staff can check own membership before MFA');
select pg_temp.check((select count(*) from public.referrals) = 0, 'no referrals visible without MFA');
select pg_temp.expect_error($$select public.get_referral((select id from public.referrals limit 1))$$, 'get_referral needs MFA');

-- Non-staff with MFA -------------------------------------------------------
set request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000002", "aal": "aal2"}';
select pg_temp.check((select count(*) from public.referrals) = 0, 'non-staff see nothing');
reset role;
create temp table first_case as select id, reference from public.referrals where client_key = '10000000-0000-0000-0000-000000000001';
grant select on first_case to public;
set role authenticated;
set request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000002", "aal": "aal2"}';
select pg_temp.expect_error($$select public.advance_referral((select id from first_case), 'pending')$$, 'non-staff cannot advance');

-- Staff with MFA -----------------------------------------------------------
set request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000001", "aal": "aal2"}';
select pg_temp.check((select count(*) from public.referrals) = 6, 'staff with MFA see all referrals');
select pg_temp.check((select count(*) from public.referrals where patient_name ilike '%สม%') = 1, 'search by name');
select pg_temp.expect_error($$select symptoms from public.referrals$$, 'clinical columns not readable directly');
select pg_temp.expect_error($$select client_key from public.referrals$$, 'client key not readable');
select pg_temp.expect_error($$update public.referrals set status = 'closed'$$, 'no direct update');
select pg_temp.expect_error($$delete from public.referrals$$, 'no direct delete');

select pg_temp.check((public.get_referral((select id from first_case)) ->> 'symptoms') = 'ล้ม', 'get_referral returns details');
select pg_temp.check(not (public.get_referral((select id from first_case)) ? 'client_key'), 'get_referral hides client key');
select pg_temp.check(public.advance_referral((select id from first_case), 'pending'), 'accept');
select pg_temp.check(not public.advance_referral((select id from first_case), 'pending'), 'second accept is refused');
select pg_temp.check(public.advance_referral((select id from first_case), 'accepted'), 'arrive');
select pg_temp.check(not public.reject_referral((select id from first_case), 'arrived', 'ทดสอบ'), 'cannot reject after arrival');
select pg_temp.check(public.advance_referral((select id from first_case), 'arrived'), 'close');
select pg_temp.check(not public.advance_referral((select id from first_case), 'closed'), 'closed is final');
select pg_temp.check(
  (select jsonb_agg(e ->> 'action') from jsonb_array_elements(public.get_referral((select id from first_case)) -> 'events') e)
  = '["accepted", "arrived", "closed"]', 'events list status changes');
select pg_temp.check(
  (public.get_referral((select id from first_case)) -> 'events' -> 0 ->> 'actor_email') = 'staff@example.test', 'events name the actor');

select pg_temp.expect_error($$select public.reject_referral((select id from public.referrals where status = 'pending' limit 1), 'pending', '  ')$$, 'reject needs a reason');
select pg_temp.check(public.reject_referral((select id from public.referrals where status = 'pending' order by id limit 1), 'pending', ' ข้อมูลซ้ำ '), 'reject pending');
select pg_temp.check((select count(*) from public.referrals where status = 'rejected') = 1, 'rejected status stored');
select pg_temp.expect_error($$select * from public.referral_events$$, 'events not readable directly');
reset role;

select pg_temp.check((select count(*) from public.referral_events where action = 'viewed') = 1, 'repeat views within 10 minutes logged once');
select pg_temp.check((select reject_reason from public.referrals where status = 'rejected') = 'ข้อมูลซ้ำ', 'reason trimmed');
select pg_temp.check((select closed_by from public.referrals where id = (select id from first_case)) = '00000000-0000-0000-0000-000000000001', 'closed_by recorded');

-- Retention ---------------------------------------------------------------
select pg_temp.expect_error($$select private.purge_referrals(interval '1 day')$$, 'retention below 30 days refused');
update public.referrals set closed_at = now() - interval '400 days' where id = (select id from first_case);
select pg_temp.check(private.purge_referrals(interval '365 days') = 1, 'purge removes old closed case');
select pg_temp.check((select count(*) from public.referral_events where reference = (select reference from first_case) and referral_id is null) = 4, 'audit entries kept without the case');

set role authenticated;
select pg_temp.expect_error($$select private.purge_referrals(interval '365 days')$$, 'staff cannot purge');
reset role;

select 'ALL DATABASE TESTS PASSED' as result;
