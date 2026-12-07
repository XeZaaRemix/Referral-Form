-- Security hardening:
--   * submissions only through the submit-referral Edge Function (Turnstile + per-sender rate limit)
--   * idempotent submissions (client_key)
--   * staff access requires MFA (aal2)
--   * full case details only through get_referral(), which records who viewed the case
--   * rejected status and an audit trail of every status change
--   * search indexes and a retention purge function
-- Deploy the Edge Function before running this file: it removes the old submit functions.

begin;

create extension if not exists pg_trgm with schema extensions;

-- Helpers live in a schema PostgREST does not expose.
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create function private.is_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select auth.jwt() ->> 'aal'), '') = 'aal2'
    and exists (select 1 from public.staff_members where user_id = (select auth.uid()));
$$;
revoke all on function private.is_staff() from public;
grant execute on function private.is_staff() to authenticated;

-- New columns -------------------------------------------------------------

alter table public.referrals
  add column client_key uuid unique,
  add column arrived_by uuid,
  add column closed_by uuid,
  add column rejected_at timestamptz,
  add column rejected_by uuid,
  add column reject_reason text check (reject_reason is null or length(btrim(reject_reason)) between 1 and 500);

create index referrals_patient_name_trgm_idx on public.referrals using gin (patient_name extensions.gin_trgm_ops);
create index referrals_reference_trgm_idx on public.referrals using gin (reference extensions.gin_trgm_ops);

-- Audit trail -------------------------------------------------------------

create table public.referral_events (
  id bigint generated always as identity primary key,
  referral_id uuid references public.referrals(id) on delete set null,
  reference text not null,
  action text not null check (action in ('viewed', 'accepted', 'arrived', 'closed', 'rejected')),
  actor uuid,
  created_at timestamptz not null default now()
);
create index referral_events_referral_idx on public.referral_events (referral_id, created_at);
create index referral_events_created_idx on public.referral_events (created_at);
alter table public.referral_events enable row level security;
revoke all on public.referral_events from public, anon, authenticated;

-- Staff read access: list columns only, and only with MFA ---------------------

revoke all on public.referrals from public, anon, authenticated;
grant select (id, reference, status, created_at, expected_at, patient_name) on public.referrals to authenticated;
drop policy staff_read_referrals on public.referrals;
create policy staff_read_referrals on public.referrals for select to authenticated
  using ((select private.is_staff()));

create function public.get_referral(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  result jsonb;
  ref text;
begin
  if not private.is_staff() then raise insufficient_privilege; end if;

  select r.reference, to_jsonb(r) - 'client_key' into ref, result
  from public.referrals r where r.id = p_id;
  if ref is null then return null; end if;

  -- One view entry per person and case every 10 minutes keeps refreshes from flooding the log.
  if not exists (
    select 1 from public.referral_events
    where referral_id = p_id and actor = v_actor and action = 'viewed'
      and created_at > now() - interval '10 minutes'
  ) then
    insert into public.referral_events (referral_id, reference, action, actor) values (p_id, ref, 'viewed', v_actor);
  end if;

  return result || jsonb_build_object('events', coalesce((
    select jsonb_agg(jsonb_build_object('action', e.action, 'created_at', e.created_at, 'actor_email', u.email) order by e.created_at, e.id)
    from public.referral_events e left join auth.users u on u.id = e.actor
    where e.referral_id = p_id and e.action <> 'viewed'
  ), '[]'::jsonb));
end;
$$;
revoke all on function public.get_referral(uuid) from public, anon, authenticated;
grant execute on function public.get_referral(uuid) to authenticated;

-- Status changes ----------------------------------------------------------

create or replace function public.advance_referral(p_id uuid, p_current public.referral_status)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  next_status text;
  ref text;
begin
  if not private.is_staff() then raise insufficient_privilege; end if;

  next_status := case p_current::text
    when 'pending' then 'accepted' when 'accepted' then 'arrived' when 'arrived' then 'closed' end;
  if next_status is null then return false; end if;

  update public.referrals
  set status = next_status::public.referral_status,
      accepted_at = case when next_status = 'accepted' then now() else accepted_at end,
      accepted_by = case when next_status = 'accepted' then v_actor else accepted_by end,
      arrived_at = case when next_status = 'arrived' then now() else arrived_at end,
      arrived_by = case when next_status = 'arrived' then v_actor else arrived_by end,
      closed_at = case when next_status = 'closed' then now() else closed_at end,
      closed_by = case when next_status = 'closed' then v_actor else closed_by end
  where id = p_id and status = p_current
  returning reference into ref;
  if ref is null then return false; end if;

  insert into public.referral_events (referral_id, reference, action, actor) values (p_id, ref, next_status, v_actor);
  return true;
end;
$$;
revoke all on function public.advance_referral(uuid, public.referral_status) from public, anon, authenticated;
grant execute on function public.advance_referral(uuid, public.referral_status) to authenticated;

create function public.reject_referral(p_id uuid, p_current public.referral_status, p_reason text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  reason text := btrim(coalesce(p_reason, ''));
  ref text;
begin
  if not private.is_staff() then raise insufficient_privilege; end if;
  if length(reason) not between 1 and 500 then
    raise exception 'Invalid reason' using errcode = '22023';
  end if;
  if p_current::text not in ('pending', 'accepted') then return false; end if;

  update public.referrals
  set status = 'rejected'::public.referral_status, rejected_at = now(), rejected_by = v_actor, reject_reason = reason
  where id = p_id and status = p_current
  returning reference into ref;
  if ref is null then return false; end if;

  insert into public.referral_events (referral_id, reference, action, actor) values (p_id, ref, 'rejected', v_actor);
  return true;
end;
$$;
revoke all on function public.reject_referral(uuid, public.referral_status, text) from public, anon, authenticated;
grant execute on function public.reject_referral(uuid, public.referral_status, text) to authenticated;

-- Submission --------------------------------------------------------------

create function private.valid_clinical(p_clinical jsonb) returns boolean
language plpgsql immutable set search_path = '' as $$
begin
  if jsonb_typeof(p_clinical) is distinct from 'object' then return false; end if;
  if exists (
    select 1
    from (values
      ('sender', 180, true), ('referral_date', 10, true), ('destination', 180, true),
      ('patient_hn', 60, false), ('patient_sex', 60, false),
      ('reason', 1500, true), ('findings', 1500, false), ('diagnosis', 1500, false),
      ('treatment', 1500, false), ('drug_allergies', 1500, true),
      ('doctor_name', 120, true), ('doctor_license', 60, true)
    ) as fields(name, max_length, required)
    where jsonb_typeof(p_clinical -> name) is distinct from 'string'
      or length(p_clinical ->> name) > max_length
      or (required and (p_clinical ->> name) !~ '[^[:space:]]')
  ) or exists (
    select 1 from jsonb_object_keys(p_clinical) as fields(name)
    where name not in ('sender', 'referral_date', 'destination', 'patient_hn', 'patient_sex',
      'reason', 'findings', 'diagnosis', 'treatment', 'drug_allergies', 'doctor_name', 'doctor_license')
  ) or (p_clinical ->> 'referral_date') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
    return false;
  end if;
  perform (p_clinical ->> 'referral_date')::date;
  return true;
exception when others then
  return false;
end;
$$;
revoke all on function private.valid_clinical(jsonb) from public;

-- Returns true and counts the attempt while the bucket is under its limit for the current window.
create function private.take_rate_limit(p_bucket text, p_window interval, p_limit integer) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  seconds double precision := extract(epoch from p_window);
  window_open timestamptz := to_timestamp(floor(extract(epoch from now()) / seconds) * seconds);
  attempts integer;
begin
  insert into public.referral_rate_limits as limits (bucket, window_start, count)
    values (p_bucket, window_open, 1)
    on conflict (bucket, window_start) do update set count = limits.count + 1
    where limits.count < p_limit
    returning count into attempts;
  return attempts is not null;
end;
$$;
revoke all on function private.take_rate_limit(text, interval, integer) from public;

-- Called only by the submit-referral Edge Function after it has verified Turnstile.
-- Returns the reference, or null when the sender is over the rate limit.
create function public.submit_verified_referral(
  p_bucket text, p_client_key uuid,
  p_patient_name text, p_patient_age integer, p_symptoms text,
  p_incident_at timestamptz, p_expected_at timestamptz, p_contact_name text, p_contact_phone text,
  p_clinical jsonb
) returns text language plpgsql security definer set search_path = '' as $$
declare
  new_reference text;
begin
  if p_client_key is null or p_bucket is null or p_bucket !~ '^[a-z]+:[0-9a-f]{16,64}$' then
    raise exception 'Invalid request' using errcode = '22023';
  end if;

  -- A retry of a submission that already went through returns the same reference.
  select reference into new_reference from public.referrals where client_key = p_client_key;
  if new_reference is not null then return new_reference; end if;

  if not private.valid_clinical(p_clinical) then
    raise exception 'Invalid clinical details' using errcode = '22023';
  end if;

  if random() < 0.05 then
    delete from public.referral_rate_limits where window_start < now() - interval '2 days';
  end if;
  if not private.take_rate_limit(p_bucket || ':m', interval '1 minute', 5)
     or not private.take_rate_limit(p_bucket || ':d', interval '1 day', 50) then
    return null;
  end if;

  insert into public.referrals (
    client_key, patient_name, patient_age, symptoms, incident_at, expected_at,
    contact_name, contact_phone, clinical_details
  ) values (
    p_client_key, nullif(btrim(p_patient_name), ''), p_patient_age, btrim(p_symptoms), p_incident_at, p_expected_at,
    nullif(btrim(p_contact_name), ''), btrim(p_contact_phone), p_clinical
  )
  on conflict (client_key) do nothing
  returning reference into new_reference;

  if new_reference is null then
    select reference into new_reference from public.referrals where client_key = p_client_key;
  end if;
  return new_reference;
end;
$$;
revoke all on function public.submit_verified_referral(text, uuid, text, integer, text, timestamptz, timestamptz, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.submit_verified_referral(text, uuid, text, integer, text, timestamptz, timestamptz, text, text, jsonb) to service_role;

-- The old direct submission paths are no longer reachable from the browser.
drop function public.submit_clinical_referral(text, integer, text, timestamptz, timestamptz, text, text, jsonb);
drop function public.submit_public_referral(text, integer, text, timestamptz, timestamptz, text, text);
drop function public.submit_referral(text, text, integer, text, timestamptz, timestamptz, text, text);

-- Retention ---------------------------------------------------------------

-- Deletes finished cases (closed or rejected) older than the retention period.
-- Audit entries stay, keeping only the reference. Run as the database owner,
-- for example from pg_cron, after the hospital has set its retention period.
create function private.purge_referrals(p_retention interval) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  removed integer;
begin
  if p_retention is null or p_retention < interval '30 days' then
    raise exception 'Retention must be at least 30 days' using errcode = '22023';
  end if;
  delete from public.referrals
  where status in ('closed', 'rejected')
    and coalesce(closed_at, rejected_at, created_at) < now() - p_retention;
  get diagnostics removed = row_count;
  return removed;
end;
$$;
revoke all on function private.purge_referrals(interval) from public;

commit;
