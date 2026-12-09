import test from "node:test";
import assert from "node:assert/strict";
import {
  MAX_EVENT_IMAGE_BYTES,
  parseEventCommand,
  validateEventImage,
  validateEventValues,
} from "../../functions/_shared/event-validation.mjs";

const validEvent = {
  record_type: "event",
  title: "  CPQD open day  ",
  starts_at: "2026-12-10T10:00:00-03:00",
  ends_at: "2026-12-10T11:00:00-03:00",
};

test("normalizes event fields and applies safe optional defaults", () => {
  assert.deepEqual(validateEventValues(validEvent), {
    record_type: "event",
    title: "CPQD open day",
    description: null,
    starts_at: validEvent.starts_at,
    ends_at: validEvent.ends_at,
    all_day: false,
    location: null,
  });
});

test("accepts each supported record type", () => {
  for (const record_type of ["event", "bridge", "institutional_date"]) {
    assert.equal(validateEventValues({ ...validEvent, record_type }).record_type, record_type);
  }
});

test("rejects unknown fields, record types, missing fields and invalid lengths", () => {
  assert.throws(() => validateEventValues({ ...validEvent, admin: true }), /invalid_input/);
  assert.throws(() => validateEventValues({ ...validEvent, record_type: "unknown" }), /invalid_record_type/);
  assert.throws(() => validateEventValues({ ...validEvent, title: "   " }), /invalid_title/);
  assert.throws(() => validateEventValues({ ...validEvent, title: "bad\u0000title" }), /invalid_title/);
  assert.throws(() => validateEventValues({ ...validEvent, title: "x".repeat(161) }), /invalid_title/);
  assert.throws(() => validateEventValues({ ...validEvent, description: "x".repeat(10001) }), /invalid_description/);
  assert.throws(() => validateEventValues({ ...validEvent, description: "bad\u0000description" }), /invalid_description/);
  assert.throws(() => validateEventValues({ ...validEvent, location: "x".repeat(241) }), /invalid_location/);
  assert.throws(() => validateEventValues({ ...validEvent, all_day: "yes" }), /invalid_all_day/);
});

test("rejects malformed timestamps, invalid calendar dates and reversed periods", () => {
  assert.throws(() => validateEventValues({ ...validEvent, starts_at: "2026-12-10 10:00:00" }), /invalid_dates/);
  assert.throws(() => validateEventValues({ ...validEvent, starts_at: "2026-02-30T10:00:00Z" }), /invalid_dates/);
  assert.throws(() => validateEventValues({ ...validEvent, ends_at: "2026-12-10T09:00:00-03:00" }), /invalid_dates/);
});

test("requires all-day event boundaries to be midnight in Sao Paulo", () => {
  assert.equal(validateEventValues({
    ...validEvent,
    starts_at: "2026-12-10T00:00:00-03:00",
    ends_at: "2026-12-11T00:00:00-03:00",
    all_day: true,
  }).all_day, true);
  assert.throws(() => validateEventValues({ ...validEvent, all_day: true }), /invalid_all_day_range/);
});

test("create defaults to manual origin and rejects client supplied imported identities", () => {
  const create = parseEventCommand({ action: "create", ...validEvent });
  assert.deepEqual(create.source, {
    source: "manual",
    source_calendar_id: null,
    source_event_id: null,
  });
  assert.throws(() => parseEventCommand({ action: "create", ...validEvent, source: "google_calendar",
    source_calendar_id: "calendar@example.test", source_event_id: "external-id" }), /invalid_source/);
  assert.throws(() => parseEventCommand({ action: "create", ...validEvent, source_event_id: "external-id" }), /invalid_source/);
});

test("updates preserve origin fields by rejecting source changes", () => {
  const id = "40000000-0000-4000-8000-000000000001";
  assert.deepEqual(parseEventCommand({ action: "update", id, title: "Updated" }), {
    action: "update", id, patch: { title: "Updated" },
  });
  assert.throws(() => parseEventCommand({ action: "update", id, title: "Updated", source: "manual" }), /invalid_input/);
  assert.throws(() => parseEventCommand({ action: "update", id }), /invalid_input/);
});

test("validates explicit actions and UUIDs", () => {
  const id = "40000000-0000-4000-8000-000000000001";
  for (const action of ["publish", "unpublish", "delete"]) {
    assert.deepEqual(parseEventCommand({ action, id }), { action, id });
  }
  assert.throws(() => parseEventCommand({ action: "purge", id }), /invalid_action/);
  assert.throws(() => parseEventCommand({ action: "delete", id: "bad" }), /invalid_event_id/);
});

test("accepts image formats only when extension, MIME and signature match", () => {
  const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0x00]);
  const webp = Uint8Array.from([0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]);
  assert.deepEqual(validateEventImage(png, "image/png", "valid.png"), { contentType: "image/png", extension: "png" });
  assert.deepEqual(validateEventImage(jpeg, "image/jpeg", "valid.jpeg"), { contentType: "image/jpeg", extension: "jpg" });
  assert.deepEqual(validateEventImage(webp, "image/webp", "valid.webp"), { contentType: "image/webp", extension: "webp" });
  assert.throws(() => validateEventImage(png, "image/png", "wrong.jpg"), /invalid_image_type/);
  assert.throws(() => validateEventImage(new Uint8Array([0x00]), "image/png", "spoof.png"), /invalid_image_signature/);
  assert.throws(() => validateEventImage(png, "image/svg+xml", "unsafe.svg"), /invalid_image_type/);
});

test("rejects images over 5 MiB and zero-byte files", () => {
  assert.throws(() => validateEventImage(new Uint8Array(MAX_EVENT_IMAGE_BYTES + 1), "image/png", "large.png"), /image_too_large/);
  assert.throws(() => validateEventImage(new Uint8Array(), "image/png", "empty.png"), /invalid_image/);
});
