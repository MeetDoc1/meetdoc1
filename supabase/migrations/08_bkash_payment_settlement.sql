-- ============================================================================
-- MeetDoc — Migration 08: Verified bKash Payment Settlement RPC
-- Architecture: Safe, Idempotent, Service-Role Only Settlement
-- Purpose:
--   Allows the server-side bKash payment service (/api/bkash/execute &
--   /api/bkash/callback) using SUPABASE_SECRET_KEY to atomically mark a
--   reserved appointment + ledger transaction as PAID once bKash confirms
--   transactionStatus = 'Completed' and issues a verified trxID.
-- ============================================================================

DROP FUNCTION IF EXISTS public.confirm_appointment_payment(uuid, text, text);

CREATE OR REPLACE FUNCTION public.confirm_appointment_payment(
  p_appointment_id uuid,
  p_payment_reference text,
  p_payment_method text DEFAULT 'bKash'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_apt record;
  v_patient_user_id uuid;
  v_updated_txn_count integer := 0;
  v_settled_resched_total integer := 0;
  v_settled_resched_count integer := 0;
  v_total_settled integer := 0;
  v_custom_txn_id text;
  v_clean_ref text := NULLIF(trim(COALESCE(p_payment_reference, '')), '');
  v_method text := CASE
    WHEN p_payment_method IN ('bKash', 'Nagad', 'Visa/Mastercard', 'Bank Transfer', 'Demo Credit', 'Escrow Refund')
      THEN p_payment_method
    ELSE 'bKash'
  END;
BEGIN
  IF p_appointment_id IS NULL THEN
    RAISE EXCEPTION 'Appointment ID is required.';
  END IF;

  IF v_clean_ref IS NULL THEN
    RAISE EXCEPTION 'A verified payment transaction reference (trxID) is required.';
  END IF;

  SELECT a.*, p.user_id AS patient_user_id
  INTO v_apt
  FROM public.appointments a
  JOIN public.patients p ON p.id = a.patient_id
  WHERE a.id = p_appointment_id
  FOR UPDATE;

  IF v_apt.id IS NULL THEN
    RAISE EXCEPTION 'Appointment not found.';
  END IF;

  -- Check if any pending RESCHEDULING_FEE rows exist for this appointment
  SELECT COALESCE(SUM(amount), 0), COUNT(*)
  INTO v_settled_resched_total, v_settled_resched_count
  FROM public.payments_and_refunds
  WHERE appointment_id = p_appointment_id
    AND event_type = 'RESCHEDULING_FEE'
    AND status = 'PENDING';

  IF v_apt.payment_status = 'PAID' AND v_settled_resched_count = 0 THEN
    RETURN jsonb_build_object(
      'success', true,
      'already_paid', true,
      'appointment_id', v_apt.id,
      'custom_id', v_apt.custom_id,
      'payment_status', 'PAID',
      'transaction_reference', v_clean_ref
    );
  END IF;

  -- Settle any pending RESCHEDULING_FEE rows (applies whether initial consultation was already PAID or PENDING)
  IF v_settled_resched_count > 0 THEN
    UPDATE public.payments_and_refunds
    SET status = 'PAID',
        payment_method = v_method,
        transaction_reference = v_clean_ref
    WHERE appointment_id = p_appointment_id
      AND event_type = 'RESCHEDULING_FEE'
      AND status = 'PENDING';
  END IF;

  IF v_apt.payment_status <> 'PAID' THEN
    UPDATE public.appointments
    SET payment_status = 'PAID',
        updated_at = now()
    WHERE id = p_appointment_id;

    UPDATE public.payments_and_refunds
    SET status = 'PAID',
        payment_method = v_method,
        transaction_reference = v_clean_ref
    WHERE appointment_id = p_appointment_id
      AND event_type = 'INITIAL_BOOKING';

    GET DIAGNOSTICS v_updated_txn_count = ROW_COUNT;

    IF v_updated_txn_count = 0 THEN
      CREATE SEQUENCE IF NOT EXISTS public.seq_txn_custom_id START WITH 1001;
      v_custom_txn_id := 'TXN-' || nextval('public.seq_txn_custom_id')::text;

      INSERT INTO public.payments_and_refunds (
        custom_id,
        appointment_id,
        patient_id,
        doctor_id,
        event_type,
        amount,
        doctor_share,
        platform_fee,
        payment_method,
        transaction_reference,
        status
      ) VALUES (
        v_custom_txn_id,
        v_apt.id,
        v_apt.patient_id,
        v_apt.doctor_id,
        'INITIAL_BOOKING',
        v_apt.consultation_fee,
        v_apt.doctor_share,
        v_apt.platform_fee,
        v_method,
        v_clean_ref,
        'PAID'
      );
    END IF;

    v_total_settled := v_apt.consultation_fee + v_settled_resched_total;
  ELSE
    v_total_settled := v_settled_resched_total;
  END IF;

  v_patient_user_id := v_apt.patient_user_id;

  IF v_patient_user_id IS NOT NULL THEN
    INSERT INTO public.notifications (
      recipient_role,
      recipient_id,
      title,
      title_bn,
      message,
      message_bn,
      category,
      link
    ) VALUES (
      'patient',
      v_patient_user_id,
      'Payment Confirmed via ' || v_method,
      v_method || ' পেমেন্ট সফল হয়েছে',
      'Your payment of ৳' || v_total_settled || ' for ' || v_apt.custom_id || ' was verified (TrxID: ' || v_clean_ref || ').',
      v_apt.custom_id || '-এর জন্য ৳' || v_total_settled || ' পেমেন্ট যাচাই হয়েছে (TrxID: ' || v_clean_ref || ')।',
      'appointment',
      '/patient/appointments'
    );
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'already_paid', false,
    'appointment_id', v_apt.id,
    'custom_id', v_apt.custom_id,
    'payment_status', 'PAID',
    'total_settled', v_total_settled,
    'rescheduling_fee_settled', v_settled_resched_total,
    'transaction_reference', v_clean_ref
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.confirm_appointment_payment(uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_appointment_payment(uuid, text, text) TO service_role;
