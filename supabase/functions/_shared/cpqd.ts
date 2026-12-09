import { createClient, type SupabaseClient, type User } from "npm:@supabase/supabase-js@2";
import { validateTextMenu } from "./menu-validation.mjs";

export const scopes = ["leCafe", "thiane", "laranjaLima", "villani"] as const;
export type RestaurantScope = typeof scopes[number];
export type AppRole = "admin_geral" | "restaurante" | "telecamp" | "polis";
export type AppStatus = "active" | "blocked";

const allowedOrigins = new Set([
  "http://127.0.0.1:5500",
  "http://localhost:5500",
  "https://cpqd-360.web.app",
  "https://cpqd-360.firebaseapp.com",
]);

export function cors(origin: string | null, methods = "POST, OPTIONS") {
  const headers: Record<string, string> = {
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": methods,
    "Vary": "Origin",
  };
  if (origin && allowedOrigins.has(origin)) headers["Access-Control-Allow-Origin"] = origin;
  return headers;
}

export function json(body: unknown, status: number, headers: HeadersInit) {
  return Response.json(body, { status, headers });
}

export function serviceClient(): SupabaseClient {
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? Deno.env.get("SUPABASE_SECRET_KEY");
  if (!url || !key) throw new Error("Supabase server credentials are not configured.");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export async function authenticatedActor(request: Request): Promise<{ client: SupabaseClient; user: User } | null> {
  const authorization = request.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) return null;
  const token = authorization.slice("Bearer ".length);
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  if (!url || !key) throw new Error("Supabase public credentials are not configured.");
  const client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: authorization } },
  });
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user) return null;
  return { client, user: data.user };
}

export function validProfile(role: unknown, scope: unknown, status: unknown): boolean {
  const roles: Record<string, string[]> = {
    admin_geral: ["global"],
    restaurante: [...scopes],
    telecamp: ["telecamp"],
    polis: ["polis"],
  };
  return typeof role === "string" && typeof scope === "string" &&
    ["active", "blocked"].includes(String(status)) &&
    Boolean(roles[role]?.includes(scope));
}

export function normalizedTextMenu(input: unknown) {
  return validateTextMenu(input);
}

export async function activeProfile(client: SupabaseClient, userId: string) {
  const { data, error } = await client.from("profiles")
    .select("id,full_name,email,role,scope_key,status")
    .eq("id", userId).maybeSingle();
  if (error) throw new Error("profile_lookup_failed");
  if (!data || data.status !== "active" || !validProfile(data.role, data.scope_key, data.status)) return null;
  return data;
}

export async function activeAdmin(client: SupabaseClient, userId: string) {
  const profile = await activeProfile(client, userId);
  return profile?.role === "admin_geral" && profile.scope_key === "global" ? profile : null;
}

export async function activeEventManager(client: SupabaseClient): Promise<boolean> {
  const { data, error } = await client.rpc("is_active_event_manager");
  if (error) throw new Error("event_authorization_unavailable");
  return data === true;
}

export function isScope(value: unknown): value is RestaurantScope {
  return typeof value === "string" && (scopes as readonly string[]).includes(value);
}

