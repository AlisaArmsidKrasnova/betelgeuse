import type { PluginContext } from "@betelgeuse/plugin-api";
import { useEffect, useState } from "react";

export type Config = {
  /** Path of the database that holds the deadlines, or null to pick one automatically. */
  db: string | null;
  dateProp: string | null;
  statusProp: string | null;
  /** Rows whose status is one of these are finished and left out. */
  doneValues: string[];
  /** Also write focus minutes into a property on the page (visible in tables, and in the notes). */
  saveToPage: boolean;
  lengths: [number, number];
  breakMinutes: number;
  /** false: only the countdown, without the candle. */
  showCandle: boolean;
};

export const DEFAULTS: Config = { db: null, dateProp: null, statusProp: null, doneValues: [], saveToPage: false, lengths: [25, 50], breakMinutes: 5, showCandle: true };
export const FOCUS_PROP = "Focus minutes";

export type Deadline = { path: string; title: string; due: Date; days: number; done: boolean; tag?: { name: string; color: string } };

type Schema = Awaited<ReturnType<NonNullable<PluginContext["workspace"]>["databaseSchema"]>>;

/** Shared, so every widget and panel sees the same settings and deadlines. */
export class Model {
  config: Config = DEFAULTS;
  deadlines: Deadline[] = [];
  dbTitle = "";
  resolved: { db: string | null; dateProp: string | null; statusProp: string | null } = { db: null, dateProp: null, statusProp: null };
  private listeners = new Set<() => void>();
  private tick = 0;
  constructor(private ctx: PluginContext) {}

  subscribe = (fn: () => void) => (this.listeners.add(fn), () => void this.listeners.delete(fn));
  version = () => this.tick;
  private emit() {
    this.tick++;
    this.listeners.forEach((l) => l());
  }

  async init() {
    this.config = { ...DEFAULTS, ...(await this.ctx.storage.workspace.get<{ config?: Partial<Config> }>()).config };
    await this.refresh();
    const sub = this.ctx.workspace?.onChange(() => void this.refresh());
    if (sub) this.ctx.subscriptions.push(sub);
  }

  async save(patch: Partial<Config>) {
    this.config = { ...this.config, ...patch };
    await this.ctx.storage.workspace.update<Record<string, unknown>>((d) => ({ ...d, config: this.config }));
    await this.refresh();
  }

  /** Finds the deadlines table: the one chosen in settings, else the first database with a date column. */
  async refresh() {
    const ws = this.ctx.workspace;
    if (!ws) return;
    try {
      const pages = await ws.listPages();
      const dbs = pages.filter((p) => p.kind === "database");
      let db = this.config.db && dbs.find((d) => d.path === this.config.db) ? this.config.db : null;
      let schema: Schema = [];
      if (db) schema = await ws.databaseSchema(db);
      else {
        const sorted = [...dbs].sort((a, b) => Number(/assign|deadline|task|homework/i.test(b.title)) - Number(/assign|deadline|task|homework/i.test(a.title)));
        for (const d of sorted) {
          const s = await ws.databaseSchema(d.path);
          if (s.some((p) => p.type === "date")) (db = d.path), (schema = s);
          if (db) break;
        }
      }
      if (!db) return this.set([], { db: null, dateProp: null, statusProp: null }, "");
      const dateProp = schema.find((p) => p.name === this.config.dateProp && p.type === "date")?.name ?? schema.find((p) => p.type === "date" && /due|deadline/i.test(p.name))?.name ?? schema.find((p) => p.type === "date")?.name ?? null;
      const status = schema.find((p) => p.name === this.config.statusProp) ?? schema.find((p) => p.type === "status") ?? null;
      const statusProp = status?.name ?? null;
      const doneValues = this.config.doneValues.length ? this.config.doneValues : (status?.options ?? []).filter((o) => /done|complete|finished|submitted/i.test(o.name)).map((o) => o.name);
      const tagProp = schema.find((p) => p.type === "select" && p.name !== statusProp);
      const rows = dateProp ? await ws.databaseRows(db) : [];
      const today = startOfDay(new Date());
      const out: Deadline[] = [];
      for (const r of rows) {
        const due = parseDate(r.properties[dateProp!]);
        if (!due) continue;
        const sv = statusProp ? r.properties[statusProp] : null;
        const tv = tagProp ? r.properties[tagProp.name] : null;
        out.push({
          path: r.path,
          title: r.title,
          due,
          days: Math.round((startOfDay(due).getTime() - today.getTime()) / 86400000),
          done: typeof sv === "boolean" ? sv : doneValues.includes(String(sv ?? "")),
          tag: typeof tv === "string" && tv ? { name: tv, color: tagProp!.options?.find((o) => o.name === tv)?.color ?? "gray" } : undefined,
        });
      }
      out.sort((a, b) => a.due.getTime() - b.due.getTime());
      this.set(out, { db, dateProp, statusProp }, dbs.find((d) => d.path === db)?.title ?? "");
    } catch (e) {
      this.ctx.log("deadlines failed", e);
    }
  }

  private set(d: Deadline[], resolved: Model["resolved"], dbTitle: string) {
    this.deadlines = d;
    this.resolved = resolved;
    this.dbTitle = dbTitle;
    this.emit();
  }

  /** Not-yet-finished deadlines, soonest first (overdue ones included). */
  upcoming = () => this.deadlines.filter((d) => !d.done);
  forPage = (path: string) => this.deadlines.find((d) => d.path === path);
}

export function useModel(model: Model) {
  const [, setN] = useState(0);
  useEffect(() => model.subscribe(() => setN((n) => n + 1)), [model]);
  return model;
}

export const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

export function parseDate(v: unknown): Date | null {
  if (v instanceof Date) return v;
  if (typeof v === "object" && v && "start" in v) return parseDate((v as { start: unknown }).start);
  if (typeof v !== "string" || !v) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v);
  if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
  const d = new Date(v);
  return isNaN(+d) ? null : d;
}

/** "6 days left", "Tomorrow", "Due today", "2 days overdue". */
export function daysLabel(days: number) {
  if (days < -1) return `${-days} days overdue`;
  if (days === -1) return "1 day overdue";
  if (days === 0) return "Due today";
  if (days === 1) return "Tomorrow";
  return `${days} days left`;
}

/** The colour that shows how urgent it is: red when due or late, orange within three days. */
export const urgency = (days: number) => (days <= 0 ? "red" : days <= 3 ? "orange" : days <= 7 ? "yellow" : "gray");

export const fmtDate = (d: Date) => d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
export const fmtMinutes = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h ${m % 60 ? `${m % 60} min` : ""}`.trim() : `${m} min`);
