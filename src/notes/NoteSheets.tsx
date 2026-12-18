// The sheets of Notes: a note's paper, its reminder, folders, templates, and the hidden notes' password.

import { useState, type FormEvent } from "react";
import { ArrowDown, ArrowUp, CalendarCheck, CookingPot, GraduationCap, NotebookPen, Pencil, Plane, Plus, ShoppingCart, Trash2, Users, CalendarDays, LayoutTemplate, type LucideIcon } from "lucide-react";
import { useT } from "../i18n";
import { ICON } from "../shell/icons";
import { onRovingKey } from "../ui/roving";
import type { Toast } from "../write/parts";
import { useW } from "../write/strings";
import WSheet, { type Ask } from "../write/WSheet";
import { newItemId } from "../write/library";
import * as N from "./notes";
import { askNotify } from "./reminders";
import type { NotesStore, UserTemplate } from "./store";
import { TEMPLATES, type TemplateId } from "./templates";

export function ColorRow({ value, onPick, label }: { value: N.NoteColor | null; onPick(c: N.NoteColor): void; label: string }) {
  const w = useW();
  return (
    <div className="nt-colors" role="group" aria-label={label} onKeyDown={onRovingKey}>
      {N.COLORS.map((c) => (
        <button key={c} type="button" className="nt-swatch" data-color={c} aria-pressed={value === c} aria-label={w.noteColors[c]} title={w.noteColors[c]} onClick={() => onPick(c)} />
      ))}
    </div>
  );
}

export function PaperSheet({ show, look, onLook, onClose }: { show: boolean; look: N.Look; onLook(l: Partial<N.Look>): void; onClose(): void }) {
  const w = useW();
  const seg = <T extends string | number | boolean>(label: string, values: readonly T[], now: T, name: (v: T) => string, set: (v: T) => void) => (
    <div className="pref">
      <span className="field-label">{label}</span>
      <div className="segmented" role="group" aria-label={label} onKeyDown={onRovingKey}>
        {values.map((v) => (
          <button key={String(v)} type="button" aria-pressed={now === v} onClick={() => set(v)}>
            {name(v)}
          </button>
        ))}
      </div>
    </div>
  );
  return (
    <WSheet show={show} title={w.look} onClose={onClose}>
      <div className="pref">
        <span className="field-label">{w.color}</span>
        <ColorRow value={look.color} label={w.color} onPick={(color) => onLook({ color })} />
      </div>
      {seg(w.paper, N.PAPERS, look.paper, (v) => w.papers[v], (paper) => onLook({ paper }))}
      {seg(w.font, N.FONTS, look.font, (v) => w.fonts[v], (font) => onLook({ font }))}
      {seg(w.textSize, [0, 1, 2] as const, look.size, (v) => [w.sizeSmall, w.sizeNormal, w.sizeLarge][v], (size) => onLook({ size }))}
      {seg(w.spacing, [false, true] as const, look.loose, (v) => (v ? w.spacingLoose : w.spacingNormal), (loose) => onLook({ loose }))}
      {seg(w.writeWidth, ["narrow", "", "wide"] as const, look.width ?? "", (v) => (v === "narrow" ? w.widthNarrow : v === "wide" ? w.widthWide : w.sizeNormal), (v) => onLook({ width: v || undefined }))}
      <p className="settings-hint">{w.lookHint}</p>
    </WSheet>
  );
}

export function ReminderSheet({ show, remind, onSet, onClose, onToast }: { show: boolean; remind?: N.Reminder; onSet(r: N.Reminder | undefined): void; onClose(): void; onToast: Toast }) {
  const w = useW();
  return (
    <WSheet show={show} title={w.reminder} onClose={onClose}>
      {show && <ReminderForm remind={remind} onToast={onToast} onSet={(r) => (onSet(r), onClose())} />}
    </WSheet>
  );
}

function ReminderForm({ remind, onSet, onToast }: { remind?: N.Reminder; onSet(r: N.Reminder | undefined): void; onToast: Toast }) {
  const w = useW();
  const [at, setAt] = useState(() => N.localInput(remind && remind.at > Date.now() ? remind.at : Date.now() + 3_600_000));
  const [repeat, setRepeat] = useState<N.Repeat | null>(remind?.repeat ?? null);
  const quick = N.quickTimes(Date.now());
  const set = async (time: number) => {
    // Without the permission nothing would show: say so, but keep the reminder.
    if (!(await askNotify())) onToast(w.notifyOff, undefined, "error");
    onSet({ at: time, ...(repeat ? { repeat } : {}) });
  };
  const time = new Date(at).getTime();
  const past = !repeat && !(time > Date.now());
  return (
    <>
      <div className="w-chips">
        {quick.map((q) => (
          <button key={q.key} type="button" className="chip" onClick={() => void set(q.at)}>
            {w.quickTimes[q.key]}
          </button>
        ))}
      </div>
      <label className="field">
        <span className="field-label">{w.when}</span>
        <input type="datetime-local" className="text-input" value={at} onChange={(e) => setAt(e.target.value)} />
      </label>
      <div className="pref">
        <span className="field-label">{w.repeat}</span>
        <div className="segmented" role="group" aria-label={w.repeat} onKeyDown={onRovingKey}>
          {([null, "day", "week", "month"] as const).map((r) => (
            <button key={String(r)} type="button" aria-pressed={repeat === r} onClick={() => setRepeat(r)}>
              {w.repeats[r ?? "none"]}
            </button>
          ))}
        </div>
      </div>
      <p className="settings-hint">{/android/i.test(navigator.userAgent) ? w.remindHintPhone : w.remindHint}</p>
      <div className="w-actions">
        {remind && (
          <button type="button" className="btn btn-ghost w-danger" onClick={() => onSet(undefined)}>
            {w.reminderRemove}
          </button>
        )}
        <button type="button" className="btn btn-primary" disabled={!Number.isFinite(time) || past} onClick={() => void set(time)}>
          {w.save}
        </button>
      </div>
    </>
  );
}

export function FoldersSheet({ show, store, folders, notes, onAsk, onClose, onToast }: { show: boolean; store: NotesStore; folders: N.Folder[]; notes: N.NoteMeta[]; onAsk(a: Ask): void; onClose(): void; onToast: Toast }) {
  const w = useW();
  const [open, setOpen] = useState<string | null>(null);
  const put = (id: string, patch: Partial<N.Folder>) => store.setFolders(store.get().folders.map((f) => (f.id === id ? { ...f, ...patch } : f)));
  return (
    <WSheet show={show} title={w.folders} onClose={onClose}>
      {!folders.length && <p className="settings-hint">{w.foldersNone}</p>}
      <ul className="nt-folders">
        {folders.map((f, i) => (
          <li key={f.id}>
            <button type="button" className="nt-swatch nt-swatch-sm" data-color={f.color} aria-expanded={open === f.id} onClick={() => setOpen(open === f.id ? null : f.id)} aria-label={`${w.color}: ${f.name}`} title={w.color} />
            <bdi className="w-grow">{f.name}</bdi>
            <span className="settings-hint">{N.countIn(notes, f.id)}</span>
            <button type="button" className="icon-btn" disabled={!i} onClick={() => store.setFolders(N.moveFolder(folders, f.id, -1))} aria-label={`${w.moveUp}: ${f.name}`} title={w.moveUp}>
              <ArrowUp size={ICON.sm} />
            </button>
            <button type="button" className="icon-btn" disabled={i === folders.length - 1} onClick={() => store.setFolders(N.moveFolder(folders, f.id, 1))} aria-label={`${w.moveDown}: ${f.name}`} title={w.moveDown}>
              <ArrowDown size={ICON.sm} />
            </button>
            <button type="button" className="icon-btn" onClick={() => onAsk({ title: w.rename, label: w.name, value: f.name, ok: w.save, run: (name) => put(f.id, { name }) })} aria-label={`${w.rename}: ${f.name}`} title={w.rename}>
              <Pencil size={ICON.sm} />
            </button>
            <button
              type="button"
              className="icon-btn danger"
              onClick={() => {
                const inIt = store.get().notes.filter((n) => n.folder === f.id).map((n) => n.id);
                const before = store.get().folders;
                void store.removeFolder(f.id);
                onToast(w.folderRemoved, () => (store.setFolders(before), void store.patch(inIt, { folder: f.id })));
              }}
              aria-label={`${w.remove}: ${f.name}`}
              title={w.remove}
            >
              <Trash2 size={ICON.sm} />
            </button>
            {open === f.id && <ColorRow value={f.color} label={w.color} onPick={(color) => (put(f.id, { color }), setOpen(null))} />}
          </li>
        ))}
      </ul>
      <button type="button" className="btn btn-ghost" onClick={() => onAsk(newFolder(store, w))}>
        <Plus size={ICON.sm} />
        {w.folderNew}
      </button>
    </WSheet>
  );
}
export const newFolder = (store: NotesStore, w: ReturnType<typeof useW>, then?: (id: string) => void): Ask => ({
  title: w.folderNew,
  label: w.name,
  ok: w.create,
  run: (name) => {
    const id = newItemId();
    const all = store.get().folders;
    store.setFolders([...all, { id, name, color: N.COLORS[1 + (all.length % (N.COLORS.length - 1))] }]);
    then?.(id);
  },
});

const T_ICON: Record<TemplateId, LucideIcon> = { meeting: Users, shopping: ShoppingCart, diary: NotebookPen, week: CalendarDays, lecture: GraduationCap, recipe: CookingPot, travel: Plane, habits: CalendarCheck };
export function TemplatesSheet({ show, mine, onPick, onRemove, onClose }: { show: boolean; mine: UserTemplate[]; onPick(t: TemplateId | UserTemplate): void; onRemove(t: UserTemplate): void; onClose(): void }) {
  const w = useW();
  return (
    <WSheet show={show} title={w.templates} onClose={onClose}>
      <div className="w-fmts">
        {TEMPLATES.map((id) => {
          const Icon = T_ICON[id];
          return (
            <button key={id} type="button" className="w-fmt" onClick={() => onPick(id)}>
              <Icon size={ICON.lg} aria-hidden />
              <strong>{w.noteTemplates[id]}</strong>
            </button>
          );
        })}
        {mine.map((m) => (
          <div key={m.id} className="w-fmt-mine">
            <button type="button" className="w-fmt" onClick={() => onPick(m)}>
              <LayoutTemplate size={ICON.lg} aria-hidden />
              <strong dir="auto">{m.title}</strong>
            </button>
            <button type="button" className="icon-btn icon-btn-sm" onClick={() => onRemove(m)} aria-label={`${w.remove}: ${m.title}`} title={w.remove}>
              <Trash2 size={ICON.sm} />
            </button>
          </div>
        ))}
      </div>
    </WSheet>
  );
}

/** The door to the hidden notes: choose a password the first time, then enter it. */
export function VaultDoor({ store, hasVault, changing, onOpen }: { store: NotesStore; hasVault: boolean; changing?: boolean; onOpen(): void }) {
  const t = useT();
  const w = useW();
  const [old, setOld] = useState("");
  const [pw, setPw] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const making = !hasVault || changing;
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (making && pw.length < 4) return setError(w.pwShort);
    if (making && pw !== again) return setError(w.pwDiffer);
    setBusy(true);
    setError("");
    try {
      const ok = changing ? await store.changePassword(old, pw) : hasVault ? await store.unlock(pw) : (await store.makeVault(pw), true);
      if (ok) onOpen();
      else setError(w.pwWrong);
    } catch {
      setError(t.actionFailed);
    } finally {
      setBusy(false);
    }
  };
  const field = (label: string, v: string, set: (s: string) => void, focus?: boolean, auto = "new-password") => (
    <label className="field">
      <span className="field-label">{label}</span>
      <input className="text-input" type="password" dir="auto" autoFocus={focus} autoComplete={auto} value={v} onChange={(e) => set(e.target.value)} aria-invalid={!!error || undefined} />
    </label>
  );
  return (
    <form className="w-form nt-door" onSubmit={submit}>
      {!changing && <p>{hasVault ? w.vaultLocked : w.vaultNew}</p>}
      {changing && field(w.pwOld, old, setOld, true, "current-password")}
      {field(making ? w.pwNew : w.password, pw, setPw, !changing, making ? "new-password" : "current-password")}
      {making && field(w.pwAgain, again, setAgain)}
      {making && <p className="settings-hint nt-warn">{w.pwWarn}</p>}
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
      <div className="w-actions">
        <button className="btn btn-primary" disabled={busy || !pw}>
          {busy ? t.working : making ? w.save : w.unlock}
        </button>
      </div>
    </form>
  );
}
