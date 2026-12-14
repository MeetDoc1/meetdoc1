import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    if (!supabaseUrl || !serviceKey) {
      return new Response(
        JSON.stringify({ deleted: 0, error: 'Missing Supabase server credentials.' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const authHeader = req.headers.get('Authorization') ?? ''
    const cronHeader = req.headers.get('x-cron-secret') ?? ''
    const configuredCronSecret = (Deno.env.get('CRON_SECRET') ?? '').trim()
    const token = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : ''

    const adminClient = createClient(supabaseUrl, serviceKey)

    const isCron =
      Boolean(configuredCronSecret) &&
      (cronHeader === configuredCronSecret || token === configuredCronSecret)

    if (!isCron) {
      if (!token) {
        return new Response(
          JSON.stringify({ deleted: 0, error: 'Authorization bearer token is required.' }),
          { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }
      const { data: userData, error: userErr } = await adminClient.auth.getUser(token)
      if (userErr || !userData?.user) {
        return new Response(
          JSON.stringify({ deleted: 0, error: 'Invalid or expired Supabase session token.' }),
          { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }
    }

    const { data: expiredRows, error: listErr } = await adminClient
      .from('call_screenshots')
      .select('id, storage_path')
      .lte('expires_at', new Date().toISOString())
      .limit(500)

    if (listErr) throw new Error(listErr.message)

    const rows = Array.isArray(expiredRows) ? expiredRows : []
    if (rows.length === 0) {
      return new Response(
        JSON.stringify({ deleted: 0 }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const paths = rows.map((r) => r.storage_path).filter(Boolean)
    if (paths.length > 0) {
      const { error: rmErr } = await adminClient.storage
        .from('call_screenshots')
        .remove(paths)
      if (rmErr) throw new Error(rmErr.message)
    }

    const ids = rows.map((r) => r.id)
    const { error: delErr } = await adminClient
      .from('call_screenshots')
      .delete()
      .in('id', ids)

    if (delErr) throw new Error(delErr.message)

    return new Response(
      JSON.stringify({ deleted: rows.length }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  } catch (err) {
    return new Response(
      JSON.stringify({
        deleted: 0,
        error: err instanceof Error ? err.message : String(err),
      }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
})
