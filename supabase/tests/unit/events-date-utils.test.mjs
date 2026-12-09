import test from "node:test";
import assert from "node:assert/strict";
import {
  addDateDays,
  dateInputValue,
  dateTimeInputValues,
  eventCoversDate,
  eventDateRange,
  saoPauloInstant,
  shiftCalendarMonth,
} from "../../../events-date-utils.mjs";

test("converts São Paulo wall time to an ISO instant", () => {
  assert.equal(saoPauloInstant("2026-12-04", "09:30"), "2026-12-04T12:30:00.000Z");
  assert.equal(saoPauloInstant("2026-12-04"), "2026-12-04T03:00:00.000Z");
});

test("converts timestamps to date and datetime-local inputs in São Paulo", () => {
  const instant = "2026-12-04T12:30:00.000Z";
  assert.equal(dateInputValue(instant), "2026-12-04");
  assert.deepEqual(dateTimeInputValues(instant), { date: "2026-12-04", time: "09:30" });
});

test("treats all-day event end as an exclusive boundary on the calendar", () => {
  const event = {
    starts_at: "2026-12-24T03:00:00.000Z",
    ends_at: "2026-12-27T03:00:00.000Z",
    all_day: true,
  };
  assert.deepEqual(eventDateRange(event), { start: "2026-12-24", last: "2026-12-26" });
  assert.equal(eventCoversDate(event, "2026-12-24"), true);
  assert.equal(eventCoversDate(event, "2026-12-26"), true);
  assert.equal(eventCoversDate(event, "2026-12-27"), false);
});

test("includes every local calendar day touched by a timed multi-day event", () => {
  const event = {
    starts_at: "2026-12-24T23:30:00.000Z",
    ends_at: "2026-12-26T05:00:00.000Z",
  };
  assert.deepEqual(eventDateRange(event), { start: "2026-12-24", last: "2026-12-26" });
  assert.equal(eventCoversDate(event, "2026-12-25"), true);
});

test("adds calendar days across month and leap-year boundaries", () => {
  assert.equal(addDateDays("2028-02-28", 1), "2028-02-29");
  assert.equal(addDateDays("2028-02-29", 1), "2028-03-01");
});

test("navigates between months and across calendar years", () => {
  assert.deepEqual(shiftCalendarMonth(2026, 11, 1), { year: 2027, month: 0 });
  assert.deepEqual(shiftCalendarMonth(2027, 0, -1), { year: 2026, month: 11 });
  assert.deepEqual(shiftCalendarMonth(2026, 5, 1), { year: 2026, month: 6 });
});

test("rejects impossible local dates and times", () => {
  assert.throws(() => saoPauloInstant("2026-02-30", "09:00"), /invalid_input/);
  assert.throws(() => saoPauloInstant("2026-12-04", "25:00"), /invalid_input/);
});
