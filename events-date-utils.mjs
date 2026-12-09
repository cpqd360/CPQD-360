export const EVENT_TIME_ZONE = "America/Sao_Paulo";

export function saoPauloDateParts(value) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: EVENT_TIME_ZONE,
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date(value));
  return Object.fromEntries(parts.map(part => [part.type, part.value]));
}

export function localDateKey(value) {
  const parts = saoPauloDateParts(value);
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function dateInputValue(value) {
  return localDateKey(value);
}

export function dateTimeInputValues(value) {
  const parts = saoPauloDateParts(value);
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${parts.hour}:${parts.minute}`,
  };
}

export function addDateDays(date, amount) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date || "");
  if (!match || !Number.isInteger(amount)) throw new Error("invalid_input");
  const [, year, month, day] = match.map(Number);
  const result = new Date(Date.UTC(year, month - 1, day + amount));
  return `${result.getUTCFullYear()}-${String(result.getUTCMonth() + 1).padStart(2, "0")}-${String(result.getUTCDate()).padStart(2, "0")}`;
}

export function saoPauloInstant(date, time = "00:00") {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date || "");
  const clock = /^(\d{2}):(\d{2})$/.exec(time || "");
  if (!match || !clock) throw new Error("invalid_input");
  const [, year, month, day] = match.map(Number);
  const [, hour, minute] = clock.map(Number);
  const wallClock = Date.UTC(year, month - 1, day, hour, minute);
  let instant = wallClock;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const parts = saoPauloDateParts(instant);
    const renderedWallClock = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute));
    const correction = renderedWallClock - wallClock;
    if (correction === 0) break;
    instant -= correction;
  }
  const result = new Date(instant);
  if (Number.isNaN(result.getTime())) throw new Error("invalid_input");
  const verified = saoPauloDateParts(result);
  if (Number(verified.year) !== year || Number(verified.month) !== month || Number(verified.day) !== day ||
      Number(verified.hour) !== hour || Number(verified.minute) !== minute) throw new Error("invalid_input");
  return result.toISOString();
}

export function eventDateRange(event) {
  const start = localDateKey(event.starts_at);
  const last = localDateKey(new Date(new Date(event.ends_at).getTime() - 1).toISOString());
  return { start, last };
}

export function eventCoversDate(event, dateKey) {
  const { start, last } = eventDateRange(event);
  return dateKey >= start && dateKey <= last;
}

export function shiftCalendarMonth(year, month, offset) {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(offset) || month < 0 || month > 11) {
    throw new Error("invalid_input");
  }
  const shifted = new Date(Date.UTC(year, month + offset, 1));
  return { year: shifted.getUTCFullYear(), month: shifted.getUTCMonth() };
}
