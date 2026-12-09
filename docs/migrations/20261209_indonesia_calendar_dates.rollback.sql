-- Run only after all affected dates are no longer ahead of CURRENT_DATE.
-- If validation fails, wait until the next UTC day; do not alter user records.
BEGIN;
ALTER TABLE public.children DROP CONSTRAINT IF EXISTS children_birth_date_check;
ALTER TABLE public.children ADD CONSTRAINT children_birth_date_check
  CHECK (birth_date <= CURRENT_DATE);
ALTER TABLE public.growth_records DROP CONSTRAINT IF EXISTS growth_records_measurement_date_check;
ALTER TABLE public.growth_records ADD CONSTRAINT growth_records_measurement_date_check
  CHECK (measurement_date <= CURRENT_DATE);
COMMIT;
