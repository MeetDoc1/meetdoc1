-- ============================================================================
-- MeetDoc — Migration 31: Readable Appointment Meeting Room IDs
-- Restores the human-readable room naming convention:
--   APT-9252 -> meetdoc-apt-9252  (instead of random hex UUID strings)
-- Runs after `trg_appointments_assign_custom_id` (alphabetical trigger order).
-- ============================================================================

CREATE OR REPLACE FUNCTION public.assign_appointment_meeting_room_id()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
BEGIN
  IF NEW.meeting_room_id IS NULL OR btrim(NEW.meeting_room_id) = '' THEN
    IF NEW.custom_id IS NOT NULL AND btrim(NEW.custom_id) <> '' THEN
      NEW.meeting_room_id := 'meetdoc-' || lower(regexp_replace(btrim(NEW.custom_id), '[^a-zA-Z0-9_-]', '', 'g'));
    ELSE
      NEW.meeting_room_id := public.generate_meeting_room_id();
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

-- Backfill the 4 recently created UUID-style rooms back to readable meetdoc-apt-XXXX format
UPDATE public.appointments
SET meeting_room_id = 'meetdoc-' || lower(custom_id)
WHERE custom_id IN ('APT-9252', 'APT-9253', 'APT-9254', 'APT-9255')
  AND meeting_room_id <> 'meetdoc-' || lower(custom_id);

UPDATE public.call_screenshots cs
SET meeting_room_id = a.meeting_room_id
FROM public.appointments a
WHERE cs.appointment_id = a.id
  AND a.custom_id IN ('APT-9252', 'APT-9253', 'APT-9254', 'APT-9255')
  AND cs.meeting_room_id <> a.meeting_room_id;
