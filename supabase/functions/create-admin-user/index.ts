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
    const fullName = typeof input?.nome === "string" ? input.nome.trim() : "";
    const email = typeof input?.email === "string" ? input.email.trim().toLowerCase() : "";
    const role = input?.perfil;
    const scope = input?.escopo;
    if (!fullName || fullName.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
        !validProfile(role, scope, "active")) {
      return json({ error: "invalid_input" }, 400, headers);
    }

    const { data: duplicate } = await admin.from("profiles").select("id").eq("email", email).maybeSingle();
    if (duplicate) return json({ error: "already_exists" }, 409, headers);

    const redirectTo = Deno.env.get("CPQD_AUTH_REDIRECT_URL") ?? "http://127.0.0.1:5500/set-password.html";
    const { data, error } = await admin.auth.admin.inviteUserByEmail(email, {
      redirectTo,
      data: { full_name: fullName },
    });
    if (error || !data.user) {
      return json({ error: error?.code === "email_exists" ? "already_exists" : "invite_failed" }, error?.code === "email_exists" ? 409 : 502, headers);
    }

    const { error: profileError } = await admin.rpc("admin_create_profile", {
      p_actor: actor.user.id, p_user_id: data.user.id, p_full_name: fullName,
      p_email: email, p_role: role, p_scope_key: scope,
    });
    if (profileError) {
      await admin.auth.admin.deleteUser(data.user.id);
      return json({ error: profileError.code === "23505" ? "already_exists" : "profile_create_failed" },
        profileError.code === "23505" ? 409 : 500, headers);
    }
    return json({ uid: data.user.id, email, invitationSent: true }, 201, headers);
  } catch (error) {
    console.error("create-admin-user failed", error instanceof Error ? error.message : "unknown");
    return json({ error: "internal_error" }, 500, headers);
  }
});

