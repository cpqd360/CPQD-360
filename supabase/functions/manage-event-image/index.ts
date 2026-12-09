import {
  activeEventManager,
  authenticatedActor,
  cors,
  json,
  serviceClient,
} from "../_shared/cpqd.ts";
import {
  isEventUuid,
  MAX_EVENT_IMAGE_BYTES,
  validateEventImage,
} from "../_shared/event-validation.mjs";

const MAX_MULTIPART_BYTES = MAX_EVENT_IMAGE_BYTES + 64 * 1024;

async function readLimitedBody(request: Request, limit: number): Promise<Uint8Array> {
  const declaredLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > limit) throw new Error("image_too_large");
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
      throw new Error("image_too_large");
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

function isSafeImagePath(path: unknown, eventId: string): path is string {
  if (typeof path !== "string") return false;
  return new RegExp(`^events/${eventId}/[a-z0-9][a-z0-9._-]{0,119}\\.(jpg|jpeg|png|webp)$`, "i").test(path);
}

async function removeObject(path: string, eventId: string): Promise<boolean> {
  try {
    const { error } = await serviceClient().storage.from("event-images").remove([path]);
    if (error) {
      console.error("manage-event-image cleanup failed", { eventId, path, code: error.name || "storage_error" });
      return false;
    }
    return true;
  } catch {
    console.error("manage-event-image cleanup unavailable", { eventId, path });
    return false;
  }
}

function databaseFailure(error: { code?: string }) {
  const code = error.code || "unknown";
  console.error("manage-event-image database operation failed", { code });
  if (code === "42501") return { error: "permission_denied", status: 403 };
  if (code === "23505") return { error: "conflict", status: 409 };
  if (["23514", "22P02", "22007", "22008"].includes(code)) return { error: "invalid_input", status: 400 };
  return { error: "events_operation_failed", status: 503 };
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

    const contentType = request.headers.get("content-type") || "";
    if (!contentType.toLowerCase().startsWith("multipart/form-data;")) {
      return json({ error: "invalid_input" }, 400, headers);
    }
    let form: FormData;
    try {
      const body = await readLimitedBody(request, MAX_MULTIPART_BYTES);
      form = await new Response(body, { headers: { "content-type": contentType } }).formData();
    } catch (error) {
      return json({ error: error instanceof Error && error.message === "image_too_large" ? "image_too_large" : "invalid_input" }, 400, headers);
    }

    const entries = [...form.entries()];
    const keys = entries.map(([key]) => key);
    if (new Set(keys).size !== keys.length || keys.some(key => !["action", "event_id", "file"].includes(key))) {
      return json({ error: "invalid_input" }, 400, headers);
    }
    const action = form.get("action");
    const eventIdValue = form.get("event_id");
    if (typeof action !== "string" || !["upload", "replace", "delete"].includes(action) ||
        typeof eventIdValue !== "string" || !isEventUuid(eventIdValue)) {
      return json({ error: "invalid_input" }, 400, headers);
    }
    const eventId = eventIdValue.toLowerCase();
    const fileValue = form.get("file");
    if ((action === "delete" && (keys.length !== 2 || fileValue !== null)) ||
        (action !== "delete" && (keys.length !== 3 || !(fileValue instanceof File)))) {
      return json({ error: "invalid_input" }, 400, headers);
    }

    const { data: event, error: eventError } = await actor.client.from("events")
      .select("id,image_path").eq("id", eventId).maybeSingle();
    if (eventError) {
      const failure = databaseFailure(eventError);
      return json({ error: failure.error }, failure.status, headers);
    }
    if (!event) return json({ error: "event_not_found" }, 404, headers);
    const oldPath = event.image_path as string | null;
    if (oldPath && !isSafeImagePath(oldPath, eventId)) return json({ error: "stored_image_path_invalid" }, 409, headers);

    if (action === "delete") {
      if (!oldPath) return json({ error: "event_image_not_found" }, 404, headers);
      let unlink;
      try {
        unlink = await actor.client.from("events").update({ image_path: null })
          .eq("id", eventId).eq("image_path", oldPath).select("id").maybeSingle();
      } catch {
        const { data: current, error: recoveryError } = await actor.client.from("events")
          .select("id,image_path").eq("id", eventId).maybeSingle();
        if (!recoveryError && current?.image_path === null) {
          const imageCleanupPending = !await removeObject(oldPath, eventId);
          return json({ deleted: true, imageCleanupPending }, 200, headers);
        }
        if (recoveryError) console.error("manage-event-image unlink outcome unknown", { eventId, path: oldPath });
        return json({ error: recoveryError ? "operation_outcome_unknown" : "events_operation_failed" }, 503, headers);
      }
      const { data, error } = unlink;
      if (error) {
        const failure = databaseFailure(error);
        return json({ error: failure.error }, failure.status, headers);
      }
      if (!data) return json({ error: "event_image_conflict" }, 409, headers);
      const imageCleanupPending = !await removeObject(oldPath, eventId);
      return json({ deleted: true, imageCleanupPending }, 200, headers);
    }

    if (action === "upload" && oldPath) return json({ error: "event_image_exists" }, 409, headers);
    if (action === "replace" && !oldPath) return json({ error: "event_image_not_found" }, 404, headers);

    const file = fileValue as File;
    if (file.size > MAX_EVENT_IMAGE_BYTES) return json({ error: "image_too_large" }, 400, headers);
    let bytes: Uint8Array;
    let imageInfo: ReturnType<typeof validateEventImage>;
    try {
      bytes = new Uint8Array(await file.arrayBuffer());
      imageInfo = validateEventImage(bytes, file.type, file.name);
    } catch (error) {
      const code = error instanceof Error ? error.message : "invalid_image";
      return json({ error: ["image_too_large", "invalid_image_type", "invalid_image_signature"].includes(code) ? code : "invalid_image" }, 400, headers);
    }

    const newPath = `events/${eventId}/${crypto.randomUUID()}.${imageInfo.extension}`;
    let storage;
    try {
      storage = serviceClient().storage.from("event-images");
    } catch {
      return json({ error: "storage_unavailable" }, 503, headers);
    }
    let uploadError;
    try {
      ({ error: uploadError } = await storage.upload(newPath, bytes, {
        contentType: imageInfo.contentType,
        upsert: false,
        cacheControl: "3600",
      }));
    } catch {
      const cleanupSucceeded = await removeObject(newPath, eventId);
      if (!cleanupSucceeded) console.error("manage-event-image upload cleanup pending", { eventId, path: newPath });
      return json({ error: "image_upload_failed", cleanupPending: !cleanupSucceeded }, 503, headers);
    }
    if (uploadError) {
      console.error("manage-event-image upload failed", { eventId, code: uploadError.name || "storage_error" });
      const cleanupSucceeded = await removeObject(newPath, eventId);
      return json({ error: "image_upload_failed", cleanupPending: !cleanupSucceeded }, 503, headers);
    }

    let update = actor.client.from("events").update({ image_path: newPath }).eq("id", eventId);
    update = oldPath ? update.eq("image_path", oldPath) : update.is("image_path", null);
    let updateResult;
    try {
      updateResult = await update.select("id,image_path").maybeSingle();
    } catch {
      const { data: recoveryRow, error: recoveryError } = await actor.client.from("events")
        .select("id,image_path").eq("id", eventId).maybeSingle();
      if (!recoveryError && recoveryRow?.image_path === newPath) {
        updateResult = { data: recoveryRow, error: null };
      } else if (!recoveryError) {
        const cleanupSucceeded = await removeObject(newPath, eventId);
        if (!cleanupSucceeded) console.error("manage-event-image orphan cleanup pending", { eventId, path: newPath });
        return json({ error: "events_operation_failed", cleanupPending: !cleanupSucceeded }, 503, headers);
      } else {
        console.error("manage-event-image update outcome unknown", { eventId, path: newPath });
        return json({ error: "operation_outcome_unknown", cleanupPending: true }, 503, headers);
      }
    }
    const { data, error: updateError } = updateResult;
    if (updateError || !data) {
      const cleanupSucceeded = await removeObject(newPath, eventId);
      if (!cleanupSucceeded) console.error("manage-event-image orphan cleanup pending", { eventId, path: newPath });
      if (updateError) {
        const failure = databaseFailure(updateError);
        return json({ error: failure.error, cleanupPending: !cleanupSucceeded }, failure.status, headers);
      }
      return json({ error: "event_image_conflict", cleanupPending: !cleanupSucceeded }, 409, headers);
    }

    const imageCleanupPending = oldPath ? !await removeObject(oldPath, eventId) : false;
    return json({ eventId, imagePath: newPath, imageCleanupPending }, 200, headers);
  } catch {
    console.error("manage-event-image failed");
    return json({ error: "internal_error" }, 500, headers);
  }
});
