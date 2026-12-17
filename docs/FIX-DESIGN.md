# Waraq: design fixes

Visual design only (layout, type, spacing, colour, icons, dark mode, RTL, consistency, empty/loading/error states).
Each batch was found in the code and in the browser preview (375px and desktop, light and dark), then shipped in one
release. `[x]` = shipped.

## Batch 1 (v0.4.36)

- [x] 1 Recent: a locked file's lock touched an English name, its gap fell on the wrong side (the name is LTR, the
  icon RTL) → the lock sits in its own flex row on the UI's start side with a gap (`RecentList.tsx`, `.recent-name-row`)
- [x] 2 Recent: a starred file's star wore the pressed-toggle tile, so the row looked selected → the filled star alone,
  in `--accent-text` (`components.css`)
- [x] 3 Dark mode: the chosen option of every segmented control (language, theme, text size) was darker than its track
  (`--surface` is below `--surface-2` in dark) and looked sunken → new `--segment-on` token, lighter in dark; hover goes
  half way to it (`tokens.css`, `shell.css`, `motion.css`)
- [x] 4 Segmented options had the track's radius inside a 3px gap (not concentric) → radius less 3px (`shell.css`)
- [x] 5 Settings: checkbox settings were 13px grey, smaller than the sheet's 14px body, and their hint started under
  the box → 14px in `--text`, hint aligned under the label (`components.css`)
- [x] 6 Convert: the format list read "PDF · PDF" → "PDF (to Word, Excel, text or images)", en and ar (`i18n.ts`)
- [x] 7 Update prompt: "What's new" used `--accent` as text (dim in dark) → `--accent-text` (`shell.css`)
- [x] 8 Recent file icons: the lines on the always-light paper used the theme accent, pale-on-pale in dark → new
  `--paper-ink` token, dark ink in both themes (`tokens.css`, `home.css`)
- [x] 9 Dark elevation 3/4 carried the light theme's navy tint, invisible on a dark desk → black (`tokens.css`)
- [x] 10 Phone toast sat at a fixed 84px, under the tab bar on phones with a gesture area → plus
  `env(safe-area-inset-bottom)` (`home.css`)
- [x] 11 Raw spacing values outside the grid (crash actions 10px/8px, job text 3px, Home brand −6px) → tokens
- [x] 12 Drag-over on a drop card thickened its border from 1px to 1.5px and shifted the content → an inset outline
  (`home.css`)
- [x] 13 "Search inside" result cards jumped to a full accent frame on hover, unlike every other pressable card → lift
  with `--stroke-strong` and `--elev-2`, with a transition (`components.css`)
- [x] 14 A tool's page showed only its name; the one-line description from the list was gone → shown under the title
  (`toolSub` in `toolPicker.ts`, tested)
- [x] 15 A tool's empty "choose a file" card didn't say files can be dropped on it → "or drop files here" under the
  button, mouse/trackpad screens only (`ToolsScreen.tsx`, `tools.css`, en and ar)
- [x] 16 `<textarea>` didn't inherit the app font (form fields and options fell back to the system font) → base rule
  (`base.css`)
- [x] 17 Right-click menus in Arabic grew from their top left though they open leftward from the pointer → top right
  in RTL (`components.css`)
- [x] 18 The editor's text and number fields and radio rows were styled only by the Tools screen's lazily loaded
  stylesheet: opened before Tools, they were plain browser boxes (white in dark mode) → moved to `components.css`
- [x] 19 Those fields focused with the generic outline while every other field (selects, search, password) uses the
  accent border and soft ring → the same focus look
- [x] 20 "Loading…" while opening a file was drawn straight over the screen behind it (Recent rows showed through the
  words) → on a raised card of its own (`App.tsx`, `home.css`)

## Batch 2 (v0.4.41)

- [x] 1 Reader side panel: six tabs in a narrow panel scrolled sideways with no scrollbar, the last ones cut to "ال…"
  → they wrap onto a second row, all in sight (`reader.css` `.panel-tabs`)
- [x] 2 Page-colour menu: the grid had three columns for four tones, so "High contrast" sat alone on a second row →
  one row whatever the count (`.tone-tones`)
- [x] 3 Selections, handles and outlines drawn on the page used the theme accent, pale blue in dark mode and nearly
  invisible on white paper → new `--page-accent` token (a vivid ink that reads on white and on night pages) for the
  editor's selection box, resize handles (now white, not a dark-surface "hole"), text-box outline and side handles
- [x] 4 The same for the editor's marquee, alignment guides and "edit text" paragraph hover
- [x] 5 Crop tool: the "keep" outline over the page preview (`tools.css`)
- [x] 6 Reader snapshot box (`.snap-box`)
- [x] 7 Bookmark ribbons on pages and on thumbnails
- [x] 8 Editor note status chip used `--accent` as text → `--accent-text` (dark contrast)
- [x] 9 Editor "forms memory" link the same
- [x] 10 Dialogs could run off a short window (phone on its side, keyboard up) → capped to the viewport, scrolling
  inside (`components.css` `.dialog`)
- [x] 11 Focus looked different field to field: the reader's page number and "go to page" inputs changed only their
  border → the accent border and soft ring every other field has
- [x] 12 The same for the reader's search box and the Recent filter
- [x] 13 The editor's form fields focused with a 2px outline on top of the border → the shared ring
- [x] 14 Empty-state drawings kept their folded corner on the right in Arabic, while every sheet in the app folds on
  the left → mirrored in RTL through an inner group (the float animation keeps the svg's own transform)
- [x] 15 The crash screen's warning icon floated bare, unlike the dialogs' icon tiles → a soft danger tile
- [x] 16 The editor loaded behind a list skeleton (title and rows, the Tools shape) then jumped to a toolbar and a
  page → its own skeleton: a bar across the top and a page (`motion.css`)
- [x] 17 Dark mode: the loading shimmer swept a band of `--surface`, darker than the placeholder, so it read as a
  shadow → `--shimmer` token, a faint light in dark
- [x] 18 The shimmer (and the page placeholders') always swept left to right → in the reading direction (`--dir-x`)
- [x] 19 Dark mode: a matched word in "search inside files" used the page highlight (meant for white paper) under
  light text → `--hit-bg`, a dimmer amber in dark
- [x] 20 Compare tool: added/removed word chips had the 8px input radius on a line of text → the 4px mark radius
