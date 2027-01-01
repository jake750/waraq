import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { copyText } from "../ui/clipboard";
import { plainNotes } from "../update/notes";
import { CREDITS } from "./credits";
import { PanelLeft, BookOpen, Bug, Check, Copy, Download, Keyboard, Trash2, Home as HomeIcon, RefreshCw, FileOutput, FileText, Settings, StickyNote, ShieldCheck, Wrench, X, ChevronDown } from "lucide-react";
import { useLang, useT, type Lang } from "../i18n";
import { BACK_DIALOG, useBack } from "./back";
import { clearSearchHistory, loadLastUpdateCheck, loadResume, loadSearchHistory, saveResume, resolveTheme, TEXT_SCALES, type MotionPref, type ThemePref } from "../prefs";
import ShortcutsDialog, { readerShortcuts } from "./Shortcuts";
import { isAndroid } from "../platform";
import type { Updates } from "../update/useUpdates";
import { reportUrl, systemName } from "./report";
import { DOC_OPEN, OPEN_SETTINGS } from "./events";
import { ICON } from "./icons";
import Presence from "../ui/Presence";
import { useSheetDrag } from "../ui/useSheetDrag";
import { startLayout } from "../ui/breakpoints";
import { lastCheckText } from "./time";

export type Route = "home" | "convert" | "tools" | "notes" | "docs" | "reader" | "editor";

type Props = {
  route: Route;
  onRoute(r: Route): void;
  /** The pointer or focus reached a screen's button: its code can start loading before the click. */
  onIntent?(r: Route): void;
  readerAvailable: boolean;
  /** A conversion is running: the Convert item says so wherever you are. */
  converting?: boolean;
  theme: ThemePref;
  onTheme(t: ThemePref): void;
  updates: Updates;
  /** Desktop: LibreOffice's state, and a way to get it. Absent on Android. */
  office?: { installed: boolean; version: string; canInstall: boolean } | null;
  onGetOffice?(): void;
  /** Text size and motion, from Settings. */
  display: { textScale: number; motion: MotionPref };
  onDisplay(change: Partial<{ textScale: number; motion: MotionPref }>): void;
  /** Empties Recent (the screen offers Undo). */
  onClearRecent?(): void;
  children: ReactNode;
};

// Set by Vite at build time; missing in tests.
declare const __COMMIT__: string | undefined;
const COMMIT = typeof __COMMIT__ === "string" ? __COMMIT__ : "";

function UpdateSection({ u }: { u: Updates }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const id = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(id);
  }, [copied]);
  const s = u.state;
  // Read on every draw (a small stored number), so a check made just now shows at once.
  const lastCheck = loadLastUpdateCheck();
  const status =
    s.status === "checking"
      ? t.updChecking
      : s.status === "latest"
        ? t.updLatest
        : s.status === "error"
          ? t.updError
          : s.status === "unavailable"
            ? t.updUnavailable
            : s.status === "available"
              ? t.updAvailable(s.found.version)
              : s.status === "permission"
                ? t.updPermission
              : s.status === "failed"
                ? t.updFailed
              : s.status === "installing"
                ? t.updInstalling(s.progress)
                : null;
  return (
    <div className="pref">
      <span className="field-label">{t.updTitle}</span>
      <div className="update-box">
        <div className="update-head">
          <span className="update-version">
            {u.version ? t.updVersion(u.version) : t.appName}
            {COMMIT && <small className="update-commit"> · {COMMIT}</small>}
            {u.version && (
              <button
                className="icon-btn icon-btn-sm"
                onClick={() => copyText(`Waraq ${u.version}${COMMIT ? ` (${COMMIT})` : ""}`).then(() => setCopied(true), () => {})}
                title={copied ? t.copied : t.copyVersion}
                aria-label={copied ? t.copied : t.copyVersion}
              >
                {copied ? <Check size={ICON.sm} /> : <Copy size={ICON.sm} />}
              </button>
            )}
          </span>
          {s.status === "available" || s.status === "installing" || s.status === "permission" || s.status === "failed" ? (
            <button className="btn btn-primary btn-sm" onClick={u.install} disabled={s.status === "installing"}>
              <Download size={ICON.sm} />
              {s.status === "failed" ? t.updRetry : isAndroid() ? t.updDownload : t.updInstall}
            </button>
          ) : (
            <button className="btn btn-ghost btn-sm" onClick={u.check} disabled={s.status === "checking"}>
              <RefreshCw size={ICON.sm} className={s.status === "checking" ? "spin" : undefined} />
              {t.updCheck}
            </button>
          )}
        </div>
        {status && (
          <p className={s.status === "error" || s.status === "failed" ? "update-status error" : "update-status"} role="status">
            {status}
          </p>
        )}
        {/* When it last looked, so "latest" (or no news) can be trusted without checking again. */}
        {(s.status === "idle" || s.status === "latest") && lastCheck && <p className="settings-hint">{t.updLastChecked(lastCheckText(lastCheck, t.locale))}</p>}
        {s.status === "installing" && s.progress !== null && (
          <div className="update-bar" role="progressbar" aria-label={t.updProgress} aria-valuenow={s.progress} aria-valuemin={0} aria-valuemax={100}>
            <span style={{ "--p": s.progress / 100 } as CSSProperties} />
          </div>
        )}
        {(s.status === "available" || s.status === "installing") && s.found.notes && (
          <p className="update-notes" dir="auto">
            {plainNotes(s.found.notes)}
          </p>
        )}
        <label className="check">
          <input type="checkbox" checked={u.auto} onChange={(e) => u.setAuto(e.target.checked)} />
          {t.updAuto}
        </label>
      </div>
    </div>
  );
}

/** Shown when the check at launch finds a new version: update right here, or later from Settings. */
function UpdatePrompt({ u }: { u: Updates }) {
  const t = useT();
  const s = u.state;
  if (!u.prompt || (s.status !== "available" && s.status !== "installing" && s.status !== "permission" && s.status !== "failed")) return null;
  const installing = s.status === "installing";
  const pct = installing ? s.progress : null;
  return (
    <div className="update-prompt" role="dialog" aria-labelledby="update-prompt-title">
      <div className="update-prompt-head">
        <span className="update-prompt-icon" aria-hidden="true">
          <Download size={ICON.md} />
        </span>
        <div>
          <strong id="update-prompt-title">{t.updPromptTitle(s.found.version)}</strong>
          <p role="status">
            {installing
              ? pct === 100 && isAndroid()
                ? t.updOpening
                : t.updInstalling(pct)
              : s.status === "permission"
                ? t.updPermission
                : s.status === "failed"
                  ? t.updFailed
                  : t.updPromptBody}
          </p>
        </div>
      </div>
      {installing && (
        <div className="update-bar" role="progressbar" aria-label={t.updProgress} aria-valuenow={pct ?? undefined} aria-valuemin={0} aria-valuemax={100}>
          <span style={{ "--p": (pct ?? 0) / 100 } as CSSProperties} />
        </div>
      )}
      {/* What the new version brings, folded so the prompt stays small. */}
      {s.found.notes && (
        <details className="update-whatsnew">
          <summary>{t.updWhatsNew}</summary>
          <p dir="auto">{plainNotes(s.found.notes)}</p>
        </details>
      )}
      <div className="update-prompt-actions">
        <button className="btn btn-ghost btn-sm" onClick={u.dismiss} disabled={installing && !isAndroid()}>
          {t.updLater}
        </button>
        <button className="btn btn-primary btn-sm" onClick={u.install} disabled={installing}>
          {s.status === "failed" ? t.updRetry : t.updNow}
        </button>
      </div>
    </div>
  );
}

function OfficeSection({ office, onGet }: { office: { installed: boolean; version: string; canInstall: boolean }; onGet(): void }) {
  const t = useT();
  return (
    <div className="pref">
      <span className="field-label">{t.officePref}</span>
      <p className="settings-hint">{office.installed ? t.officeInstalledAs(office.version) : t.officeNotInstalled}</p>
      {!office.installed && !office.canInstall && <p className="settings-hint">{t.officeInstallYourself}</p>}
      {!office.installed && office.canInstall && (
        <button className="btn btn-ghost btn-sm" onClick={onGet}>
          <Download size={ICON.sm} />
          {t.officeGet}
        </button>
      )}
    </div>
  );
}

function Prefs({
  theme,
  onTheme,
  updates,
  office,
  onGetOffice,
  display,
  onDisplay,
  onClearRecent,
  onShowKeys,
}: Pick<Props, "theme" | "onTheme" | "updates" | "office" | "onGetOffice" | "display" | "onDisplay" | "onClearRecent"> & { onShowKeys?(): void }) {
  const t = useT();
  const { lang, setLang } = useLang();
  // Past searches live on this device only; one button forgets them.
  const [searches, setSearches] = useState(() => loadSearchHistory().length);
  const [resume, setResume] = useState(loadResume);
  // What the last button here did, for the ones whose effect isn't visible (forgetting searches, a report).
  const [said, setSaid] = useState("");
  const langs: [Lang, string][] = [
    ["en", t.langEnglish],
    ["ar", t.langArabic],
  ];
  const themes: [ThemePref, string][] = [
    ["light", t.themeLight],
    ["dark", t.themeDark],
    ["system", t.themeSystem],
  ];
  return (
    <>
      {/* The privacy promise comes first, in one line: it is what the app is about. The details open under it. */}
      <details className="settings-note">
        <summary>
          <ShieldCheck size={ICON.md} aria-hidden />
          <span>{t.settingsPrivacy}</span>
          <ChevronDown size={ICON.sm} className="settings-note-more" aria-hidden />
        </summary>
        <p>{t.settingsPrivacyMore}</p>
      </details>
      <div className="pref">
        <span className="field-label" id="lang-label">
          {t.language}
        </span>
        <div className="segmented" role="group" aria-labelledby="lang-label">
          {langs.map(([l, label]) => (
            <button key={l} aria-pressed={lang === l} onClick={() => setLang(l)} lang={l}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="pref">
        <span className="field-label" id="theme-label">
          {t.theme}
        </span>
        <div className="segmented theme-choice" role="group" aria-labelledby="theme-label">
          {themes.map(([v, label]) => (
            <button key={v} aria-pressed={theme === v} onClick={() => onTheme(v)}>
              {/* A small picture of the app in that theme: the desk, a sheet and a line of ink. */}
              <span className={`theme-swatch theme-swatch-${v}`} aria-hidden>
                <i />
              </span>
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="pref">
        <span className="field-label" id="text-size-label">
          {t.textSize}
        </span>
        <div className="segmented" role="group" aria-labelledby="text-size-label">
          {TEXT_SCALES.map((v) => (
            <button key={v} aria-pressed={display.textScale === v} onClick={() => onDisplay({ textScale: v })}>
              <span style={{ fontSize: `${v}em` }} aria-hidden>
                {t.textSizeSample}
              </span>
              <span className="sr-only">{`${Math.round(v * 100)}%`}</span>
            </button>
          ))}
        </div>
        <label className="check">
          <input type="checkbox" checked={display.motion === "reduce"} onChange={(e) => onDisplay({ motion: e.target.checked ? "reduce" : "system" })} />
          {t.reduceMotion}
        </label>
        <p className="settings-hint">{t.reduceMotionHint}</p>
        <label className="check">
          <input
            type="checkbox"
            checked={resume}
            onChange={(e) => {
              setResume(e.target.checked);
              saveResume(e.target.checked);
            }}
          />
          {t.resumeReading}
        </label>
        {(display.textScale !== 1 || display.motion !== "system") && (
          <button type="button" className="link-btn" onClick={() => onDisplay({ textScale: 1, motion: "system" })}>
            {t.displayReset}
          </button>
        )}
      </div>
      {(onShowKeys || onClearRecent || searches > 0) && (
        <div className="pref">
          <span className="field-label">{t.settingsMore}</span>
          <div className="pref-actions">
            {onShowKeys && (
              <button className="btn btn-ghost btn-sm" onClick={onShowKeys}>
                <Keyboard size={ICON.sm} />
                {t.kbdTitle}
              </button>
            )}
            {onClearRecent && (
              <button className="btn btn-ghost btn-sm" onClick={onClearRecent}>
                <Trash2 size={ICON.sm} />
                {t.clearRecent}
              </button>
            )}
            {searches > 0 && (
              <button
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  clearSearchHistory();
                  setSearches(0);
                  setSaid(t.searchesCleared);
                }}
              >
                <Trash2 size={ICON.sm} />
                {t.clearSearches}
              </button>
            )}
          </div>
        </div>
      )}
      <p className="settings-hint" role="status">
        {said}
      </p>
      <UpdateSection u={updates} />
      {office && onGetOffice && <OfficeSection office={office} onGet={onGetOffice} />}
      <div className="pref">
        <span className="field-label">{t.reportTitle}</span>
        <p className="settings-hint">{t.reportHint}</p>
        <button
          className="btn btn-ghost btn-sm"
          onClick={async () => {
            const ui = `${lang} · ${resolveTheme(theme)}${display.textScale !== 1 ? ` · text ${Math.round(display.textScale * 100)}%` : ""}`;
            const url = reportUrl(updates.version, systemName(navigator.userAgent), t.reportIssueTitle, t.reportIssueBody, ui);
            // No browser could open (none set, or blocked): copy the link so the report can still be made.
            const copyInstead = () => copyText(url).then(() => setSaid(t.reportCopied), () => setSaid(t.actionFailed));
            if ("__TAURI_INTERNALS__" in window) {
              const { openUrl } = await import("@tauri-apps/plugin-opener");
              await openUrl(url).catch(copyInstead);
            } else window.open(url, "_blank", "noopener"); // returns null even when it opens: nothing to check
          }}
        >
          <Bug size={ICON.sm} />
          {t.reportButton}
        </button>
      </div>
      <div className="pref">
        <span className="field-label">{t.about}</span>
        <p className="settings-hint">{t.aboutText}</p>
        <details className="credits">
          <summary>{t.openSource}</summary>
          <ul dir="ltr">
            {CREDITS.map((c) => (
              <li key={c.name}>
                <span>{c.name}</span>
                <small>{c.license}</small>
              </li>
            ))}
          </ul>
        </details>
      </div>
    </>
  );
}

export default function Layout(p: Props) {
  const t = useT();
  // The editor is reached from Tools (or the reader); Tools stays marked as where you are.
  const current: Route = p.route === "editor" ? "tools" : p.route;
  // While reading or editing, the sidebar folds to an icon rail so the page gets the room.
  // Elsewhere the user can fold it by hand; the choice is remembered. Until they choose, narrow
  // tablets start folded, so the content isn't squeezed beside a full sidebar.
  const [writing, setWriting] = useState(false);
  useEffect(() => {
    const on = (e: Event) => setWriting(!!(e as CustomEvent<boolean>).detail);
    window.addEventListener(DOC_OPEN, on);
    return () => window.removeEventListener(DOC_OPEN, on);
  }, []);
  const autoRail = p.route === "reader" || p.route === "editor" || writing;
  const [chosen, setChosen] = useState<boolean | null>(() => {
    try {
      const saved = localStorage.getItem("waraq.sidebarFolded");
      if (saved !== null) return saved === "1";
    } catch {
      /* nothing saved */
    }
    return null;
  });
  // Until there is a choice it follows the width, also when the tablet is turned.
  const [narrow, setNarrow] = useState(() => startLayout(window.innerWidth).sidebarFolded);
  useEffect(() => {
    const on = () => setNarrow(startLayout(window.innerWidth).sidebarFolded);
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  const folded = chosen ?? narrow;
  const toggleFold = () => {
    setChosen(!folded);
    try {
      localStorage.setItem("waraq.sidebarFolded", folded ? "0" : "1");
    } catch {
      /* not remembered */
    }
  };
  const rail = autoRail || folded;
  const [settings, setSettings] = useState(false);
  const [keys, setKeys] = useState(false);
  useBack(settings, () => setSettings(false), BACK_DIALOG);
  useEffect(() => {
    const on = () => setSettings(true);
    window.addEventListener(OPEN_SETTINGS, on);
    return () => window.removeEventListener(OPEN_SETTINGS, on);
  }, []);
  // Ctrl+, (⌘, on macOS) opens Settings from anywhere, as in most desktop apps.
  useEffect(() => {
    if (isAndroid()) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "," || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.defaultPrevented) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      e.preventDefault();
      setSettings(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => {
    if (!settings) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setSettings(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [settings]);
  // "?" lists the keys on Home, Convert and Tools too (the reader and the editor show their own lists).
  const plainScreen = p.route === "home" || p.route === "convert" || p.route === "tools";
  useEffect(() => {
    if (isAndroid() || !plainScreen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "?" || e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
      if ((e.target as HTMLElement | null)?.closest?.("input, textarea, select, [contenteditable]")) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      e.preventDefault();
      setKeys(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [plainScreen]);
  const closeSettings = () => setSettings(false);
  const sheetDrag = useSheetDrag(closeSettings);
  const us = p.updates.state.status;
  const prompting = !settings && p.updates.prompt && (us === "available" || us === "installing" || us === "permission" || us === "failed");
  const hasUpdate = us === "available" || us === "permission" || us === "failed";
  const settingsIcon = (
    <span className="badge-wrap">
      <Settings size={ICON.md} />
      {hasUpdate && <span className="badge-dot" aria-label={t.updBadge} />}
    </span>
  );
  // `said`: what a screen reader hears instead of the label (the label plus its state).
  const items: { r: Route; label: string; icon: ReactNode; said?: string }[] = [
    { r: "home", label: t.navHome, icon: <HomeIcon size={ICON.md} /> },
    {
      r: "convert",
      label: t.navConvert,
      said: p.converting ? `${t.navConvert} — ${t.jobRunning}` : undefined,
      icon: (
        <span className="badge-wrap">
          <FileOutput size={ICON.md} />
          {p.converting && <span className="badge-dot busy-dot" aria-hidden />}
        </span>
      ),
    },
    { r: "tools", label: t.navTools, icon: <Wrench size={ICON.md} /> },
    { r: "notes", label: t.navNotes, icon: <StickyNote size={ICON.md} /> },
    { r: "docs", label: t.navDocs, icon: <FileText size={ICON.md} /> },
    // The reader tab only exists while a document is open: no dead, disabled tab.
    ...(p.readerAvailable ? [{ r: "reader" as Route, label: t.navReader, icon: <BookOpen size={ICON.md} /> }] : []),
  ];
  // One ink pill per bar slides to the current item instead of each item lighting up on its own.
  const navIndex = items.findIndex((i) => i.r === current);
  // Settings has no tab on phones: its gear is at the top of Home.
  const tabOrder = items.map((i) => i.r);
  const tabIndex = tabOrder.indexOf(current);
  return (
    <div className={rail ? "shell rail" : "shell"}>
      <a className="skip-link" href="#content">
        {t.skipToContent}
      </a>
      <aside className="sidebar">
        <div className="brand">
          <img src="/logo.svg" alt="" />
          <span className="nav-label">{t.appName}</span>
        </div>
        <nav>
          {navIndex >= 0 && <span className="nav-ink" aria-hidden style={{ "--nav": navIndex } as CSSProperties} />}
          {items.map((i) => (
            <button
              key={i.r}
              // The reader item grows in when a document opens (it doesn't exist before).
              className={i.r === "reader" ? "nav-item nav-new" : "nav-item"}
              aria-current={current === i.r ? "page" : undefined}
              onClick={() => p.onRoute(i.r)}
              onPointerEnter={() => p.onIntent?.(i.r)}
              onFocus={() => p.onIntent?.(i.r)}
              title={rail ? (i.said ?? i.label) : undefined}
              aria-label={i.said ?? i.label}
            >
              {i.icon}
              <span className="nav-label">{i.label}</span>
            </button>
          ))}
        </nav>
        <div className="sidebar-foot">
          {!autoRail && (
            <button
              className="nav-item fold-toggle"
              onClick={toggleFold}
              aria-expanded={!folded}
              title={rail ? t.sidebarExpand : undefined}
              aria-label={folded ? t.sidebarExpand : t.sidebarFold}
            >
              <PanelLeft size={ICON.md} />
              <span className="nav-label">{t.sidebarFold}</span>
            </button>
          )}
          <button
            className="nav-item"
            onClick={() => setSettings(true)}
            title={rail ? t.settings : undefined}
            aria-label={hasUpdate ? `${t.settings} — ${t.updBadge}` : t.settings}
          >
            {settingsIcon}
            <span className="nav-label">{t.settings}</span>
          </button>
        </div>
      </aside>
      <main className="content" id="content" tabIndex={-1}>
        {p.children}
      </main>
      <nav className="tabbar" style={{ "--tabs": tabOrder.length } as CSSProperties}>
        {tabIndex >= 0 && <span className="tab-ink" aria-hidden style={{ "--tab": tabIndex } as CSSProperties} />}
        {/* The reader tab, when a document is open, goes last so the other tabs never move. */}
        {items.filter((i) => i.r !== "reader").map((i) => (
          <button key={i.r} aria-current={current === i.r ? "page" : undefined} aria-label={i.said} onClick={() => p.onRoute(i.r)} onPointerDown={() => p.onIntent?.(i.r)}>
            {i.icon}
            {i.label}
          </button>
        ))}
        {items
          .filter((i) => i.r === "reader")
          .map((i) => (
            <button key={i.r} className="nav-new" aria-current={current === i.r ? "page" : undefined} onClick={() => p.onRoute(i.r)}>
              {i.icon}
              {i.label}
            </button>
          ))}
      </nav>
      <Presence show={!!prompting}>
        <UpdatePrompt u={p.updates} />
      </Presence>
      <Presence show={settings} modal>
        <>
          <div className="scrim" onClick={closeSettings} />
          <div className="sheet settings" role="dialog" aria-modal="true" aria-labelledby="settings-title">
            {/* Drag down to close (phones); the line is a real grip, not decoration. */}
            <div className="sheet-handle" {...sheetDrag} />
            <div className="sheet-head">
              <h2 id="settings-title">{t.settings}</h2>
              <button className="icon-btn" onClick={() => setSettings(false)} aria-label={t.close} title={t.close}>
                <X size={ICON.md} />
              </button>
            </div>
            <Prefs
              theme={p.theme}
              onTheme={p.onTheme}
              display={p.display}
              onDisplay={p.onDisplay}
              onClearRecent={
                p.onClearRecent &&
                (() => {
                  setSettings(false);
                  p.onClearRecent!();
                })
              }
              onShowKeys={
                isAndroid()
                  ? undefined
                  : () => {
                      setSettings(false);
                      setKeys(true);
                    }
              }
              updates={p.updates}
              office={p.office}
              onGetOffice={
                p.onGetOffice &&
                (() => {
                  setSettings(false);
                  p.onGetOffice!();
                })
              }
            />
          </div>
        </>
      </Presence>
      <Presence show={keys} modal>
        <ShortcutsDialog sections={readerShortcuts(t)} onClose={() => setKeys(false)} />
      </Presence>
    </div>
  );
}
