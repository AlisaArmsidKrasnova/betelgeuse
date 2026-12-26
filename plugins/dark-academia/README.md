# Dark Academia for Betelgeuse

A plugin for [Betelgeuse](https://github.com/devian-labs/betelgeuse) that turns the app into a dark library: serif type, warm browns, brass and parchment. It also adds a candle focus timer and a deadline counter for studying.

It was made for a university "dashboard" (courses, assignments, a reading list), but it works on any workspace.

**Please read "Honest notes" below.** Some parts rely on how the app is built inside, not on the official plugin interface, and could stop working after an app update.

## Screenshots

| Library | Greenhouse | Parchment |
| --- | --- | --- |
| ![Library look](docs/screenshots/library.png) | ![Greenhouse look](docs/screenshots/greenhouse.png) | ![Parchment look](docs/screenshots/parchment.png) |

![Study desk with the candle timer and deadlines](docs/screenshots/study-desk.png)

| Settings | Game icons |
| --- | --- |
| ![Plugin settings](docs/screenshots/settings.png) | ![Game icon tab in the icon menu](docs/screenshots/game-icons.png) |

(The screenshots are from the web demo with the sample pages from `sample-pages/`.)

## What it does

- **Three looks**, chosen in **Settings → Dark Academia**. They work in both the app's light and dark settings.
  - *Library*: espresso and brass.
  - *Greenhouse*: deep green and sage.
  - *Parchment*: warm paper tones.
- **Text size**: small, medium or large, for pages, tables and the sidebar.
- **One consistent set of colors** for tags, callouts and icons in each look, checked for readable contrast.
- **Game icons** (optional): adds a *Game* tab to the page icon menu with over 200 fantasy-themed icons (books, quills, owls, candles, potions and so on) from game-icons.net. Turn it on with *Add Game icons* in the settings.
- **Study desk**: a tab in the left menu with
  - a **candle timer** (25 or 50 minutes, then a break). You can tie it to a page with **Focus on this**, or leave it untied (counted as "General"). A small dot blinks on *Study desk* while a candle burns. *Show the candle* can be turned off to keep just the counter.
  - a **deadline counter**: choose a table in the settings (for example *Assignments*) and it lists what is due, with "3 days left" badges and the course tags.
  - **today and this week** totals of focused time.
- **Add them to any page**: type `/candle` or `/deadlines` in a page to put the timer or the deadline list into the text. They are saved as plain fenced blocks (` ```candle ` and ` ```deadlines `), so without the plugin they are just code blocks and the page stays readable Markdown.

## Install

You need Betelgeuse 0.4.0 or newer (desktop or web).

1. Download `dark-academia-1.0.0.zip` from the [release page](../../releases) and unzip it. You get a folder named `dark-academia`.
2. In Betelgeuse open **Settings → Plugins → Install from folder** and pick that `dark-academia` folder.
3. Open **Settings → Dark Academia** and choose a look.

To try it on a sample workspace, copy the pages from `sample-pages/` into a throwaway workspace.

### Build it yourself

```sh
git clone https://github.com/alisaarmsidkrasnova/betelgeuse
cd betelgeuse
git switch claude/project-thread-vwufuj
npm install
npm run build -w @betelgeuse/plugin-dark-academia
```

The plugin appears in `plugins/dark-academia/dist/`. `npm run plugins` builds and checks all plugins.

## Honest notes and limits

- **Made with Claude.** The design decisions and testing are Alisa's. The code was written with Claude (Anthropic's AI assistant), in a long back-and-forth where Alisa looked at every change. A person has not done a line-by-line code review of it, so treat it as you would any new community plugin.
- **Not everything uses the official plugin interface.** The looks, text size, settings, deadline counter and the Study desk tab use the documented plugin API. These parts do **not**, and could break in an app update:
  - the **Game icons tab** finds the app's icon menu by the labels *Emoji*, *Icons* and *Upload*;
  - the **`/candle` and `/deadlines` entries** in the "/" menu, and the timer and deadline widgets drawn **inside pages**, reach into the editor;
  - the look itself is a stylesheet written against the app's current class names.

  If something stops working after an update, turn the plugin off and the app goes back to normal; nothing is changed in your pages except the saved blocks and icons described here.
- **Game icons placeholder.** A page icon chosen from the Game tab is saved as a placeholder link (`http://127.0.0.1:1/da/<name>/<color>`). Port 1 is blocked by browsers, so nothing is ever requested. The plugin draws the real icon over it. Without the plugin such a page shows an empty icon.
- **Where it was tested.** Built and checked in the web version. The author has also used it in the Windows app (Microsoft Store). Not tested on macOS, Linux, iOS or Android.
- **Timer limits.** The plugin API has no system notifications, so the end of a candle is shown inside the app only. "Focus minutes" in table rows is only shown if the table has a Number column with exactly that name (plugins cannot add columns).
- Colors of the three looks were chosen by eye and checked for contrast, but not for color blindness.

## Credits and licenses

The plugin's own code is MIT licensed, like Betelgeuse.

- **Game icons** from [game-icons.net](https://game-icons.net), licensed [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). Icons by **Lorc, Delapouite, Skoll, Caro Asercion, Sbed, Carl Olsen, Lord Berandas, Lucas and Cathelineau**. They were recolored and drawn as masks; shapes are not otherwise changed.
- **EB Garamond** font, copyright 2017 The EB Garamond Project Authors, [SIL Open Font License 1.1](LICENSE-EB-Garamond.txt). It is embedded in the stylesheet.
- **Lucide** icons (via `lucide-react`, ISC license) for a few small interface icons.

Thank you to the Betelgeuse maintainers for the app and the plugin system.
