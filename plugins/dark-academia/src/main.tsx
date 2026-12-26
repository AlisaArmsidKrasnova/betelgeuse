import { definePlugin, type PluginContext } from "@betelgeuse/plugin-api";
import { SettingRow, Switch } from "@betelgeuse/plugin-api/ui";
import { startPicker } from "./picker";
import { useEffect, useState } from "react";
import { CalendarClock, Library } from "lucide-react";
import { KINDS, insertKind, pageAt, startEmbeds } from "./embed";
import { Model } from "./model";
import { Timer } from "./timer";
import { CandleIcon, DeskIcon, DeskView, PageStrip, SettingsScreen, type Env } from "./ui";
import "./styles.css";
import "./game-icons.css";
import "./desk.css";

/** The page property that switches the candle strip at the top of a page on. */
const CANDLE_PROP = "Candle timer";

const LOOKS = [
  { id: "library", label: "Library", hint: "Espresso and brass (dark)" },
  { id: "greenhouse", label: "Greenhouse", hint: "Forest green and gold (dark)" },
  { id: "parchment", label: "Parchment", hint: "Aged paper with a dark sidebar (light)" },
  { id: "off", label: "Off", hint: "Use the app's own palette" },
];

const SIZES = [
  { id: "small", label: "Small" },
  { id: "medium", label: "Medium (default)" },
  { id: "large", label: "Large" },
  { id: "xlarge", label: "Extra large" },
];

type Saved = { look?: string; size?: string; gameIcons?: boolean };

// The chosen look lives in a data attribute on <html>; the stylesheet does the rest.
const applySize = (size: string) => {
  document.documentElement.dataset.academiaSize = size;
};
const apply = (look: string) => {
  if (look === "off") delete document.documentElement.dataset.academia;
  else document.documentElement.dataset.academia = look;
};

export const { activate, deactivate } = definePlugin({
  async activate(ctx: PluginContext) {
    // Saved on this computer only, so each device can have its own look.
    const store = ctx.storage.local;
    const saved = await store.get<Saved>();
    apply(saved.look ?? "library");
    applySize(saved.size ?? "medium");

    // The page that is open (the icon menu changes this page's icon).
    let currentPath: string | null = null;
    ctx.pagePanels.register({
      id: "current-page",
      component: ({ page }) => {
        currentPath = page.path;
        return null;
      },
    });
    let stopPicker: (() => void) | null = null;
    const setGameIcons = (on: boolean) => {
      stopPicker?.();
      stopPicker = on
        ? startPicker({
            currentPath: () => currentPath,
            setIcon: (path, icon) => ctx.workspace!.setProperties(path, { icon }),
            toast: (msg) => ctx.ui.toast(msg),
          })
        : null;
    };
    setGameIcons(saved.gameIcons ?? false);
    ctx.subscriptions.push({ dispose: () => stopPicker?.() });

    // ---- Study desk (candle timer and deadline counter) ----
    // If the separate "Study Desk" plugin is also on, it was here first or will be: only one copy may run.
    const w = window as any;
    let desk: Env | null = null;
    let deskConflict = !!w.__sd && !w.__sd.merged;
    if (!deskConflict) {
      const model = new Model(ctx);
      const timer = new Timer(ctx, model);
      await model.init();
      await timer.init();
      let current: { path: string; title: string } | null = null;
      const env: Env = { ctx, model, timer, currentPage: () => pageAt(document.querySelector(".ProseMirror-focused")) ?? current };
      desk = env;
      const mine = { env, merged: true };
      w.__sd = mine;
      // Everything the desk registers is remembered, so it can be taken away again if the separate plugin turns out to be running.
      const reg: { dispose(): void }[] = [];
      const wrap = (kind: "views" | "sidebar" | "pagePanels" | "commands") => ({
        register: (...a: any[]) => {
          const d = (ctx as any)[kind].register(...a);
          reg.push(d);
          return d;
        },
      });
      const T = { views: wrap("views"), sidebar: wrap("sidebar"), pagePanels: wrap("pagePanels"), commands: wrap("commands") };
      T.views.register("desk", { title: "Study desk", icon: <Library size={15} />, component: () => <DeskView env={env} /> });
      T.sidebar.register({ id: "desk", title: "Study desk", icon: <DeskIcon timer={timer} />, view: "desk" });
      T.pagePanels.register({
        id: "strip",
        component: ({ page }: { page: import("@betelgeuse/plugin-api").PageInfo }) => {
          useEffect(() => {
            current = { path: page.path, title: page.title };
            return () => void (current?.path === page.path && (current = null));
          }, [page.path, page.title]);
          return <PageStrip env={env} path={page.path} title={page.title} candle={!!page.properties[CANDLE_PROP]} />;
        },
      });
      T.commands.register({ id: "start", title: "Start focus (light the candle)", run: () => void timer.start(model.config.lengths[0], current ?? undefined) });
      T.commands.register({ id: "stop", title: "Put out the candle", run: () => void timer.stop() });
      T.commands.register({ id: "open", title: "Open Study desk", run: () => ctx.views.open("desk") });
      T.commands.register({
        id: "page-candle-on",
        title: "Add candle timer to the top of this page",
        run: async () => (current ? ctx.workspace?.setProperties(current.path, { [CANDLE_PROP]: true }) : ctx.ui.toast("Open a page first.")),
      });
      T.commands.register({
        id: "page-candle-off",
        title: "Remove candle timer from the top of this page",
        run: async () => (current ? ctx.workspace?.setProperties(current.path, { [CANDLE_PROP]: null }) : undefined),
      });
      for (const k of KINDS) {
        T.commands.register({ id: `insert-${k.lang}`, title: `Insert ${k.title.toLowerCase()} here in the text`, run: () => void (insertKind(k, false) || ctx.ui.toast("Click into a page's text first.")) });
      }
      const stopEmbeds = startEmbeds(env);
      ctx.subscriptions.push({ dispose: stopEmbeds });
      // The old plugin may load after this one and take over the shared slot: then it keeps running and this copy steps aside.
      setTimeout(() => {
        if (w.__sd !== mine) {
          deskConflict = true;
          desk = null;
          stopEmbeds();
          reg.forEach((d) => d.dispose());
        }
      }, 2500);
    }

    ctx.settings.register({
      title: "Dark Academia",
      // Lucide's "feather" (ISC licence), drawn the same way as the app's own menu icons.
      icon: (
        <svg xmlns="http://www.w3.org/2000/svg" width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          <path d="M14.086 18.412A2 2 0 0 1 12.67 19H5v-7.672a2 2 0 0 1 .586-1.414L11.75 3.75a6 6 0 1 1 8.49 8.49zM16 8L2 22m15.488-7H9" />
        </svg>
      ),
      component: () => {
        const [look, setLook] = useState("library");
        const [size, setSize] = useState("medium");
        const [games, setGames] = useState(false);
        useEffect(
          () =>
            void store.get<Saved>().then((s) => {
              setLook(s.look ?? "library");
              setSize(s.size ?? "medium");
              setGames(s.gameIcons ?? false);
            }),
          [],
        );
        const pick = (id: string) => {
          setLook(id);
          apply(id);
          void store.update<Saved>((d) => ({ ...d, look: id }));
        };
        const pickSize = (id: string) => {
          setSize(id);
          applySize(id);
          void store.update<Saved>((d) => ({ ...d, size: id }));
        };
        return (
          <>
          <SettingRow label="Look" hint="Applies at once, in any of the app's light or dark settings.">
            <select className="h-8 rounded-md border border-line bg-raised px-2 text-sm text-ink" value={look} onChange={(e) => pick(e.target.value)}>
              {LOOKS.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.label}: {l.hint}
                </option>
              ))}
            </select>
          </SettingRow>
          <SettingRow label="Text size" hint="Scales all text: pages, tables and the sidebar. Try Large on a big or distant screen.">
            <select className="h-8 rounded-md border border-line bg-raised px-2 text-sm text-ink" value={size} onChange={(e) => pickSize(e.target.value)}>
              {SIZES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </SettingRow>
          <SettingRow label="Add Game icons" hint="Adds a Game tab to the icon menu (next to Emoji, Icons and Upload) with fantasy-themed icons from game-icons.net (CC BY 3.0). Pages keep their Game icons if you turn this off, but they only show while the plugin is on.">
            <Switch
              checked={games}
              label="Add Game icons"
              onChange={(on) => {
                setGames(on);
                setGameIcons(on);
                void store.update<Saved>((d) => ({ ...d, gameIcons: on }));
              }}
            />
          </SettingRow>
          <div className="mt-8 mb-1 border-t border-line pt-5 text-sm font-semibold text-ink">Study desk: candle timer and deadlines</div>
          {desk && !deskConflict ? (
            <SettingsScreen env={desk} />
          ) : (
            <p className="text-sm text-muted">
              The separate "Study Desk" plugin is also turned on, so its candle and deadlines are the ones running. Turn that plugin off (Settings, Plugins) and restart the app to use the built-in ones here.
            </p>
          )}
          </>
        );
      },
    });
  },
  deactivate() {
    delete document.documentElement.dataset.academia;
    delete document.documentElement.dataset.academiaSize;
  },
});
