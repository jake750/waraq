import type { Strings } from "../i18n";
import { useT } from "../i18n";
import { isMac } from "../platform";
import { TOOL_KEYS } from "../editor/toolKeys";
import { useEscape } from "../ui/useEscape";

/** A group of shortcuts: its heading, then rows of keys (shown side by side) and what they do. */
export type ShortcutSection = { title: string; rows: [string[], string][] };

const modKey = () => (isMac() ? "⌘" : "Ctrl");

/** The reader's keys (and the app-wide ones), by what they are for. */
export function readerShortcuts(t: Strings): ShortcutSection[] {
  const m = modKey();
  return [
    {
      title: t.kbdGroupMove,
      rows: [
        [["←", "→"], t.kbdPages],
        [["Space", "⇧ Space"], t.kbdScreen],
        [["PgUp", "PgDn"], t.kbdTurn],
        [["↑", "↓"], t.kbdLines],
        [["Home", "End", `${m} Home`, `${m} End`], t.kbdFirstLast],
        [[`${m} G`], t.kbdGoTo],
        [[`${m} F`], t.kbdFind],
        [["F3", "⇧ F3"], t.kbdFindNext],
        [["Alt ←", "Alt →"], t.kbdHistory],
      ],
    },
    {
      title: t.kbdGroupView,
      rows: [
        [[`${m} +`, `${m} −`], t.kbdZoom],
        [[`${m} 0`], t.kbdFit],
        [[`${m} 1`], t.kbdActual],
        [[`${m} 2`], t.kbdFitPage],
        [["F11"], t.kbdFull],
        [["R"], t.kbdRotate],
        [["N"], t.kbdNight],
      ],
    },
    {
      title: t.kbdGroupFile,
      rows: [
        [[`${m} O`], t.kbdOpen],
        [[`${m} ,`], t.kbdSettings],
        [[`${m} V`], t.kbdPastePath],
        [[`${m} ⇧ T`], t.kbdReopen],
        [[`${m} Tab`, `${m} ⇧ Tab`], t.kbdTabs],
        [[`${m} W`], t.kbdCloseTab],
        [[`${m} D`], t.kbdBookmark],
        [[`${m} A`], t.kbdSelectText],
        [[`${m} P`], t.kbdPrint],
        [["Esc"], t.kbdClose],
        [["?"], t.kbdHelp],
      ],
    },
  ];
}

/** The editor's keys: the tools' letters, then editing. */
export function editorShortcuts(t: Strings, tools: [string, string][]): ShortcutSection[] {
  const m = modKey();
  return [
    { title: t.kbdGroupTools, rows: tools.map(([key, label]) => [[key], label]) },
    {
      title: t.kbdGroupEdit,
      rows: [
        [[`${m} S`], t.kbdSave],
        [[`${m} F`, `${m} H`], t.kbdFindReplace],
        [[`${m} X`], t.kbdCut],
        [["Tab", "⇧ Tab"], t.kbdNextMark],
        [[`${m} Z`, `${m} ⇧ Z`], t.kbdUndo],
        [[`${m} C`, `${m} V`], t.kbdCopyMark],
        [[`${m} D`], t.kbdDuplicate],
        [[`${m} A`], t.kbdSelectPage],
        [[`${m} ]`, `${m} [`], t.kbdOrder],
        [["←↑→↓", "⇧"], t.kbdNudge],
        [["Enter"], t.kbdEditMark],
        [["Delete"], t.kbdDelete],
        [["Esc"], t.kbdDeselect],
        [["?"], t.kbdHelp],
      ],
    },
    {
      title: t.kbdGroupView,
      rows: [
        [[`${m} +`, `${m} −`], t.kbdZoom],
        [[`${m} 0`], t.kbdFit],
        [["PgUp", "PgDn"], t.kbdPageStep],
        [["Home", "End"], t.kbdFirstLast],
      ],
    },
  ];
}

/** The editor's tool letters with their names, for `editorShortcuts`. */
export const toolKeyRows = (names: Partial<Record<string, string>>): [string, string][] =>
  Object.entries(TOOL_KEYS).flatMap(([tool, key]) => (key && names[tool] ? [[key, names[tool]!] as [string, string]] : []));

/** The keyboard shortcuts, grouped (opened with "?", or from Settings). */
export default function ShortcutsDialog({ sections, onClose }: { sections: ShortcutSection[]; onClose(): void }) {
  const t = useT();
  useEscape(onClose);
  return (
    <>
      <div className="scrim" onClick={onClose} />
      <div className="dialog kbd-dialog" role="dialog" aria-modal="true" aria-labelledby="kbd-title">
        <h2 id="kbd-title">{t.kbdTitle}</h2>
        <div className="kbd-sections">
          {sections.map((sec) => (
            <section key={sec.title}>
              <h3 className="kbd-head">{sec.title}</h3>
              <dl className="kbd-list">
                {sec.rows.map(([keys, label]) => (
                  <div key={label}>
                    <dt dir="ltr">
                      {keys.map((k) => (
                        <kbd key={k}>{k}</kbd>
                      ))}
                    </dt>
                    <dd>{label}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
        <div className="dialog-actions">
          <button className="btn btn-primary" onClick={onClose} autoFocus>
            {t.close}
          </button>
        </div>
      </div>
    </>
  );
}
