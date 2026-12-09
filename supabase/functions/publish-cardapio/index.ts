import { cors, json, authenticatedActor, serviceClient, activeProfile, isScope, normalizedTextMenu } from "../_shared/cpqd.ts";
import { PDFDocument } from "npm:pdf-lib@1.17.1";

const MAX_BYTES = 20 * 1024 * 1024;

Deno.serve(async (request: Request) => {
  const headers = cors(request.headers.get("Origin"));
  if (request.method === "OPTIONS") return new Response("ok", { status: 204, headers });
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405, headers);
  if (!headers["Access-Control-Allow-Origin"]) return json({ error: "origin_not_allowed" }, 403, headers);

  let stagedPath: string | null = null;
  let finalPath: string | null = null;
  let committed = false;
  try {
    const actor = await authenticatedActor(request);
    if (!actor) return json({ error: "unauthenticated" }, 401, headers);
    const admin = serviceClient();
    const profile = await activeProfile(admin, actor.user.id);
    if (!profile || !((profile.role === "restaurante" && isScope(profile.scope_key)) ||
        (profile.role === "admin_geral" && profile.scope_key === "global"))) {
      return json({ error: "permission_denied" }, 403, headers);
    }

    const input = await request.json();
    const isGlobalAdmin = profile.role === "admin_geral";
    const targetScope = isGlobalAdmin ? input?.scope_key : profile.scope_key;
    if (!isScope(targetScope) || (!isGlobalAdmin && Object.hasOwn(input ?? {}, "scope_key"))) {
      return json({ error: "invalid_scope" }, 400, headers);
    }
    if (input?.action === "unpublish") {
      if (Object.keys(input).length !== (isGlobalAdmin ? 2 : 1)) return json({ error: "invalid_input" }, 400, headers);
      const { data: prior, error } = await admin.rpc("unpublish_cardapio", {
        p_actor: actor.user.id, p_scope_key: targetScope,
      });
      if (error) return json({ error: "unpublish_failed" }, 500, headers);
      if (prior) await admin.storage.from("cardapios").remove([prior]);
      return json({ published: false }, 200, headers);
    }

    if (input?.format === "text") {
      if (Object.keys(input).length !== (isGlobalAdmin ? 3 : 2) || !Object.hasOwn(input, "content")) return json({ error: "invalid_input" }, 400, headers);
      const content = normalizedTextMenu(input.content);
      const { data: prior, error } = await admin.rpc("publish_cardapio", {
        p_actor: actor.user.id, p_scope_key: targetScope, p_format: "text",
        p_content: content, p_storage_path: null, p_file_name: null,
      });
      if (error) return json({ error: "publish_failed" }, 500, headers);
      committed = true;
      if (prior) await admin.storage.from("cardapios").remove([prior]);
      return json({ published: true, format: "text" }, 200, headers);
    }

    if (!input || Object.keys(input).length !== (isGlobalAdmin ? 4 : 3) || input.format !== "pdf" || typeof input.storagePath !== "string" ||
        typeof input.fileName !== "string" || input.fileName.length > 180 ||
        /[/\\\r\n]/.test(input.fileName) || !/\.pdf$/i.test(input.fileName) ||
        !new RegExp("^staging/" + actor.user.id + "/[0-9a-f-]{36}\\.pdf$").test(input.storagePath)) {
      return json({ error: "invalid_input" }, 400, headers);
    }
    stagedPath = input.storagePath;
    const { data: file, error: downloadError } = await admin.storage.from("cardapios").download(stagedPath);
    if (downloadError || !file) return json({ error: "staged_file_not_found" }, 400, headers);
    if (file.size > MAX_BYTES || file.type !== "application/pdf") return json({ error: "invalid_pdf_or_too_large" }, 400, headers);
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (bytes.byteLength > MAX_BYTES) return json({ error: "file_too_large" }, 400, headers);
    try {
      const pdf = await PDFDocument.load(bytes, { ignoreEncryption: false, updateMetadata: false });
      if (pdf.getPageCount() < 1) return json({ error: "invalid_pdf" }, 400, headers);
    } catch {
      return json({ error: "invalid_pdf" }, 400, headers);
    }

    const name = "published/" + targetScope + "/" + crypto.randomUUID() + ".pdf";
    finalPath = name;
    const { error: uploadError } = await admin.storage.from("cardapios").upload(name, bytes, {
      contentType: "application/pdf", upsert: false, cacheControl: "300",
    });
    if (uploadError) throw new Error("publish_upload_failed");

    const { data: previousPath, error: dbError } = await admin.rpc("publish_cardapio", {
      p_actor: actor.user.id, p_scope_key: targetScope, p_format: "pdf",
      p_content: null, p_storage_path: name, p_file_name: input.fileName,
    });
    if (dbError) throw new Error("publish_record_failed");
    committed = true;
    if (previousPath && previousPath !== name) await admin.storage.from("cardapios").remove([previousPath]);
    await admin.storage.from("cardapios").remove([stagedPath]);
    return json({ published: true, format: "pdf", fileName: input.fileName }, 200, headers);
  } catch (error) {
    if (finalPath && !committed) {
      try {
        const admin = serviceClient();
        await admin.storage.from("cardapios").remove([finalPath]);
      } catch { /* best-effort cleanup after failed publication */ }
    }
    console.error("publish-cardapio failed", error instanceof Error ? error.message : "unknown");
    const invalid = error instanceof Error && (error.message.startsWith("invalid") || error.message.startsWith("unsafe") || error.message.startsWith("menu_"));
    return json({ error: invalid ? "invalid_menu" : "publish_failed" }, invalid ? 400 : 500, headers);
  } finally {
    if (stagedPath) {
      try { await serviceClient().storage.from("cardapios").remove([stagedPath]); } catch { /* best-effort staging cleanup */ }
    }
  }
});

