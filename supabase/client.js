import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

function localModeEnabled() {
  try {
    return location.hostname === "localhost" || location.hostname === "127.0.0.1"
      ? localStorage.getItem("CPQD_SUPABASE_MODE") === "local"
      : false;
  } catch {
    return false;
  }
}

let config = globalThis.CPQD_SUPABASE_SHARED_CONFIG || {};
let configurationMessage = "A conexão compartilhada com o Supabase não está configurada.";

if (localModeEnabled()) {
  try {
    await import("../supabase-config.js");
    config = globalThis.CPQD_SUPABASE_CONFIG || {};
    configurationMessage = "O modo Supabase local está selecionado, mas a configuração local está ausente ou inválida.";
  } catch {
    config = {};
    configurationMessage = "O modo Supabase local está selecionado, mas a configuração local não pôde ser carregada.";
  }
}

const validUrl = typeof config.url === "string" && /^https?:\/\//.test(config.url);
const validKey = typeof config.anonKey === "string" && config.anonKey.length > 20 && !config.anonKey.startsWith("COLE_");
export const supabaseUrl = validUrl ? config.url : null;
export const supabaseReady = validUrl && validKey;
export const supabase = supabaseReady ? createClient(supabaseUrl, config.anonKey, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
}) : null;

if (!supabaseReady && typeof document !== "undefined") {
  const showConfigurationWarning = () => {
    if (document.getElementById("cpqd-supabase-config-warning")) return;
    const warning = document.createElement("div");
    warning.id = "cpqd-supabase-config-warning";
    warning.setAttribute("role", "alert");
    warning.textContent = configurationMessage;
    Object.assign(warning.style, {
      position: "relative", zIndex: "2000", padding: "10px 16px", background: "#fff4d6",
      color: "#694b00", borderBottom: "1px solid #ead18b", font: "14px/1.4 sans-serif", textAlign: "center",
    });
    document.body.prepend(warning);
  };
  if (document.body) showConfigurationWarning();
  else document.addEventListener("DOMContentLoaded", showConfigurationWarning, { once: true });
}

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
  if (!supabaseReady) throw new Error("Supabase public configuration is not available.");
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
