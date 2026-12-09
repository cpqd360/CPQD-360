export const EVENT_RECORD_TYPES = new Set(["event", "bridge", "institutional_date"]);
export const MAX_EVENT_IMAGE_BYTES = 5 * 1024 * 1024;

const EVENT_FIELDS = ["record_type", "title", "description", "starts_at", "ends_at", "all_day", "location"];
const IMAGE_TYPES = new Map([
  ["image/jpeg", ["jpg", "jpeg"]],
  ["image/png", ["png"]],
  ["image/webp", ["webp"]],
]);
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_INSTANT_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,6})?(Z|[+-](\d{2}):(\d{2}))$/i;

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function assertOnlyKeys(value, allowed) {
  if (!isRecord(value) || Object.keys(value).some(key => !allowed.includes(key))) {
    throw new Error("invalid_input");
  }
}

function assertIsoInstant(value) {
  if (typeof value !== "string") throw new Error("invalid_dates");
  const parts = ISO_INSTANT_PATTERN.exec(value);
  if (!parts) throw new Error("invalid_dates");

  const year = Number(parts[1]);
  const month = Number(parts[2]);
  const day = Number(parts[3]);
  const hour = Number(parts[4]);
  const minute = Number(parts[5]);
  const second = Number(parts[6]);
  const offsetHour = Number(parts[8] || 0);
  const offsetMinute = Number(parts[9] || 0);
  const calendarDate = new Date(0);
  calendarDate.setUTCFullYear(year, month - 1, day);
  calendarDate.setUTCHours(0, 0, 0, 0);

  if (year < 1 || month < 1 || month > 12 || day < 1 ||
      calendarDate.getUTCFullYear() !== year || calendarDate.getUTCMonth() !== month - 1 ||
      calendarDate.getUTCDate() !== day || hour > 23 || minute > 59 || second > 59 ||
      offsetHour > 14 || offsetMinute > 59 || (offsetHour === 14 && offsetMinute !== 0) ||
      !Number.isFinite(Date.parse(value))) {
    throw new Error("invalid_dates");
  }
}

function isSaoPauloMidnight(value) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "America/Sao_Paulo",
    hourCycle: "h23",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(value));
  const time = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return time.hour === "00" && time.minute === "00" && time.second === "00";
}

export function validateEventValues(input) {
  assertOnlyKeys(input, EVENT_FIELDS);
  if (!EVENT_RECORD_TYPES.has(input.record_type)) throw new Error("invalid_record_type");

  if (typeof input.title !== "string") throw new Error("invalid_title");
  const title = input.title.trim();
  if (title.includes("\u0000") || [...title].length < 1 || [...title].length > 160) throw new Error("invalid_title");

  const description = input.description === undefined ? null : input.description;
  if (description !== null && (typeof description !== "string" || description.includes("\u0000") || [...description].length > 10000)) {
    throw new Error("invalid_description");
  }
  const location = input.location === undefined ? null : input.location;
  if (location !== null && (typeof location !== "string" || location.includes("\u0000") || [...location.trim()].length > 240)) {
    throw new Error("invalid_location");
  }

  assertIsoInstant(input.starts_at);
  assertIsoInstant(input.ends_at);
  if (Date.parse(input.ends_at) <= Date.parse(input.starts_at)) throw new Error("invalid_dates");
  const allDay = input.all_day === undefined ? false : input.all_day;
  if (typeof allDay !== "boolean") throw new Error("invalid_all_day");
  if (allDay && (!isSaoPauloMidnight(input.starts_at) || !isSaoPauloMidnight(input.ends_at))) {
    throw new Error("invalid_all_day_range");
  }

  return {
    record_type: input.record_type,
    title,
    description,
    starts_at: input.starts_at,
    ends_at: input.ends_at,
    all_day: allDay,
    location: location === null ? null : location.trim(),
  };
}

function assertManualSource(input) {
  const source = input.source === undefined ? "manual" : input.source;
  const calendarId = input.source_calendar_id;
  const eventId = input.source_event_id;
  if (source !== "manual" || (calendarId !== undefined && calendarId !== null) ||
      (eventId !== undefined && eventId !== null)) {
    throw new Error("invalid_source");
  }
  return { source: "manual", source_calendar_id: null, source_event_id: null };
}

export function parseEventCommand(input) {
  if (!isRecord(input) || typeof input.action !== "string") throw new Error("invalid_input");

  if (input.action === "create") {
    assertOnlyKeys(input, ["action", ...EVENT_FIELDS, "source", "source_calendar_id", "source_event_id"]);
    const values = validateEventValues(Object.fromEntries(EVENT_FIELDS
      .filter(key => Object.hasOwn(input, key)).map(key => [key, input[key]])));
    return { action: "create", values, source: assertManualSource(input) };
  }

  if (input.action === "update") {
    assertOnlyKeys(input, ["action", "id", ...EVENT_FIELDS]);
    if (typeof input.id !== "string" || !UUID_PATTERN.test(input.id)) throw new Error("invalid_event_id");
    const patch = Object.fromEntries(EVENT_FIELDS
      .filter(key => Object.hasOwn(input, key)).map(key => [key, input[key]]));
    if (Object.keys(patch).length === 0) throw new Error("invalid_input");
    return { action: "update", id: input.id.toLowerCase(), patch };
  }

  if (["publish", "unpublish", "delete"].includes(input.action)) {
    assertOnlyKeys(input, ["action", "id"]);
    if (typeof input.id !== "string" || !UUID_PATTERN.test(input.id)) throw new Error("invalid_event_id");
    return { action: input.action, id: input.id.toLowerCase() };
  }

  throw new Error("invalid_action");
}

export function validateEventImage(bytes, contentType, fileName) {
  if (!(bytes instanceof Uint8Array)) throw new Error("invalid_image");
  if (bytes.byteLength > MAX_EVENT_IMAGE_BYTES) throw new Error("image_too_large");
  if (bytes.byteLength === 0 || typeof contentType !== "string" || typeof fileName !== "string") {
    throw new Error("invalid_image");
  }

  const mime = contentType.toLowerCase().trim();
  const extensions = IMAGE_TYPES.get(mime);
  const extension = fileName.split(".").at(-1)?.toLowerCase();
  if (!extensions || !extensions.includes(extension)) throw new Error("invalid_image_type");

  const isJpeg = mime === "image/jpeg" && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const isPng = mime === "image/png" && bytes.length >= 8 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a;
  const isWebp = mime === "image/webp" && bytes.length >= 12 &&
    String.fromCharCode(...bytes.subarray(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.subarray(8, 12)) === "WEBP";
  if (!(isJpeg || isPng || isWebp)) throw new Error("invalid_image_signature");

  return { contentType: mime, extension: mime === "image/jpeg" ? "jpg" : extension };
}

export function isEventUuid(value) {
  return typeof value === "string" && UUID_PATTERN.test(value);
}
