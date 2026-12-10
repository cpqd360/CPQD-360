import { cors, json, serviceClient, isScope } from "../_shared/cpqd.ts";

Deno.serve(async (request: Request) => {
  const headers = cors(request.headers.get("Origin"), "POST, OPTIONS");
  if (request.method === "OPTIONS") return new Response("ok", { status: 204, headers });
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405, headers);
  if (!headers["Access-Control-Allow-Origin"]) return json({ error: "origin_not_allowed" }, 403, headers);
  try {
    const input = await request.json();
    if (!isScope(input?.scope_key)) return json({ error: "not_found" }, 404, headers);
    const admin = serviceClient();
    const { data: menu } = await admin.from("cardapios").select("format,storage_path,file_name,published")
      .eq("scope_key", input.scope_key).eq("published", true).maybeSingle();
    if (!menu || menu.format !== "pdf" || !menu.storage_path) return json({ error: "not_found" }, 404, headers);
    const { data, error } = await admin.storage.from("cardapios").createSignedUrl(menu.storage_path, 300, { download: menu.file_name });
    if (error || !data?.signedUrl) return json({ error: "download_unavailable" }, 503, headers);
    return json({ url: data.signedUrl, fileName: menu.file_name, expiresIn: 300 }, 200, headers);
  } catch (error) {
    console.error("menu-download-url failed", error instanceof Error ? error.message : "unknown");
    return json({ error: "download_unavailable" }, 500, headers);
  }
});

