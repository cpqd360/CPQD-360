import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const baseUrl = process.env.SUPABASE_URL || "http://127.0.0.1:54321";
const anonKey = process.env.SUPABASE_ANON_KEY || "";
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const validPng = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function assertLocalSetup() {
  if (!["127.0.0.1", "localhost", "::1"].includes(new URL(baseUrl).hostname)) {
    throw new Error("This smoke test only permits loopback Supabase URLs.");
  }
  if (!anonKey || !serviceKey) throw new Error("Set local anon and service-role keys in the process environment.");
}

async function request(path, { method = "GET", token, service = false, body, headers = {} } = {}) {
  const key = service ? serviceKey : anonKey;
  const bearer = token || key;
  const requestHeaders = {
    apikey: key,
    Authorization: `Bearer ${bearer}`,
    Origin: "http://127.0.0.1:5500",
    ...headers,
  };
  if (body !== undefined && !(body instanceof FormData) && !(body instanceof Uint8Array)) {
    requestHeaders["Content-Type"] = "application/json";
  }
  const response = await fetch(new URL(path, baseUrl), {
    method,
    headers: requestHeaders,
    body: body === undefined ? undefined : body instanceof Uint8Array ? body :
      body instanceof FormData ? body : JSON.stringify(body),
  });
  const raw = await response.text();
  let data;
  try { data = JSON.parse(raw); } catch { data = raw; }
  return { response, data };
}

function imageForm(action, eventId, bytes = validPng, contentType = "image/png", fileName = "event.png", extra = {}) {
  const form = new FormData();
  form.append("action", action);
  form.append("event_id", eventId);
  if (bytes) form.append("file", new Blob([bytes], { type: contentType }), fileName);
  for (const [key, value] of Object.entries(extra)) form.append(key, value);
  return form;
}

test("CPQD Events Edge Functions enforce authorization, lifecycle and Storage isolation locally", async t => {
  assertLocalSetup();
  const tag = randomUUID();
  const password = `Events-${randomUUID()}-Aa9!`;
  const users = [];
  const eventIds = [];
  let cardapioStagingPath = null;

  async function createUser(label, role, scope, status = "active") {
    const email = `${label}-${tag}@example.invalid`;
    const created = await request("/auth/v1/admin/users", {
      method: "POST", service: true,
      body: { email, password, email_confirm: true },
    });
    assert.equal(created.response.ok, true, `local Auth fixture creation failed (${created.response.status})`);
    const id = created.data.id;
    users.push(id);
    const profile = await request("/rest/v1/profiles", {
      method: "POST", service: true,
      body: { id, full_name: `Events ${label}`, email, role, scope_key: scope, status },
      headers: { Prefer: "return=minimal" },
    });
    assert.equal(profile.response.ok, true, `local profile fixture creation failed (${profile.response.status})`);
    const login = await request("/auth/v1/token?grant_type=password", {
      method: "POST", body: { email, password },
    });
    assert.equal(login.response.ok, true, `local fixture login failed (${login.response.status})`);
    return { id, email, token: login.data.access_token };
  }

  async function createEvent(token, title) {
    const result = await request("/functions/v1/manage-events", {
      method: "POST", token,
      body: {
        action: "create", record_type: "event", title,
        starts_at: "2098-10-10T10:00:00-03:00", ends_at: "2098-10-10T11:00:00-03:00",
      },
    });
    assert.equal(result.response.status, 201, `event creation failed (${result.response.status})`);
    eventIds.push(result.data.event.id);
    return result.data.event;
  }

  async function readEvent(token, id) {
    const result = await request(`/rest/v1/events?select=id,title,published,image_path&id=eq.${id}`, { token });
    assert.equal(result.response.ok, true);
    return result.data;
  }

  async function listEventImages(eventId) {
    const result = await request("/storage/v1/object/list/event-images", {
      method: "POST", service: true,
      body: { prefix: `events/${eventId}`, limit: 100 },
    });
    assert.equal(result.response.ok, true);
    return result.data;
  }

  const storageCleanup = async eventId => {
    const objects = await listEventImages(eventId);
    for (const object of objects) {
      await request(`/storage/v1/object/event-images/events/${eventId}/${object.name}`, { method: "DELETE", service: true });
    }
  };

  try {
    const admin = await createUser("admin", "admin_geral", "global");
    const polis = await createUser("polis", "polis", "polis");
    const blockedAdmin = await createUser("blocked-admin", "admin_geral", "global", "blocked");
    const blockedPolis = await createUser("blocked-polis", "polis", "polis", "blocked");
    const restaurant = await createUser("restaurant", "restaurante", "leCafe");
    const blockedRestaurant = await createUser("blocked-restaurant", "restaurante", "thiane", "blocked");

    await t.test("Admin Geral CRUD, publication, public RLS and origin protection", async () => {
      const event = await createEvent(admin.token, `Admin event ${tag}`);
      assert.equal(event.published, false);
      assert.equal((await readEvent(admin.token, event.id)).length, 1, "manager can read its draft");
      assert.equal((await readEvent(undefined, event.id)).length, 0, "visitor cannot read a draft");

      const updated = await request("/functions/v1/manage-events", {
        method: "POST", token: admin.token,
        body: { action: "update", id: event.id, title: `Admin edited ${tag}` },
      });
      assert.equal(updated.response.status, 200);
      assert.equal(updated.data.event.title, `Admin edited ${tag}`);

      const sourceChange = await request("/functions/v1/manage-events", {
        method: "POST", token: admin.token,
        body: { action: "update", id: event.id, source: "google_calendar", source_event_id: "external" },
      });
      assert.equal(sourceChange.response.status, 400, "ordinary edits cannot change source identity");

      const importedCreate = await request("/functions/v1/manage-events", {
        method: "POST", token: admin.token,
        body: {
          action: "create", record_type: "event", title: `Imported ${tag}`,
          starts_at: "2098-10-10T10:00:00-03:00", ends_at: "2098-10-10T11:00:00-03:00",
          source: "google_calendar", source_calendar_id: "calendar@example.invalid", source_event_id: "external-id",
        },
      });
      assert.equal(importedCreate.response.status, 400, "Google import metadata is reserved for a future controlled importer");

      const published = await request("/functions/v1/manage-events", {
        method: "POST", token: admin.token, body: { action: "publish", id: event.id },
      });
      assert.equal(published.response.status, 200);
      assert.equal((await readEvent(undefined, event.id)).length, 1, "visitor can read a published event");
      const unpublished = await request("/functions/v1/manage-events", {
        method: "POST", token: admin.token, body: { action: "unpublish", id: event.id },
      });
      assert.equal(unpublished.response.status, 200);
      assert.equal((await readEvent(undefined, event.id)).length, 0, "visitor cannot read after unpublishing");
      const deleted = await request("/functions/v1/manage-events", {
        method: "POST", token: admin.token, body: { action: "delete", id: event.id },
      });
      assert.equal(deleted.response.status, 200);
    });

    await t.test("Pólis active can create, publish and administer an event image", async () => {
      const event = await createEvent(polis.token, `Pólis event ${tag}`);
      const upload = await request("/functions/v1/manage-event-image", {
        method: "POST", token: polis.token, body: imageForm("upload", event.id),
      });
      assert.equal(upload.response.status, 200);
      const imagePath = upload.data.imagePath;
      assert.match(imagePath, new RegExp(`^events/${event.id}/[0-9a-f-]+\\.png$`));
      const publicImage = await request(`/storage/v1/object/public/event-images/${imagePath}`);
      assert.equal(publicImage.response.status, 200, "event image stays publicly readable");

      const updated = await request("/functions/v1/manage-events", {
        method: "POST", token: polis.token,
        body: { action: "update", id: event.id, title: `Pólis edited ${tag}` },
      });
      assert.equal(updated.response.status, 200);
      const published = await request("/functions/v1/manage-events", {
        method: "POST", token: polis.token, body: { action: "publish", id: event.id },
      });
      assert.equal(published.response.status, 200);
      const unpublished = await request("/functions/v1/manage-events", {
        method: "POST", token: polis.token, body: { action: "unpublish", id: event.id },
      });
      assert.equal(unpublished.response.status, 200);
      const republished = await request("/functions/v1/manage-events", {
        method: "POST", token: polis.token, body: { action: "publish", id: event.id },
      });
      assert.equal(republished.response.status, 200);
      const deleted = await request("/functions/v1/manage-events", {
        method: "POST", token: polis.token, body: { action: "delete", id: event.id },
      });
      assert.equal(deleted.response.status, 200);
      assert.equal(deleted.data.imageCleanupPending, false);
      assert.deepEqual(await listEventImages(event.id), []);
    });

    await t.test("image validation, replace/delete binding and event delete cleanup", async () => {
      const event = await createEvent(admin.token, `Image lifecycle ${tag}`);
      const wrongSignature = await request("/functions/v1/manage-event-image", {
        method: "POST", token: admin.token,
        body: imageForm("upload", event.id, Uint8Array.from([0x00]), "image/png", "fake.png"),
      });
      assert.equal(wrongSignature.response.status, 400);

      const wrongType = await request("/functions/v1/manage-event-image", {
        method: "POST", token: admin.token,
        body: imageForm("upload", event.id, validPng, "image/png", "fake.jpg"),
      });
      assert.equal(wrongType.response.status, 400);

      const tooLarge = await request("/functions/v1/manage-event-image", {
        method: "POST", token: admin.token,
        body: imageForm("upload", event.id, new Uint8Array(5 * 1024 * 1024 + 1), "image/png", "large.png"),
      });
      assert.equal(tooLarge.response.status, 400);

      const first = await request("/functions/v1/manage-event-image", {
        method: "POST", token: admin.token, body: imageForm("upload", event.id),
      });
      assert.equal(first.response.status, 200);
      const firstPath = first.data.imagePath;

      const second = await request("/functions/v1/manage-event-image", {
        method: "POST", token: admin.token,
        body: imageForm("replace", event.id, validPng, "image/png", "replacement.png"),
      });
      assert.equal(second.response.status, 200);
      assert.notEqual(second.data.imagePath, firstPath);
      let stored = await listEventImages(event.id);
      assert.equal(stored.length, 1, "replacement removes the former object after linking the new one");

      const anotherEvent = await createEvent(admin.token, `Other image owner ${tag}`);
      const otherUpload = await request("/functions/v1/manage-event-image", {
        method: "POST", token: admin.token, body: imageForm("upload", anotherEvent.id),
      });
      assert.equal(otherUpload.response.status, 200);
      const arbitraryPath = await request("/functions/v1/manage-event-image", {
        method: "POST", token: admin.token,
        body: imageForm("delete", event.id, null, "", "", { path: otherUpload.data.imagePath }),
      });
      assert.equal(arbitraryPath.response.status, 400, "client cannot supply an arbitrary path");
      assert.equal((await readEvent(admin.token, anotherEvent.id))[0].image_path, otherUpload.data.imagePath);

      const removed = await request("/functions/v1/manage-event-image", {
        method: "POST", token: admin.token, body: imageForm("delete", event.id, null),
      });
      assert.equal(removed.response.status, 200);
      assert.deepEqual(await listEventImages(event.id), []);

      const deletedWithImage = await request("/functions/v1/manage-events", {
        method: "POST", token: admin.token, body: { action: "delete", id: anotherEvent.id },
      });
      assert.equal(deletedWithImage.response.status, 200);
      assert.equal(deletedWithImage.data.imageCleanupPending, false);
      assert.deepEqual(await listEventImages(anotherEvent.id), []);
    });

    await t.test("blocked users and restaurants cannot administer or read drafts", async () => {
      const draft = await createEvent(admin.token, `Protected draft ${tag}`);
      for (const profile of [blockedAdmin, blockedPolis, restaurant, blockedRestaurant]) {
        const create = await request("/functions/v1/manage-events", {
          method: "POST", token: profile.token,
          body: {
            action: "create", record_type: "event", title: `Denied ${tag}`,
            starts_at: "2098-10-10T10:00:00-03:00", ends_at: "2098-10-10T11:00:00-03:00",
          },
        });
        assert.equal(create.response.status, 403, `${profile.email} cannot create events`);
        assert.equal((await readEvent(profile.token, draft.id)).length, 0, `${profile.email} cannot read drafts`);
        for (const deniedAction of ["update", "publish", "unpublish", "delete"]) {
          const denied = await request("/functions/v1/manage-events", {
            method: "POST", token: profile.token,
            body: deniedAction === "update"
              ? { action: deniedAction, id: draft.id, title: "Denied edit" }
              : { action: deniedAction, id: draft.id },
          });
          assert.equal(denied.response.status, 403, `${profile.email} cannot ${deniedAction} events`);
        }
        const upload = await request("/functions/v1/manage-event-image", {
          method: "POST", token: profile.token, body: imageForm("upload", draft.id),
        });
        assert.equal(upload.response.status, 403, `${profile.email} cannot upload event images`);
      }
      const anonCreate = await request("/functions/v1/manage-events", {
        method: "POST",
        body: {
          action: "create", record_type: "event", title: `Visitor denied ${tag}`,
          starts_at: "2098-10-10T10:00:00-03:00", ends_at: "2098-10-10T11:00:00-03:00",
        },
      });
      assert.equal(anonCreate.response.status, 401);
      const anonImage = await request("/functions/v1/manage-event-image", {
        method: "POST", body: imageForm("upload", draft.id),
      });
      assert.equal(anonImage.response.status, 401);
      assert.equal((await readEvent(undefined, draft.id)).length, 0, "visitor cannot read a draft");
    });

    await t.test("event-images is backend-only while cardapios staging remains isolated and usable", async () => {
      const event = await createEvent(admin.token, `Storage isolation ${tag}`);
      const directEventUpload = await request(`/storage/v1/object/event-images/events/${event.id}/direct.png`, {
        method: "POST", token: admin.token, body: validPng,
        headers: { "Content-Type": "image/png", "x-upsert": "false" },
      });
      assert.equal(directEventUpload.response.ok, false, "authenticated direct event image uploads are denied");

      cardapioStagingPath = `staging/${restaurant.id}/${randomUUID()}.pdf`;
      const cardapioUpload = await request(`/storage/v1/object/cardapios/${cardapioStagingPath}`, {
        method: "POST", token: restaurant.token,
        body: new TextEncoder().encode("%PDF-1.4 local fixture"),
        headers: { "Content-Type": "application/pdf", "x-upsert": "false" },
      });
      assert.equal(cardapioUpload.response.ok, true, "existing cardapios staging policy is unaffected");
    });
  } finally {
    for (const id of eventIds) {
      try { await storageCleanup(id); } catch { /* continue cleanup for remaining synthetic fixtures */ }
    }
    if (eventIds.length) {
      await request(`/rest/v1/events?id=in.(${eventIds.join(",")})`, {
        method: "DELETE", service: true, headers: { Prefer: "return=minimal" },
      });
    }
    if (cardapioStagingPath) {
      await request(`/storage/v1/object/cardapios/${cardapioStagingPath}`, { method: "DELETE", service: true });
    }
    for (const id of users.reverse()) {
      await request(`/auth/v1/admin/users/${id}`, { method: "DELETE", service: true });
    }
  }
});
