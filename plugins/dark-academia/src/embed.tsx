// Puts the widgets into the text of a page.
//
// What is saved: an ordinary fenced code block, ```candle or ```deadlines, the way the editor
// already saves any code block. Without this plugin it simply shows as a code block.
// What is shown: the widget is drawn in a separate layer on top of that code block. The editor's own
// elements are never changed, so typing, saving and undo work as they always do.
// If the editor's markup ever changes so the block is not recognised, the plain code block stays.
import type { PluginContext } from "@betelgeuse/plugin-api";
import { createRoot, type Root } from "react-dom/client";
import { createElement, type ReactNode } from "react";
import { CandleIcon, DeadlinesCard, FocusCard, type Env } from "./ui";
import { CalendarClock } from "lucide-react";

type Kind = { lang: string; title: string; hint: string; keywords: string; icon: ReactNode; text: string; render: (env: Env, page: { path: string; title: string } | null) => ReactNode };

export const KINDS: Kind[] = [
  { lang: "candle", title: "Candle timer", hint: "Focus timer for this page", keywords: "candle timer focus pomodoro study", icon: createElement(CandleIcon, { className: "size-[15px]" }), text: "Candle timer (Study Desk plugin)", render: (env, page) => createElement(FocusCard, { env, target: page }) },
  { lang: "deadlines", title: "Deadlines", hint: "What is due soon", keywords: "deadlines deadline counter due assignments", icon: createElement(CalendarClock, { size: 15 }), text: "Deadline counter (Study Desk plugin)", render: (env) => createElement(DeadlinesCard, { env, limit: 5 }) },
];

type TipTap = { chain(): any; state: any; view: any };
// There can be several editors on screen (the page and a side peek): use the one being typed in,
// else the one last typed in, never just the first.
let lastEditor: HTMLElement | null = null;
document.addEventListener("focusin", (e) => {
  const el = (e.target as HTMLElement | null)?.closest?.(".ProseMirror") as HTMLElement | null;
  if (el) lastEditor = el;
});
const editorOf = (): TipTap | null => {
  const all = [...document.querySelectorAll<HTMLElement>(".ProseMirror")];
  const pick = all.find((el) => el.classList.contains("ProseMirror-focused")) ?? (lastEditor && lastEditor.isConnected ? lastEditor : null) ?? all[0];
  return (pick as any)?.editor ?? null;
};
/** The page a piece of the screen belongs to: the nearest page marker above it (the page strip leaves one). */
export function pageAt(el: Element | null): { path: string; title: string } | null {
  for (let x: Element | null = el; x; x = x.parentElement) {
    const m = x.querySelector?.("[data-sd-page]") as HTMLElement | null;
    if (m) return { path: m.dataset.sdPage!, title: m.dataset.sdTitle ?? "" };
  }
  return null;
}

/** Inserts a widget block at the cursor (or replaces the "/word" just typed). Goes through the editor, so undo works. */
export function insertKind(kind: Kind, removeSlash = true) {
  const ed = editorOf();
  if (!ed) return false;
  const { $from } = ed.state.selection;
  const before = $from.parent.textBetween(0, $from.parentOffset, undefined, "\ufffc");
  const m = removeSlash ? /\/[^/]*$/.exec(before) : null;
  const to = ed.state.selection.from;
  const chain = ed.chain().focus();
  if (m) chain.deleteRange({ from: to - m[0].length, to });
  chain.insertContent({ type: "codeBlock", attrs: { language: kind.lang }, content: [{ type: "text", text: kind.text }] }).run();
  return true;
}

export function startEmbeds(env: Env): () => void {
  const live = new Map<HTMLElement, { host: HTMLElement; root: Root; lang: string; ro: ResizeObserver }>();
  let queued = false;

  const langOf = (block: HTMLElement) => {
    const c = [...(block.querySelector("code")?.classList ?? [])].find((x) => x.startsWith("language-"));
    return c?.slice(9) ?? "";
  };

  const place = (block: HTMLElement, host: HTMLElement) => {
    const layer = host.parentElement;
    if (!layer) return;
    const a = block.getBoundingClientRect();
    const b = layer.getBoundingClientRect();
    host.style.top = `${a.top - b.top}px`;
    host.style.left = `${a.left - b.left}px`;
    host.style.width = `${a.width}px`;
    const h = host.offsetHeight;
    // Reserve the widget's height in the text, so what follows is not covered.
    if (h && Math.abs(block.offsetHeight - h) > 1) block.style.height = `${h + 8}px`;
  };

  const scan = () => {
    queued = false;
    const seen = new Set<HTMLElement>();
    for (const block of document.querySelectorAll<HTMLElement>(".ProseMirror .code-block")) {
      const lang = langOf(block);
      const kind = KINDS.find((k) => k.lang === lang);
      if (!kind) continue;
      seen.add(block);
      const layer = block.closest(".ProseMirror")?.parentElement;
      if (!layer) continue;
      let e = live.get(block);
      if (e && e.lang !== lang) (e.root.unmount(), e.host.remove(), e.ro.disconnect(), live.delete(block), (e = undefined));
      if (!e) {
        const host = document.createElement("div");
        host.className = "sd-embed";
        host.dataset.sdEmbed = lang;
        layer.append(host);
        const root = createRoot(host);
        const page = () => pageAt(block) ?? env.currentPage();
        root.render(createElement(Embed, { env, kind, getPage: page, onRemove: () => removeBlock(block) }));
        const ro = new ResizeObserver(() => place(block, host));
        ro.observe(host);
        ro.observe(block);
        // The widget lets the mouse through to its block, so the app's block handle appears and dragging works as for any block.
        const hot = (on: boolean) => host.classList.toggle("sd-hot", on);
        block.addEventListener("mouseenter", () => hot(true));
        block.addEventListener("mouseleave", (ev) => hot(!!(ev.relatedTarget as Node | null && host.contains(ev.relatedTarget as Node))));
        host.addEventListener("mouseover", () => hot(true));
        host.addEventListener("mouseout", (ev) => hot(!!(ev.relatedTarget as Node | null && (block.contains(ev.relatedTarget as Node) || host.contains(ev.relatedTarget as Node)))));
        e = { host, root, lang, ro };
        live.set(block, e);
        block.dataset.sdBlock = lang;
      }
      place(block, e.host);
    }
    for (const [block, e] of live) {
      if (seen.has(block) && block.isConnected) continue;
      e.ro.disconnect();
      e.root.unmount();
      e.host.remove();
      live.delete(block);
    }
  };
  const queue = () => {
    if (!queued) (queued = true), requestAnimationFrame(scan);
  };

  const mo = new MutationObserver(queue);
  mo.observe(document.body, { childList: true, subtree: true });
  window.addEventListener("resize", queue);
  queue();
  const stopSlash = startSlashMenu();

  return () => {
    mo.disconnect();
    window.removeEventListener("resize", queue);
    stopSlash();
    for (const [block, e] of live) {
      e.ro.disconnect();
      e.root.unmount();
      e.host.remove();
      block.style.height = "";
      delete block.dataset.sdBlock;
    }
    live.clear();
  };
}

function removeBlock(block: HTMLElement) {
  const ed = editorOf();
  if (!ed) return;
  try {
    const pos = ed.view.posAtDOM(block, 0);
    const $pos = ed.state.doc.resolve(pos);
    // The code block is the node that contains this position.
    const from = $pos.before($pos.depth);
    const node = ed.state.doc.nodeAt(from);
    if (node?.type.name === "codeBlock") ed.chain().focus().deleteRange({ from, to: from + node.nodeSize }).run();
  } catch {
    /* leave the block as it is */
  }
}

function Embed({ env, kind, getPage, onRemove }: { env: Env; kind: Kind; getPage: () => { path: string; title: string } | null; onRemove: () => void }) {
  return (
    <div className="group/sd relative" contentEditable={false}>
      {kind.render(env, getPage())}
      <button
        title="Remove from this page"
        onClick={onRemove}
        className="sd-remove absolute right-2 top-2 grid size-6 place-items-center rounded text-faint opacity-0 hover:bg-hover hover:text-ink focus:opacity-100"
      >
        ✕
      </button>
    </div>
  );
}

// ---- the "/" menu ----------------------------------------------------------------------------
// The "/" menu belongs to the app. While it is open this adds a "Study desk" group to the end of it.
// Clicking an entry works at any time. Typing "/candle" or "/deadlines" (which the app's own list
// has no match for) also works with the arrow keys and Enter. If the menu's layout is not
// recognised, nothing is added.
function startSlashMenu(): () => void {
  let queued = false;
  const slashQuery = () => {
    const ed = editorOf();
    if (!ed) return null;
    const { $from } = ed.state.selection;
    const before = $from.parent.textBetween(0, $from.parentOffset, undefined, "\ufffc");
    const m = /(?:^|\s)\/([^/\[@]*)$/.exec(before);
    return m ? m[1].toLowerCase() : null;
  };
  let active = 0;
  const ours = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>("[data-sd-item]")];
  const highlight = (list: HTMLElement[]) => list.forEach((b, i) => b.classList.toggle("bg-hover", i === active));

  const enhance = () => {
    queued = false;
    const q = slashQuery();
    const menus = [...document.querySelectorAll<HTMLElement>("body > div.fixed.z-50")];
    for (const host of menus) {
      const list = host.querySelector<HTMLElement>("div.overflow-y-auto");
      if (!list) continue;
      const appItems = list.querySelectorAll("button[data-index]:not([data-sd-item])");
      const want = q === null ? [] : KINDS.filter((k) => !q || k.keywords.split(" ").some((w) => w.startsWith(q.trim())) || k.title.toLowerCase().includes(q.trim()));
      const have = [...list.querySelectorAll<HTMLElement>("[data-sd-item]")].map((b) => b.dataset.sdItem).join();
      if (have === want.map((k) => k.lang).join()) continue;
      list.querySelectorAll("[data-sd-group]").forEach((n) => n.remove());
      if (!want.length || (!appItems.length && !list.textContent)) continue;
      const group = document.createElement("div");
      group.dataset.sdGroup = "1";
      const head = document.createElement("div");
      head.className = `px-2 pb-1 text-xs text-faint ${appItems.length ? "mt-1.5 border-t border-line pt-2" : "pt-1"}`;
      head.textContent = "Study desk";
      group.append(head);
      active = 0;
      for (const k of want) {
        const b = document.createElement("button");
        b.type = "button";
        b.dataset.sdItem = k.lang;
        b.className = "flex h-8 w-full items-center gap-2 rounded-md px-1.5 text-left";
        b.innerHTML = `<span class="grid size-[22px] shrink-0 place-items-center rounded-[5px] border border-line bg-surface text-ink [&_svg]:size-[15px]" data-icon></span><span class="min-w-0 flex-1 truncate text-sm text-ink">${k.title}</span><span class="max-w-32 shrink-0 truncate text-xs text-faint">${k.hint}</span>`;
        const slot = b.querySelector("[data-icon]")!;
        const r = createRoot(slot);
        r.render(k.icon);
        b.onmousedown = (e) => (e.preventDefault(), insertKind(k));
        b.onmouseenter = () => ((active = want.indexOf(k)), highlight(ours()));
        group.append(b);
      }
      list.append(group);
      // With no entries of the app's own, its "No results" line would only confuse.
      if (!appItems.length) [...list.children].forEach((c) => c !== group && c instanceof HTMLElement && !c.querySelector("button") && ((c as HTMLElement).dataset.sdHidden = "1", (c as HTMLElement).style.display = "none"));
      // With no app entries, the first of ours is the one Enter picks.
      if (!appItems.length) highlight(ours());
    }
  };
  const queue = () => {
    if (!queued) (queued = true), requestAnimationFrame(enhance);
  };
  const mo = new MutationObserver(queue);
  mo.observe(document.body, { childList: true, subtree: true });

  // Keys, only while the app's own list is empty: then there is nothing else for them to do.
  const onKey = (e: KeyboardEvent) => {
    const list = ours();
    if (!list.length || document.querySelector("button[data-index]:not([data-sd-item])")) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      active = (active + (e.key === "ArrowDown" ? 1 : list.length - 1)) % list.length;
      highlight(list);
    } else if (e.key === "Enter" || e.key === "Tab") {
      const kind = KINDS.find((k) => k.lang === list[active]?.dataset.sdItem);
      if (!kind) return;
      insertKind(kind);
    } else return;
    e.preventDefault();
    e.stopPropagation();
  };
  document.addEventListener("keydown", onKey, true);
  return () => {
    mo.disconnect();
    document.removeEventListener("keydown", onKey, true);
    document.querySelectorAll("[data-sd-group]").forEach((n) => n.remove());
  };
}

export type { PluginContext };
