# CLAUDE.md

## What this is

**Waraq (ورق)**: document converter, PDF reader and PDF editor for Windows/macOS/Linux (Tauri desktop) and Android.
Arabic-first UI (RTL) with a full English translation (`src/i18n.ts`). Desktop conversions use a per-user
LibreOffice install; Android uses built-in engines only. Network use is limited to that optional LibreOffice
download (SHA-256 pinned) and update checks against this repo's GitHub releases (`latest.json`, at launch, at most once an
hour, can be turned off in Settings). The app never overwrites an opened file: every operation writes a new one
(e.g. `"name (edited).pdf"`; Android writes to `Download/Waraq`).

Talk to the user in Arabic; code, comments and commit messages are English. **No PRs (user's choice,
2026-11-14):** commit finished work and push it straight to `main` (`git push origin HEAD:main` from a
worktree, after rebasing on `origin/main`); never wait for the user to merge.

## Commands

```bash
npm run dev                 # Vite on :1420 (browser-only preview, see below)
npm test                    # vitest, whole suite;  npx vitest run <path> | -t "<name>"
npx tsc --noEmit -p .       # typecheck
npm run fixtures            # regenerate fixtures/ (scripts/make-fixtures.mjs)
npx tauri dev               # desktop app;  npx tauri build = installers
npx tauri android build --apk --target aarch64   # release APK (x86_64 for the emulator)
cd src-tauri && cargo test  # Rust unit tests
```

## Definition of done

A change is done when: `npx tsc --noEmit -p .`, `npm run lint` and `npm test` pass (the release workflow's
`check` job runs all three and blocks the release otherwise); new logic has a test next to its mirror in `tests/`; every new string
exists in English and Arabic; UI changes were looked at in the browser preview at phone width (375px) and in
dark mode; Rust changes pass `cargo test`; and nothing writes over an opened file.

## Releases and signing

- **Always release (standing rule from the user):** every change to the app that reaches `main` ships in a
  new release, without asking: anything under `src/`, `src-tauri/` (code, config, icons) or `public/`, or a
  dependency change. Changes to only CI, scripts, tests, fixtures or docs (CLAUDE.md, README) do not get a
  release of their own; they ride in the next one. After pushing the change, run `npm run release` (patch; or `minor`/`major`/`X.Y.Z`): it
  bumps `tauri.conf.json`, `package.json`, `package-lock.json`, `Cargo.toml` and `Cargo.lock`, commits and
  pushes to `main`. `.github/workflows/release.yml` sees an untagged version on main, builds Windows and
  universal macOS, signs the updater bundles, publishes `latest.json`, creates the tag, and its `android` job
  builds the signed APK and attaches it (`Waraq_X.Y.Z_android.apk`). Watch runs with `gh run watch <id>` in the background,
  never by polling.
- **macOS:** only `macos-15` runners work (14 rejected, 13 never starts); "not acquired by Runner" → `gh run
  rerun <id> --failed`. The app is unsigned: users need right-click → Open once.
- **Linux:** built on `ubuntu-22.04` (x86_64) as AppImage, deb and rpm; `src-tauri/linux/waraq.desktop` is their
  launcher (`%f` hands over the file). LibreOffice is the system's own; HTML → PDF is WebKitGTK's print operation
  (`print.rs`, margins set by `take_page_margin`). Rust code under `cfg(target_os = "linux")` only compiles there:
  check it on a runner (a temporary workflow on a branch; `WARAQ_SELFTEST` + `xvfb-run npx tauri dev` runs every
  conversion).
- **Updater key:** `bundle.createUpdaterArtifacts` is on, so builds need `TAURI_SIGNING_PRIVATE_KEY`
  (`~/.tauri/waraq.key`) and `_PASSWORD`, which are also repo secrets. The public key lives in
  `plugins.updater.pubkey`. Desktop updates itself through `tauri-plugin-updater` (`src/update/`).
- **Android updates:** `update.rs`'s `latest_release` reads the same `latest.json`; `android_download_update`
  downloads the release APK into the app cache and `installApk` (WaraqPlugin.kt) opens the system installer
  (it opens the "install unknown apps" setting once). `UpdatePrompt` (`Layout.tsx`) offers updates at launch. The `android` job in `release.yml` attaches the
  APK; by hand: `gh release upload vX.Y.Z Waraq_X.Y.Z_android.apk --clobber`.
- **Android signing:** the keystore is `~/.android/waraq-release.keystore` (alias `waraq`), outside the repo.
  `build.gradle.kts` signs release builds only when `src-tauri/gen/android/app/keystore.properties` exists.
  That file is gitignored and exists only in the main checkout (local builds) and in CI, written from the
  repo secrets `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_PASSWORD` (set by the
  user). Every release APK must use this key, or Android refuses to install it over the old one.
- **Public repo:** never commit or write down keys, keystores or passwords; ask before touching their `.gitignore`.
- **Line endings** mix LF/CRLF: keep each file's own (`sed -i`/Python text mode rewrite them → whole-file diffs).

**Browser preview without Tauri** (`npm run dev` in the Browser pane): there's no IPC, so `readDocument`
(`src/files/docRef.ts`) `fetch()`es `DocRef { kind: "path", path: "dev:/fixtures/x.pdf" }` from Vite. "Open a
file" and drag-drop don't work. Seed Recent via `localStorage["waraq.kv.recent"]`. If :1420 is taken (the
main checkout's server), run `vite --port <other> --strictPort` from a temporary launch.json entry.

## Architecture

- **Platform boundary:** platform work (reading, saving, print-to-PDF, LibreOffice, image picking) is
  injected as `deps` into pure, Node-testable code (`RunDeps` in `src/convert/run.ts`, `appDeps()` in
  `native.ts`). `src/platform.ts` is the only OS branch. A `DocRef` is `{kind:"path"}` (desktop) or
  `{kind:"uri"}` (Android `content://`), and the code branches on that union, not on the platform.
- **Rust** (`src-tauri/src/`), thin commands, one file per concern: `files.rs` (read/save/open/reveal),
  `office.rs` (LibreOffice behind a `Mutex`), `print.rs` (HTML → PDF via webview), `mobile.rs` (Kotlin plugin:
  intents, URIs, names, `android_immersive`), `launch.rs`, `update.rs` (Android release check). `lib.rs`
  registers all; desktop-only plugins (updater, process) sit under `#[cfg(desktop)]`.
- **Android plugin** (`gen/android/.../WaraqPlugin.kt`) owns the VIEW/SEND intent filter: `load()` and
  `onNewIntent` queue files and JS polls `android_incoming`. It also handles print, share and immersive mode.
- **Conversion** (`src/convert/`): `formats.ts` picks the engine and `run.ts` runs one `Job`. The engines are
  native JS (pdf.js, pdf-lib, mammoth/turndown), LibreOffice (desktop) or print-to-PDF. `sanitize.ts` strips
  anything that could run code or reach the network from converted HTML, and `htmlDocument()` adds a strict
  CSP. `exif.ts` fixes photo orientation.
- **Reader** (`src/reader/`): pdf.js is the **legacy** build (old Android WebViews) + `pdfjsLigatureFix`
  (which also adds `Promise.withResolvers` for WebViews before 119).
  Make page canvases with `pageCanvas()` (`src/pdf/pageCanvas.ts`, `dir="ltr"`): a canvas inherits RTL and
  garbles pdf.js Arabic. Night and sepia: `night.ts` recolours the canvas pixels (in `nightWorker.ts`) with `NightOptions`
  (`sepia: true` for sepia); photos are put back, already-dark pages left alone. `fullscreen.ts` sets
  `:root[data-fullscreen]` (hides chrome), plus window full screen (desktop) or immersive bars (Android).
- **Editor** (`src/editor/`): marks live in PDF user space with history undo/redo. `write.ts` writes
  annotations with appearance streams, or flattens them. Text boxes are real shaped text (fontkit, `bidi.ts`).
  `forms.ts` hand-builds field appearances, because pdf-lib's own break mixed Arabic and Latin.
- **Writing** (`src/write/`): the rich-text engine (Tiptap) both writing sections share: `engine.ts` (extensions),
  `useRich.ts` (the editor and its autosave), `nodes.ts`, `paste.ts`, `find.ts`, `export.ts`/`saveOut.ts` (save as PDF, Word,
  ODT, TXT, MD, HTML, EPUB, PNG), `strings.ts` (its own EN/AR strings, `useW()`). `blocks.ts` (attached files, footnotes,
  equations, bookmarks, status labels, timelines; a new node is registered in `MORE_NODES` and needs its plain form in `exportBody`),
  `math.ts` (a small LaTeX reader: MathML, Word equations, plain text), `styles.ts` (a document's own styles). Both sections are extras of a PDF app.
  **Notes** (`src/notes/`, Xiaomi Notes style: cards, tasks, reminders, hidden notes sealed with AES-256) and **Docs**
  (`src/docs/`, Google Docs style: menus, pages, comments, outline) keep their data in the app's folder through
  `library.rs` (written to a temporary file, then renamed). Feature lists: `docs/NOTES-200.md`, `docs/DOCS-200.md`.
  On a tablet the list stays beside the open note (`panes()` in `notes.ts`): both can change a note, so a save of the words
  writes only the words over what is stored (`withWords`), never the whole note it was opened with.
- **Typing speed:** anything read out of a whole document on every keystroke (headings, comments, counts, decorations) goes
  through `src/write/perBlock.ts`, which remembers the answer per block; the lists it returns are shared, never change them in place.
- **Docs' pages** (`src/docs/pages.ts` measures, `breakPages` in `docs.ts` decides): gaps are put in the text where a page ends, between lines,
  list items or table rows, and the papers are drawn behind it (`PageSheets.tsx`); they must match the printed PDF, line by line (the sheet's text CSS
  follows print: wrapping, spaces, letter widths). Pages turned the other way sit in a `turned` node (`turn.ts`): its blocks are broken with their own height (`breakRuns`),
  papers may differ in size (`papersOf`), and the PDF is printed in pieces and joined (`src/write/pieces.ts`). Tabs (`tabs.ts`, stops in `src/write/stops.ts`) and line numbers
  (`lines.ts`) are measured, so `bake.ts` writes them into the HTML of a file. `setup.pageless` is the long sheet (screen only: files keep the pages). A new paper size goes in `src/convert/paper.ts`,
  `print.rs` (inches and GTK name), `mobile.rs` and `WaraqPlugin.kt`. Header, footer and
  number texts come from `src/write/margins.ts` for the screen and the PDF alike. Suggested edits are marks (`src/write/review.ts`): every
  file format takes them in, only Word keeps them as tracked changes. Comments and suggestions sit beside the page in `Rail.tsx`. Strings: `useD()` (`words.ts`).
- **Reminders:** on Android `Reminders.kt` sets exact alarms (again after a restart) and the notification opens the note;
  on desktop `App.tsx` checks while the app is open.
- **Scan** (`src/scan/`): `paper.ts` finds the page in a photo, flattens and cleans it; the pages become a PDF.
- **Tools** (`src/tools/`): `assemble()` takes bytes or a loaded `PDFDocument` per source. `compress.ts` gets
  its `Reencode` injected. Merge keeps each file's outline (`readOutline`, `mergeOutlines`, under a bookmark per file); split and organize drop forms and the outline by design.
- **UI shell:** all raw values live in `src/styles/tokens.css` (colour roles, `--fs-*` rem type scale, `--sp-*`
  4px spacing grid, `--r-*`, `--elev-*`, `--z-*`, `--t-*`/`--ease-*` motion); other CSS uses only those names
  (`npm run lint` runs ESLint + Stylelint, which rejects raw hex/rgba outside tokens). `src/styles/` holds
  base, shell, home and components in cascade order (`main.tsx`). Ink `--accent`, paper surfaces, `.fold` motif. `Layout.tsx`
  folds the sidebar to a rail while reading/editing; Settings (with updates) opens as a sheet.
- **Motion:** `src/styles/motion.css` (imported after `App` in `main.tsx`, so it wins ties) holds every
  keyframe and the shared motion rules; tokens `--t-*`, `--t-exit`, `--ease-*`, `--dir-x` (RTL sign). Overlays
  leave through `<Presence show modal>` (`src/ui/Presence.tsx`: keeps the last children under
  `data-closing` for `EXIT_MS`, traps Tab and gives focus back), sheets drag down via `useSheetDrag`.
  Lists listed in motion.css stagger by themselves. Only transform/opacity animate; the reduced-motion
  block at the end of motion.css settles everything. Plan: `docs/IMPROVE-200-UI.md`.
- **Menus and keys:** every popup menu is `MoreMenu` (`src/reader/MoreMenu.tsx`, styles in components.css "Menus"):
  rows of icon (optional), label, shortcut; `checked` makes radio rows; `sheet` makes a bottom sheet. The reader's
  keys map through `readerAction()` (`src/reader/keys.ts`), the editor's tool letters through `toolForKey()`
  (`src/editor/toolKeys.ts`); the "?" lists come from `src/shell/Shortcuts.tsx`, so add a new key there too.
  Forgiving search (case, hamza, diacritics) is `foldText`/`matchWords` in `src/text/fold.ts`. `at` opens a menu
  at a point (context menus). Toolbars and radio groups get arrow keys from `onRovingKey` (`src/ui/roving.ts`).
  Toolbars over a text editor keep its focus with `keepFocus` (`src/write/parts.tsx`): test them with real mouse presses
  (a scripted `.click()` skips `mousedown` and hides dead controls), and use `MoreMenu`, not a native `<select>`, in them.
  Alt+←/→ walk the reader's jump history (`src/reader/jumps.ts`); every jump goes through `jumped()`.
  ReaderScreen moves the pages through `controls` (`ReaderControls`, filled on every render), never
  through the side panel's render (it is often shut). `goTo(page, top)` lands on a place in the page.
- **Clipboard:** copy text with `copyText()` (`src/ui/clipboard.ts`): it falls back to `execCommand` where
  `navigator.clipboard` is missing. Ctrl+V of copied file paths opens them (`pastedPaths`, `src/files/pasted.ts`).
  A file opened with a password keeps nothing on the device: no thumbnail in Recent, no past searches, and
  it is not offered again by Ctrl+Shift+T (reopen the last closed file).
- **Recent files** (`src/files/recent.ts`): `sortRecent` (by date with `recentGroup` headings, or by name),
  `readProgress` from `pages` (stored by `touch`). The editor's Tab walks a page's marks (`cycleMark`).
- **Keep the screen on** with `useWakeLock(active)` (`src/ui/wakeLock.ts`): the Wake Lock API, or on Android the
  window flag (`keepAwake` in WaraqPlugin.kt), since the WebView lacks the API.
- **Remembered choices:** small settings live in `src/prefs.ts`; a tool's last options use `loadToolOpts`/`saveToolOpts`
  (only keys of the fallback, of the same type, come back). Events between split bundles (ToolsScreen is lazy) are named
  in `src/shell/events.ts`: import a value from a lazy screen and it lands in the main bundle.
- **Settings that change the whole UI:** text size scales the root font (all sizes are rem) and "Reduce motion" sets
  `:root[data-motion="reduce"]`; both are applied before first paint by `public/boot.js`. Check motion with
  `reducedMotion()` (`src/ui/motion.ts`), never `matchMedia` directly.
- **Output names:** `suffixName(name, "merged")` translates the word through `setSuffixLanguage` (App sets it from
  `t.suffixWords`); add a new suffix to `suffixWords` in both languages.
- **i18n:** `ar: typeof en`, so a missing Arabic string fails `tsc`. `arCount()` handles Arabic plurals.
- **Tests:** `tests/` mirrors `src/`; fixtures are original content (`fixtures/README.md`). Env is node; add
  `// @vitest-environment happy-dom` for DOM tests. Rust tests sit next to the code.
