-- ============================================================================
-- MeetDoc — Migration 34: Doctor Accepting Visits / On Break Toggle Column
-- Description: Adds additive boolean column `is_available` (default true) to
--              public.doctors so doctors can toggle Accepting Visits vs On Break
--              directly from /doctor/dashboard.
-- ============================================================================

ALTER TABLE public.doctors
  ADD COLUMN IF NOT EXISTS is_available boolean NOT NULL DEFAULT true;
