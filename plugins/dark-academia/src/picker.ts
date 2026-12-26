// Adds a "Game" tab to the app's icon menu (the one with Emoji, Icons and Upload) while the
// "Add Game icons" setting is on. The menu is the app's own; this finds it in the page when it opens
// and adds a tab beside the others. If the menu's layout changes so that it isn't recognised,
// nothing is added and the menu works as usual. Everything added is removed again by `stop()`.
import { GAME_ALIASES, GAME_ICONS, GAME_ICON_PREFIX } from "./game-icons";

const COLORS = ["default", "gray", "brown", "orange", "yellow", "green", "blue", "purple", "pink", "red"] as const;
const SIZE = 22;

type Host = { currentPath: () => string | null; setIcon: (path: string, icon: string) => Promise<void>; toast: (m: string) => void };

export function startPicker(host: Host): () => void {
  const undo = new Map<HTMLElement, () => void>();
  let queued = false;

  const enhance = (bar: HTMLElement, upload: HTMLButtonElement) => {
    const root = bar.parentElement;
    if (!root || bar.dataset.daDone) return;
    bar.dataset.daDone = "1";

    const tab = document.createElement("button");
    tab.type = "button";
    tab.textContent = "Game";
    tab.className = upload.className;
    tab.dataset.daTab = "1";
    upload.after(tab);

    const panel = document.createElement("div");
    panel.className = "da-panel";
    let color: (typeof COLORS)[number] = "default";
    let query = "";
    const hidden: [HTMLElement, string][] = [];
    const underlines = [...bar.querySelectorAll<HTMLElement>("span.absolute")];

    const grid = document.createElement("div");
    grid.className = "da-grid";
    const render = () => {
      grid.textContent = "";
      const q = query.trim().toLowerCase().replace(/\s+/g, "-");
      for (const g of GAME_ICONS) {
        const names = g.names.filter((n) => !q || n.includes(q) || (GAME_ALIASES[n] ?? "").replace(/\s+/g, "-").includes(q) || (GAME_ALIASES[n] ?? "").includes(query.trim().toLowerCase()));
        if (!names.length) continue;
        const h = document.createElement("div");
        h.className = "da-head";
        h.textContent = g.category;
        grid.append(h);
        const row = document.createElement("div");
        row.className = "da-row";
        for (const name of names) {
          const b = document.createElement("button");
          b.type = "button";
          b.title = name.replace(/-/g, " ");
          // A span, not an image: the stylesheet draws it, and nothing is ever requested.
          const ic = document.createElement("span");
          ic.dataset.da = `${name}/${color}`;
          ic.style.width = ic.style.height = `${SIZE}px`;
          b.append(ic);
          b.onclick = async () => {
            const path = host.currentPath();
            if (!path) return host.toast("Open a page first, then choose its icon.");
            try {
              await host.setIcon(path, `${GAME_ICON_PREFIX}${name}/${color}`);
              document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
            } catch (e) {
              host.toast("Couldn't set the icon.");
            }
          };
          row.append(b);
        }
        grid.append(row);
      }
      if (!grid.firstChild) grid.textContent = "No icons match.";
    };

    const top = document.createElement("div");
    top.className = "da-top";
    const input = document.createElement("input");
    input.placeholder = "Filter…";
    input.oninput = () => ((query = input.value), render());
    const dots = document.createElement("div");
    dots.className = "da-dots";
    for (const c of COLORS) {
      const d = document.createElement("button");
      d.type = "button";
      d.title = c[0].toUpperCase() + c.slice(1);
      d.style.background = c === "default" ? "var(--muted)" : `var(--c-${c}-text)`;
      if (c === color) d.className = "on";
      d.onclick = () => {
        color = c;
        dots.querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === d));
        render();
      };
      dots.append(d);
    }
    top.append(input, dots);
    const credit = document.createElement("div");
    credit.className = "da-credit";
    credit.textContent = "Icons from game-icons.net, CC BY 3.0 (Lorc, Delapouite and others)";
    panel.append(top, grid, credit);
    render();

    const close = () => {
      panel.remove();
      hidden.splice(0).forEach(([el, d]) => (el.style.display = d));
      underlines.forEach((u) => (u.style.display = ""));
      tab.classList.remove("da-on");
      bar.classList.remove("da-open");
      tab.querySelector(".da-line")?.remove();
    };
    const open = () => {
      for (const el of [...root.children] as HTMLElement[]) {
        if (el === bar || el === panel) continue;
        hidden.push([el, el.style.display]);
        el.style.display = "none";
      }
      underlines.forEach((u) => (u.style.display = "none"));
      tab.classList.add("da-on");
      bar.classList.add("da-open");
      const line = document.createElement("span");
      line.className = "da-line absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-ink";
      tab.append(line);
      root.append(panel);
      input.focus();
    };
    tab.onclick = (e) => {
      e.stopPropagation();
      if (!panel.isConnected) open();
    };
    // Choosing one of the app's own tabs: put the menu back before the app redraws it.
    const others = [...bar.querySelectorAll<HTMLButtonElement>("button")].filter((b) => b !== tab && /^(Emoji|Icons|Upload)$/.test(b.textContent?.trim() ?? ""));
    const back = () => panel.isConnected && close();
    others.forEach((b) => b.addEventListener("click", back, true));

    undo.set(bar, () => {
      close();
      others.forEach((b) => b.removeEventListener("click", back, true));
      tab.remove();
      delete bar.dataset.daDone;
    });
  };

  const scan = () => {
    queued = false;
    try {
      for (const [bar] of undo) if (!bar.isConnected) undo.delete(bar);
      for (const b of document.querySelectorAll<HTMLButtonElement>("button")) {
        if (b.textContent?.trim() !== "Upload" || b.dataset.daTab) continue;
        const bar = b.parentElement;
        if (!bar || bar.dataset.daDone) continue;
        const names = [...bar.querySelectorAll("button")].map((x) => x.textContent?.trim());
        if (names.includes("Emoji") && names.includes("Icons")) enhance(bar, b);
      }
    } catch {
      /* the menu isn't what we expect: leave it alone */
    }
  };
  const observer = new MutationObserver(() => {
    if (!queued) {
      queued = true;
      requestAnimationFrame(scan);
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });
  scan();

  return () => {
    observer.disconnect();
    for (const fn of undo.values()) fn();
    undo.clear();
  };
}
