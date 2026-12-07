begin;

alter table public.referrals add column clinical_details jsonb;

create function public.submit_clinical_referral(
  p_patient_name text, p_patient_age integer, p_symptoms text,
  p_incident_at timestamptz, p_expected_at timestamptz, p_contact_name text, p_contact_phone text,
  p_clinical jsonb
) returns text language plpgsql security definer set search_path = '' as $$
declare
  new_reference text;
begin
  if jsonb_typeof(p_clinical) is distinct from 'object' then
    raise exception 'Invalid clinical details' using errcode = '22023';
  end if;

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
    raise exception 'Invalid clinical details' using errcode = '22023';
  end if;
  perform (p_clinical ->> 'referral_date')::date;

  new_reference := public.submit_referral(
    'shared', nullif(btrim(p_patient_name), ''), p_patient_age, btrim(p_symptoms),
    p_incident_at, p_expected_at, nullif(btrim(p_contact_name), ''), btrim(p_contact_phone)
  );

  if new_reference is not null then
    update public.referrals set clinical_details = p_clinical where reference = new_reference;
  end if;

  return new_reference;
end;
$$;

revoke all on function public.submit_clinical_referral(text, integer, text, timestamptz, timestamptz, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.submit_clinical_referral(text, integer, text, timestamptz, timestamptz, text, text, jsonb) to anon, authenticated;

revoke execute on function public.submit_public_referral(text, integer, text, timestamptz, timestamptz, text, text) from anon, authenticated;

commit;
