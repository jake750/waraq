import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import { Camera, Check, ImagePlus, RotateCw, ScanLine, Trash2, X } from "lucide-react";
import { useT } from "../i18n";
import { isAndroid } from "../platform";
import { BACK_DIALOG, useBack } from "../shell/back";
import { ICON } from "../shell/icons";
import type { Pixels } from "../tools/scanClean";
import { pickBlobs } from "../write/media";
import { useW } from "../write/strings";
import "../write/write.css";
import { enhance, findPaper, flatSize, flatten, isConvex, turn, wholeQuad, type Filter, type P, type Quad } from "./paper";

export type ScannedPage = { jpeg: Uint8Array; w: number; h: number };
type Shot = { id: number; url: string; w: number; h: number; quad: Quad; filter: Filter; turns: number; file: Blob };

/** A phone photo is read at this size: sharp text on A4, and no more memory than needed. */
const MAX = 2600;

async function readPixels(file: Blob): Promise<Pixels> {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  const k = Math.min(1, MAX / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * k);
  c.height = Math.round(bmp.height * k);
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  const d = g.getImageData(0, 0, c.width, c.height);
  const out = { rgba: d.data, w: c.width, h: c.height };
  c.width = c.height = 0;
  return out;
}
async function jpegOf(p: Pixels, q = 0.86): Promise<Blob> {
  const c = document.createElement("canvas");
  c.width = p.w;
  c.height = p.h;
  c.getContext("2d")!.putImageData(new ImageData(p.rgba as Uint8ClampedArray<ArrayBuffer>, p.w, p.h), 0, 0);
  const b = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", q));
  c.width = c.height = 0;
  if (!b) throw new Error("encode");
  return b;
}
async function finish(s: Shot): Promise<ScannedPage> {
  let p = await readPixels(s.file);
  p = enhance(flatten(p, s.quad, ...flatSize(s.quad)), s.filter);
  for (let i = 0; i < s.turns; i++) p = turn(p);
  return { jpeg: new Uint8Array(await (await jpegOf(p)).arrayBuffer()), w: p.w, h: p.h };
}

/** Photos of paper turned into flat, clean pages: corners found and draggable, a filter, many pages. */
export default function ScanSheet({ onDone, onClose }: { onDone(pages: ScannedPage[]): void | Promise<void>; onClose(): void }) {
  const t = useT();
  const w = useW();
  const [shots, setShots] = useState<Shot[]>([]);
  const [at, setAt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [peek, setPeek] = useState<{ id: number; url: string } | null>(null);
  const n = useRef(0);
  const live = useRef(shots);
  live.current = shots;
  useBack(true, onClose, BACK_DIALOG);
  useEffect(() => () => live.current.forEach((s) => URL.revokeObjectURL(s.url)), []);
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", on, true);
    return () => window.removeEventListener("keydown", on, true);
  }, [onClose]);

  const add = useCallback(
    async (camera: boolean) => {
      const files = await pickBlobs("image/*", { camera, multiple: !camera });
      if (!files.length) return;
      setBusy(true);
      setError("");
      for (const file of files) {
        try {
          const px = await readPixels(file);
          const quad = findPaper(px) ?? wholeQuad(px.w, px.h);
          const url = URL.createObjectURL(await jpegOf(px, 0.7));
          const shot: Shot = { id: ++n.current, url, w: px.w, h: px.h, quad, filter: "clean", turns: 0, file };
          setShots((s) => {
            setAt(s.length);
            return [...s, shot];
          });
        } catch {
          setError(w.badPicture);
        }
      }
      setBusy(false);
    },
    [w],
  );

  const shot = shots[Math.min(at, shots.length - 1)];
  const put = (p: Partial<Shot>) => setShots((all) => all.map((s) => (s.id === shot.id ? { ...s, ...p } : s)));
  // The finished page, shown beside the photo a moment after the corners stop moving.
  const key = shot && JSON.stringify([shot.id, shot.quad, shot.filter, shot.turns]);
  useEffect(() => {
    if (!shot) return setPeek(null);
    let url = "";
    let off = false;
    const id = setTimeout(
      () =>
        void finish(shot).then((p) => {
          if (off) return;
          url = URL.createObjectURL(new Blob([p.jpeg as BlobPart], { type: "image/jpeg" }));
          setPeek({ id: shot.id, url });
        }, () => {
          if (off) return;
          setPeek(null);
          setError(w.badPicture);
        }),
      350,
    );
    return () => {
      off = true;
      clearTimeout(id);
      if (url) URL.revokeObjectURL(url);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<number | null>(null);
  const moveTo = (i: number, p: P) => {
    const q = shot.quad.map((c, k) => (k === i ? [Math.max(0, Math.min(shot.w, p[0])), Math.max(0, Math.min(shot.h, p[1]))] : c)) as Quad;
    if (isConvex(q)) put({ quad: q });
  };
  const onMove = (e: PointerEvent) => {
    if (drag.current === null || !svg.current) return;
    const m = svg.current.getScreenCTM();
    if (!m) return;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    moveTo(drag.current, [p.x, p.y]);
  };
  const done = async () => {
    setBusy(true);
    try {
      const pages: ScannedPage[] = [];
      for (const s of shots) pages.push(await finish(s));
      await onDone(pages);
    } catch {
      setError(t.saveFailed);
      setBusy(false);
    }
  };
  const r = shot ? Math.max(shot.w, shot.h) / 38 : 0;

  return createPortal(
    <div className="sc" role="dialog" aria-modal="true" aria-label={w.scanPaper}>
      <header className="w-bar">
        <button type="button" className="icon-btn" onClick={onClose} aria-label={t.close} title={t.close}>
          <X size={ICON.md} />
        </button>
        <strong className="w-grow">{w.scanPaper}</strong>
        <button type="button" className="btn btn-primary btn-sm" disabled={!shots.length || busy} onClick={() => void done()}>
          <Check size={ICON.sm} />
          {busy && shots.length ? t.working : w.done}
        </button>
      </header>
      {shot ? (
        <div className="sc-mid">
          <div className="sc-photo">
            <svg
              ref={svg}
              viewBox={`${-r} ${-r} ${shot.w + 2 * r} ${shot.h + 2 * r}`}
              onPointerMove={onMove}
              onPointerUp={() => (drag.current = null)}
              onPointerCancel={() => (drag.current = null)}
            >
              <image href={shot.url} width={shot.w} height={shot.h} />
              <path className="sc-out" fillRule="evenodd" d={`M0 0H${shot.w}V${shot.h}H0Z M${shot.quad.map((p) => p.join(" ")).join("L")}Z`} />
              <path className="sc-edge" d={`M${shot.quad.map((p) => p.join(" ")).join("L")}Z`} strokeWidth={r / 5} />
              {shot.quad.map((p, i) => (
                <circle
                  key={i}
                  cx={p[0]}
                  cy={p[1]}
                  r={r}
                  strokeWidth={r / 4}
                  className="sc-corner"
                  role="button"
                  tabIndex={0}
                  aria-label={w.corners[i]}
                  onPointerDown={(e) => {
                    e.preventDefault();
                    drag.current = i;
                    svg.current?.setPointerCapture(e.pointerId);
                  }}
                  onKeyDown={(e) => {
                    const d = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
                    if (!d) return;
                    e.preventDefault();
                    const step = e.shiftKey ? 20 : 4;
                    moveTo(i, [p[0] + d[0] * step, p[1] + d[1] * step]);
                  }}
                />
              ))}
            </svg>
          </div>
          <div className="sc-result">{peek?.id === shot.id && <img src={peek.url} alt={w.scanResult} />}</div>
        </div>
      ) : (
        <div className="w-empty sc-mid-empty">
          <ScanLine size={ICON.xl} aria-hidden />
          <h2>{w.scanEmpty}</h2>
          <p>{w.scanEmptySub}</p>
        </div>
      )}
      {error && (
        <p className="field-error sc-error" role="alert">
          {error}
        </p>
      )}
      {shot && (
        <div className="sc-opts">
          <div className="segmented" role="group" aria-label={w.filter}>
            {(["clean", "bw", "photo"] as const).map((f) => (
              <button key={f} type="button" aria-pressed={shot.filter === f} onClick={() => put({ filter: f })}>
                {w.filters[f]}
              </button>
            ))}
          </div>
          <button type="button" className="icon-btn" onClick={() => put({ turns: (shot.turns + 1) % 4 })} aria-label={w.turn} title={w.turn}>
            <RotateCw size={ICON.md} />
          </button>
          <button type="button" className="icon-btn" onClick={() => put({ quad: wholeQuad(shot.w, shot.h) })} aria-label={w.wholePhoto} title={w.wholePhoto}>
            <ScanLine size={ICON.md} />
          </button>
          <button
            type="button"
            className="icon-btn danger"
            onClick={() => {
              URL.revokeObjectURL(shot.url);
              setShots(shots.filter((s) => s.id !== shot.id));
              setAt(Math.max(0, at - 1));
            }}
            aria-label={w.remove}
            title={w.remove}
          >
            <Trash2 size={ICON.md} />
          </button>
        </div>
      )}
      <footer className="sc-foot">
        {shots.length > 1 && (
          <div className="sc-strip" role="group" aria-label={w.countPages}>
            {shots.map((s, i) => (
              <button key={s.id} type="button" aria-pressed={i === at} onClick={() => setAt(i)} aria-label={w.pageNo(i + 1)}>
                <img src={s.url} alt="" />
                <span>{i + 1}</span>
              </button>
            ))}
          </div>
        )}
        <div className="w-actions">
          {isAndroid() && (
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void add(true)}>
              <Camera size={ICON.sm} />
              {shots.length ? w.nextPage : w.takePhoto}
            </button>
          )}
          <button type="button" className={`btn ${isAndroid() ? "btn-ghost" : "btn-primary"}`} disabled={busy} onClick={() => void add(false)}>
            <ImagePlus size={ICON.sm} />
            {w.choosePhotos}
          </button>
        </div>
      </footer>
    </div>,
    document.body,
  );
}
