-- Add funding source separation (CENTRAL_BUDGET vs PROJECT_BUDGET) to fuel_expense_records

DO $$ BEGIN
  CREATE TYPE fuel_funding_source AS ENUM ('CENTRAL_BUDGET', 'PROJECT_BUDGET');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE fuel_expense_records
  ADD COLUMN IF NOT EXISTS funding_source fuel_funding_source NOT NULL DEFAULT 'CENTRAL_BUDGET',
  ADD COLUMN IF NOT EXISTS project_name VARCHAR(255);

ALTER TABLE fuel_expense_records
  ALTER COLUMN recorded_by_id DROP NOT NULL;
