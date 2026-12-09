import {
  activeEventManager,
  authenticatedActor,
  cors,
  json,
  serviceClient,
} from "../_shared/cpqd.ts";
import {
  isEventUuid,
  parseEventCommand,
  validateEventValues,
} from "../_shared/event-validation.mjs";

const MAX_JSON_BYTES = 32 * 1024;
const EVENT_RESPONSE_FIELDS = "id,source,source_calendar_id,source_event_id,record_type,title,description,starts_at,ends_at,all_day,location,image_path,published,published_at,created_by,updated_by,created_at,updated_at";

async function readLimitedBody(request: Request, limit: number): Promise<Uint8Array> {
  const declaredLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > limit) throw new Error("invalid_input");
  if (!request.body) return new Uint8Array();

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel();
      throw new Error("invalid_input");
    }
    chunks.push(value);
  }
  const body = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}

async function readJson(request: Request): Promise<unknown> {
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    throw new Error("invalid_input");
  }
  const bytes = await readLimitedBody(request, MAX_JSON_BYTES);
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    throw new Error("invalid_input");
  }
}

function databaseFailure(error: { code?: string }) {
  const code = error.code || "unknown";
  console.error("manage-events database operation failed", { code });
  if (code === "42501") return { error: "permission_denied", status: 403 };
  if (code === "23505") return { error: "conflict", status: 409 };
  if (["23514", "22P02", "22007", "22008"].includes(code)) return { error: "invalid_input", status: 400 };
  return { error: "events_operation_failed", status: 503 };
}

function isSafeImagePath(path: unknown, eventId: string): path is string {
  if (typeof path !== "string") return false;
  return new RegExp(`^events/${eventId}/[a-z0-9][a-z0-9._-]{0,119}\\.(jpg|jpeg|png|webp)$`, "i").test(path);
}

async function removeEventImage(path: string, eventId: string): Promise<boolean> {
  if (!isSafeImagePath(path, eventId)) {
    console.error("manage-events rejected an unsafe stored image path", { eventId });
    return false;
  }
  try {
    const { error } = await serviceClient().storage.from("event-images").remove([path]);
    if (error) {
      console.error("manage-events image cleanup failed", { eventId, path, code: error.name || "storage_error" });
      return false;
    }
    return true;
  } catch {
    console.error("manage-events image cleanup unavailable", { eventId, path });
    return false;
  }
}

Deno.serve(async (request: Request) => {
  const headers = cors(request.headers.get("Origin"));
  if (request.method === "OPTIONS") return new Response("ok", { status: 204, headers });
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405, headers);
  if (!headers["Access-Control-Allow-Origin"]) return json({ error: "origin_not_allowed" }, 403, headers);

  try {
    const actor = await authenticatedActor(request);
    if (!actor) return json({ error: "unauthenticated" }, 401, headers);

    let authorized: boolean;
    try {
      authorized = await activeEventManager(actor.client);
    } catch {
      return json({ error: "authorization_unavailable" }, 503, headers);
    }
    if (!authorized) return json({ error: "permission_denied" }, 403, headers);

    let command;
    try {
      command = parseEventCommand(await readJson(request));
    } catch (error) {
      return json({ error: error instanceof Error && error.message === "invalid_action" ? "invalid_action" : "invalid_input" }, 400, headers);
    }

    if (command.action === "create") {
      const { data, error } = await actor.client.from("events")
        .insert({ ...command.values, ...command.source, published: false })
        .select(EVENT_RESPONSE_FIELDS).single();
      if (error) {
        const failure = databaseFailure(error);
        return json({ error: failure.error }, failure.status, headers);
      }
      return json({ event: data }, 201, headers);
    }

    if (command.action === "update") {
      const { data: current, error: lookupError } = await actor.client.from("events")
        .select("record_type,title,description,starts_at,ends_at,all_day,location")
        .eq("id", command.id).maybeSingle();
      if (lookupError) {
        const failure = databaseFailure(lookupError);
        return json({ error: failure.error }, failure.status, headers);
      }
      if (!current) return json({ error: "event_not_found" }, 404, headers);

      let merged;
      try {
        merged = validateEventValues({ ...current, ...command.patch });
      } catch {
        return json({ error: "invalid_input" }, 400, headers);
      }
      const patch = Object.fromEntries(Object.keys(command.patch).map(key => [key, merged[key as keyof typeof merged]]));
      const { data, error } = await actor.client.from("events").update(patch)
        .eq("id", command.id).select(EVENT_RESPONSE_FIELDS).maybeSingle();
      if (error) {
        const failure = databaseFailure(error);
        return json({ error: failure.error }, failure.status, headers);
      }
      if (!data) return json({ error: "event_not_found" }, 404, headers);
      return json({ event: data }, 200, headers);
    }

    if (command.action === "publish" || command.action === "unpublish") {
      const published = command.action === "publish";
      const { data, error } = await actor.client.from("events").update({ published })
        .eq("id", command.id).select("id,published,published_at").maybeSingle();
      if (error) {
        const failure = databaseFailure(error);
        return json({ error: failure.error }, failure.status, headers);
      }
      if (!data) return json({ error: "event_not_found" }, 404, headers);
      return json({ event: data }, 200, headers);
    }

    if (command.action === "delete") {
      if (!isEventUuid(command.id)) return json({ error: "invalid_input" }, 400, headers);
      let deletion;
      try {
        deletion = await actor.client.from("events").delete()
          .eq("id", command.id).select("id,image_path").maybeSingle();
      } catch {
        console.error("manage-events delete outcome unknown", { eventId: command.id });
        return json({ error: "operation_outcome_unknown" }, 503, headers);
      }
      const { data, error } = deletion;
      if (error) {
        const failure = databaseFailure(error);
        return json({ error: failure.error }, failure.status, headers);
      }
      if (!data) return json({ error: "event_not_found" }, 404, headers);

      let imageCleanupPending = false;
      if (data.image_path) imageCleanupPending = !await removeEventImage(data.image_path, data.id);
      return json({ deleted: true, imageCleanupPending }, 200, headers);
    }

    return json({ error: "invalid_action" }, 400, headers);
  } catch {
    console.error("manage-events failed");
    return json({ error: "internal_error" }, 500, headers);
  }
});
