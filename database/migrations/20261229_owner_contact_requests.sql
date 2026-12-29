-- Apply once to databases initialized before owner contact requests were added.
ALTER TABLE properties
  ADD COLUMN IF NOT EXISTS rental_basis TEXT NOT NULL DEFAULT 'per_person',
  ADD COLUMN IF NOT EXISTS member_count INTEGER,
  ADD COLUMN IF NOT EXISTS availability_status TEXT NOT NULL DEFAULT 'available',
  ADD COLUMN IF NOT EXISTS contact_methods TEXT[] NOT NULL DEFAULT '{call}';

-- If an older database created contact_methods as JSONB, convert it to text[].
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'properties'
      AND column_name = 'contact_methods'
      AND data_type = 'jsonb'
  ) THEN
    ALTER TABLE properties DROP CONSTRAINT IF EXISTS properties_contact_methods_check;
    ALTER TABLE properties
      ALTER COLUMN contact_methods DROP DEFAULT,
      ALTER COLUMN contact_methods TYPE TEXT[]
      USING ARRAY(SELECT jsonb_array_elements_text(COALESCE(contact_methods, '["call"]'::jsonb))),
      ALTER COLUMN contact_methods SET DEFAULT '{call}',
      ALTER COLUMN contact_methods SET NOT NULL;
  END IF;
END $$;

ALTER TABLE properties DROP CONSTRAINT IF EXISTS properties_rental_basis_check;
ALTER TABLE properties ADD CONSTRAINT properties_rental_basis_check
  CHECK (rental_basis IN ('per_person', 'per_members'));

ALTER TABLE properties DROP CONSTRAINT IF EXISTS properties_availability_status_check;
ALTER TABLE properties ADD CONSTRAINT properties_availability_status_check
  CHECK (availability_status IN ('available', 'pre_booked', 'not_available'));

UPDATE properties
SET availability_status = 'not_available'
WHERE availability_status = 'available' AND is_available IS FALSE;

ALTER TABLE properties DROP CONSTRAINT IF EXISTS properties_contact_methods_check;
ALTER TABLE properties ADD CONSTRAINT properties_contact_methods_check
  CHECK (
    cardinality(contact_methods) >= 1
    AND contact_methods <@ ARRAY['call', 'whatsapp']::text[]
  );

ALTER TABLE inquiries ADD COLUMN IF NOT EXISTS contact_method TEXT;
ALTER TABLE inquiries DROP CONSTRAINT IF EXISTS inquiries_contact_method_check;
ALTER TABLE inquiries ADD CONSTRAINT inquiries_contact_method_check
  CHECK (contact_method IS NULL OR contact_method IN ('call', 'whatsapp'));
