-- Add passenger_names JSONB array to vehicle_requests for easy passenger tracking
ALTER TABLE vehicle_requests
  ADD COLUMN IF NOT EXISTS passenger_names jsonb NOT NULL DEFAULT '[]'::jsonb;
