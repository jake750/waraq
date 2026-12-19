// A picture's own changes: cropped, turned, lighter or fainter, with a border.

import { useEffect, useRef, useState } from "react";
import type { Editor } from "@tiptap/react";
import { RotateCw } from "lucide-react";
import { useD } from "../docs/words";
import { ColorPick } from "../docs/DocParts";
import { ICON } from "../shell/icons";
import { pickBlobs, pictureUrl } from "./media";
import { setPart, type Toast } from "./parts";
import { bakePicture, dragCrop, isEdited, NO_EDIT, readEdit, type PicEdit } from "./picture";
import { useW } from "./strings";
import WSheet from "./WSheet";

const CORNERS = ["tl", "tr", "bl", "br"] as const;

export default function PictureSheet({ editor, show, onClose, onToast }: { editor: Editor; show: boolean; onClose(): void; onToast: Toast }) {
  const w = useW();
  const d = useD();
  return (
    <WSheet show={show} title={d.picOptions} onClose={onClose}>
      {show && editor.isActive("image") && <Form key={String(editor.state.selection.from)} editor={editor} onClose={onClose} onToast={onToast} w={w} d={d} />}
    </WSheet>
  );
}

function Form({ editor, onClose, onToast, w, d }: { editor: Editor; onClose(): void; onToast: Toast; w: ReturnType<typeof useW>; d: ReturnType<typeof useD> }) {
  const [a] = useState(() => editor.getAttributes("image"));
  const [src, setSrc] = useState(String(a.orig || a.src));
  const [e, setE] = useState<PicEdit>(() => readEdit(a.edit));
  const [line, setLine] = useState<string>(a.border ?? "0 #000000");
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const was = useRef<{ x: number; y: number; crop: PicEdit["crop"] } | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => void (alive.current = false);
  }, []);
  const [t, r, b, l] = e.crop;
  const grab = (corner: (typeof CORNERS)[number] | "move") => ({
    onPointerDown: (ev: React.PointerEvent<HTMLElement>) => {
      ev.preventDefault();
      ev.stopPropagation();
      ev.currentTarget.setPointerCapture(ev.pointerId);
      was.current = { x: ev.clientX, y: ev.clientY, crop: e.crop };
    },
    onPointerMove: (ev: React.PointerEvent<HTMLElement>) => {
      const s = was.current;
      if (!s || !box.current || !ev.currentTarget.hasPointerCapture(ev.pointerId)) return;
      ev.stopPropagation();
      const k = box.current.getBoundingClientRect();
      const crop = dragCrop(s.crop, corner, (ev.clientX - s.x) / k.width, (ev.clientY - s.y) / k.height);
      setE((x) => ({ ...x, crop }));
    },
    onPointerUp: () => void (was.current = null),
  });
  const done = async () => {
    setBusy(true);
    const [lw, color] = line.split(" ");
    const border = Number(lw) ? `${lw} ${color}` : null;
    try {
      const out = isEdited(e) ? await bakePicture(src, e) : src;
      if (!alive.current || editor.isDestroyed) return;
      // A drawing that was changed here is a picture from now on.
      setPart(editor, "image", { src: out, border, ...(isEdited(e) ? { orig: src, edit: JSON.stringify(e), ink: null } : { orig: null, edit: null, ...(src === (a.orig || a.src) ? {} : { ink: null }) }) });
      onClose();
    } catch {
      onToast(d.picFailed, undefined, "error");
    } finally {
      if (alive.current) setBusy(false);
    }
  };
  const slider = (label: string, value: number, min: number, max: number, set: (v: number) => void) => (
    <label className="dc-slide">
      <span>{label}</span>
      <input type="range" min={min} max={max} value={value} onChange={(ev) => set(Number(ev.target.value))} />
      <output dir="ltr">{value}%</output>
    </label>
  );
  return (
    <>
      <div className="dc-crop" dir="ltr">
        <div ref={box}>
          <img src={src} alt="" draggable={false} style={{ filter: `brightness(${e.bright}%) contrast(${e.contrast}%)`, opacity: e.alpha / 100 }} />
          <i className="dc-cropbox" {...grab("move")} style={{ top: `${t * 100}%`, right: `${r * 100}%`, bottom: `${b * 100}%`, left: `${l * 100}%` }}>
            {CORNERS.map((c) => (
              <b
                key={c}
                role="slider"
                tabIndex={0}
                data-at={c}
                aria-label={`${d.crop}: ${d.edge[c]}`}
                aria-valuenow={Math.round((c[1] === "l" ? l : r) * 100)}
                {...grab(c)}
                onKeyDown={(ev) => {
                  const step = { ArrowLeft: [-0.01, 0], ArrowRight: [0.01, 0], ArrowUp: [0, -0.01], ArrowDown: [0, 0.01] }[ev.key];
                  if (!step) return;
                  ev.preventDefault();
                  setE((x) => ({ ...x, crop: dragCrop(x.crop, c, step[0], step[1]) }));
                }}
              />
            ))}
          </i>
        </div>
      </div>
      <div className="dc-picrow">
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => setE({ ...e, turn: ((e.turn + 90) % 360) as PicEdit["turn"] })}>
          <RotateCw size={ICON.sm} />
          {d.turn} {e.turn > 0 && <bdi dir="ltr">{e.turn}°</bdi>}
        </button>
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => void pickBlobs("image/*").then(async ([f]) => f && (setSrc(await pictureUrl(f)), setE(NO_EDIT))).catch(() => onToast(w.badPicture, undefined, "error"))}>
          {d.picReplace}
        </button>
        <button type="button" className="btn btn-sm btn-ghost" disabled={!isEdited(e)} onClick={() => setE(NO_EDIT)}>
          {d.picReset}
        </button>
      </div>
      {slider(d.bright, e.bright, 0, 200, (bright) => setE({ ...e, bright }))}
      {slider(d.contrast, e.contrast, 0, 200, (contrast) => setE({ ...e, contrast }))}
      {slider(d.alpha, 100 - e.alpha, 0, 95, (v) => setE({ ...e, alpha: 100 - v }))}
      <BorderPick value={line} onSet={setLine} />
      <div className="w-actions">
        <button type="button" className="btn btn-primary" disabled={busy} aria-busy={busy} onClick={() => void done()}>
          {w.done}
        </button>
      </div>
    </>
  );
}

/** A border's width and colour, as "2 #cc0000". */
export function BorderPick({ value, onSet }: { value: string; onSet(v: string): void }) {
  const d = useD();
  const w = useW();
  const [width, color] = value.split(" ");
  return (
    <div className="pref">
      <span className="field-label">{d.borderWidth}</span>
      <div className="segmented" role="group" aria-label={d.borderWidth}>
        {["0", "1", "2", "3", "5"].map((v) => (
          <button key={v} type="button" aria-pressed={width === v} onClick={() => onSet(`${v} ${color}`)}>
            {v === "0" ? d.noBorder : v}
          </button>
        ))}
      </div>
      {width !== "0" && <ColorPick value={color} none={w.autoColor} onPick={(c) => onSet(`${width} ${c ?? "#000000"}`)} />}
    </div>
  );
}
