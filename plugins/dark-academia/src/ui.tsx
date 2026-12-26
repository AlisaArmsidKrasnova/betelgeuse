import type { PluginContext } from "@betelgeuse/plugin-api";
import { Button, SettingRow, Switch } from "@betelgeuse/plugin-api/ui";
import { CalendarClock, Check, Library } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { daysLabel, fmtDate, fmtMinutes, urgency, useModel, type Config, type Deadline, type Model } from "./model";
import { useTimer, type Timer } from "./timer";

export type Env = { ctx: PluginContext; model: Model; timer: Timer; currentPage: () => { path: string; title: string } | null };

/** The flame, drawn for this plugin: the point is at (0, -27) and its base at (0, 0). */
const FLAME = "M0 0C-7.5-1.5-8.5-10-4-16.5C-2-19.5-.8-23 0-27C1.2-23 2.4-20.8 4.5-17.5C8.5-11 7.5-1.5 0 0Z";
const FLAME_CORE = "M0-.8C-3.6-1.8-4.2-6.5 0-12.5C4.2-6.5 3.6-1.8 0-.8Z";

/** A small line icon of a candle, for the sidebar, settings and menus. */
export function CandleIcon({ className = "size-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="7" y="11.5" width="10" height="9.5" rx="1.5" />
      <path d="M12 11.5V9.5" />
      <path d="M12 2.5c2.2 2.3 3 3.8 3 5a3 3 0 0 1-6 0c0-1.2.8-2.7 3-5z" />
    </svg>
  );
}

export function Candle({ fraction, lit, height = 120 }: { fraction: number; lit: boolean; height?: number }) {
  const W = 60;
  const H = 120; // viewBox height
  const wax = 14 + 62 * fraction; // never shorter than a stub
  const top = H - 10 - wax;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} height={height} width={(height * W) / H} aria-label="Candle" role="img" className="shrink-0 overflow-visible">
      <defs>
        <radialGradient id="sd-glow">
          <stop offset="0" stopColor="#f4a43a" stopOpacity="0.4" />
          <stop offset="1" stopColor="#f4a43a" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="sd-fire" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#e8741f" />
          <stop offset="1" stopColor="#f7c04a" />
        </linearGradient>
      </defs>
      {lit && <circle cx={W / 2} cy={top - 14} r="26" fill="url(#sd-glow)" className="sd-glow" />}
      {/* dish */}
      <rect x="9" y={H - 10} width="42" height="5" rx="2.5" fill="var(--c-brown-tag)" stroke="var(--c-brown-text)" strokeOpacity="0.5" strokeWidth="1" />
      {/* wax */}
      <rect x="19" y={top} width="22" height={wax} rx="2" fill="var(--c-yellow-tag)" stroke="var(--c-yellow-text)" strokeOpacity="0.55" strokeWidth="1" style={{ transition: "y 1s linear, height 1s linear" }} />
      <rect x="19" y={top} width="22" height="3" rx="1.5" fill="var(--c-yellow-text)" fillOpacity="0.25" />
      {/* wick, then the flame */}
      <rect x="29" y={top - 5} width="2" height="6" rx="1" fill="var(--ink)" fillOpacity="0.7" />
      {lit && (
        <g transform={`translate(${W / 2} ${top - 3}) scale(1.05)`}>
          <g className="sd-flame">
            <path d={FLAME} fill="url(#sd-fire)" />
            <path d={FLAME_CORE} fill="#fff3c8" fillOpacity="0.9" />
          </g>
        </g>
      )}
    </svg>
  );
}

const clock = (ms: number) => {
  const t = Math.ceil(ms / 1000);
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
};

/** Reads how long has been focused on a page, again whenever the timer changes. */
function useFocused(timer: Timer, path: string | undefined) {
  const [m, setM] = useState(0);
  const n = timer.snapshot();
  useEffect(() => void (path ? timer.minutesOn(path).then(setM) : setM(0)), [timer, path, n, timer.session === null]);
  return m;
}

/** The candle with its controls. `target` is the page the minutes are counted on (if any). */
export function FocusCard({ env, target, large, hideTarget }: { env: Env; target?: { path: string; title: string } | null; large?: boolean; hideTarget?: boolean }) {
  const { timer, model } = env;
  useTimer(timer);
  useModel(model);
  const [minutes, setMinutes] = useState(model.config.lengths[0]);
  const s = timer.session;
  const lit = s?.phase === "focus";
  const onBreak = s?.phase === "break";
  const focused = useFocused(timer, (s?.path ?? target?.path) || undefined);
  const lengths = model.config.lengths;
  const frac = s ? timer.fraction() : 1;
  const shown = target ?? env.currentPage();
  const mid = !model.config.showCandle; // no candle: everything sits in the middle of the card
  return (
    <div className={`flex items-center gap-5 overflow-hidden rounded-lg border border-line bg-raised ${large ? "p-5" : model.config.showCandle ? "px-5 py-4" : "px-5 py-3"}`}>
      {model.config.showCandle && <Candle fraction={onBreak ? 0 : frac} lit={!!lit} height={large ? 160 : 120} />}
      <div className={`min-w-0 flex-1 ${mid ? "text-center" : ""}`}>
        <div className="text-xs font-medium uppercase tracking-wide text-faint">{onBreak ? "Break" : lit ? "Focus" : "Candle timer"}</div>
        <div className={`${large ? "text-5xl" : "text-3xl"} font-semibold tabular-nums text-ink`}>{s ? clock(timer.remainingMs()) : `${String(minutes).padStart(2, "0")}:00`}</div>
        <div className="mt-0.5 truncate text-sm text-muted">
          {s?.title ? `On ${s.title}` : !s && shown && !hideTarget ? `On ${shown.title}` : onBreak ? "Rest your eyes." : "Not tied to a page."}
        </div>
        <div className={`mt-3 flex flex-wrap items-center gap-2 ${mid ? "justify-center" : ""}`}>
          {!s && (
            <>
              <div className="flex rounded-md bg-hover p-0.5">
                {lengths.map((l) => (
                  <button key={l} onClick={() => setMinutes(l)} className={`h-7 rounded px-2.5 text-sm tabular-nums ${minutes === l ? "bg-raised font-medium text-ink shadow-[var(--shadow-card)]" : "text-muted"}`}>
                    {l}
                  </button>
                ))}
              </div>
              <Button variant="primary" onClick={() => void timer.start(minutes, shown ?? undefined)}>
                Light the candle
              </Button>
            </>
          )}
          {s && (
            <Button onClick={() => void timer.stop()}>{onBreak ? "Skip break" : "Put it out"}</Button>
          )}
        </div>
        {focused > 0 && !hideTarget && <div className="mt-2 text-xs text-faint">{fmtMinutes(focused)} focused on {(s?.title ?? shown?.title) || "this page"} so far</div>}
      </div>
    </div>
  );
}

export function Tag({ color, children }: { color: string; children: ReactNode }) {
  return (
    <span className="shrink-0 rounded px-1.5 py-px text-xs" style={{ background: `var(--c-${color}-tag)`, color: `var(--c-${color}-text)` }}>
      {children}
    </span>
  );
}

export function DaysChip({ days }: { days: number }) {
  const c = urgency(days);
  return (
    <span className="shrink-0 rounded-full px-2 py-0.5 text-xs font-medium tabular-nums" style={{ background: `var(--c-${c}-bg)`, color: `var(--c-${c}-text)` }}>
      {daysLabel(days)}
    </span>
  );
}

export function DeadlineRows({ env, items, empty }: { env: Env; items: Deadline[]; empty: string }) {
  if (!items.length) return <div className="px-4 py-6 text-center text-sm text-faint">{empty}</div>;
  return (
    <div className="divide-y divide-line">
      {items.map((d) => (
        <div key={d.path} className="flex items-center gap-3 px-4 py-2">
          <button className="min-w-0 flex-1 truncate text-left text-sm text-ink hover:underline" onClick={() => env.ctx.workspace?.openPage(d.path)}>
            {d.title}
          </button>
          {d.tag && <span className="hidden shrink-0 @md:block"><Tag color={d.tag.color}>{d.tag.name}</Tag></span>}
          <span className="hidden w-24 shrink-0 text-right text-xs text-faint @lg:block">{fmtDate(d.due)}</span>
          <span className="flex shrink-0 justify-end @md:w-28">
            <DaysChip days={d.days} />
          </span>
        </div>
      ))}
    </div>
  );
}

export function DeadlinesCard({ env, limit = 6 }: { env: Env; limit?: number }) {
  const m = useModel(env.model);
  const items = m.upcoming();
  return (
    <div className="@container overflow-hidden rounded-lg border border-line bg-raised">
      <div className="flex items-center gap-2 border-b border-line py-2.5 pr-10 pl-4">
        <CalendarClock size={15} className="text-faint" />
        <span className="text-sm font-medium text-ink">Deadlines</span>
        {m.dbTitle && <span className="hidden truncate text-xs text-faint @md:inline">from {m.dbTitle}</span>}
        <button className="ml-auto text-xs text-muted hover:text-ink" onClick={() => env.ctx.settings.open()}>
          Settings
        </button>
      </div>
      <DeadlineRows env={env} items={items.slice(0, limit)} empty={m.resolved.db ? "Nothing coming up. Enjoy the calm." : "No table with a date column found. Choose one in Settings."} />
      {items.length > limit && <div className="border-t border-line px-4 py-2 text-xs text-faint">and {items.length - limit} more later</div>}
    </div>
  );
}

/** The Study desk tab: the candle and the next deadlines side by side. */
export function DeskView({ env }: { env: Env }) {
  return (
    <div className="flex-1 overflow-y-auto">
      <div className="mx-auto max-w-4xl px-8 py-10">
        <h1 className="text-3xl font-bold text-ink">Study desk</h1>
        <p className="mt-1 text-sm text-muted">Light the candle for a focused stretch, and keep an eye on what is due.</p>
        <div className="mt-6 grid gap-5 lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)]">
          <FocusCard env={env} large hideTarget target={null} />
          <DeadlinesCard env={env} limit={8} />
        </div>
        <FocusTotals timer={env.timer} />
        <p className="mt-6 text-xs text-faint">Tip: type /candle or /deadlines on any page to put these into its text.</p>
      </div>
    </div>
  );
}

/** Focus time today and this week, under the timer on the Study desk tab. */
function FocusTotals({ timer }: { timer: Timer }) {
  const n = timer.snapshot();
  const [t, setT] = useState<{ today: number; week: number; undated: number; general: number } | null>(null);
  useEffect(() => void timer.totals().then(setT), [timer, n, timer.session === null]);
  if (!t) return null;
  return (
    <div className="mt-5 rounded-lg border border-line bg-raised px-5 py-3 text-sm text-muted">
      <span className="text-ink">Focused today</span> <span className="font-medium tabular-nums text-ink">{fmtMinutes(t.today)}</span>
      <span className="mx-3 text-faint">·</span>
      <span className="text-ink">This week</span> <span className="font-medium tabular-nums text-ink">{fmtMinutes(t.week)}</span>
      {t.general > 0 && <span className="ml-3 text-xs text-faint">({fmtMinutes(t.general)} in all not tied to a page)</span>}
      {t.undated > 0 && <div className="mt-1 text-xs text-faint">{fmtMinutes(t.undated)} counted before dates were kept are not in these totals.</div>}
    </div>
  );
}

/** The strip under a page's properties: days left, and a candle for this page. */
export function PageStrip({ env, path, title, candle }: { env: Env; path: string; title: string; candle: boolean }) {
  const m = useModel(env.model);
  useTimer(env.timer);
  const d = m.forPage(path);
  const showDeadline = d && !d.done;
  const focused = useFocused(env.timer, path);
  // The candle also shows here while it is burning for this page, however it was lit.
  const markerRef = useRef<HTMLSpanElement>(null);
  const hasBlock = () => {
    // A candle block in the page's text already shows the timer: no second card then.
    for (let x: Element | null = markerRef.current; x; x = x.parentElement) {
      if (x.querySelectorAll("[data-sd-page]").length > 1) return false;
      if (x.querySelector('.sd-embed[data-sd-embed="candle"]')) return true;
    }
    return false;
  };
  const here = env.timer.session?.path === path && !hasBlock();
  const marker = <span hidden ref={markerRef} data-sd-page={path} data-sd-title={title} />;
  if (!showDeadline && !candle && !here) return marker;
  const focusHere = async () => {
    const s = env.timer.session;
    if (s && s.path !== path) {
      const left = s.title ? ` on ${s.title}` : "";
      await env.timer.stop();
      env.ctx.ui.toast(`Candle moved here. The one${left} was put out first and its minutes counted.`);
    }
    await env.timer.start(m.config.lengths[0], { path, title });
  };
  return (
    <div className="mt-3 space-y-2">
      {marker}
      {showDeadline && (
        <div className="flex items-center gap-2 text-sm">
          <CalendarClock size={15} className="text-faint" />
          <DaysChip days={d.days} />
          <span className="text-muted">due {fmtDate(d.due)}</span>
          {!candle && !here && (
            <button className="ml-2 flex items-center gap-1.5 rounded-md px-2 py-0.5 text-muted hover:bg-hover" onClick={() => void focusHere()}>
              <CandleIcon className="size-3.5" /> Focus on this {focused > 0 && <span className="text-faint">· {fmtMinutes(focused)} so far</span>}
            </button>
          )}
        </div>
      )}
      {(candle || here) && <FocusCard env={env} target={{ path, title }} />}
    </div>
  );
}

const selectCls = "h-8 max-w-60 rounded-md border border-line bg-surface px-2 text-sm text-ink outline-none focus:border-[var(--accent)]";

export function SettingsScreen({ env }: { env: Env }) {
  const { ctx, model } = env;
  const m = useModel(model);
  const [dbs, setDbs] = useState<{ path: string; title: string }[]>([]);
  const [schema, setSchema] = useState<{ name: string; type: string; options?: { name: string }[] }[]>([]);
  useEffect(() => void ctx.workspace?.listPages().then((p) => setDbs(p.filter((x) => x.kind === "database"))), [ctx]);
  const db = m.resolved.db;
  useEffect(() => void (db ? ctx.workspace?.databaseSchema(db).then(setSchema) : setSchema([])), [ctx, db]);
  const dates = schema.filter((p) => p.type === "date");
  const statuses = schema.filter((p) => p.type === "status" || p.type === "select");
  const c: Config = m.config;
  return (
    <div>
      <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-faint">Deadlines</h3>
      <SettingRow label="Table" hint="Which table holds your deadlines. Add them there as you do now.">
        <select className={selectCls} value={db ?? ""} onChange={(e) => void model.save({ db: e.target.value || null, dateProp: null, statusProp: null, doneValues: [] })}>
          {dbs.map((d) => (
            <option key={d.path} value={d.path}>
              {d.title}
            </option>
          ))}
        </select>
      </SettingRow>
      <SettingRow label="Date column" hint="The column that says when something is due.">
        <select className={selectCls} value={m.resolved.dateProp ?? ""} onChange={(e) => void model.save({ dateProp: e.target.value })}>
          {dates.map((p) => (
            <option key={p.name}>{p.name}</option>
          ))}
        </select>
      </SettingRow>
      <SettingRow label="Status column" hint="Finished rows are left out of the counter.">
        <select className={selectCls} value={m.resolved.statusProp ?? ""} onChange={(e) => void model.save({ statusProp: e.target.value || null, doneValues: [] })}>
          <option value="">None</option>
          {statuses.map((p) => (
            <option key={p.name}>{p.name}</option>
          ))}
        </select>
      </SettingRow>
      <h3 className="mb-1 mt-6 text-xs font-semibold uppercase tracking-wide text-faint">Candle timer</h3>
      <SettingRow label="Show the candle" hint="Off: only the countdown, without the candle picture.">
        <Switch checked={c.showCandle} onChange={(v: boolean) => void model.save({ showCandle: v })} label="Show the candle" />
      </SettingRow>
      <SettingRow label="Short and long candle" hint="Minutes for the two buttons.">
        <div className="flex items-center gap-2 text-sm text-muted">
          {[0, 1].map((i) => (
            <input
              key={i}
              type="number"
              min={1}
              max={180}
              value={c.lengths[i]}
              onChange={(e) => {
                const l: [number, number] = [...c.lengths];
                l[i] = Math.max(1, Math.min(180, Number(e.target.value) || 1));
                void model.save({ lengths: l });
              }}
              className="h-8 w-16 rounded-md border border-line bg-surface px-2 text-sm text-ink outline-none focus:border-[var(--accent)]"
            />
          ))}
        </div>
      </SettingRow>
      <SettingRow label="Break after a candle" hint="Minutes. Zero skips the break.">
        <input type="number" min={0} max={60} value={c.breakMinutes} onChange={(e) => void model.save({ breakMinutes: Math.max(0, Math.min(60, Number(e.target.value) || 0)) })} className="h-8 w-16 rounded-md border border-line bg-surface px-2 text-sm text-ink outline-none focus:border-[var(--accent)]" />
      </SettingRow>
      <SettingRow label={`Write focus time into the page`} hint={`Adds up the minutes in a "Focus minutes" property on the page you focused on, so your tables can total them. Minutes are added when the candle is put out or burns down, not while it burns, and only for time tied to a page. The value is saved in the page itself, but a table shows it only once it has a column called "Focus minutes" (type Number): open any row and choose "Add a property". This changes your notes. Off: the minutes stay in the plugin's own data and are still shown on the page.`}>
        <Switch checked={c.saveToPage} onChange={(v: boolean) => void model.save({ saveToPage: v })} label="Write focus time into the page" />
      </SettingRow>
      <p className="mt-6 text-xs text-faint">
        The timer shows messages inside Betelgeuse; it can't send system notifications.
      </p>
    </div>
  );
}

export const Check2 = Check;

/** The "Study desk" icon in the left panel: a small blinking dot sits on it while a candle is burning (not during a break). */
export function DeskIcon({ timer }: { timer: Timer }) {
  useTimer(timer);
  const s = timer.session;
  const burning = !!s && s.phase === "focus" && timer.remainingMs() > 0;
  return (
    <span style={{ position: "relative", display: "inline-flex" }}>
      <Library size={15} />
      {burning && <span className="sd-dot" role="img" aria-label="Candle burning" />}
    </span>
  );
}
