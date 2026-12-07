-- Kept in its own file: a new enum value cannot be used in the transaction that adds it.
alter type public.referral_status add value if not exists 'rejected';
