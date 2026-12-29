-- SMKCC Official Vehicle System — Phase 1 Initial Schema & Immutability Guards

CREATE EXTENSION IF NOT EXISTS pgcrypto;

DO $$ BEGIN
  CREATE TYPE user_role AS ENUM ('REQUESTER', 'DRIVER', 'FLEET_CONTROLLER', 'APPROVER', 'AUDITOR_EXEC');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE approver_level AS ENUM ('SUPERVISOR_DEPUTY', 'DIRECTOR');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE vehicle_type AS ENUM ('VAN', 'PICKUP');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE vehicle_status AS ENUM ('ACTIVE', 'MAINTENANCE', 'INACTIVE');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE overnight_parking AS ENUM ('IN_CAMPUS', 'OFF_CAMPUS_APPROVED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE request_status AS ENUM (
    'DRAFT',
    'PENDING_CONTROLLER',
    'PENDING_SUPERVISOR',
    'PENDING_DIRECTOR',
    'APPROVED',
    'DRIVER_ACKNOWLEDGED',
    'IN_USE',
    'COMPLETED',
    'REJECTED',
    'CANCELLED',
    'VOID',
    'SUPERSEDED'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE approval_action AS ENUM ('SUBMIT', 'APPROVE', 'REJECT', 'OVERRIDE', 'VOID', 'CANCEL', 'SUPERSEDE');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE document_form_type AS ENUM ('ANNEX_3', 'ANNEX_4');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE document_snapshot_status AS ENUM ('ACTIVE', 'VOID');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email VARCHAR(255) NOT NULL UNIQUE,
  full_name VARCHAR(255) NOT NULL,
  position VARCHAR(255) NOT NULL DEFAULT '',
  department VARCHAR(255) NOT NULL DEFAULT '',
  role user_role NOT NULL DEFAULT 'REQUESTER',
  approver_level approver_level,
  line_user_id VARCHAR(128),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS vehicles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_type vehicle_type NOT NULL UNIQUE,
  name VARCHAR(255) NOT NULL,
  plate_number VARCHAR(64) NOT NULL UNIQUE,
  brand_model VARCHAR(255) NOT NULL,
  vin VARCHAR(128) NOT NULL DEFAULT '',
  engine_number VARCHAR(128) NOT NULL DEFAULT '',
  seat_capacity INTEGER NOT NULL DEFAULT 4,
  status vehicle_status NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS vehicle_odometer_baselines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id UUID NOT NULL UNIQUE REFERENCES vehicles(id),
  initial_odometer_km INTEGER NOT NULL CHECK (initial_odometer_km >= 0),
  baseline_photo_path TEXT NOT NULL,
  locked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  locked_by_id UUID NOT NULL REFERENCES users(id),
  disputed_legacy_notes TEXT
);

CREATE TABLE IF NOT EXISTS route_catalog (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(255) NOT NULL,
  origin VARCHAR(255) NOT NULL,
  destination VARCHAR(255) NOT NULL,
  standard_distance_km NUMERIC(10, 2) NOT NULL CHECK (standard_distance_km > 0),
  is_round_trip BOOLEAN NOT NULL DEFAULT TRUE,
  notes TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS vehicle_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_no VARCHAR(64) NOT NULL UNIQUE,
  vehicle_id UUID NOT NULL REFERENCES vehicles(id),
  requester_id UUID NOT NULL REFERENCES users(id),
  assigned_driver_id UUID REFERENCES users(id),
  driver_name VARCHAR(255) NOT NULL DEFAULT '',
  passenger_count INTEGER NOT NULL DEFAULT 1 CHECK (passenger_count >= 1),
  purpose TEXT NOT NULL,
  destination VARCHAR(500) NOT NULL,
  route_catalog_id UUID REFERENCES route_catalog(id),
  estimated_distance_km NUMERIC(10, 2) NOT NULL CHECK (estimated_distance_km > 0),
  estimated_distance_frozen_at TIMESTAMPTZ,
  departure_at TIMESTAMPTZ NOT NULL,
  return_at TIMESTAMPTZ NOT NULL,
  overnight_parking overnight_parking NOT NULL DEFAULT 'IN_CAMPUS',
  overnight_location TEXT,
  is_emergency_retroactive BOOLEAN NOT NULL DEFAULT FALSE,
  emergency_reason TEXT,
  emergency_evidence_path TEXT,
  status request_status NOT NULL DEFAULT 'PENDING_CONTROLLER',
  override_reason TEXT,
  overridden_by_id UUID REFERENCES users(id),
  void_reason TEXT,
  voided_by_id UUID REFERENCES users(id),
  voided_at TIMESTAMPTZ,
  superseded_by_id UUID REFERENCES vehicle_requests(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (return_at > departure_at)
);

CREATE INDEX IF NOT EXISTS vehicle_requests_vehicle_time_idx
  ON vehicle_requests (vehicle_id, departure_at, return_at);
CREATE INDEX IF NOT EXISTS vehicle_requests_status_idx
  ON vehicle_requests (status);

CREATE TABLE IF NOT EXISTS approval_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id UUID NOT NULL REFERENCES vehicle_requests(id),
  step VARCHAR(64) NOT NULL,
  actor_id UUID NOT NULL REFERENCES users(id),
  action approval_action NOT NULL,
  comment TEXT,
  reauth_method VARCHAR(64),
  reauth_verified_at TIMESTAMPTZ,
  ip_address VARCHAR(64),
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS approval_events_request_idx
  ON approval_events (request_id, created_at);

CREATE TABLE IF NOT EXISTS trip_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id UUID NOT NULL UNIQUE REFERENCES vehicle_requests(id),
  vehicle_id UUID NOT NULL REFERENCES vehicles(id),
  acknowledged_by_id UUID REFERENCES users(id),
  acknowledged_at TIMESTAMPTZ,
  departure_odometer_km INTEGER CHECK (departure_odometer_km >= 0),
  departure_photo_path TEXT,
  departure_fuel_level VARCHAR(32),
  departure_notes TEXT,
  checked_out_by_id UUID REFERENCES users(id),
  checked_out_at TIMESTAMPTZ,
  return_odometer_km INTEGER CHECK (return_odometer_km >= 0),
  return_photo_path TEXT,
  return_fuel_level VARCHAR(32),
  damage_notes TEXT,
  checked_in_by_id UUID REFERENCES users(id),
  checked_in_at TIMESTAMPTZ,
  verified_by_id UUID REFERENCES users(id),
  verified_at TIMESTAMPTZ,
  actual_distance_km INTEGER CHECK (actual_distance_km >= 0),
  variance_pct NUMERIC(8, 2),
  variance_flag BOOLEAN NOT NULL DEFAULT FALSE,
  variance_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS fuel_expense_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id UUID REFERENCES vehicle_requests(id),
  vehicle_id UUID NOT NULL REFERENCES vehicles(id),
  tax_invoice_no VARCHAR(128) NOT NULL,
  plate_matched BOOLEAN NOT NULL DEFAULT TRUE,
  odometer_at_fill_km INTEGER NOT NULL CHECK (odometer_at_fill_km >= 0),
  liters NUMERIC(10, 2) NOT NULL CHECK (liters > 0),
  total_baht NUMERIC(12, 2) NOT NULL CHECK (total_baht > 0),
  baht_per_km NUMERIC(10, 2),
  receipt_photo_path TEXT,
  notes TEXT,
  audit_only_confirmed BOOLEAN NOT NULL DEFAULT TRUE,
  recorded_by_id UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS fuel_records_vehicle_idx
  ON fuel_expense_records (vehicle_id, created_at);

CREATE TABLE IF NOT EXISTS document_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id UUID NOT NULL REFERENCES vehicle_requests(id),
  form_type document_form_type NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  status document_snapshot_status NOT NULL DEFAULT 'ACTIVE',
  pdf_storage_path TEXT NOT NULL,
  sha256_hash VARCHAR(64) NOT NULL,
  verification_code VARCHAR(64) NOT NULL UNIQUE,
  generated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  generated_by_id UUID NOT NULL REFERENCES users(id)
);

CREATE INDEX IF NOT EXISTS document_snapshots_request_idx
  ON document_snapshots (request_id, form_type);

CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES users(id),
  entity_type VARCHAR(64) NOT NULL,
  entity_id VARCHAR(128) NOT NULL,
  action VARCHAR(64) NOT NULL,
  before_json JSONB,
  after_json JSONB,
  reason TEXT,
  ip_address VARCHAR(64),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS audit_logs_entity_idx
  ON audit_logs (entity_type, entity_id);
CREATE INDEX IF NOT EXISTS audit_logs_created_idx
  ON audit_logs (created_at);

-- ==========================================
-- IMMUTABILITY TRIGGERS (Append-only & No Hard Deletes)
-- ==========================================

CREATE OR REPLACE FUNCTION prevent_mutation_append_only()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Table % is append-only: % operations are strictly prohibited for audit integrity', TG_TABLE_NAME, TG_OP;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION prevent_hard_delete()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Hard DELETE on table % is prohibited. Use VOID / CANCELLED / SUPERSEDED status transitions instead.', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_audit_logs_immutable ON audit_logs;
CREATE TRIGGER trg_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION prevent_mutation_append_only();

DROP TRIGGER IF EXISTS trg_approval_events_immutable ON approval_events;
CREATE TRIGGER trg_approval_events_immutable
  BEFORE UPDATE OR DELETE ON approval_events
  FOR EACH ROW EXECUTE FUNCTION prevent_mutation_append_only();

DROP TRIGGER IF EXISTS trg_vehicle_requests_no_delete ON vehicle_requests;
CREATE TRIGGER trg_vehicle_requests_no_delete
  BEFORE DELETE ON vehicle_requests
  FOR EACH ROW EXECUTE FUNCTION prevent_hard_delete();

DROP TRIGGER IF EXISTS trg_trip_logs_no_delete ON trip_logs;
CREATE TRIGGER trg_trip_logs_no_delete
  BEFORE DELETE ON trip_logs
  FOR EACH ROW EXECUTE FUNCTION prevent_hard_delete();

DROP TRIGGER IF EXISTS trg_document_snapshots_no_delete ON document_snapshots;
CREATE TRIGGER trg_document_snapshots_no_delete
  BEFORE DELETE ON document_snapshots
  FOR EACH ROW EXECUTE FUNCTION prevent_hard_delete();
