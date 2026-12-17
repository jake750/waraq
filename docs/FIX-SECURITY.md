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
