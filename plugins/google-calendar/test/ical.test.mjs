import assert from "node:assert/strict";
import { test } from "node:test";
import { parseIcal } from "../src/ical.ts";

const wrap = (body) => `BEGIN:VCALENDAR\r\nVERSION:2.0\r\n${body}\r\nEND:VCALENDAR\r\n`;
const range = [new Date(2026, 0, 1), new Date(2026, 11, 31)];

test("reads UTC, all-day and folded lines", () => {
  const ics = wrap(
    "BEGIN:VEVENT\r\nUID:a\r\nSUMMARY:Lunch\\, with Sam\r\nDTSTART:20260105T120000Z\r\nDTEND:20260105T130000Z\r\nLOCATION:Cafe\r\n  Central\r\nEND:VEVENT\r\n" +
      "BEGIN:VEVENT\r\nUID:b\r\nSUMMARY:Holiday\r\nDTSTART;VALUE=DATE:20260110\r\nDTEND;VALUE=DATE:20260111\r\nEND:VEVENT",
  );
  const [a, b] = parseIcal(ics, ...range);
  assert.equal(a.title, "Lunch, with Sam");
  assert.equal(a.start.toISOString(), "2026-01-05T12:00:00.000Z");
  assert.equal(a.location, "Cafe Central");
  assert.equal(b.allDay, true);
});

test("reads time zones", () => {
  const ics = wrap("BEGIN:VEVENT\r\nUID:z\r\nSUMMARY:Call\r\nDTSTART;TZID=America/New_York:20260115T090000\r\nDURATION:PT1H\r\nEND:VEVENT");
  const [e] = parseIcal(ics, ...range);
  assert.equal(e.start.toISOString(), "2026-01-15T14:00:00.000Z");
  assert.equal(e.end.toISOString(), "2026-01-15T15:00:00.000Z");
});

test("expands weekly repeats, skips exceptions and cancelled events", () => {
  const ics = wrap(
    "BEGIN:VEVENT\r\nUID:w\r\nSUMMARY:Standup\r\nDTSTART:20260105T090000\r\nDTEND:20260105T091500\r\nRRULE:FREQ=WEEKLY;COUNT=4;BYDAY=MO,WE\r\nEXDATE:20260107T090000\r\nEND:VEVENT\r\n" +
      "BEGIN:VEVENT\r\nUID:c\r\nSUMMARY:Gone\r\nSTATUS:CANCELLED\r\nDTSTART:20260106T090000\r\nEND:VEVENT",
  );
  const days = parseIcal(ics, ...range).map((e) => e.start.getDate());
  assert.deepEqual(days, [5, 12, 14]);
});

test("monthly and until", () => {
  const ics = wrap("BEGIN:VEVENT\r\nUID:m\r\nSUMMARY:Rent\r\nDTSTART;VALUE=DATE:20260131\r\nRRULE:FREQ=MONTHLY;UNTIL=20260531\r\nEND:VEVENT");
  const months = parseIcal(ics, ...range).map((e) => e.start.getMonth());
  assert.deepEqual(months, [0, 2, 4]);
});
