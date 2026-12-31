-- Add SYSTEM_ADMIN role to user_role enum for IT System Administration
ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'SYSTEM_ADMIN';
