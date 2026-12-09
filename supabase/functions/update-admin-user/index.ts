import { cors, json, authenticatedActor, serviceClient, activeAdmin, validProfile } from "../_shared/cpqd.ts";

Deno.serve(async (request: Request) => {
  const headers = cors(request.headers.get("Origin"));
  if (request.method === "OPTIONS") return new Response("ok", { status: 204, headers });
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405, headers);
  if (!headers["Access-Control-Allow-Origin"]) return json({ error: "origin_not_allowed" }, 403, headers);

  try {
    const actor = await authenticatedActor(request);
    if (!actor) return json({ error: "unauthenticated" }, 401, headers);
    const admin = serviceClient();
    if (!await activeAdmin(admin, actor.user.id)) return json({ error: "permission_denied" }, 403, headers);

    const input = await request.json();
    const uid = typeof input?.uid === "string" ? input.uid : "";
    const fullName = typeof input?.nome === "string" ? input.nome.trim() : "";
    const role = input?.perfil;
    const scope = input?.escopo;
    const status = input?.status === "ativo" ? "active" : input?.status === "bloqueado" ? "blocked" : input?.status;
    if (!uid || uid === actor.user.id) return json({ error: "self_update_denied" }, 403, headers);
    if (!fullName || fullName.length > 120 || !validProfile(role, scope, status)) {
      return json({ error: "invalid_input" }, 400, headers);
    }

    const { data: currentProfile, error: currentProfileError } = await admin.from("profiles")
      .select("id,status").eq("id", uid).maybeSingle();
    if (currentProfileError) return json({ error: "profile_lookup_failed" }, 500, headers);
    if (!currentProfile) return json({ error: "not_found" }, 404, headers);

    const { data: authUser, error: authLookupError } = await admin.auth.admin.getUserById(uid);
    if (authLookupError || !authUser?.user) return json({ error: "auth_user_lookup_failed" }, 503, headers);

    let blockAppliedBeforeProfileUpdate = false;
    if (status === "blocked") {
      const { error: authBlockError } = await admin.auth.admin.updateUserById(uid, { ban_duration: "876000h" });
      if (authBlockError) {
        console.error("Auth block synchronization failed", { userId: uid });
        return json({ error: "auth_status_sync_failed" }, 503, headers);
      }
      blockAppliedBeforeProfileUpdate = true;
    }

    const { data, error } = await admin.rpc("admin_update_profile", {
      p_actor: actor.user.id,
      p_target: uid,
      p_full_name: fullName,
      p_role: role,
      p_scope_key: scope,
      p_status: status,
    });
    if (error) {
      if (blockAppliedBeforeProfileUpdate && currentProfile.status !== "blocked") {
        const { error: rollbackError } = await admin.auth.admin.updateUserById(uid, { ban_duration: "none" });
        if (rollbackError) console.error("Auth block rollback failed", { userId: uid });
      }
      const mapped = error.message.includes("last_active_admin") ? ["last_active_admin", 409] :
        error.message.includes("profile_not_found") ? ["not_found", 404] :
        error.code === "42501" ? ["permission_denied", 403] : ["update_failed", 500];
      return json({ error: mapped[0] }, mapped[1] as number, headers);
    }

    if (status === "active") {
      const { error: authUpdateError } = await admin.auth.admin.updateUserById(uid, { ban_duration: "none" });
      if (authUpdateError) {
        console.error("Auth status synchronization failed", { userId: uid, requestedStatus: status });
        return json({ error: "auth_status_sync_failed" }, 503, headers);
      }
    }
    return json({ uid, nome: data.full_name, perfil: data.role, escopo: data.scope_key,
      status: data.status === "active" ? "ativo" : "bloqueado", authStatusSynced: true }, 200, headers);
  } catch (error) {
    console.error("update-admin-user failed", error instanceof Error ? error.message : "unknown");
    return json({ error: "internal_error" }, 500, headers);
  }
});

