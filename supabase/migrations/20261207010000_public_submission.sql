-- Anonymous visitors can submit through one fixed rate-limit bucket.
-- The original function and all referral rows retain their existing permissions.
create function public.submit_public_referral(
  p_patient_name text, p_patient_age integer, p_symptoms text,
  p_incident_at timestamptz, p_expected_at timestamptz, p_contact_name text, p_contact_phone text
) returns text language sql security definer set search_path = '' as $$
  select public.submit_referral(
    'shared', nullif(btrim(p_patient_name), ''), p_patient_age, btrim(p_symptoms),
    p_incident_at, p_expected_at, nullif(btrim(p_contact_name), ''), btrim(p_contact_phone)
  );
$$;

revoke all on function public.submit_public_referral(text, integer, text, timestamptz, timestamptz, text, text) from public;
grant execute on function public.submit_public_referral(text, integer, text, timestamptz, timestamptz, text, text) to anon, authenticated;
