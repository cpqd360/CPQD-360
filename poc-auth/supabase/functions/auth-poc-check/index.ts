import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import { evaluateProfileAccess } from "../_shared/profile-access.mjs";

Deno.serve(async (request: Request) => {
  const origin = request.headers.get("Origin");
  const headers = corsHeaders(origin);

  if (request.method === "OPTIONS") {
    return new Response("ok", { status: 204, headers });
  }
  if (request.method !== "GET") {
    return Response.json({ error: "method_not_allowed" }, { status: 405, headers });
  }
  if (!origin || !headers["Access-Control-Allow-Origin"]) {
    return Response.json({ error: "origin_not_allowed" }, { status: 403, headers });
  }

  const authorization = request.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) {
    return Response.json({ error: "unauthenticated" }, { status: 401, headers });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const publishableKey = Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? Deno.env.get("SUPABASE_ANON_KEY");
  if (!supabaseUrl || !publishableKey) {
    return Response.json({ error: "poc_configuration_error" }, { status: 500, headers });
  }

  const supabase = createClient(supabaseUrl, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: authorization } },
  });
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) {
    return Response.json({ error: "unauthenticated" }, { status: 401, headers });
  }

  const { data: profile, error: profileError } = await supabase
    .from("poc_profiles")
    .select("role, scope_key, status")
    .eq("id", userData.user.id)
    .maybeSingle();

  if (profileError) {
    return Response.json({ error: "profile_lookup_failed" }, { status: 500, headers });
  }
  if (!profile) {
    return Response.json({ error: "profile_not_found" }, { status: 403, headers });
  }

  const access = evaluateProfileAccess(profile);

  if (!access.validScope) {
    return Response.json({ error: "profile_scope_invalid" }, { status: 403, headers });
  }
  if (!access.active) {
    return Response.json({ error: "profile_inactive" }, { status: 403, headers });
  }

  return Response.json({
    profile: {
      role: profile.role,
      scope: profile.scope_key,
      status: profile.status,
      ...access,
    },
  }, { status: 200, headers });
});
