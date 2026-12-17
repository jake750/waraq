// The conversion queue as a pure state machine. The screen runs one job at a time:
// it asks `nextJob`, dispatches "start", runs it, then "done"/"fail". Results for a job
// cancelled meanwhile are ignored, and an error never stops the rest of the batch.

import type { DocRef } from "../files/docRef";
import type { ConvertErrorCode } from "./errors";
import { fmtOf, targetsFor, type Fmt, type Platform, type Target } from "./formats";

export type Input = { name: string; ref: DocRef };
export type JobState = "queued" | "running" | "done" | "error" | "cancelled";
/** Where the result went. `count` > 1 when one input made several files (PDF pages → images). */
export type Saved = { path: string; name: string; uri?: string; label?: string; count?: number };

export type Job = {
  id: number;
  /** Usually one file; several when images are combined into one PDF. */
  inputs: Input[];
  name: string;
  fmt: Fmt;
  target: Target;
  state: JobState;
  progress: number; // 0..1
  output?: Saved;
  error?: ConvertErrorCode;
};

export type Queue = { jobs: Job[]; nextId: number; running: boolean };

export type Action =
  /** `preferred`: the target last chosen for each format ("docx" → "pdf"), used when this platform offers it. */
  | { type: "add"; inputs: Input[]; platform: Platform; preferred?: Record<string, string> }
  /** Moves one picture of a combined images → PDF job (`from` and `to` are positions in its inputs). */
  | { type: "moveInput"; id: number; from: number; to: number }
  | { type: "setTarget"; id: number; target: Target }
  | { type: "setAll"; target: Target; platform: Platform }
  | { type: "run" }
  | { type: "start"; id: number }
  | { type: "progress"; id: number; value: number }
  | { type: "done"; id: number; output: Saved }
  | { type: "fail"; id: number; error: ConvertErrorCode }
  | { type: "cancel"; id: number }
  | { type: "retry"; id: number }
  | { type: "remove"; id: number }
  | { type: "clearFinished" }
  | { type: "restore"; jobs: Job[] }
  | { type: "combineImages" };

export const emptyQueue: Queue = { jobs: [], nextId: 1, running: false };

const IMAGE: Fmt[] = ["png", "jpg", "webp"];
export const finished = (j: Job) => j.state === "done" || j.state === "error" || j.state === "cancelled";

export function nextJob(q: Queue): Job | undefined {
  if (!q.running || q.jobs.some((j) => j.state === "running")) return undefined;
  return q.jobs.find((j) => j.state === "queued");
}

/** The batch ends by itself once nothing is waiting or running. */
const settle = (q: Queue): Queue =>
  q.running && !q.jobs.some((j) => j.state === "queued" || j.state === "running") ? { ...q, running: false } : q;

const update = (q: Queue, id: number, f: (j: Job) => Job | null): Queue => ({
  ...q,
  jobs: q.jobs.map((j) => (j.id === id ? (f(j) ?? j) : j)),
});

export function reduce(q: Queue, a: Action): Queue {
  switch (a.type) {
    case "add": {
      let nextId = q.nextId;
      const jobs = [...q.jobs];
      for (const input of a.inputs) {
        const fmt = fmtOf(input.name);
        const targets = fmt ? targetsFor(fmt, a.platform) : [];
        if (!fmt || !targets.length) continue;
        const liked = a.preferred?.[fmt] as Target | undefined;
        const target = liked && targets.includes(liked) ? liked : targets[0];
        jobs.push({ id: nextId++, inputs: [input], name: input.name, fmt, target, state: "queued", progress: 0 });
      }
      return { ...q, jobs, nextId };
    }
    case "setTarget":
      // Only waiting jobs; the target must be one this format supports on some platform.
      return update(q, a.id, (j) =>
        j.state === "queued" && (targetsFor(j.fmt, "desktop").includes(a.target) || targetsFor(j.fmt, "android").includes(a.target))
          ? { ...j, target: a.target }
          : null,
      );
    case "setAll":
      return {
        ...q,
        jobs: q.jobs.map((j) =>
          j.state === "queued" && j.inputs.length === 1 && targetsFor(j.fmt, a.platform).includes(a.target) ? { ...j, target: a.target } : j,
        ),
      };
    case "run":
      return q.jobs.some((j) => j.state === "queued") ? { ...q, running: true } : q;
    case "start":
      return update(q, a.id, (j) => (j.state === "queued" ? { ...j, state: "running", progress: 0 } : null));
    case "progress": {
      // Engines report per page: a step under 1% keeps the same queue, so the list doesn't re-render.
      const value = Math.max(0, Math.min(1, a.value));
      const job = q.jobs.find((j) => j.id === a.id);
      if (!job || job.state !== "running" || Math.abs(value - job.progress) < 0.01) return q;
      return update(q, a.id, (j) => ({ ...j, progress: value }));
    }
    case "done":
      return settle(update(q, a.id, (j) => (j.state === "running" ? { ...j, state: "done", progress: 1, output: a.output } : null)));
    case "fail":
      return settle(update(q, a.id, (j) => (j.state === "running" ? { ...j, state: "error", error: a.error } : null)));
    case "cancel":
      return settle(update(q, a.id, (j) => (j.state === "queued" || j.state === "running" ? { ...j, state: "cancelled" } : null)));
    case "retry": {
      // Retrying means "run it now", so the batch restarts if it had ended.
      const r = update(q, a.id, (j) =>
        j.state === "error" || j.state === "cancelled" ? { ...j, state: "queued", error: undefined, progress: 0, output: undefined } : null,
      );
      return r.jobs.some((j) => j.state === "queued") ? { ...r, running: true } : r;
    }
    case "remove":
      return settle({ ...q, jobs: q.jobs.filter((j) => j.id !== a.id || j.state === "running") });
    case "clearFinished":
      return { ...q, jobs: q.jobs.filter((j) => !finished(j)) };
    case "restore": {
      // Undo of "Clear finished": the cleared jobs come back in their old places.
      const have = new Set(q.jobs.map((j) => j.id));
      return { ...q, jobs: [...q.jobs, ...a.jobs.filter((j) => !have.has(j.id))].sort((x, y) => x.id - y.id) };
    }
    case "moveInput":
      return update(q, a.id, (j) => {
        if (j.state !== "queued" || a.from === a.to || a.to < 0 || a.to >= j.inputs.length || !j.inputs[a.from]) return null;
        const inputs = [...j.inputs];
        const [moved] = inputs.splice(a.from, 1);
        inputs.splice(a.to, 0, moved);
        return { ...j, inputs, name: inputs[0].name };
      });
    case "combineImages": {
      const imgs = q.jobs.filter((j) => j.state === "queued" && IMAGE.includes(j.fmt));
      if (imgs.length < 2) return q;
      const first = imgs[0];
      const merged: Job = { ...first, inputs: imgs.flatMap((j) => j.inputs), target: "pdf" };
      return { ...q, jobs: q.jobs.filter((j) => !imgs.includes(j) || j === first).map((j) => (j === first ? merged : j)) };
    }
  }
}

/** The folder that holds every one of these saved files, or null when they are in different ones. */
export function sharedFolder(paths: string[]): string | null {
  const dirs = paths.map((p) => p.replace(/[\\/][^\\/]*$/, ""));
  return dirs.length > 0 && dirs.every((d) => d === dirs[0]) && dirs[0] !== "" ? dirs[0] : null;
}

/** How the batch stands: finished, failed, still to run (queued or running). */
export function queueSummary(jobs: Job[]): { done: number; failed: number; left: number } {
  return {
    done: jobs.filter((j) => j.state === "done").length,
    failed: jobs.filter((j) => j.state === "error").length,
    left: jobs.filter((j) => j.state === "queued" || j.state === "running").length,
  };
}

/** A folder as people know it: its own name, not the whole path ("C:\\Users\\me\\Reports" → "Reports"). */
export const folderLabel = (dir: string): string => dir.split(/[\\/]/).filter(Boolean).pop() ?? dir;
