/**
 * Google Calendar: your upcoming events, read from a calendar's "secret address in iCal format".
 * View only. The address is a secret (anyone with it can read the calendar), so it is kept in
 * `storage.local`, on this computer, and never in the workspace that syncs with git.
 */
import { definePlugin, type PluginContext } from "@betelgeuse/plugin-api";
import { Button, EmptyState, SettingRow, TextInput } from "@betelgeuse/plugin-api/ui";
import { useCallback, useEffect, useState } from "react";
import { parseIcal, type CalEvent } from "./ical";
import "./styles.css";

const HOST = "calendar.google.com";
const DAYS_AHEAD = 30;

type Local = { url?: string };

/** Accepts only a Google Calendar iCal address, so the plugin never fetches anywhere else. */
export function validAddress(raw: string): string | null {
  try {
    const u = new URL(raw.trim());
    return u.protocol === "https:" && u.hostname === HOST && u.pathname.endsWith(".ics") ? u.toString() : null;
  } catch {
    return null;
  }
}

async function load(ctx: PluginContext, url: string): Promise<CalEvent[]> {
  let res: Response;
  try {
    res = await ctx.http!.fetch(url);
  } catch {
    throw new Error("Couldn't reach Google Calendar. Check your connection and the address.");
  }
  if (!res.ok) throw new Error(`Google Calendar answered ${res.status}. The address may have been reset.`);
  const from = new Date();
  from.setHours(0, 0, 0, 0);
  return parseIcal(await res.text(), from, new Date(from.getTime() + DAYS_AHEAD * 86400000));
}

const dayKey = (d: Date) => d.toDateString();
const dayLabel = (d: Date) => d.toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });
const timeLabel = (e: CalEvent) =>
  e.allDay ? "All day" : `${e.start.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })} – ${e.end.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}`;

function Agenda({ ctx }: { ctx: PluginContext }) {
  const [events, setEvents] = useState<CalEvent[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [hasUrl, setHasUrl] = useState(true);

  const refresh = useCallback(async () => {
    const { url } = await ctx.storage.local.get<Local>();
    setHasUrl(!!url);
    if (!url) return setEvents(null);
    setBusy(true);
    setError("");
    try {
      setEvents(await load(ctx, url));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }, [ctx]);
  useEffect(() => void refresh(), [refresh]);

  if (!hasUrl)
    return (
      <EmptyState icon={<span>📅</span>} title="Connect your calendar">
        Paste your calendar's secret iCal address in settings.
        <div className="mt-3"><Button onClick={() => ctx.settings.open()}>Open settings</Button></div>
      </EmptyState>
    );

  const groups = new Map<string, CalEvent[]>();
  for (const e of events ?? []) groups.set(dayKey(e.start), [...(groups.get(dayKey(e.start)) ?? []), e]);

  return (
    <div className="mx-auto max-w-2xl p-6">
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-lg font-semibold">Upcoming events</h1>
        <Button onClick={() => void refresh()} disabled={busy}>{busy ? "Loading…" : "Refresh"}</Button>
      </div>
      {error && <div className="mb-4 text-sm text-red-500">{error}</div>}
      {events && events.length === 0 && !error && <div className="text-sm text-faint">Nothing in the next {DAYS_AHEAD} days.</div>}
      {[...groups].map(([key, list]) => (
        <section key={key} className="mb-5">
          <h2 className="mb-1 text-xs font-medium uppercase tracking-wide text-faint">{dayLabel(list[0].start)}</h2>
          {list.map((e) => (
            <div key={e.id} className="gcal-event rounded-md px-2 py-1.5">
              <div className="text-sm">{e.title}</div>
              <div className="text-xs text-faint">{timeLabel(e)}{e.location ? ` · ${e.location}` : ""}</div>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}

function Settings({ ctx }: { ctx: PluginContext }) {
  const [url, setUrl] = useState("");
  const [msg, setMsg] = useState("");
  useEffect(() => void ctx.storage.local.get<Local>().then((s) => setUrl(s.url ?? "")), [ctx]);
  const save = async () => {
    if (!url.trim()) { await ctx.storage.local.set({}); return setMsg("Disconnected."); }
    const ok = validAddress(url);
    if (!ok) return setMsg("That isn't a Google Calendar iCal address. It starts with https://calendar.google.com/calendar/ical/ and ends in .ics.");
    await ctx.storage.local.set({ url: ok });
    setMsg("Saved on this computer only.");
  };
  return (
    <>
      <SettingRow
        label="Secret address in iCal format"
        hint="In Google Calendar: Settings → your calendar → Integrate calendar. Anyone with this address can read the calendar. It stays on this computer and is never synced or sent anywhere except to Google."
      >
        <TextInput type="password" value={url} placeholder="https://calendar.google.com/calendar/ical/…/basic.ics" onChange={(e) => setUrl(e.target.value)} onBlur={() => void save()} />
      </SettingRow>
      {msg && <div className="text-xs text-faint">{msg}</div>}
    </>
  );
}

export const { activate } = definePlugin({
  activate(ctx: PluginContext) {
    ctx.views.register("agenda", { title: "Calendar", icon: <span>📅</span>, component: () => <Agenda ctx={ctx} /> });
    ctx.sidebar.register({ id: "agenda", title: "Calendar", icon: <span>📅</span>, view: "agenda" });
    ctx.settings.register({ title: "Google Calendar", icon: <span>📅</span>, component: () => <Settings ctx={ctx} /> });
    ctx.commands.register({ id: "open", title: "Open Google Calendar agenda", run: () => ctx.views.open("agenda") });
  },
});
