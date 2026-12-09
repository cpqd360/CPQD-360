export function isEventManagerProfile(profile) {
  if (!profile || profile.status !== "ativo") return false;
  if (profile.perfil === "admin_geral") return profile.escopo === "global";
  return profile.perfil === "polis";
}
