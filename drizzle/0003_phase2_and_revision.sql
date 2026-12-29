-- SMKCC Official Vehicle System — Phase 2 & Return-for-Revision Migration

ALTER TYPE request_status ADD VALUE IF NOT EXISTS 'RETURNED_FOR_REVISION';
ALTER TYPE approval_action ADD VALUE IF NOT EXISTS 'RETURN_FOR_REVISION';
ALTER TYPE document_form_type ADD VALUE IF NOT EXISTS 'ANNEX_1_2';
ALTER TYPE document_form_type ADD VALUE IF NOT EXISTS 'ANNEX_5';
ALTER TYPE document_form_type ADD VALUE IF NOT EXISTS 'ANNEX_6';

ALTER TABLE vehicle_requests
  ADD COLUMN IF NOT EXISTS revision_comment TEXT;

-- 11. Delegations (ผู้รักษาราชการแทน พร้อมเลขที่คำสั่งและวันหมดอายุ)
CREATE TABLE IF NOT EXISTS delegations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  delegator_id UUID NOT NULL REFERENCES users(id),
  delegatee_id UUID NOT NULL REFERENCES users(id),
  approver_level approver_level NOT NULL,
  order_reference_no VARCHAR(128) NOT NULL,
  effective_from TIMESTAMPTZ NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by_id UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (expires_at > effective_from)
);

CREATE INDEX IF NOT EXISTS delegations_delegatee_idx
  ON delegations (delegatee_id, is_active, expires_at);

-- 12. Vehicle Asset Registers (แบบ 1 / แบบ 2 — ทะเบียนประวัติรถ)
CREATE TABLE IF NOT EXISTS vehicle_asset_registers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id UUID NOT NULL UNIQUE REFERENCES vehicles(id),
  acquisition_date DATE,
  acquisition_cost_baht NUMERIC(14, 2),
  budget_source VARCHAR(255) NOT NULL DEFAULT '',
  insurance_expiry DATE,
  act_expiry DATE,
  inspection_expiry DATE,
  annual_fuel_benchmark_km_per_liter NUMERIC(6, 2),
  transfer_disposal_notes TEXT,
  updated_by_id UUID REFERENCES users(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 13. Accident / Damage Reports (แบบ 5 — รายงานอุบัติเหตุ/ความเสียหาย)
CREATE TABLE IF NOT EXISTS accident_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_no VARCHAR(64) NOT NULL UNIQUE,
  vehicle_id UUID NOT NULL REFERENCES vehicles(id),
  request_id UUID REFERENCES vehicle_requests(id),
  incident_at TIMESTAMPTZ NOT NULL,
  location VARCHAR(500) NOT NULL,
  driver_name VARCHAR(255) NOT NULL,
  severity VARCHAR(32) NOT NULL DEFAULT 'MINOR',
  description TEXT NOT NULL,
  damage_summary TEXT NOT NULL,
  police_report_no VARCHAR(128),
  insurance_claim_no VARCHAR(128),
  photo_path TEXT,
  reported_by_id UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS accident_reports_vehicle_idx
  ON accident_reports (vehicle_id, incident_at);

-- 14. Maintenance Logbook (แบบ 6 — ประวัติการซ่อมบำรุง แยกจากค่าน้ำมัน/เบิกจ่าย)
CREATE TABLE IF NOT EXISTS maintenance_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id UUID NOT NULL REFERENCES vehicles(id),
  service_date DATE NOT NULL,
  odometer_km INTEGER NOT NULL CHECK (odometer_km >= 0),
  service_type VARCHAR(128) NOT NULL,
  parts_replaced TEXT NOT NULL,
  vendor_name VARCHAR(255) NOT NULL DEFAULT '',
  cost_baht NUMERIC(12, 2) NOT NULL CHECK (cost_baht >= 0),
  inspector_sign_off_name VARCHAR(255) NOT NULL,
  next_service_odometer_km INTEGER,
  receipt_photo_path TEXT,
  notes TEXT,
  recorded_by_id UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS maintenance_logs_vehicle_idx
  ON maintenance_logs (vehicle_id, service_date);

-- Enforce No Hard Deletes on Phase 2 operational tables as well
DROP TRIGGER IF EXISTS trg_accident_reports_no_delete ON accident_reports;
CREATE TRIGGER trg_accident_reports_no_delete
  BEFORE DELETE ON accident_reports
  FOR EACH ROW EXECUTE FUNCTION prevent_hard_delete();

DROP TRIGGER IF EXISTS trg_maintenance_logs_no_delete ON maintenance_logs;
CREATE TRIGGER trg_maintenance_logs_no_delete
  BEFORE DELETE ON maintenance_logs
  FOR EACH ROW EXECUTE FUNCTION prevent_hard_delete();

DROP TRIGGER IF EXISTS trg_delegations_no_delete ON delegations;
CREATE TRIGGER trg_delegations_no_delete
  BEFORE DELETE ON delegations
  FOR EACH ROW EXECUTE FUNCTION prevent_hard_delete();
