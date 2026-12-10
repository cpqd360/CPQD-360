import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const baseUrl = process.env.SUPABASE_URL || "http://127.0.0.1:54321";
const anonKey = process.env.SUPABASE_ANON_KEY || "";
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";

function localUrl() {
  const hostname = new URL(baseUrl).hostname;
  if (!["127.0.0.1", "localhost", "::1"].includes(hostname)) {
    throw new Error("This smoke test only permits loopback Supabase URLs.");
  }
  if (!anonKey || !serviceKey) throw new Error("Set the local anon and service-role keys in the process environment.");
}

async function request(path, options = {}) {
  const method = options.method || "GET";
  const key = options.key || anonKey;
  const token = options.token || key;
  const body = options.body;
  const headers = options.headers || {};
  const requestHeaders = {
    apikey: key,
    Authorization: "Bearer " + token,
    Origin: "http://127.0.0.1:5500",
    ...(body instanceof Uint8Array ? {} : body === undefined ? {} : { "Content-Type": "application/json" }),
    ...headers,
  };
  const response = await fetch(new URL(path, baseUrl), {
    method,
    headers: requestHeaders,
    body: body === undefined ? undefined : body instanceof Uint8Array ? body : JSON.stringify(body),
  });
  const raw = await response.text();
  let data;
  try { data = JSON.parse(raw); } catch { data = raw; }
  return { response, data };
}

function minimalPdf() {
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 100] /Contents 4 0 R /Resources << >> >>",
    "<< /Length 0 >>\nstream\n\nendstream",
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (let i = 0; i < objects.length; i++) {
    offsets.push(new TextEncoder().encode(pdf).length);
    pdf += (i + 1) + " 0 obj\n" + objects[i] + "\nendobj\n";
  }
  const xref = new TextEncoder().encode(pdf).length;
  pdf += "xref\n0 " + (objects.length + 1) + "\n0000000000 65535 f \n";
  for (const offset of offsets.slice(1)) pdf += String(offset).padStart(10, "0") + " 00000 n \n";
  pdf += "trailer\n<< /Size " + (objects.length + 1) + " /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF";
  return new TextEncoder().encode(pdf);
}

test("Supabase local Edge Function smoke (synthetic identities only)", async t => {
  localUrl();
  const preexisting = await request("/rest/v1/cardapios?select=scope_key&scope_key=in.(leCafe,thiane)", {
    key: serviceKey, token: serviceKey,
  });
  assert.equal(preexisting.response.ok, true, "local schema must be migrated first");
  assert.equal(preexisting.data.length, 0, "run this smoke test only against a clean local database with no leCafe/thiane menus");
  const tag = randomUUID();
  const password = "Test-" + randomUUID() + "-Aa9!";
  const users = [];
  async function createUser(label, role, scope) {
    const email = label + "-" + tag + "@example.invalid";
    const created = await request("/auth/v1/admin/users", {
      method: "POST", key: serviceKey, token: serviceKey,
      body: { email, password, email_confirm: true },
    });
    assert.equal(created.response.ok, true, "local test identity creation failed (" + created.response.status + ")");
    const id = created.data.id;
    users.push(id);
    const profile = await request("/rest/v1/profiles", {
      method: "POST", key: serviceKey, token: serviceKey,
      body: { id, full_name: "Synthetic " + label, email, role, scope_key: scope, status: "active" },
      headers: { Prefer: "return=minimal" },
    });
    assert.equal(profile.response.ok, true, "synthetic profile provisioning failed (" + profile.response.status + ")");
    const session = await request("/auth/v1/token?grant_type=password", {
      method: "POST", body: { email, password },
    });
    assert.equal(session.response.ok, true, "synthetic login failed (" + session.response.status + "): " + JSON.stringify(session.data));
    return { id, email, token: session.data.access_token };
  }

  try {
    await t.test("public Auth signup API cannot create an account", async () => {
      const signup = await request("/auth/v1/signup", {
        method: "POST",
        body: { email: "public-signup-" + tag + "@example.invalid", password },
      });
      if (signup.data?.id) users.push(signup.data.id);
      assert.equal(signup.response.ok, false, "public signup must be disabled by local Auth configuration");
    });

    const admin = await createUser("admin", "admin_geral", "global");
    const cafe = await createUser("cafe", "restaurante", "leCafe");
    const other = await createUser("other", "restaurante", "thiane");
    const blocked = await createUser("blocked", "restaurante", "leCafe");

    await t.test("Admin Geral publishes, edits and unpublishes menus across restaurant scopes", async () => {
      for (const [scope, text] of [["leCafe", "Admin Cafe"], ["thiane", "Admin Thiane"]]) {
        const result = await request("/functions/v1/publish-cardapio", {
          method: "POST", token: admin.token,
          body: { format: "text", scope_key: scope, content: { blocks: [{ type: "paragraph", runs: [{ type: "text", text }] }] } },
        });
        assert.equal(result.response.status, 200);
      }
      const edit = await request("/functions/v1/publish-cardapio", {
        method: "POST", token: admin.token,
        body: { format: "text", scope_key: "leCafe", content: { blocks: [{ type: "paragraph", runs: [{ type: "text", text: "Admin edited Cafe" }] }] } },
      });
      assert.equal(edit.response.status, 200);
      const rows = await request("/rest/v1/cardapios?select=scope_key,content&scope_key=in.(leCafe,thiane)");
      assert.equal(rows.response.ok, true);
      assert.deepEqual(new Set(rows.data.map(row => row.scope_key)), new Set(["leCafe", "thiane"]));
      assert.equal(rows.data.find(row => row.scope_key === "leCafe").content.blocks[0].runs[0].text, "Admin edited Cafe");
      const unpublish = await request("/functions/v1/publish-cardapio", {
        method: "POST", token: admin.token, body: { action: "unpublish", scope_key: "thiane" },
      });
      assert.equal(unpublish.response.status, 200);
      const absent = await request("/rest/v1/cardapios?select=scope_key&scope_key=eq.thiane");
      assert.equal(absent.data.length, 0);
    });

    await t.test("Admin Geral provisions a synthetic restaurant through the Edge Function", async () => {
      const email = "invited-" + tag + "@example.invalid";
      const result = await request("/functions/v1/create-admin-user", {
        method: "POST", token: admin.token,
        body: { nome: "Synthetic invited", email, perfil: "restaurante", escopo: "villani" },
      });
      assert.equal(result.response.status, 201);
      assert.equal(result.data.invitationSent, true);
      users.push(result.data.uid);
    });

    await t.test("restaurant cannot administer users", async () => {
      const created = await request("/functions/v1/create-admin-user", {
        method: "POST", token: cafe.token,
        body: { nome: "Denied", email: "denied-" + tag + "@example.invalid", perfil: "restaurante", escopo: "thiane" },
      });
      assert.equal(created.response.status, 403);
      const updated = await request("/functions/v1/update-admin-user", {
        method: "POST", token: cafe.token,
        body: { uid: other.id, nome: "Other", perfil: "restaurante", escopo: "thiane", status: "bloqueado" },
      });
      assert.equal(updated.response.status, 403);
    });

    await t.test("restaurant publishes text only into its authenticated scope", async () => {
      const result = await request("/functions/v1/publish-cardapio", {
        method: "POST", token: cafe.token,
        body: { format: "text", content: { blocks: [{ type: "paragraph", runs: [{ type: "bold", text: "Menu sintético 🍊" }] }] } },
      });
      assert.equal(result.response.status, 200);
      const rows = await request("/rest/v1/cardapios?select=scope_key,format&scope_key=eq.leCafe");
      assert.equal(rows.response.ok, true);
      assert.equal(rows.data[0]?.scope_key, "leCafe");
      const crossScope = await request("/functions/v1/publish-cardapio", {
        method: "POST", token: cafe.token,
        body: { format: "text", scope_key: "thiane", content: { blocks: [{ type: "paragraph", runs: [{ type: "text", text: "cross" }] }] } },
      });
      assert.equal(crossScope.response.status, 400);
      const crossEdit = await request("/functions/v1/publish-cardapio", {
        method: "POST", token: cafe.token,
        body: { format: "text", scope_key: "thiane", content: { blocks: [{ type: "paragraph", runs: [{ type: "text", text: "cross edit" }] }] } },
      });
      assert.equal(crossEdit.response.status, 400);
      const crossUnpublish = await request("/functions/v1/publish-cardapio", {
        method: "POST", token: cafe.token, body: { action: "unpublish", scope_key: "thiane" },
      });
      assert.equal(crossUnpublish.response.status, 400);
    });

    await t.test("restaurant upload to another scope is rejected by Storage policy", async () => {
      const path = "published/thiane/" + randomUUID() + ".pdf";
      const upload = await request("/storage/v1/object/cardapios/" + path, {
        method: "POST", token: cafe.token, body: minimalPdf(),
        headers: { "Content-Type": "application/pdf", "x-upsert": "false" },
      });
      assert.ok([400, 401, 403].includes(upload.response.status));
      const foreignUidPath = "staging/" + other.id + "/" + randomUUID() + ".pdf";
      const foreignUidUpload = await request("/storage/v1/object/cardapios/" + foreignUidPath, {
        method: "POST", token: cafe.token, body: minimalPdf(),
        headers: { "Content-Type": "application/pdf", "x-upsert": "false" },
      });
      assert.ok([400, 401, 403].includes(foreignUidUpload.response.status));
    });

    await t.test("Admin Geral stages and publishes a private PDF to any restaurant", async () => {
      const path = "staging/" + admin.id + "/" + randomUUID() + ".pdf";
      const staged = await request("/storage/v1/object/cardapios/" + path, {
        method: "POST", token: admin.token, body: minimalPdf(),
        headers: { "Content-Type": "application/pdf", "x-upsert": "false" },
      });
      assert.equal(staged.response.ok, true);
      const publish = await request("/functions/v1/publish-cardapio", {
        method: "POST", token: admin.token,
        body: { format: "pdf", storagePath: path, fileName: "admin-thiane.pdf", scope_key: "thiane" },
      });
      assert.equal(publish.response.status, 200);
      const signed = await request("/functions/v1/menu-download-url", { method: "POST", body: { scope_key: "thiane" } });
      assert.equal(signed.response.status, 200);
      assert.ok(typeof signed.data.url === "string");
      const published = await request("/rest/v1/cardapios?select=storage_path&scope_key=eq.thiane", {
        key: serviceKey, token: serviceKey,
      });
      assert.equal(published.response.ok, true);
      const direct = await request("/storage/v1/object/cardapios/" + published.data[0].storage_path, { method: "GET" });
      assert.ok([400, 401, 403].includes(direct.response.status), "published PDF must stay private without a signed URL");
      const unpublish = await request("/functions/v1/publish-cardapio", {
        method: "POST", token: admin.token, body: { action: "unpublish", scope_key: "thiane" },
      });
      assert.equal(unpublish.response.status, 200);
    });

    await t.test("Storage enforces the 20 MiB bucket limit", async () => {
      const tooLargePath = "staging/" + cafe.id + "/" + randomUUID() + ".pdf";
      const upload = await request("/storage/v1/object/cardapios/" + tooLargePath, {
        method: "POST", token: cafe.token, body: new Uint8Array(20 * 1024 * 1024 + 1),
        headers: { "Content-Type": "application/pdf", "x-upsert": "false" },
      });
      assert.equal(upload.response.ok, false);
    });

    await t.test("invalid PDF is refused and valid PDF receives a short-lived download URL", async () => {
      const badPath = "staging/" + cafe.id + "/" + randomUUID() + ".pdf";
      const badUpload = await request("/storage/v1/object/cardapios/" + badPath, {
        method: "POST", token: cafe.token, body: new TextEncoder().encode("%PDF- invalid"),
        headers: { "Content-Type": "application/pdf", "x-upsert": "false" },
      });
      assert.equal(badUpload.response.ok, true);
      const badPublish = await request("/functions/v1/publish-cardapio", {
        method: "POST", token: cafe.token, body: { format: "pdf", storagePath: badPath, fileName: "fake.pdf" },
      });
      assert.ok(badPublish.response.status >= 400);

      const goodPath = "staging/" + cafe.id + "/" + randomUUID() + ".pdf";
      const upload = await request("/storage/v1/object/cardapios/" + goodPath, {
        method: "POST", token: cafe.token, body: minimalPdf(),
        headers: { "Content-Type": "application/pdf", "x-upsert": "false" },
      });
      assert.equal(upload.response.ok, true);
      const publish = await request("/functions/v1/publish-cardapio", {
        method: "POST", token: cafe.token, body: { format: "pdf", storagePath: goodPath, fileName: "synthetic.pdf" },
      });
      assert.equal(publish.response.status, 200);
      const signed = await request("/functions/v1/menu-download-url", { method: "POST", body: { scope_key: "leCafe" } });
      assert.equal(signed.response.status, 200);
      assert.ok(typeof signed.data.url === "string");
      const signedUrl = new URL(signed.data.url);
      signedUrl.protocol = new URL(baseUrl).protocol;
      signedUrl.host = new URL(baseUrl).host;
      const file = await fetch(signedUrl);
      assert.equal(file.status, 200);
      assert.match(file.headers.get("content-type") || "", /pdf/);

      const listing = await request("/storage/v1/object/list/cardapios", {
        method: "POST", body: { prefix: "published/leCafe", limit: 100 },
      });
      assert.ok([400, 401, 403].includes(listing.response.status) ||
        listing.response.ok && Array.isArray(listing.data) && listing.data.length === 0,
      "public access must not list the published private PDF");

      const unpublished = await request("/functions/v1/publish-cardapio", {
        method: "POST", token: cafe.token, body: { action: "unpublish" },
      });
      assert.equal(unpublished.response.status, 200);
      const publicUrl = await request("/functions/v1/menu-download-url", { method: "POST", body: { scope_key: "leCafe" } });
      assert.equal(publicUrl.response.status, 404);
    });

    await t.test("Admin Geral can update another profile; restaurant cannot", async () => {
      const updated = await request("/functions/v1/update-admin-user", {
        method: "POST", token: admin.token,
        body: { uid: other.id, nome: "Synthetic other", perfil: "restaurante", escopo: "thiane", status: "bloqueado" },
      });
      assert.equal(updated.response.status, 200);
    });

    await t.test("blocked restaurant cannot sign in or invoke administrative functions", async () => {
      const blockedProfile = await request("/functions/v1/update-admin-user", {
        method: "POST", token: admin.token,
        body: { uid: blocked.id, nome: "Synthetic blocked", perfil: "restaurante", escopo: "leCafe", status: "bloqueado" },
      });
      assert.equal(blockedProfile.response.status, 200);
      assert.equal(blockedProfile.data.authStatusSynced, true);

      const login = await request("/auth/v1/token?grant_type=password", {
        method: "POST", body: { email: blocked.email, password },
      });
      assert.equal(login.response.ok, false, "blocked account must be rejected by Auth");

      const create = await request("/functions/v1/create-admin-user", {
        method: "POST", token: blocked.token,
        body: { nome: "Denied", email: "blocked-created-" + tag + "@example.invalid", perfil: "restaurante", escopo: "thiane" },
      });
      assert.ok([401, 403].includes(create.response.status));
      const update = await request("/functions/v1/update-admin-user", {
        method: "POST", token: blocked.token,
        body: { uid: other.id, nome: "Other", perfil: "restaurante", escopo: "thiane", status: "ativo" },
      });
      assert.ok([401, 403].includes(update.response.status));
      const publish = await request("/functions/v1/publish-cardapio", {
        method: "POST", token: blocked.token,
        body: { format: "text", content: { blocks: [{ type: "paragraph", runs: [{ type: "text", text: "denied" }] }] } },
      });
      assert.ok([401, 403].includes(publish.response.status));
      const unpublish = await request("/functions/v1/publish-cardapio", {
        method: "POST", token: blocked.token, body: { action: "unpublish" },
      });
      assert.ok([401, 403].includes(unpublish.response.status));
    });
  } finally {
    const menus = await request("/rest/v1/cardapios?select=scope_key,storage_path&scope_key=in.(leCafe,thiane)", {
      key: serviceKey, token: serviceKey,
    });
    for (const menu of menus.data || []) {
      if (menu.storage_path) await request("/storage/v1/object/cardapios/" + menu.storage_path, {
        method: "DELETE", key: serviceKey, token: serviceKey,
      });
    }
    await request("/rest/v1/cardapios?scope_key=in.(leCafe,thiane)", {
      method: "DELETE", key: serviceKey, token: serviceKey,
      headers: { Prefer: "return=minimal" },
    });
    for (const id of users) {
      const staged = await request("/storage/v1/object/list/cardapios", {
        method: "POST", key: serviceKey, token: serviceKey,
        body: { prefix: "staging/" + id, limit: 100 },
      });
      for (const item of staged.data || []) await request("/storage/v1/object/cardapios/staging/" + id + "/" + item.name, {
        method: "DELETE", key: serviceKey, token: serviceKey,
      });
    }
    for (const id of users.reverse()) {
      await request("/auth/v1/admin/users/" + id, { method: "DELETE", key: serviceKey, token: serviceKey });
    }
  }
});

