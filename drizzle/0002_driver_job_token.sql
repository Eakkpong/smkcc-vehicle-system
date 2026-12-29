-- Add job-scoped driver access token & LINE identity fields to trip_logs
-- Allows drivers to acknowledge jobs & submit odometers directly from Fleet LINE Group without web login.

ALTER TABLE trip_logs
  ADD COLUMN IF NOT EXISTS driver_access_token VARCHAR(64),
  ADD COLUMN IF NOT EXISTS driver_line_user_id VARCHAR(128),
  ADD COLUMN IF NOT EXISTS driver_display_name VARCHAR(255);

CREATE UNIQUE INDEX IF NOT EXISTS trip_logs_driver_token_unique
  ON trip_logs (driver_access_token)
  WHERE driver_access_token IS NOT NULL;
