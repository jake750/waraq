# Security fixes

Batches of 20, each closing a concrete risk. Every item names the risk, the fix and where it lives.
Tests sit next to the Rust code or mirror `src/` under `tests/`.

## Batch 1

1. **App CSP left plugins, `<base>`, form posts and frames open.** Added `object-src 'none'`,
   `base-uri 'self'`, `form-action 'none'`, `frame-src 'none'` (`tauri.conf.json`). Test:
   `tests/tauriConfig.test.ts`.
2. **Converted HTML CSP did not cover `<base>` or form submission** (`form-action` does not fall back to
   `default-src`). Added `base-uri 'none'; form-action 'none'` (`htmlDocument`, `src/convert/fromHtml.ts`).
3. **Link scheme check could be dodged** with tabs, newlines or control characters inside the scheme
   (`java&#9;script:`), and unknown schemes (`ms-msdt:`, `file:`) were kept. `safeLink()` reads the scheme
   with those characters removed and keeps only http, https, mailto, tel, fragments and relative links
   (`src/convert/sanitize.ts`).
4. **PDF links with a sign-in part** (`https://bank.example@evil.example/`) show one site and open another.
   `safeUrl` refuses URLs carrying a user name or password (`src/reader/links.ts`).
5. **`read_file` accepted devices and pipes:** `/dev/zero` or `\\.\NUL` report size 0 and the read never
   ends (or fills memory). Only regular files are read now (`read_bytes_max`, `files.rs`).
6. **`percent_decode` could panic** when a `%` was followed by a multi-byte character (string slice inside
   a character). Decodes bytewise now (`files.rs`).
7. **`android_save_to_downloads` took any path and the plugin deletes the source afterwards.** Only the
   app's own temporary outputs (`<cache>/outputs`) are accepted, checked after resolving `..` and links
   (`files::inside`, `mobile.rs`).
8. **Same command: the name went into a folder path on Android 9 and older** (`File(dir, name)`), and the
   MIME type was free text. The name goes through `sanitize_file_name`; the type must be a plain
   `type/subtype` (`safe_mime`, `mobile.rs`).
9. **`android_install_apk` handed any path to the system installer** through the FileProvider. Only an
   `.apk` inside `<cache>/updates` (where the app downloads updates) is accepted (`mobile.rs`).
10. **Android updates could go backwards:** the UI passes the version, so an older signed release (with
    the same key, so Android accepts it) could be installed. `is_newer` refuses anything not newer than the
    running version (`update.rs`).
11. **The APK download had no size limit and no format check:** a server or captive portal could fill the
    phone or hand an HTML page to the installer. Capped at `MAX_APK_BYTES`, and the file must start like a
    ZIP (`looks_like_apk`, `update.rs`).
12. **Incoming "Open with"/"Share" URIs were taken as they came.** A `file://` URI is read with the app's
    own permissions (its private files included), and a URI of our own FileProvider would re-share our
    cache. Only `content://` URIs of other providers pass (`incoming_uri_ok`, `mobile.rs`).
13. **The FileProvider exposed the whole app cache** (`cache-path "."`): any cache file could be granted to
    another app by a share/view call. Only `updates/` is mapped now (`res/xml/file_paths.xml`).
14. **Private copies of opened documents (`files/recent`) went into cloud backups and phone-to-phone
    transfers.** Excluded through `fullBackupContent` (Android ≤ 11) and `dataExtractionRules` (12+);
    settings are still backed up (`AndroidManifest.xml`, `res/xml/backup_rules.xml`,
    `res/xml/data_extraction_rules.xml`).
15. **LibreOffice could update links and run active content while converting** (external file/web links in
    spreadsheets and texts, OLE/DDE). The private profile now sets link updates to "never" in Calc and
    Writer, `DisableActiveContent` and `BlockUntrustedRefererLinks` (`SAFE_SETTINGS`, `office.rs`).
16. **Profiles from older versions never got new settings:** the check stopped once the macro setting was
    there. Each setting is now added on its own when missing (`ensure_macros_off`, `office.rs`).
17. **The hidden Windows print window allowed `data:` navigations**, a new document without the page's
    CSP. Only `file:` and `about:` now (`print_nav_allowed`, `print.rs`).
18. **Pasted paths could point at internet hosts:** opening `\\host\share\x.pdf` makes Windows sign in to
    that host with the user's account. Only plain local-network names pass; dotted names, addresses,
    WebDAV (`@SSL`), device paths (`\\?\`, `\\.\`) and `//host` are ignored (`src/files/pasted.ts`).
19. **CI gave every job a write token, and checkouts kept it in `.git`.** Default `contents: read`; only
    the `release` and `android` jobs get `contents: write`; `persist-credentials: false` everywhere;
    `build-macos.yml` read-only (`.github/workflows/`).
20. **Third-party actions that see the signing secrets ran from movable tags** (`tauri-action@v0`,
    `rust-toolchain@stable`, `rust-cache@v2`). Pinned to commit SHAs with the tag in a comment.

## Batch 2

1. **Outputs could be programs:** the webview chooses both the folder and the name of a new file, so a
   `.exe`, `.bat`, `.lnk` or `.js` could be written into a folder such as Startup. Names ending in a
   runnable extension are refused (`is_runnable_name`, `save_output` in `files.rs`, `office_convert`).
2. **`reveal_output` and `list_pdfs` took relative paths,** read against the app's current folder. Both
   need an absolute path now (`files.rs`).
3. **The hidden Windows print window ran page scripts** and kept a message channel, host objects, dev
   tools and menus. All off; the app's own readiness check (ExecuteScript) still runs (`lock_down`,
   `print.rs`).
4. **LibreOffice's Python runtime and OLE automation were available to documents.** Both off in the
   private profile (`SAFE_SETTINGS`, `office.rs`).
5. **Spreadsheets could be recalculated on load** (WEBSERVICE, links to other files). Pinned to "never"
   for OOXML and ODF (`SAFE_SETTINGS`).
6. **`android_share`/`android_view` passed any URI and type** with a read grant. Only `content://` URIs,
   a plain MIME type, and never the APK type: share and "open with" can't start an install (`mobile.rs`).
7. **`android_print` accepted raw paths,** which the plugin read with the app's own rights. `content://`
   only, in Rust and in `WaraqPlugin.printPdf`.
8. **`android_persist` copied whatever URI it got** into private storage, our own files and `file://`
   included. Only other providers' content URIs get a private copy (`mobile.rs`).
9. **Any app could send a made-up launcher shortcut** to the UI. Only `open`, `last` and `convert` pass
   (`SHORTCUTS`, `mobile.rs`).
10. **A password-protected file showed up in screenshots and the recent-apps preview** (which Android
    saves to disk), as did its password while shown. `FLAG_SECURE` while such a file or its password
    prompt is open (`useSecureScreen`, `src/ui/secureScreen.ts`; `secure` in `WaraqPlugin.kt`).
11. **PDF image bombs:** a tiny stream can claim billions of pixels. pdf.js gets `maxImageSize`
    (`MAX_IMAGE_PIXELS`, `src/pdf/openPdf.ts`).
12. **Photo bombs in images → PDF:** a PNG of a few KB can claim 60 000 × 60 000 pixels. The size is read
    from the PNG/JPEG header before decoding and refused past the limit (`imagePixels`,
    `src/convert/imagesToPdf.ts`).
13. **Shown passwords went to autocorrect, spell checkers and keyboard learning.** Password fields turn
    those off (`PasswordPrompt.tsx`, protect and sign fields in `ToolsScreen.tsx`).
14. **Not done here:** moving `fs:allow-read-file` to an Android-only capability was shipped at the same
    time by another session (`capabilities/android.json`); this batch only adds the test that keeps it so
    (`tests/tauriConfig.test.ts`).
15. **Releases did not check for known holes in shipped dependencies.** The check job runs
    `npm audit --omit=dev --audit-level=high` (`release.yml`).
16. **Dependencies' install scripts ran next to the signing secrets.** Every `npm ci` uses
    `--ignore-scripts` (no dependency needs one).
17. **`mailto:` links with `attach=`** make some mail apps attach a local file. Such links are dropped
    (`safeUrl`, `src/reader/links.ts`).
18. **Private copies outlived Recent:** a file removed from Recent (or Recent cleared) kept its private
    copy on the phone. At start, copies of files no longer in Recent are deleted (after Undo has had its
    time) (`pruneCopies` in `src/files/docRef.ts` and `WaraqPlugin.kt`, `android_prune_copies`).
19. **`office_convert` copied whatever path it got,** a folder, device or pipe included (a copy that can
    hang or never end). Regular files only (`office.rs`).
20. **A certificate or protect/unlock password shown in clear** appeared in screenshots and the
    recent-apps preview. Those tool screens secure the window while the password is shown
    (`useSecureScreen(show)`, `ToolsScreen.tsx`).
