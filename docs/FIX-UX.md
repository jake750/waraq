# FIX-UX: user-experience fixes in batches of 20

Owner: the UX session (flows and friction: Home and Recent, opening and sharing, the conversion flow,
errors people can act on, confirmations and undo, settings, first run, accessibility, wording in both
languages). Other sessions own design, lightness, speed, performance, editing (`src/editor`), reading
(`src/reader`) and security. Shipped work already listed in `REVIEW-3x100.md` is not redone.

Each item: what the friction was → what changed, and where.

## Batch 1

1. Failures (saving, printing, copying, reading aloud, sharing) showed with the "information" icon and
   were read out politely → they are errors: red edge, alert role (`src/shell/toast.ts`).
2. A crash on Home: "Back to Home" did nothing (the route didn't change, so the screen stayed broken)
   → it tries the screen again (`ErrorBoundary`, a retry counter).
3. The crash screen had no way to report what happened → "Copy details" copies the error and the
   version for a bug report.
4. Recent said "45 days ago" → after a week it shows the date ("3 Nov"; with the year when it isn't
   this year) (`src/shell/time.ts`, `RecentList`).
5. A Recent row's tooltip was its internal key (an opaque `content://` address on Android) → the full
   path for files on disk, the name otherwise.
6. Recent's menu had no Open → "Open" comes first, as in a file manager.
7. Recent's menu: "Copy path" for files on disk (desktop), for sharing a location or a terminal.
8. Dragging files over the reader, the editor or Tools showed nothing until the drop → a full-window
   "Drop to open" hint (`App.tsx`, `home.css`).
9. "Edit and sign" and the reader's Edit showed nothing while a big file loaded → the same "Loading…"
   card as opening a file.
10. Editing a password-protected PDF said only "This PDF is password-protected" → it says to save a
    copy without the password with the Password tool first.
11. Conversion errors that left you stuck: "unsupported" spoke of PDF for every target; "failed",
    "too long" and "couldn't install" gave no next step → each says what to try.
12. The LibreOffice dialog: its text wasn't tied to it for screen readers, and the download bar had no
    name or range → `aria-describedby`, a named progress bar.
13. Settings: Language and Theme buttons were read without saying what they choose → labelled groups.
14. Settings: the release notes under Updates were raw Markdown (the launch prompt already cleaned
    them) → `plainNotes` there too.
15. Settings: "Forget past searches" and the problem report gave no sign they had worked → a short
    status line under the buttons.
16. "Report a problem" did nothing when no browser could open → the link is copied and the status
    line says so.
17. No key for Settings → Ctrl+, (⌘, on macOS) opens it; listed under "?".
18. Convert: once a folder was chosen, another one couldn't be picked (choosing the same option does
    nothing) → "Choose another folder…" option; the chosen folder shows by its name.
19. Convert on Android said "drop them here" (no drag and drop there) → "Choose files to convert".
20. The password prompt on Android named the file "Document.pdf" → the file's real name.
