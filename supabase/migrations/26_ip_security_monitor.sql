-- ============================================================================
-- MeetDoc — Migration 26: Admin Live IP & Threat Monitor + Blocked IPs Table
-- Idempotent & RLS-protected (Admin-only access, 7-day telemetry retention)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.blocked_ips (
  ip TEXT PRIMARY KEY,
  reason TEXT NOT NULL DEFAULT 'Suspicious activity blocked by Admin',
  blocked_by TEXT NOT NULL DEFAULT 'Admin',
  blocked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ,
  blocked_hits INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.ip_security_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ip TEXT NOT NULL,
  platform TEXT NOT NULL DEFAULT 'web' CHECK (platform IN ('web', 'mobile', 'api')),
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  user_label TEXT DEFAULT 'Anonymous',
  user_role TEXT DEFAULT 'public',
  method TEXT NOT NULL,
  path TEXT NOT NULL,
  status_code INTEGER NOT NULL DEFAULT 200,
  risk_score INTEGER NOT NULL DEFAULT 0,
  blocked BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ip_security_events_ip_created
  ON public.ip_security_events (ip, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ip_security_events_created_at
  ON public.ip_security_events (created_at DESC);

ALTER TABLE public.blocked_ips ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ip_security_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "blocked_ips_admin_all" ON public.blocked_ips;
CREATE POLICY "blocked_ips_admin_all" ON public.blocked_ips
  FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "ip_security_events_admin_select" ON public.ip_security_events;
CREATE POLICY "ip_security_events_admin_select" ON public.ip_security_events
  FOR SELECT
  USING (public.is_admin());

-- Helper to purge raw IP telemetry older than 7 days (aligned with MeetDoc 7-Day Audit Retention Policy)
CREATE OR REPLACE FUNCTION public.purge_expired_ip_security_events()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  deleted_count INTEGER;
BEGIN
  DELETE FROM public.ip_security_events
  WHERE created_at < NOW() - INTERVAL '7 days';
  GET DIAGNOSTICS deleted_count = ROW_COUNT;

  DELETE FROM public.blocked_ips
  WHERE expires_at IS NOT NULL AND expires_at <= NOW();

  RETURN deleted_count;
END;
$$;
