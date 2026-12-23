-- ============================================================================
-- MeetDoc — Migration 13: Custom ID Hardening, Backfill & Auto-Generation
-- Architecture: Safe, Additive, Idempotent PostgreSQL Migration
-- Purpose:
--   1. Add `custom_id` column + unique constraint to `public.audit_logs`.
--   2. Ensure sequences exist for all 9 user-facing entities and advance them
--      past existing numeric suffixes to prevent collisions.
--   3. Backfill any NULL/blank `custom_id` values across all 9 tables without
--      altering any existing non-null custom IDs or UUID primary/foreign keys.
--   4. Attach BEFORE INSERT triggers so direct inserts (disputes, patient
--      medical records, audit logs, etc.) and RPCs automatically receive
--      deterministic, sequence-backed custom IDs.
--   5. Attach BEFORE UPDATE triggers to keep assigned custom IDs immutable.
--   6. Enforce NOT NULL constraints on `custom_id` safely after backfill.
-- ============================================================================

-- 1. Add custom_id to public.audit_logs
ALTER TABLE public.audit_logs
  ADD COLUMN IF NOT EXISTS custom_id text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.audit_logs'::regclass
      AND contype = 'u'
      AND conname = 'audit_logs_custom_id_key'
  ) AND NOT EXISTS (
    SELECT 1
    FROM pg_indexes
    WHERE schemaname = 'public'
      AND tablename = 'audit_logs'
      AND indexdef ILIKE '%(custom_id)%'
      AND indexdef ILIKE '%UNIQUE%'
  ) THEN
    ALTER TABLE public.audit_logs
      ADD CONSTRAINT audit_logs_custom_id_key UNIQUE (custom_id);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_audit_logs_custom_id ON public.audit_logs(custom_id);

-- 2. Ensure sequences exist and advance past existing maxima
CREATE SEQUENCE IF NOT EXISTS public.seq_patient_custom_id START WITH 1001;
CREATE SEQUENCE IF NOT EXISTS public.seq_doctor_custom_id START WITH 101;
CREATE SEQUENCE IF NOT EXISTS public.seq_appointment_custom_id START WITH 8500;
CREATE SEQUENCE IF NOT EXISTS public.seq_txn_custom_id START WITH 1001;
CREATE SEQUENCE IF NOT EXISTS public.seq_audit_custom_id START WITH 601;
CREATE SEQUENCE IF NOT EXISTS public.seq_record_custom_id START WITH 101;
CREATE SEQUENCE IF NOT EXISTS public.seq_review_custom_id START WITH 101;
CREATE SEQUENCE IF NOT EXISTS public.seq_dispute_custom_id START WITH 201;
CREATE SEQUENCE IF NOT EXISTS public.seq_audit_log_custom_id START WITH 1001;

DO $$
DECLARE
  v_max_num bigint;
  v_seq_next bigint;
  v_table_configs constant text[][] := ARRAY[
    ARRAY['patients',             'seq_patient_custom_id',     '1001'],
    ARRAY['doctors',              'seq_doctor_custom_id',      '101'],
    ARRAY['appointments',         'seq_appointment_custom_id', '8500'],
    ARRAY['payments_and_refunds', 'seq_txn_custom_id',         '1001'],
    ARRAY['audit_sessions',       'seq_audit_custom_id',       '601'],
    ARRAY['medical_records',      'seq_record_custom_id',      '101'],
    ARRAY['reviews',              'seq_review_custom_id',      '101'],
    ARRAY['disputes',             'seq_dispute_custom_id',     '201'],
    ARRAY['audit_logs',           'seq_audit_log_custom_id',   '1001']
  ];
  v_i integer;
  v_tbl text;
  v_seq text;
  v_min_start bigint;
BEGIN
  FOR v_i IN 1..array_length(v_table_configs, 1) LOOP
    v_tbl := v_table_configs[v_i][1];
    v_seq := v_table_configs[v_i][2];
    v_min_start := v_table_configs[v_i][3]::bigint;

    EXECUTE format(
      'SELECT COALESCE(MAX(NULLIF(substring(custom_id from ''([0-9]+)$''), '''')::bigint), 0) FROM public.%I WHERE custom_id ~ ''[0-9]+$''',
      v_tbl
    ) INTO v_max_num;

    SELECT COALESCE(CASE WHEN last_value IS NULL THEN start_value ELSE last_value + 1 END, v_min_start)
    INTO v_seq_next
    FROM pg_sequences
    WHERE schemaname = 'public' AND sequencename = v_seq;

    PERFORM setval(
      format('public.%I', v_seq)::regclass,
      GREATEST(v_min_start, v_max_num + 1, v_seq_next),
      false
    );
  END LOOP;
END $$;

-- 3. Backfill any NULL or blank custom_id values safely
DO $$
DECLARE
  v_row record;
BEGIN
  FOR v_row IN
    SELECT id FROM public.patients
    WHERE custom_id IS NULL OR btrim(custom_id) = ''
    ORDER BY created_at, id
  LOOP
    UPDATE public.patients
    SET custom_id = 'pat-' || nextval('public.seq_patient_custom_id')::text
    WHERE id = v_row.id;
  END LOOP;

  FOR v_row IN
    SELECT id FROM public.doctors
    WHERE custom_id IS NULL OR btrim(custom_id) = ''
    ORDER BY created_at, id
  LOOP
    UPDATE public.doctors
    SET custom_id = 'doc-' || nextval('public.seq_doctor_custom_id')::text
    WHERE id = v_row.id;
  END LOOP;

  FOR v_row IN
    SELECT id FROM public.appointments
    WHERE custom_id IS NULL OR btrim(custom_id) = ''
    ORDER BY created_at, id
  LOOP
    UPDATE public.appointments
    SET custom_id = 'APT-' || nextval('public.seq_appointment_custom_id')::text
    WHERE id = v_row.id;
  END LOOP;

  FOR v_row IN
    SELECT id FROM public.payments_and_refunds
    WHERE custom_id IS NULL OR btrim(custom_id) = ''
    ORDER BY created_at, id
  LOOP
    UPDATE public.payments_and_refunds
    SET custom_id = 'TXN-' || nextval('public.seq_txn_custom_id')::text
    WHERE id = v_row.id;
  END LOOP;

  FOR v_row IN
    SELECT id FROM public.reviews
    WHERE custom_id IS NULL OR btrim(custom_id) = ''
    ORDER BY created_at, id
  LOOP
    UPDATE public.reviews
    SET custom_id = 'rev-' || nextval('public.seq_review_custom_id')::text
    WHERE id = v_row.id;
  END LOOP;

  FOR v_row IN
    SELECT id FROM public.disputes
    WHERE custom_id IS NULL OR btrim(custom_id) = ''
    ORDER BY created_at, id
  LOOP
    UPDATE public.disputes
    SET custom_id = 'DSP-' || nextval('public.seq_dispute_custom_id')::text
    WHERE id = v_row.id;
  END LOOP;

  FOR v_row IN
    SELECT id FROM public.medical_records
    WHERE custom_id IS NULL OR btrim(custom_id) = ''
    ORDER BY created_at, id
  LOOP
    UPDATE public.medical_records
    SET custom_id = 'REC-' || nextval('public.seq_record_custom_id')::text
    WHERE id = v_row.id;
  END LOOP;

  FOR v_row IN
    SELECT id FROM public.audit_sessions
    WHERE custom_id IS NULL OR btrim(custom_id) = ''
    ORDER BY created_at, id
  LOOP
    UPDATE public.audit_sessions
    SET custom_id = 'AUD-' || nextval('public.seq_audit_custom_id')::text
    WHERE id = v_row.id;
  END LOOP;

  FOR v_row IN
    SELECT id FROM public.audit_logs
    WHERE custom_id IS NULL OR btrim(custom_id) = ''
    ORDER BY created_at, id
  LOOP
    UPDATE public.audit_logs
    SET custom_id = 'LOG-' || nextval('public.seq_audit_log_custom_id')::text
    WHERE id = v_row.id;
  END LOOP;
END $$;

-- 4. Automatic sequence assignment & immutability triggers
CREATE OR REPLACE FUNCTION public.assign_custom_id_from_seq()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp AS $$
DECLARE
  v_prefix text := TG_ARGV[0];
  v_seq regclass := TG_ARGV[1]::regclass;
BEGIN
  IF NEW.custom_id IS NULL OR btrim(NEW.custom_id) = '' THEN
    NEW.custom_id := v_prefix || nextval(v_seq)::text;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.preserve_custom_id()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp AS $$
BEGIN
  IF OLD.custom_id IS NOT NULL AND btrim(OLD.custom_id) <> '' THEN
    NEW.custom_id := OLD.custom_id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_patients_assign_custom_id ON public.patients;
CREATE TRIGGER trg_patients_assign_custom_id
  BEFORE INSERT ON public.patients
  FOR EACH ROW EXECUTE FUNCTION public.assign_custom_id_from_seq('pat-', 'public.seq_patient_custom_id');

DROP TRIGGER IF EXISTS trg_patients_preserve_custom_id ON public.patients;
CREATE TRIGGER trg_patients_preserve_custom_id
  BEFORE UPDATE ON public.patients
  FOR EACH ROW EXECUTE FUNCTION public.preserve_custom_id();

DROP TRIGGER IF EXISTS trg_doctors_assign_custom_id ON public.doctors;
CREATE TRIGGER trg_doctors_assign_custom_id
  BEFORE INSERT ON public.doctors
  FOR EACH ROW EXECUTE FUNCTION public.assign_custom_id_from_seq('doc-', 'public.seq_doctor_custom_id');

DROP TRIGGER IF EXISTS trg_doctors_preserve_custom_id ON public.doctors;
CREATE TRIGGER trg_doctors_preserve_custom_id
  BEFORE UPDATE ON public.doctors
  FOR EACH ROW EXECUTE FUNCTION public.preserve_custom_id();

DROP TRIGGER IF EXISTS trg_appointments_assign_custom_id ON public.appointments;
CREATE TRIGGER trg_appointments_assign_custom_id
  BEFORE INSERT ON public.appointments
  FOR EACH ROW EXECUTE FUNCTION public.assign_custom_id_from_seq('APT-', 'public.seq_appointment_custom_id');

DROP TRIGGER IF EXISTS trg_appointments_preserve_custom_id ON public.appointments;
CREATE TRIGGER trg_appointments_preserve_custom_id
  BEFORE UPDATE ON public.appointments
  FOR EACH ROW EXECUTE FUNCTION public.preserve_custom_id();

DROP TRIGGER IF EXISTS trg_payments_assign_custom_id ON public.payments_and_refunds;
CREATE TRIGGER trg_payments_assign_custom_id
  BEFORE INSERT ON public.payments_and_refunds
  FOR EACH ROW EXECUTE FUNCTION public.assign_custom_id_from_seq('TXN-', 'public.seq_txn_custom_id');

DROP TRIGGER IF EXISTS trg_payments_preserve_custom_id ON public.payments_and_refunds;
CREATE TRIGGER trg_payments_preserve_custom_id
  BEFORE UPDATE ON public.payments_and_refunds
  FOR EACH ROW EXECUTE FUNCTION public.preserve_custom_id();

DROP TRIGGER IF EXISTS trg_reviews_assign_custom_id ON public.reviews;
CREATE TRIGGER trg_reviews_assign_custom_id
  BEFORE INSERT ON public.reviews
  FOR EACH ROW EXECUTE FUNCTION public.assign_custom_id_from_seq('rev-', 'public.seq_review_custom_id');

DROP TRIGGER IF EXISTS trg_reviews_preserve_custom_id ON public.reviews;
CREATE TRIGGER trg_reviews_preserve_custom_id
  BEFORE UPDATE ON public.reviews
  FOR EACH ROW EXECUTE FUNCTION public.preserve_custom_id();

DROP TRIGGER IF EXISTS trg_disputes_assign_custom_id ON public.disputes;
CREATE TRIGGER trg_disputes_assign_custom_id
  BEFORE INSERT ON public.disputes
  FOR EACH ROW EXECUTE FUNCTION public.assign_custom_id_from_seq('DSP-', 'public.seq_dispute_custom_id');

DROP TRIGGER IF EXISTS trg_disputes_preserve_custom_id ON public.disputes;
CREATE TRIGGER trg_disputes_preserve_custom_id
  BEFORE UPDATE ON public.disputes
  FOR EACH ROW EXECUTE FUNCTION public.preserve_custom_id();

DROP TRIGGER IF EXISTS trg_medical_records_assign_custom_id ON public.medical_records;
CREATE TRIGGER trg_medical_records_assign_custom_id
  BEFORE INSERT ON public.medical_records
  FOR EACH ROW EXECUTE FUNCTION public.assign_custom_id_from_seq('REC-', 'public.seq_record_custom_id');

DROP TRIGGER IF EXISTS trg_medical_records_preserve_custom_id ON public.medical_records;
CREATE TRIGGER trg_medical_records_preserve_custom_id
  BEFORE UPDATE ON public.medical_records
  FOR EACH ROW EXECUTE FUNCTION public.preserve_custom_id();

DROP TRIGGER IF EXISTS trg_audit_sessions_assign_custom_id ON public.audit_sessions;
CREATE TRIGGER trg_audit_sessions_assign_custom_id
  BEFORE INSERT ON public.audit_sessions
  FOR EACH ROW EXECUTE FUNCTION public.assign_custom_id_from_seq('AUD-', 'public.seq_audit_custom_id');

DROP TRIGGER IF EXISTS trg_audit_sessions_preserve_custom_id ON public.audit_sessions;
CREATE TRIGGER trg_audit_sessions_preserve_custom_id
  BEFORE UPDATE ON public.audit_sessions
  FOR EACH ROW EXECUTE FUNCTION public.preserve_custom_id();

DROP TRIGGER IF EXISTS trg_audit_logs_assign_custom_id ON public.audit_logs;
CREATE TRIGGER trg_audit_logs_assign_custom_id
  BEFORE INSERT ON public.audit_logs
  FOR EACH ROW EXECUTE FUNCTION public.assign_custom_id_from_seq('LOG-', 'public.seq_audit_log_custom_id');

DROP TRIGGER IF EXISTS trg_audit_logs_preserve_custom_id ON public.audit_logs;
CREATE TRIGGER trg_audit_logs_preserve_custom_id
  BEFORE UPDATE ON public.audit_logs
  FOR EACH ROW EXECUTE FUNCTION public.preserve_custom_id();

-- 5. Enforce NOT NULL safely after backfill + triggers
ALTER TABLE public.patients ALTER COLUMN custom_id SET NOT NULL;
ALTER TABLE public.doctors ALTER COLUMN custom_id SET NOT NULL;
ALTER TABLE public.appointments ALTER COLUMN custom_id SET NOT NULL;
ALTER TABLE public.payments_and_refunds ALTER COLUMN custom_id SET NOT NULL;
ALTER TABLE public.reviews ALTER COLUMN custom_id SET NOT NULL;
ALTER TABLE public.disputes ALTER COLUMN custom_id SET NOT NULL;
ALTER TABLE public.medical_records ALTER COLUMN custom_id SET NOT NULL;
ALTER TABLE public.audit_sessions ALTER COLUMN custom_id SET NOT NULL;
ALTER TABLE public.audit_logs ALTER COLUMN custom_id SET NOT NULL;
