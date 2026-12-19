import { useEffect, useRef, useState } from "react";
import { UndoStack } from "./undoStack";
import { ImageUp, Undo2, X } from "lucide-react";
import { useT } from "../i18n";
import { BACK_DIALOG, useBack } from "../shell/back";
import { useEscape } from "../ui/useEscape";
import { appKV } from "../files/kv";
import { ICON } from "../shell/icons";
import { inkBounds, inkFromPhoto } from "./photoSign";
// A handwritten-looking face (Ruqaa, with Latin) for typed signatures and initials. Bundled: no network.
import "@fontsource/aref-ruqaa/700.css";
import { reducedMotion } from "../ui/motion";

/** The face a typed signature is written in. */
export const SIGN_FONT = '"Aref Ruqaa", "Noto Naskh Arabic", serif';

// Signatures and initials are kept apart, each with its own short list.
const KEYS = { signature: "signatures", initials: "initials" } as const;
const MAX_SAVED = 6;
// Ink choices: the usual dark ink, or blue (common for signatures).
const INKS = { dark: "#14204a", blue: "#1f4fd1" } as const;
type Ink = keyof typeof INKS;

export type Signature = { bytes: Uint8Array; w: number; h: number };

// Decoded by hand: the app's CSP (connect-src) refuses to fetch() a data: URL.
const toBytes = (url: string) => Uint8Array.from(atob(url.slice(url.indexOf(",") + 1)), (c) => c.charCodeAt(0));
async function fromDataUrl(url: string): Promise<Signature> {
  const img = new Image();
  img.src = url;
  await img.decode();
  return { bytes: toBytes(url), w: img.naturalWidth, h: img.naturalHeight };
}

/** The drawn strokes cropped to their bounds, as a transparent PNG data URL. */
function cropped(canvas: HTMLCanvasElement): string | null {
  const ctx = canvas.getContext("2d")!;
  const { width, height } = canvas;
  const data = ctx.getImageData(0, 0, width, height).data;
  let [x0, y0, x1, y1] = [width, height, -1, -1];
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      if (data[(y * width + x) * 4 + 3] > 0) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  if (x1 < 0) return null;
  const pad = 6;
  x0 = Math.max(0, x0 - pad);
  y0 = Math.max(0, y0 - pad);
  x1 = Math.min(width - 1, x1 + pad);
  y1 = Math.min(height - 1, y1 + pad);
  const out = document.createElement("canvas");
  out.width = x1 - x0 + 1;
  out.height = y1 - y0 + 1;
  out.getContext("2d")!.drawImage(canvas, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
  return out.toDataURL("image/png");
}

/** A typed name drawn large in the signature face and ink, on a transparent canvas to crop. */
async function typedCanvas(text: string, color: string): Promise<HTMLCanvasElement> {
  const font = `700 96px ${SIGN_FONT}`;
  await document.fonts?.load(font, text).catch(() => {});
  const c = document.createElement("canvas");
  const ctx = c.getContext("2d")!;
  ctx.font = font;
  const w = Math.ceil(ctx.measureText(text).width);
  c.width = w + 80;
  c.height = 200;
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.direction = /[\u0590-\u08ff]/.test(text) ? "rtl" : "ltr";
  ctx.fillText(text, c.width / 2, c.height / 2);
  return c;
}

/** The photo's pixels, at most `max` pixels on its long side (upright, from its EXIF turn). */
async function photoPixels(file: Blob, max = 1600): Promise<ImageData> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(bmp.width * k));
  c.height = Math.max(1, Math.round(bmp.height * k));
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  return ctx.getImageData(0, 0, c.width, c.height);
}

const rgbOfHex = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];

/** A photographed signature as clean ink, cropped, as a PNG data URL (null: no writing found). */
function photoInk(src: ImageData, color: string): string | null {
  const ink = inkFromPhoto(src.data, src.width, src.height, rgbOfHex(color));
  const box = ink && inkBounds(ink, src.width, src.height);
  if (!ink || !box) return null;
  const c = document.createElement("canvas");
  c.width = box.w;
  c.height = box.h;
  c.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(ink), src.width, src.height), -box.x, -box.y);
  return c.toDataURL("image/png");
}

/** Draw a signature or initials (or pick a saved one). Saved ones stay on this device only. */
export default function SignaturePad({ kind = "signature", onUse, onCancel }: { kind?: keyof typeof KEYS; onUse(s: Signature): void; onCancel(): void }) {
  const t = useT();
  const KEY = KEYS[kind];
  useBack(true, onCancel, BACK_DIALOG);
  useEscape(onCancel);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [saved, setSaved] = useState<string[]>([]);
  const [empty, setEmpty] = useState(true);
  const [keep, setKeep] = useState(true);
  const [ink, setInk] = useState<Ink>("dark");
  // Draw it, or type a name (or initials) set in a handwritten face.
  const [mode, setMode] = useState<"draw" | "type" | "photo">("draw");
  const [typed, setTyped] = useState("");
  // From a photo of a signature on paper: the photo's pixels, and the ink taken from them.
  const photoSrc = useRef<ImageData | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [photoMsg, setPhotoMsg] = useState("");
  const photoInput = useRef<HTMLInputElement>(null);
  const takePhoto = async (file: File | undefined) => {
    if (!file) return;
    try {
      photoSrc.current = await photoPixels(file);
      const url = photoInk(photoSrc.current, INKS[ink]);
      setPhotoUrl(url);
      setPhotoMsg(url ? "" : t.edSignPhotoNone);
    } catch {
      setPhotoUrl(null);
      setPhotoMsg(t.edSignPhotoNone);
    }
  };
  const blank = mode === "draw" ? empty : mode === "type" ? !typed.trim() : !photoUrl;
  // Switching ink recolours what is already drawn, so the choice can come before or after signing.
  const pickInk = (k: Ink) => {
    setInk(k);
    if (photoSrc.current) setPhotoUrl(photoInk(photoSrc.current, INKS[k]));
    const c = canvas.current!;
    const ctx = c.getContext("2d")!;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = "source-in";
    ctx.fillStyle = INKS[k];
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.restore();
    ctx.strokeStyle = ctx.fillStyle = INKS[k];
  };
  const kv = useRef(appKV());

  useEffect(() => {
    kv.current
      .get<string[]>(KEY)
      .then((v) => setSaved(Array.isArray(v) ? v : []))
      .catch(() => {});
    const c = canvas.current!;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    c.width = c.clientWidth * ratio;
    c.height = c.clientHeight * ratio;
    const ctx = c.getContext("2d")!;
    ctx.scale(ratio, ratio);
    ctx.lineCap = ctx.lineJoin = "round";
    ctx.strokeStyle = INKS.dark;
    ctx.lineWidth = 2.6;
  }, [KEY]);

  // The stroke being drawn. Each new sample draws a quadratic curve between segment midpoints,
  // so the ink comes out smooth instead of a chain of straight pieces.
  const stroke = useRef<[number, number][] | null>(null);
  const pos = (e: { clientX: number; clientY: number }): [number, number] => {
    const r = canvas.current!.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  const mid = (a: [number, number], b: [number, number]): [number, number] => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const extend = (pt: [number, number]) => {
    const pts = stroke.current!;
    const prev = pts[pts.length - 1];
    if (Math.hypot(pt[0] - prev[0], pt[1] - prev[1]) < 0.75) return;
    pts.push(pt);
    const ctx = canvas.current!.getContext("2d")!;
    const n = pts.length;
    ctx.beginPath();
    if (n === 2) {
      ctx.moveTo(...pts[0]);
      ctx.lineTo(...mid(pts[0], pts[1]));
    } else {
      ctx.moveTo(...mid(pts[n - 3], pts[n - 2]));
      ctx.quadraticCurveTo(...pts[n - 2], ...mid(pts[n - 2], pts[n - 1]));
    }
    ctx.stroke();
  };
  const endStroke = () => {
    const pts = stroke.current;
    stroke.current = null;
    if (!pts || pts.length < 2) return;
    const ctx = canvas.current!.getContext("2d")!;
    ctx.beginPath();
    ctx.moveTo(...mid(pts[pts.length - 2], pts[pts.length - 1]));
    ctx.lineTo(...pts[pts.length - 1]);
    ctx.stroke();
  };

  // Undo takes back the last stroke; the pad is empty again once nothing is left to take back.
  const history = useRef(new UndoStack<ImageData>());
  const [undoable, setUndoable] = useState(0);
  const undo = () => {
    const before = history.current.pop();
    if (!before) return;
    canvas.current!.getContext("2d")!.putImageData(before, 0, 0);
    setUndoable(history.current.size);
    if (!history.current.size) setEmpty(true);
  };

  // The ink fades out before the pad is wiped, so clearing reads as an action, not a glitch.
  const clear = () => {
    const c = canvas.current!;
    history.current.clear();
    setUndoable(0);
    setEmpty(true);
    c.classList.add("clearing");
    setTimeout(() => {
      c.getContext("2d")!.clearRect(0, 0, c.width, c.height);
      c.classList.remove("clearing");
    }, reducedMotion() ? 0 : 160);
  };

  const use = async () => {
    const url = mode === "photo" ? photoUrl : cropped(mode === "draw" ? canvas.current! : await typedCanvas(typed.trim(), INKS[ink]));
    if (!url) return;
    if (keep) {
      const next = [url, ...saved.filter((s) => s !== url)].slice(0, MAX_SAVED);
      setSaved(next);
      await kv.current.set(KEY, next).catch(() => {});
    }
    onUse(await fromDataUrl(url));
  };

  const forget = async (url: string) => {
    const next = saved.filter((s) => s !== url);
    setSaved(next);
    await kv.current.set(KEY, next).catch(() => {});
  };

  return (
    <>
      <div className="scrim" onClick={onCancel} />
      <div className="dialog sig-dialog" role="dialog" aria-modal="true" aria-labelledby="sig-title" onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && e.code === "KeyZ" && mode === "draw" && !(e.target as HTMLElement).closest("input")) {
            e.preventDefault();
            undo();
          }
        }}>
        <h2 id="sig-title">{kind === "initials" ? t.edInitialsTitle : t.edSignTitle}</h2>
        {saved.length > 0 && (
          <div className="sig-saved">
            {saved.map((url) => (
              <div key={url} className="sig-chip">
                <button className="sig-pick" onClick={async () => onUse(await fromDataUrl(url))} aria-label={t.edSignUse}>
                  <img src={url} alt="" />
                </button>
                <button className="icon-btn sig-forget" onClick={() => forget(url)} aria-label={t.edSignForget} title={t.edSignForget}>
                  <X size={ICON.sm} />
                </button>
              </div>
            ))}
          </div>
        )}
        <div className="segmented sig-mode" role="group">
          <button type="button" aria-pressed={mode === "draw"} onClick={() => setMode("draw")}>
            {t.edSignDraw}
          </button>
          <button type="button" aria-pressed={mode === "type"} onClick={() => setMode("type")}>
            {t.edSignType}
          </button>
          <button type="button" aria-pressed={mode === "photo"} onClick={() => setMode("photo")}>
            {t.edSignPhoto}
          </button>
        </div>
        <p className="sig-hint">{mode === "draw" ? t.edSignHint : mode === "type" ? t.edSignTypeHint : t.edSignPhotoHint}</p>
        {mode === "photo" && (
          <div className="sig-photo">
            <input ref={photoInput} type="file" accept="image/*" hidden onChange={(e) => takePhoto(e.target.files?.[0]).finally(() => (e.target.value = ""))} />
            {photoUrl ? <img src={photoUrl} alt="" className="sig-photo-ink" /> : photoMsg && <p className="ed-muted" role="status">{photoMsg}</p>}
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => photoInput.current?.click()}>
              <ImageUp size={ICON.sm} />
              {photoUrl ? t.edSignPhotoAgain : t.edSignPhotoPick}
            </button>
          </div>
        )}
        {mode === "type" && (
          <input
            className="sig-typed"
            dir="auto"
            autoFocus
            maxLength={kind === "initials" ? 8 : 60}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && !blank && use()}
            placeholder={kind === "initials" ? t.edInitialsPlaceholder : t.edSignTypePlaceholder}
            aria-label={t.edSignType}
            style={{ fontFamily: SIGN_FONT, color: INKS[ink] }}
          />
        )}
        <canvas
          ref={canvas}
          hidden={mode !== "draw"}
          className="sig-canvas"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            const at = pos(e);
            stroke.current = [at];
            const ctx = canvas.current!.getContext("2d")!;
            // The pad as it was, for Undo.
            history.current.push(ctx.getImageData(0, 0, canvas.current!.width, canvas.current!.height));
            setUndoable(history.current.size);
            ctx.beginPath();
            ctx.arc(at[0], at[1], 1.3, 0, Math.PI * 2);
            ctx.fillStyle = INKS[ink];
            ctx.fill();
            setEmpty(false);
          }}
          onPointerMove={(e) => {
            if (!stroke.current) return;
            const evs = e.nativeEvent.getCoalescedEvents?.() ?? [];
            for (const ev of evs.length ? evs : [e]) extend(pos(ev));
          }}
          onPointerUp={endStroke}
          onPointerCancel={endStroke}
        />
        <div className="sig-inks" role="group" aria-label={t.edSignInk}>
          {(Object.keys(INKS) as Ink[]).map((k) => (
            <button
              key={k}
              type="button"
              className="sig-ink"
              style={{ background: INKS[k] }}
              aria-pressed={ink === k}
              aria-label={k === "blue" ? t.edInkBlue : t.edInkDark}
              title={k === "blue" ? t.edInkBlue : t.edInkDark}
              onClick={() => pickInk(k)}
            />
          ))}
        </div>
        <label className="check">
          <input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} />
          <span>{t.edSignKeep}</span>
        </label>
        <div className="dialog-actions">
          {mode === "draw" && (
            <button className="icon-btn" onClick={undo} disabled={!undoable} aria-label={t.edUndo} title={t.edUndo} aria-keyshortcuts="Control+Z">
              <Undo2 size={ICON.md} className="flip-rtl" />
            </button>
          )}
          <button className="btn btn-ghost" onClick={() => (mode === "draw" ? clear() : mode === "type" ? setTyped("") : (setPhotoUrl(null), (photoSrc.current = null)))} disabled={blank}>
            {t.edSignClear}
          </button>
          <span className="spacer" />
          <button className="btn btn-ghost" onClick={onCancel}>
            {t.cancel}
          </button>
          <button className="btn btn-primary" onClick={use} disabled={blank}>
            {t.edSignUse}
          </button>
        </div>
      </div>
    </>
  );
}
