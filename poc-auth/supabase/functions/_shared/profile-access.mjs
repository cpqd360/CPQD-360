const restaurantScopes = new Set(["leCafe", "thiane", "laranjaLima", "villani"]);

export function evaluateProfileAccess(profile) {
  const validScope = profile?.role === "admin_geral"
    ? profile.scope_key === "global"
    : profile?.role === "restaurante"
      ? restaurantScopes.has(profile.scope_key)
      : profile?.role === "telecamp"
        ? profile.scope_key === "telecamp"
        : profile?.role === "polis"
          ? profile.scope_key === "polis"
          : false;
  const active = profile?.status === "active";
  return {
    active,
    validScope,
    canManageUsers: active && validScope &&
      profile?.role === "admin_geral" && profile.scope_key === "global",
  };
}
