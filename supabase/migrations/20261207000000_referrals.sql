create type public.referral_status as enum ('pending', 'accepted', 'arrived', 'closed');

create table public.staff_members (
  user_id uuid primary key references auth.users(id) on delete cascade
);

create table public.referrals (
  id uuid primary key default gen_random_uuid(),
  reference text unique not null default ('RF-' || upper(replace(gen_random_uuid()::text, '-', ''))),
  created_at timestamptz not null default now(),
  patient_name text check (length(patient_name) <= 120),
  patient_age integer check (patient_age between 0 and 130),
  symptoms text not null check (length(btrim(symptoms)) between 1 and 1500),
  incident_at timestamptz,
  expected_at timestamptz,
  contact_name text check (length(contact_name) <= 120),
  contact_phone text not null check (contact_phone ~ '^[0-9+() .-]{7,24}$' and length(regexp_replace(contact_phone, '[^0-9]', '', 'g')) between 7 and 15),
  status public.referral_status not null default 'pending',
  accepted_at timestamptz,
  accepted_by uuid,
  arrived_at timestamptz,
  closed_at timestamptz
);

create index referrals_queue_idx on public.referrals (created_at desc, id desc);
create index referrals_status_idx on public.referrals (status, created_at desc, id desc);

create table public.referral_rate_limits (
  bucket text not null,
  window_start timestamptz not null,
  count integer not null,
  primary key (bucket, window_start)
);
create index referral_rate_limits_expiry_idx on public.referral_rate_limits (window_start);

alter table public.staff_members enable row level security;
alter table public.referrals enable row level security;
alter table public.referral_rate_limits enable row level security;
revoke all on public.staff_members, public.referrals, public.referral_rate_limits from public, anon, authenticated;
grant select on public.staff_members, public.referrals to authenticated;
create policy staff_read_self on public.staff_members for select to authenticated using (user_id = (select auth.uid()));
create policy staff_read_referrals on public.referrals for select to authenticated
  using (exists (select 1 from public.staff_members where user_id = (select auth.uid())));

create function public.submit_referral(
  p_bucket text, p_patient_name text, p_patient_age integer, p_symptoms text,
  p_incident_at timestamptz, p_expected_at timestamptz, p_contact_name text, p_contact_phone text
) returns text language plpgsql security definer set search_path = '' as $$
declare
  window_open timestamptz := date_trunc('minute', now());
  attempts integer;
  new_reference text;
begin
  delete from public.referral_rate_limits where window_start < now() - interval '10 minutes';
  insert into public.referral_rate_limits as limits (bucket, window_start, count)
    values (p_bucket, window_open, 1)
    on conflict (bucket, window_start) do update set count = limits.count + 1
    where limits.count < case when p_bucket = 'shared' then 30 else 5 end
    returning count into attempts;
  if attempts is null then return null; end if;

  insert into public.referrals (
    patient_name, patient_age, symptoms, incident_at, expected_at, contact_name, contact_phone
  ) values (
    p_patient_name, p_patient_age, p_symptoms, p_incident_at, p_expected_at, p_contact_name, p_contact_phone
  ) returning reference into new_reference;
  return new_reference;
end;
$$;

create function public.advance_referral(p_id uuid, p_current public.referral_status)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
begin
  if actor is null or not exists (select 1 from public.staff_members where user_id = actor) then
    raise insufficient_privilege;
  end if;

  update public.referrals
  set status = case p_current
        when 'pending' then 'accepted'::public.referral_status
        when 'accepted' then 'arrived'::public.referral_status
        when 'arrived' then 'closed'::public.referral_status
      end,
      accepted_at = case when p_current = 'pending' then now() else accepted_at end,
      accepted_by = case when p_current = 'pending' then actor else accepted_by end,
      arrived_at = case when p_current = 'accepted' then now() else arrived_at end,
      closed_at = case when p_current = 'arrived' then now() else closed_at end
  where id = p_id and status = p_current and p_current <> 'closed';
  return found;
end;
$$;

revoke all on function public.submit_referral(text, text, integer, text, timestamptz, timestamptz, text, text) from public, anon, authenticated;
grant execute on function public.submit_referral(text, text, integer, text, timestamptz, timestamptz, text, text) to service_role;
revoke all on function public.advance_referral(uuid, public.referral_status) from public, anon;
grant execute on function public.advance_referral(uuid, public.referral_status) to authenticated;
