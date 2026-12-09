-- OPTIONAL: apply only after confirming that Supabase's CURRENT_DATE uses UTC
-- and rejects valid same-day Indonesian calendar dates near local midnight.
-- Application validation still rejects dates after the user's local day.
BEGIN;
ALTER TABLE public.children DROP CONSTRAINT IF EXISTS children_birth_date_check;
ALTER TABLE public.children ADD CONSTRAINT children_birth_date_check
  CHECK (birth_date <= (now() AT TIME ZONE 'Asia/Jayapura')::date);
ALTER TABLE public.growth_records DROP CONSTRAINT IF EXISTS growth_records_measurement_date_check;
ALTER TABLE public.growth_records ADD CONSTRAINT growth_records_measurement_date_check
  CHECK (measurement_date <= (now() AT TIME ZONE 'Asia/Jayapura')::date);
COMMIT;
