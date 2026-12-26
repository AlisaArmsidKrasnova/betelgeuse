import type { PluginContext } from "@betelgeuse/plugin-api";
import { useSyncExternalStore } from "react";
import { FOCUS_PROP, type Model } from "./model";

export type Session = {
  phase: "focus" | "break";
  /** Wall-clock times, so the candle stays right across tab switches, restarts and sleep. */
  startedAt: number;
  durationMs: number;
  path?: string;
  title?: string;
};

const KEY = "session";
/** Key for focus time that is not tied to a page. */
export const GENERAL = "General";
type FocusData = { focus?: Record<string, number>; log?: { t: number; m: number; p: string }[] };

/** One timer for the whole plugin. Its state lives on this computer, so a restart picks it up again. */
export class Timer {
  session: Session | null = null;
  private listeners = new Set<() => void>();
  private n = 0;
  private gone = false;
  constructor(private ctx: PluginContext, private model: Model) {
    ctx.subscriptions.push({ dispose: () => void (this.gone = true) });
  }

  subscribe = (fn: () => void) => (this.listeners.add(fn), () => void this.listeners.delete(fn));
  snapshot = () => this.n;
  private emit() {
    this.n++;
    this.listeners.forEach((l) => l());
  }

  async init() {
    this.session = (await this.ctx.storage.local.get<{ session?: Session | null }>()).session ?? null;
    const id = setInterval(() => void this.tick(), 1000);
    this.ctx.subscriptions.push({ dispose: () => clearInterval(id) });
    await this.tick(true);
    this.emit();
  }

  remainingMs(now = Date.now()) {
    return this.session ? Math.max(0, this.session.startedAt + this.session.durationMs - now) : 0;
  }
  /** 1 when freshly lit, 0 when burnt out. */
  fraction(now = Date.now()) {
    return this.session ? this.remainingMs(now) / this.session.durationMs : 0;
  }

  async persist() {
    // Merged update: the same local storage also holds the look and text size.
    await this.ctx.storage.local.update<Record<string, unknown>>((d) => ({ ...d, session: this.session }));
  }

  async start(minutes: number, target?: { path: string; title: string }) {
    this.session = { phase: "focus", startedAt: Date.now(), durationMs: minutes * 60000, ...target };
    await this.persist();
    this.emit();
  }

  /** Puts the candle out early; the minutes already burnt still count. */
  async stop() {
    const s = this.session;
    if (!s) return;
    this.session = null;
    await this.persist();
    this.emit();
    if (s.phase === "focus") {
      const minutes = Math.floor(Math.min(Date.now() - s.startedAt, s.durationMs) / 60000);
      if (minutes >= 1) await this.credit(s, minutes);
      this.ctx.ui.toast(minutes >= 1 ? `Candle put out. ${minutes} min counted${s.path ? "" : " under General"}.` : "Candle put out.");
    }
  }

  private async tick(startup = false) {
    const s = this.session;
    if (!s) return;
    if (Date.now() < s.startedAt + s.durationMs) return this.emit();
    if (s.phase === "focus") {
      const minutes = Math.round(s.durationMs / 60000);
      await this.credit(s, minutes);
      const brk = this.model.config.breakMinutes;
      this.session = brk > 0 ? { phase: "break", startedAt: s.startedAt + s.durationMs, durationMs: brk * 60000 } : null;
      this.ctx.ui.toast(`${startup ? "While the app was closed, the candle burnt down. " : "The candle has burnt down. "}${minutes} min focused${s.title ? ` on ${s.title}` : ""}.${brk ? ` Take a ${brk} min break.` : ""}`);
      // A break that also ended while the app was closed is simply over.
      if (this.session && Date.now() >= this.session.startedAt + this.session.durationMs) this.session = null;
    } else {
      this.session = null;
      if (!startup) this.ctx.ui.toast("Break over. Ready when you are.");
    }
    await this.persist();
    this.emit();
  }

  /**
   * Adds minutes to the plugin's own data (a running total per page, plus a dated entry for the totals) and,
   * if switched on, to the page's property. Time that is not tied to a page is kept under "General".
   */
  private async credit(s: Session, minutes: number) {
    const key = s.path ?? GENERAL;
    await this.ctx.storage.workspace.update<FocusData>((d) => ({
      ...d,
      focus: { ...d.focus, [key]: (d.focus?.[key] ?? 0) + minutes },
      log: [...(d.log ?? []), { t: s.startedAt, m: minutes, p: key }],
    }));
    if (s.path && this.model.config.saveToPage && this.ctx.workspace?.setProperties) void this.writeProperty(s.path, minutes);
    this.emit();
  }

  /**
   * Writes the page's "Focus minutes" and then checks it stuck. A page that is open and being typed in keeps its own copy of
   * the properties and writes that copy back when it saves, which can wipe a property added from outside, so the value is
   * checked for a few seconds and written again if it went missing. The page text is never touched: only the property changes.
   */
  private async writeProperty(path: string, minutes: number) {
    const ws = this.ctx.workspace;
    if (!ws?.setProperties) return;
    try {
      const before = await ws.readPage(path);
      const target = (Number(before.properties[FOCUS_PROP]) || 0) + minutes;
      let stable = 0;
      for (let i = 0; i < 12 && stable < 2 && !this.gone; i++) {
        const page = await ws.readPage(path);
        if (Number(page.properties[FOCUS_PROP]) === target) stable++;
        else {
          stable = 0;
          await ws.setProperties(path, { [FOCUS_PROP]: target });
        }
        await new Promise((r) => setTimeout(r, 2000));
      }
    } catch {
      /* the page may have been moved or deleted meanwhile */
    }
  }

  async minutesOn(path: string) {
    return (await this.ctx.storage.workspace.get<FocusData>()).focus?.[path] ?? 0;
  }

  /**
   * Focus minutes today and this week (local time, the week starts on Monday). A stretch that crosses midnight is split:
   * the minutes burnt before midnight count for the first day, the rest for the next. `undated` is time counted before
   * dates were recorded; it is in no total.
   */
  async totals(now = Date.now()) {
    const d = await this.ctx.storage.workspace.get<FocusData>();
    const n = new Date(now);
    const day = new Date(n.getFullYear(), n.getMonth(), n.getDate()).getTime();
    const week = new Date(n.getFullYear(), n.getMonth(), n.getDate() - ((n.getDay() + 6) % 7)).getTime();
    const within = (from: number) =>
      Math.round((d.log ?? []).reduce((sum, e) => sum + Math.max(0, Math.min(e.t + e.m * 60000, now) - Math.max(e.t, from)), 0) / 60000);
    const dated = (d.log ?? []).reduce((x, e) => x + e.m, 0);
    const all = Object.values(d.focus ?? {}).reduce((x, m) => x + m, 0);
    return { today: within(day), week: within(week), undated: Math.max(0, all - dated), general: d.focus?.[GENERAL] ?? 0 };
  }
}

export function useTimer(timer: Timer) {
  useSyncExternalStore(timer.subscribe, timer.snapshot);
  return timer;
}
