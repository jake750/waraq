import { useEffect, useRef, useState } from "react";
import { Check, Mic, Pause, Play, X } from "lucide-react";
import { useT } from "../i18n";
import { ICON } from "../shell/icons";
import { useWakeLock } from "../ui/wakeLock";
import { blobUrl } from "./media";
import { useW } from "./strings";

/** Speech at 32 kbit/s is clear and small; half an hour is about 7 MB inside the note. */
const BITS = 32_000;
const MAX_SECS = 30 * 60;
export const clockText = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s) % 60).padStart(2, "0")}`;
const TYPES = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"];

export const canRecord = () => typeof MediaRecorder !== "undefined" && !!navigator.mediaDevices?.getUserMedia;

/** Records from the microphone: a bar above the toolbar with the time, pause, and keep or drop. */
export default function Recorder({ onDone, onClose, onFail }: { onDone(src: string, secs: number): void; onClose(): void; onFail(): void }) {
  const t = useT();
  const w = useW();
  const [secs, setSecs] = useState(0);
  const [paused, setPaused] = useState(false);
  const [ready, setReady] = useState(false);
  const rec = useRef<{ r: MediaRecorder; stream: MediaStream; parts: Blob[]; keep: boolean } | null>(null);
  const time = useRef(0);
  const cb = useRef({ onDone, onClose, onFail });
  cb.current = { onDone, onClose, onFail };
  useWakeLock(ready && !paused);

  useEffect(() => {
    let alive = true;
    (async () => {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      if (!alive) return stream.getTracks().forEach((x) => x.stop());
      const mimeType = TYPES.find((x) => MediaRecorder.isTypeSupported(x));
      const r = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: BITS });
      const it = { r, stream, parts: [] as Blob[], keep: false };
      rec.current = it;
      r.ondataavailable = (e) => e.data.size && it.parts.push(e.data);
      r.onstop = async () => {
        stream.getTracks().forEach((x) => x.stop());
        if (!it.keep || !it.parts.length) return;
        // The codecs part would put a comma-free but odd type in the data: URL; the base type is enough.
        const src = await blobUrl(new Blob(it.parts, { type: (r.mimeType || "audio/webm").split(";")[0] }));
        cb.current.onDone(src, Math.round(time.current));
      };
      r.start(1000);
      setReady(true);
    })().catch(() => {
      if (!alive) return;
      cb.current.onFail();
      cb.current.onClose();
    });
    return () => {
      alive = false;
      const it = rec.current;
      if (it && it.r.state !== "inactive") it.r.stop();
    };
  }, []);

  const keep = () => {
    const it = rec.current;
    if (!it) return cb.current.onClose();
    it.keep = true;
    if (it.r.state !== "inactive") it.r.stop();
    cb.current.onClose();
  };
  const keepRef = useRef(keep);
  keepRef.current = keep;
  useEffect(() => {
    if (!ready || paused) return;
    let last = performance.now();
    const id = setInterval(() => {
      const n = performance.now();
      time.current += (n - last) / 1000;
      last = n;
      setSecs(time.current);
      if (time.current >= MAX_SECS) keepRef.current();
    }, 250);
    return () => clearInterval(id);
  }, [ready, paused]);

  return (
    <div className="w-rec" role="group" aria-label={w.recording}>
      <button type="button" className="icon-btn" onClick={onClose} aria-label={w.discard} title={w.discard}>
        <X size={ICON.md} />
      </button>
      <Mic size={ICON.md} className={ready && !paused ? "w-rec-on" : undefined} aria-hidden />
      <span className="w-rec-time" role="timer" dir="ltr">
        {clockText(secs)}
      </span>
      <span className="w-grow">{!ready ? t.loading : paused ? w.recPaused : w.recording}</span>
      <button
        type="button"
        className="icon-btn"
        disabled={!ready}
        onClick={() => {
          const r = rec.current!.r;
          if (paused) r.resume();
          else r.pause();
          setPaused(!paused);
        }}
        aria-label={paused ? w.recResume : w.recPause}
        title={paused ? w.recResume : w.recPause}
      >
        {paused ? <Play size={ICON.md} /> : <Pause size={ICON.md} />}
      </button>
      <button type="button" className="btn btn-primary btn-sm" onClick={keep} disabled={!ready}>
        <Check size={ICON.sm} />
        {w.done}
      </button>
    </div>
  );
}
