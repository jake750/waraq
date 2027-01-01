import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { ChevronDown, CalendarDays, Ellipsis, Flag, GripVertical, NotebookPen, Plus, Repeat as RepeatIcon, Trash2 } from "lucide-react";
import { useT } from "../i18n";
import MoreMenu, { type MoreItem } from "../reader/MoreMenu";
import { ICON } from "../shell/icons";
import { haptic } from "../ui/haptic";
import { newItemId } from "../write/library";
import GrowText from "../write/GrowText";
import type { Toast } from "../write/parts";
import { useW } from "../write/strings";
import WSheet from "../write/WSheet";
import * as N from "./notes";
import type { NotesStore } from "./store";

/** Quick tasks with no note around them. */
export default function TasksTab({ store, tasks, onToast, onToNote }: { store: NotesStore; tasks: N.Task[]; onToast: Toast; onToNote(t: N.Task): void }) {
  const t = useT();
  const w = useW();
  const [text, setText] = useState("");
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  const [due, setDue] = useState<N.Task | null>(null);
  const [folded, setFolded] = useState(false);
  const [drag, setDrag] = useState<{ id: string; before: string | null } | null>(null);
  const list = useRef<HTMLUListElement>(null);
  const now = Date.now();
  const open = tasks.filter((x) => !x.done);
  const done = tasks.filter((x) => x.done).sort((a, b) => b.done! - a.done!);
  const set = (next: N.Task[]) => store.setTasks(next);
  const put = (id: string, patch: Partial<N.Task>) => set(store.get().tasks.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  const drop = (ids: string[]) => {
    const before = store.get().tasks;
    set(before.filter((x) => !ids.includes(x.id)));
    onToast(w.tasksRemoved(ids.length), () => set(before));
  };
  const add = () => {
    if (!text.trim()) return;
    // Several lines pasted at once are several tasks.
    const fresh = text.split("\n").map((s) => s.trim()).filter(Boolean).map((s): N.Task => ({ id: newItemId(), text: s }));
    set([...fresh, ...store.get().tasks]);
    setText("");
  };
  const grip = (id: string) => ({
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      e.currentTarget.setPointerCapture(e.pointerId);
      setDrag({ id, before: id });
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      if (drag?.id !== id) return;
      const rows = [...(list.current?.children ?? [])] as HTMLElement[];
      const at = rows.find((r) => e.clientY < r.getBoundingClientRect().top + r.offsetHeight / 2);
      setDrag({ id, before: at?.dataset.id ?? null });
    },
    onPointerUp: () => {
      if (drag) set(N.moveTask(store.get().tasks, id, drag.before));
      setDrag(null);
    },
    onPointerCancel: () => setDrag(null),
    onKeyDown: (e: KeyboardEvent) => {
      if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
      e.preventDefault();
      const i = open.findIndex((x) => x.id === id);
      const to = e.key === "ArrowUp" ? open[i - 1]?.id : (open[i + 2]?.id ?? null);
      if (to !== undefined) set(N.moveTask(store.get().tasks, id, to));
    },
  });
  const row = (x: N.Task) => (
    <li key={x.id} data-id={x.id} data-done={x.done ? "" : undefined} data-high={x.high ? "" : undefined} data-drag={drag?.id === x.id ? "" : undefined} data-before={drag && drag.id !== x.id && drag.before === x.id ? "" : undefined}>
      {!x.done && (
        <button type="button" className="nt-grip" aria-label={`${w.reorder}: ${x.text}`} title={w.reorder} {...grip(x.id)}>
          <GripVertical size={ICON.sm} />
        </button>
      )}
      <input
        type="checkbox"
        className="nt-check"
        checked={!!x.done}
        aria-label={x.text}
        onChange={() => {
          haptic();
          set(N.toggleTask(store.get().tasks, x.id, Date.now(), newItemId()));
        }}
      />
      <div className="nt-task">
        <GrowText
          className="nt-task-text"
          dir="auto"
          defaultValue={x.text}
          key={x.text}
          aria-label={w.taskEdit}
          onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), e.currentTarget.blur())}
          onBlur={(e) => {
            const v = e.target.value.replace(/\s*\n\s*/g, " ").trim();
            if (!v) drop([x.id]);
            else if (v !== x.text) put(x.id, { text: v });
          }}
        />
        {(x.due || x.repeat) && (
          <small data-late={N.isLate(x, now) ? "" : undefined}>
            {x.due && new Intl.DateTimeFormat(t.locale, { weekday: "short", day: "numeric", month: "short" }).format(new Date(`${x.due}T12:00`))}
            {N.isLate(x, now) && ` · ${w.late}`}
            {x.repeat && ` · ${w.repeats[x.repeat]}`}
          </small>
        )}
      </div>
      {x.high && <Flag size={ICON.sm} className="nt-flag" aria-label={w.important} />}
      <button
        type="button"
        className="icon-btn"
        aria-haspopup="menu"
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setMenu({ id: x.id, x: r.left + r.width / 2, y: r.bottom });
        }}
        aria-label={`${t.moreActions}: ${x.text}`}
        title={t.moreActions}
      >
        <Ellipsis size={ICON.md} />
      </button>
    </li>
  );
  const at = menu && tasks.find((x) => x.id === menu.id);
  const items: MoreItem[] = at
    ? [
        { label: w.dueDate, icon: CalendarDays, run: () => setDue(at), group: 0 },
        { label: w.important, icon: Flag, run: () => put(at.id, { high: !at.high }), checked: !!at.high, toggle: true, group: 0 },
        ...(["day", "week", "month"] as const).map((r) => ({ label: w.repeatEvery[r], icon: RepeatIcon, run: () => put(at.id, { repeat: at.repeat === r ? undefined : r, due: at.due ?? N.dayOf(now) }), checked: at.repeat === r, group: 1 })),
        { label: w.taskToNote, icon: NotebookPen, run: () => onToNote(at), group: 2 },
        { label: w.remove, icon: Trash2, run: () => drop([at.id]), group: 2 },
      ]
    : [];
  return (
    <div className="nt-tasks">
      <form
        className="nt-add"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <Plus size={ICON.md} aria-hidden />
        <input dir={text ? "auto" : undefined} value={text} onChange={(e) => setText(e.target.value)} placeholder={w.taskAdd} aria-label={w.taskAdd} enterKeyHint="done" onPaste={(e) => {
          const s = e.clipboardData.getData("text/plain");
          if (!/\n/.test(s.trim())) return;
          e.preventDefault();
          set([...s.split("\n").map((l) => l.trim()).filter(Boolean).map((l): N.Task => ({ id: newItemId(), text: l })), ...store.get().tasks]);
        }} />
        {text.trim() && <button className="btn btn-sm btn-primary">{w.add}</button>}
      </form>
      {tasks.length > 0 && (
        <div className="nt-progress" role="progressbar" aria-label={w.tasks} aria-valuemin={0} aria-valuemax={tasks.length} aria-valuenow={done.length}>
          <i style={{ transform: `scaleX(${done.length / tasks.length})` }} />
        </div>
      )}
      {!tasks.length && (
        <div className="w-empty">
          <h2>{w.tasksEmpty}</h2>
          <p>{w.tasksEmptySub}</p>
        </div>
      )}
      <ul ref={list} className="nt-tasklist" data-last={drag && drag.before === null ? "" : undefined}>
        {open.map(row)}
      </ul>
      {done.length > 0 && (
        <>
          <div className="nt-donehead">
            <button type="button" aria-expanded={!folded} onClick={() => setFolded(!folded)}>
              <ChevronDown size={ICON.sm} data-folded={folded || undefined} />
              {w.doneCount(done.length)}
            </button>
            <button type="button" className="link-btn" onClick={() => drop(done.map((x) => x.id))}>
              {w.clearDone}
            </button>
          </div>
          {!folded && <ul className="nt-tasklist">{done.map(row)}</ul>}
        </>
      )}
      {at && menu && <MoreMenu items={items} at={menu} onClose={() => setMenu(null)} />}
      <WSheet show={!!due} title={w.dueDate} onClose={() => setDue(null)}>
        {due && (
          <>
            <div className="w-chips">
              {(
                [
                  [w.today, 0],
                  [w.tomorrow, 1],
                  [w.nextWeek, 7],
                ] as const
              ).map(([label, days]) => (
                <button key={label} type="button" className="chip" onClick={() => (put(due.id, { due: N.dayOf(now + days * 86_400_000) }), setDue(null))}>
                  {label}
                </button>
              ))}
            </div>
            <input type="date" className="text-input" aria-label={w.dueDate} defaultValue={due.due ?? ""} onChange={(e) => e.target.value && put(due.id, { due: e.target.value })} />
            <div className="w-actions">
              {due.due && (
                <button type="button" className="btn btn-ghost" onClick={() => (put(due.id, { due: undefined, repeat: undefined }), setDue(null))}>
                  {w.dueNone}
                </button>
              )}
              <button type="button" className="btn btn-primary" onClick={() => setDue(null)}>
                {w.done}
              </button>
            </div>
          </>
        )}
      </WSheet>
    </div>
  );
}
