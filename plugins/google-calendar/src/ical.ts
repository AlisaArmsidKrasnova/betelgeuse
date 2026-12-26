/** A small iCalendar (.ics) reader: events, all-day dates, UTC and floating times, simple repeats. */

export interface CalEvent {
  id: string;
  title: string;
  start: Date;
  end: Date;
  allDay: boolean;
  location?: string;
  description?: string;
}

interface Prop { name: string; params: Record<string, string>; value: string }

const unescape = (s: string) => s.replace(/\\n/gi, "\n").replace(/\\([,;\\])/g, "$1");

export function unfold(text: string): string[] {
  const out: string[] = [];
  for (const line of text.replace(/\r\n?/g, "\n").split("\n")) {
    if ((line.startsWith(" ") || line.startsWith("\t")) && out.length) out[out.length - 1] += line.slice(1);
    else out.push(line);
  }
  return out;
}

function parseLine(line: string): Prop | null {
  let inQuote = false;
  let colon = -1;
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '"') inQuote = !inQuote;
    else if (line[i] === ":" && !inQuote) { colon = i; break; }
  }
  if (colon < 0) return null;
  const [name, ...rest] = line.slice(0, colon).split(";");
  const params: Record<string, string> = {};
  for (const r of rest) {
    const eq = r.indexOf("=");
    if (eq > 0) params[r.slice(0, eq).toUpperCase()] = r.slice(eq + 1).replace(/"/g, "");
  }
  return { name: name.toUpperCase(), params, value: line.slice(colon + 1) };
}

/** Offset in ms of a time zone at a given instant (zone local time minus UTC). */
function zoneOffset(tz: string, at: Date): number {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: tz, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric",
    }).formatToParts(at);
    const g = (t: string) => Number(parts.find((p) => p.type === t)?.value);
    return Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute"), g("second")) - Math.floor(at.getTime() / 1000) * 1000;
  } catch {
    return 0;
  }
}

function parseDate(p: Prop): { date: Date; allDay: boolean } | null {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/.exec(p.value.trim());
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]) - 1, Number(m[3])];
  if (m[4] === undefined) return { date: new Date(y, mo, d), allDay: true };
  const [h, mi, s] = [Number(m[4]), Number(m[5]), Number(m[6])];
  if (m[7]) return { date: new Date(Date.UTC(y, mo, d, h, mi, s)), allDay: false };
  const tz = p.params.TZID;
  if (tz) {
    const guess = Date.UTC(y, mo, d, h, mi, s);
    const first = guess - zoneOffset(tz, new Date(guess));
    return { date: new Date(guess - zoneOffset(tz, new Date(first))), allDay: false };
  }
  return { date: new Date(y, mo, d, h, mi, s), allDay: false };
}

function parseDuration(v: string): number {
  const m = /^(-)?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(v);
  if (!m) return 0;
  const n = (x?: string) => Number(x ?? 0);
  const ms = (((n(m[2]) * 7 + n(m[3])) * 24 + n(m[4])) * 60 + n(m[5])) * 60000 + n(m[6]) * 1000;
  return m[1] ? -ms : ms;
}

interface Raw {
  uid: string; title: string; start: Date; end: Date; allDay: boolean; location?: string; description?: string;
  rrule?: Record<string, string>; exdates: number[]; recurrenceId?: number; status?: string;
}

const DAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

/** Start times of a repeating event inside [from, to]. Handles DAILY, WEEKLY (BYDAY), MONTHLY (same day) and YEARLY. */
function expand(ev: Raw, from: Date, to: Date): Date[] {
  const r = ev.rrule;
  if (!r) return [ev.start];
  const interval = Math.max(1, Number(r.INTERVAL ?? 1));
  const count = r.COUNT ? Number(r.COUNT) : Infinity;
  const until = r.UNTIL ? parseDate({ name: "UNTIL", params: {}, value: r.UNTIL })?.date : undefined;
  const byday = r.BYDAY ? r.BYDAY.split(",").map((d) => DAYS.indexOf(d.slice(-2))).filter((d) => d >= 0) : [];
  const out: Date[] = [];
  const s = ev.start;
  let made = 0;
  const push = (d: Date) => {
    if (d < s) return false;
    if (until && d > until) return false;
    if (made >= count) return false;
    made++;
    if (d >= from && d <= to) out.push(d);
    return d <= to;
  };
  const at = (base: Date, dayOffset = 0) => new Date(base.getFullYear(), base.getMonth(), base.getDate() + dayOffset, s.getHours(), s.getMinutes(), s.getSeconds());
  for (let i = 0, guard = 0; guard < 5000; i++, guard++) {
    if (r.FREQ === "DAILY") {
      if (!push(at(s, i * interval))) break;
    } else if (r.FREQ === "WEEKLY") {
      const weekStart = at(s, i * interval * 7 - s.getDay());
      let more = true;
      for (const wd of byday.length ? [...byday].sort() : [s.getDay()]) {
        if (!push(at(weekStart, wd))) more = false;
      }
      if (!more && weekStart > to) break;
    } else if (r.FREQ === "MONTHLY") {
      const d = new Date(s.getFullYear(), s.getMonth() + i * interval, s.getDate(), s.getHours(), s.getMinutes(), s.getSeconds());
      if (d.getDate() !== s.getDate()) continue;
      if (!push(d)) break;
    } else if (r.FREQ === "YEARLY") {
      const d = new Date(s.getFullYear() + i * interval, s.getMonth(), s.getDate(), s.getHours(), s.getMinutes(), s.getSeconds());
      if (!push(d)) break;
    } else {
      return [ev.start];
    }
  }
  return out;
}

/** Events that overlap [from, to], oldest first. Repeats are expanded; cancelled events are skipped. */
export function parseIcal(text: string, from: Date, to: Date): CalEvent[] {
  const raws: Raw[] = [];
  let cur: Raw | null = null;
  let start: Prop | undefined, end: Prop | undefined, dur: string | undefined, recId: Prop | undefined;
  for (const line of unfold(text)) {
    if (line === "BEGIN:VEVENT") {
      cur = { uid: "", title: "(No title)", start: new Date(NaN), end: new Date(NaN), allDay: false, exdates: [] };
      start = end = recId = undefined; dur = undefined;
      continue;
    }
    if (line === "END:VEVENT" && cur) {
      const s = start && parseDate(start);
      if (s) {
        cur.start = s.date; cur.allDay = s.allDay;
        const e = end && parseDate(end);
        cur.end = e ? e.date : new Date(s.date.getTime() + (dur ? parseDuration(dur) : s.allDay ? 86400000 : 0));
        if (recId) cur.recurrenceId = parseDate(recId)?.date.getTime();
        if (cur.status !== "CANCELLED") raws.push(cur);
      }
      cur = null;
      continue;
    }
    if (!cur) continue;
    const p = parseLine(line);
    if (!p) continue;
    switch (p.name) {
      case "UID": cur.uid = p.value; break;
      case "SUMMARY": cur.title = unescape(p.value) || "(No title)"; break;
      case "LOCATION": cur.location = unescape(p.value) || undefined; break;
      case "DESCRIPTION": cur.description = unescape(p.value) || undefined; break;
      case "STATUS": cur.status = p.value.toUpperCase(); break;
      case "DTSTART": start = p; break;
      case "DTEND": end = p; break;
      case "DURATION": dur = p.value; break;
      case "RECURRENCE-ID": recId = p; break;
      case "RRULE": cur.rrule = Object.fromEntries(p.value.split(";").map((kv) => kv.split("=") as [string, string])); break;
      case "EXDATE": for (const v of p.value.split(",")) { const d = parseDate({ ...p, value: v }); if (d) cur.exdates.push(d.date.getTime()); } break;
    }
  }
  // Edited single occurrences replace the matching occurrence of their series.
  const overridden = new Set(raws.filter((r) => r.recurrenceId != null).map((r) => `${r.uid}|${r.recurrenceId}`));
  const out: CalEvent[] = [];
  for (const ev of raws) {
    const length = ev.end.getTime() - ev.start.getTime();
    const starts = ev.recurrenceId != null ? [ev.start] : expand(ev, new Date(from.getTime() - length), to);
    for (const st of starts) {
      if (ev.exdates.includes(st.getTime()) || overridden.has(`${ev.uid}|${st.getTime()}`) && ev.recurrenceId == null) continue;
      const en = new Date(st.getTime() + length);
      if (en < from && st < from) continue;
      if (st > to) continue;
      out.push({ id: `${ev.uid}@${st.getTime()}`, title: ev.title, start: st, end: en, allDay: ev.allDay, location: ev.location, description: ev.description });
    }
  }
  return out.filter((e) => e.end >= from || e.start >= from).sort((a, b) => a.start.getTime() - b.start.getTime());
}
