import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const config = globalThis.CPQD_SUPABASE_CONFIG || {};
export const supabaseUrl = config.url || "http://127.0.0.1:54321";
export const supabaseReady = typeof config.anonKey === "string" && config.anonKey.length > 20;
export const supabase = createClient(supabaseUrl, supabaseReady ? config.anonKey : "local-public-key-not-configured", {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});

export function toAppProfile(profile) {
  return profile ? {
    uid: profile.id,
    nome: profile.full_name,
    email: profile.email,
    perfil: profile.role,
    escopo: profile.scope_key,
    status: profile.status === "active" ? "ativo" : "bloqueado",
  } : null;
}

export function appErrorCode(error) {
  const message = `${error?.message || ""} ${error?.code || ""}`.toLowerCase();
  if (message.includes("already") || message.includes("exists")) return "already-exists";
  if (message.includes("permission") || message.includes("admin_required")) return "permission-denied";
  if (message.includes("not_found") || message.includes("not found")) return "not-found";
  if (message.includes("last_active_admin")) return "failed-precondition";
  if (message.includes("invalid") || message.includes("weak_password")) return "invalid-argument";
  if (error?.status === 401) return "unauthenticated";
  if (error?.status === 409) return "already-exists";
  if (message.includes("auth_status_sync_failed") || error?.status === 503) return "auth-status-sync-failed";
  return "internal";
}

export async function invokeAdminFunction(name, body) {
  if (!supabaseReady) throw new Error("Supabase local public key is not configured.");
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (error) {
    let serverError = error;
    try {
      const payload = await error.context.clone().json();
      if (payload?.error) serverError = { ...error, message: payload.error, status: error.context.status };
    } catch { /* use generic transport error without exposing response internals */ }
    throw Object.assign(new Error(serverError.message || "request_failed"), {
      code: appErrorCode(serverError), status: serverError.status,
    });
  }
  if (data?.error) throw Object.assign(new Error(data.error), { code: appErrorCode({ message: data.error }) });
  return data;
}
