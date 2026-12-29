-- Nawathena database schema (Supabase PostgreSQL + PostGIS)
-- Run this in the Supabase SQL Editor to create all tables required by src/server.

-- Enable PostGIS for geography/location searches (Supabase includes postgis)
CREATE EXTENSION IF NOT EXISTS postgis;

-- Custom types
CREATE TYPE accommodation_type AS ENUM (
  'student_boarding', 'working_boarding', 'private_room', 'shared_room',
  'annex', 'apartment', 'house', 'hostel', 'guest_house', 'short_term'
);

CREATE TYPE landmark_category AS ENUM (
  'university', 'school', 'hospital', 'workplace', 'railway_station',
  'bus_terminal', 'transport_hub', 'other'
);

-- Users (customers, owners, admins)
CREATE TABLE users (
  id BIGSERIAL PRIMARY KEY,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  phone TEXT,
  secondary_phone TEXT,
  whatsapp_phone TEXT,
  hashed_password TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('customer', 'owner', 'admin')),
  is_active BOOLEAN NOT NULL DEFAULT true,
  is_verified BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Properties / listings
CREATE TABLE properties (
  id BIGSERIAL PRIMARY KEY,
  owner_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  accommodation_type accommodation_type NOT NULL,
  monthly_rent NUMERIC(12, 2) NOT NULL,
  security_deposit NUMERIC(12, 2),
  district TEXT NOT NULL,
  town TEXT NOT NULL,
  address TEXT NOT NULL,
  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL,
  location GEOGRAPHY(Point, 4326) NOT NULL,
  facilities JSONB NOT NULL DEFAULT '[]'::jsonb,
  max_occupants INTEGER,
  rental_basis TEXT NOT NULL DEFAULT 'per_person'
    CHECK (rental_basis IN ('per_person', 'per_members')),
  member_count INTEGER,
  availability_status TEXT NOT NULL DEFAULT 'available'
    CHECK (availability_status IN ('available', 'pre_booked', 'not_available')),
  contact_methods JSONB NOT NULL DEFAULT '["call"]'::jsonb,
  is_available BOOLEAN NOT NULL DEFAULT true,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'archived')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Safe upgrade for databases created before rental and availability-status fields were added.
ALTER TABLE properties ADD COLUMN IF NOT EXISTS rental_basis TEXT NOT NULL DEFAULT 'per_person';
ALTER TABLE properties ADD COLUMN IF NOT EXISTS member_count INTEGER;
ALTER TABLE properties ADD COLUMN IF NOT EXISTS availability_status TEXT NOT NULL DEFAULT 'available';
ALTER TABLE properties DROP CONSTRAINT IF EXISTS properties_rental_basis_check;
ALTER TABLE properties ADD CONSTRAINT properties_rental_basis_check
  CHECK (rental_basis IN ('per_person', 'per_members'));
ALTER TABLE properties DROP CONSTRAINT IF EXISTS properties_availability_status_check;
ALTER TABLE properties ADD CONSTRAINT properties_availability_status_check
  CHECK (availability_status IN ('available', 'pre_booked', 'not_available'));
UPDATE properties
SET availability_status = 'not_available'
WHERE availability_status = 'available' AND is_available IS FALSE;
ALTER TABLE properties ADD COLUMN IF NOT EXISTS contact_methods JSONB NOT NULL DEFAULT '["call"]'::jsonb;
ALTER TABLE properties DROP CONSTRAINT IF EXISTS properties_contact_methods_check;
ALTER TABLE properties ADD CONSTRAINT properties_contact_methods_check
  CHECK (jsonb_typeof(contact_methods) = 'array'
    AND contact_methods <@ '["call", "whatsapp"]'::jsonb);

-- Property images (Cloudinary-backed)
CREATE TABLE property_images (
  id BIGSERIAL PRIMARY KEY,
  property_id BIGINT NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  image_url TEXT NOT NULL,
  public_id TEXT NOT NULL,
  is_primary BOOLEAN NOT NULL DEFAULT false,
  display_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Subscriptions (property listing plans)
CREATE TABLE subscriptions (
  id BIGSERIAL PRIMARY KEY,
  owner_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  property_id BIGINT NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  plan_type TEXT NOT NULL DEFAULT 'free_trial' CHECK (plan_type IN ('free_trial', 'standard')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'expired', 'cancelled', 'pending_payment')),
  amount_lkr NUMERIC(12, 2) NOT NULL DEFAULT 0,
  payment_provider TEXT NOT NULL DEFAULT 'nawathena_free_trial',
  payment_reference TEXT,
  starts_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ends_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Landmarks (for proximity search)
CREATE TABLE landmarks (
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  category landmark_category NOT NULL,
  district TEXT NOT NULL,
  town TEXT,
  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL,
  location GEOGRAPHY(Point, 4326) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Inquiries (renters contacting owners)
CREATE TABLE inquiries (
  id BIGSERIAL PRIMARY KEY,
  property_id BIGINT NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  sender_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sender_name TEXT NOT NULL,
  sender_email TEXT NOT NULL,
  sender_phone TEXT NOT NULL,
  message TEXT NOT NULL,
  contact_method TEXT CHECK (contact_method IN ('call', 'whatsapp')),
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'read', 'replied', 'archived')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE inquiries ADD COLUMN IF NOT EXISTS contact_method TEXT;
ALTER TABLE inquiries DROP CONSTRAINT IF EXISTS inquiries_contact_method_check;
ALTER TABLE inquiries ADD CONSTRAINT inquiries_contact_method_check
  CHECK (contact_method IS NULL OR contact_method IN ('call', 'whatsapp'));

-- Property reports (moderation)
CREATE TABLE property_reports (
  id BIGSERIAL PRIMARY KEY,
  property_id BIGINT NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  reporter_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason TEXT NOT NULL,
  details TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewed', 'resolved', 'dismissed')),
  admin_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Favourites (saved properties)
CREATE TABLE favourites (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  property_id BIGINT NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, property_id)
);

-- Contact interactions (call/whatsapp clicks)
CREATE TABLE contact_interactions (
  id BIGSERIAL PRIMARY KEY,
  property_id BIGINT NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  visitor_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
  method TEXT NOT NULL CHECK (method IN ('call', 'secondary_call', 'whatsapp')),
  target_phone TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Indexes for common queries
CREATE INDEX idx_properties_owner ON properties(owner_id);
CREATE INDEX idx_properties_status ON properties(status);
CREATE INDEX idx_properties_location ON properties USING GIST (location);
CREATE INDEX idx_properties_accommodation_type ON properties(accommodation_type);
CREATE INDEX idx_properties_district_town ON properties(district, town);
CREATE INDEX idx_property_images_property ON property_images(property_id);
CREATE INDEX idx_subscriptions_property ON subscriptions(property_id);
CREATE INDEX idx_subscriptions_owner ON subscriptions(owner_id);
CREATE INDEX idx_subscriptions_status_ends ON subscriptions(status, ends_at);
CREATE INDEX idx_landmarks_location ON landmarks USING GIST (location);
CREATE INDEX idx_landmarks_category ON landmarks(category);
CREATE INDEX idx_inquiries_property ON inquiries(property_id);
CREATE INDEX idx_inquiries_sender ON inquiries(sender_id);
CREATE INDEX idx_property_reports_property ON property_reports(property_id);
CREATE INDEX idx_property_reports_reporter ON property_reports(reporter_id);
CREATE INDEX idx_favourites_user ON favourites(user_id);
CREATE INDEX idx_contact_interactions_property ON contact_interactions(property_id);

-- Updated-at triggers (keeps updated_at current on row changes)
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_users_updated_at BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_properties_updated_at BEFORE UPDATE ON properties
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_property_images_updated_at BEFORE UPDATE ON property_images
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_subscriptions_updated_at BEFORE UPDATE ON subscriptions
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_landmarks_updated_at BEFORE UPDATE ON landmarks
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_inquiries_updated_at BEFORE UPDATE ON inquiries
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_property_reports_updated_at BEFORE UPDATE ON property_reports
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
