import { emptyQueue, finished, folderLabel, nextJob, reduce, type Action, type Queue } from "../../src/convert/queue";

const ref = (name: string) => ({ name, ref: { kind: "path" as const, path: `C:/d/${name}` } });
const run = (q: Queue, ...actions: Action[]) => actions.reduce(reduce, q);
const add = (...names: string[]): Action => ({ type: "add", inputs: names.map(ref), platform: "desktop" });

test("adds convertible files with a default target, skips the rest", () => {
  const q = run(emptyQueue, add("a.docx", "b.exe", "c.pdf", "d.png"));
  expect(q.jobs.map((j) => [j.name, j.fmt, j.target, j.state])).toEqual([
    ["a.docx", "docx", "pdf", "queued"],
    ["c.pdf", "pdf", "docx", "queued"],
    ["d.png", "png", "pdf", "queued"],
  ]);
});

test("nothing runs until started, then in order", () => {
  let q = run(emptyQueue, add("a.docx", "b.md"));
  expect(nextJob(q)).toBeUndefined();
  q = run(q, { type: "run" });
  expect(nextJob(q)?.name).toBe("a.docx");
  q = run(q, { type: "start", id: q.jobs[0].id }, { type: "done", id: q.jobs[0].id, output: { path: "x", name: "x" } });
  expect(nextJob(q)?.name).toBe("b.md");
});

test("one job at a time", () => {
  let q = run(emptyQueue, add("a.docx", "b.md"), { type: "run" });
  q = run(q, { type: "start", id: q.jobs[0].id });
  expect(nextJob(q)).toBeUndefined();
});

test("cancel a queued job: it is skipped", () => {
  let q = run(emptyQueue, add("a.docx", "b.md", "c.txt"), { type: "run" });
  q = run(q, { type: "cancel", id: q.jobs[1].id }, { type: "start", id: q.jobs[0].id }, { type: "done", id: q.jobs[0].id, output: { path: "x", name: "x" } });
  expect(q.jobs[1].state).toBe("cancelled");
  expect(nextJob(q)?.name).toBe("c.txt");
});

test("cancel the running job: a late result is ignored and the batch goes on", () => {
  let q = run(emptyQueue, add("a.docx", "b.md"), { type: "run" });
  const id = q.jobs[0].id;
  q = run(q, { type: "start", id }, { type: "cancel", id }, { type: "done", id, output: { path: "x", name: "x" } });
  expect(q.jobs[0].state).toBe("cancelled");
  expect(q.jobs[0].output).toBeUndefined();
  expect(nextJob(q)?.name).toBe("b.md");
});

test("an error doesn't stop the batch", () => {
  let q = run(emptyQueue, add("a.docx", "b.md"), { type: "run" });
  q = run(q, { type: "start", id: q.jobs[0].id }, { type: "fail", id: q.jobs[0].id, error: "bad-input" });
  expect(q.jobs[0]).toMatchObject({ state: "error", error: "bad-input" });
  expect(nextJob(q)?.name).toBe("b.md");
});

test("the batch stops by itself when nothing is left", () => {
  let q = run(emptyQueue, add("a.docx"), { type: "run" });
  q = run(q, { type: "start", id: q.jobs[0].id }, { type: "done", id: q.jobs[0].id, output: { path: "x", name: "x" } });
  expect(q.running).toBe(false);
  q = run(q, add("b.md"));
  expect(nextJob(q)).toBeUndefined();
});

test("convert all to X only sets supported targets on waiting jobs", () => {
  let q = run(emptyQueue, add("a.pdf", "b.png", "c.md", "d.docx"));
  q = run(q, { type: "start", id: q.jobs[3].id });
  q = run(q, { type: "setAll", target: "txt", platform: "desktop" });
  expect(q.jobs.map((j) => j.target)).toEqual(["txt", "pdf", "txt", "pdf"]);
});

test("a single target can be changed only to a supported one", () => {
  let q = run(emptyQueue, add("a.png"));
  q = run(q, { type: "setTarget", id: q.jobs[0].id, target: "docx" });
  expect(q.jobs[0].target).toBe("pdf");
  q = run(emptyQueue, add("a.pdf"));
  q = run(q, { type: "setTarget", id: q.jobs[0].id, target: "png" });
  expect(q.jobs[0].target).toBe("png");
});

test("retry puts a failed job back in the queue", () => {
  let q = run(emptyQueue, add("a.docx"), { type: "run" });
  q = run(q, { type: "start", id: q.jobs[0].id }, { type: "fail", id: q.jobs[0].id, error: "timeout" }, { type: "retry", id: q.jobs[0].id });
  expect(q.jobs[0]).toMatchObject({ state: "queued", error: undefined, progress: 0 });
  expect(nextJob(q)?.name).toBe("a.docx");
});

test("combine images merges waiting image jobs into one PDF job", () => {
  const q = run(emptyQueue, add("1.jpg", "a.md", "2.png", "3.webp"), { type: "combineImages" });
  expect(q.jobs.map((j) => [j.name, j.inputs.length])).toEqual([
    ["1.jpg", 3],
    ["a.md", 1],
  ]);
  expect(q.jobs[0].target).toBe("pdf");
});

test("remove and clear finished", () => {
  let q = run(emptyQueue, add("a.docx", "b.md", "c.txt"), { type: "run" });
  q = run(q, { type: "start", id: q.jobs[0].id }, { type: "done", id: q.jobs[0].id, output: { path: "x", name: "x" } });
  q = run(q, { type: "remove", id: q.jobs[2].id });
  expect(q.jobs.map((j) => j.name)).toEqual(["a.docx", "b.md"]);
  q = run(q, { type: "clearFinished" });
  expect(q.jobs.map((j) => j.name)).toEqual(["b.md"]);
});

test("android gets only built-in targets", () => {
  const q = run(emptyQueue, { type: "add", inputs: [ref("a.doc"), ref("b.odt"), ref("c.xyz")], platform: "android" });
  expect(q.jobs.map((j) => [j.name, j.target])).toEqual([
    ["a.doc", "pdf"],
    ["b.odt", "pdf"],
  ]);
});

test("restore brings cleared jobs back in their old order", () => {
  let q = run(emptyQueue, add("a.docx", "b.docx", "c.docx"));
  q = run(q, { type: "run" }, { type: "start", id: q.jobs[1].id }, { type: "fail", id: q.jobs[1].id, error: "bad-input" });
  const gone = q.jobs.filter(finished);
  q = reduce(q, { type: "clearFinished" });
  expect(q.jobs.length).toBe(2);
  q = reduce(q, { type: "restore", jobs: gone });
  expect(q.jobs.map((j) => j.name)).toEqual(["a.docx", "b.docx", "c.docx"]);
});

test("a new file gets the target last chosen for its format, when offered", () => {
  const q = run(emptyQueue, { type: "add", inputs: [ref("a.pdf"), ref("b.docx")], platform: "desktop", preferred: { pdf: "txt", docx: "nope" } });
  expect(q.jobs.map((j) => j.target)).toEqual(["txt", "pdf"]);
});

test("the pictures of a combined job can be put in order", () => {
  let q = run(emptyQueue, add("1.png", "2.jpg", "3.png"), { type: "combineImages" });
  const id = q.jobs[0].id;
  q = run(q, { type: "moveInput", id, from: 2, to: 0 });
  expect(q.jobs[0].inputs.map((i) => i.name)).toEqual(["3.png", "1.png", "2.jpg"]);
  expect(q.jobs[0].name).toBe("3.png");
  // Out of range: nothing moves.
  expect(run(q, { type: "moveInput", id, from: 0, to: 5 }).jobs[0].inputs.map((i) => i.name)).toEqual(["3.png", "1.png", "2.jpg"]);
});

test("the skipped-files message names one file or counts several", async () => {
  const { skippedText } = await import("../../src/convert/useConvert");
  const en = (await import("../../src/i18n")).dict.en;
  expect(skippedText(en, [{ name: "a.exe", unknown: true }])).toContain("a.exe");
  expect(skippedText(en, [{ name: "a.exe", unknown: true }, { name: "b.xyz", unknown: true }])).toMatch(/2/);
});

import { sharedFolder } from "../../src/convert/queue";

test("results in one folder share it; different folders don't", () => {
  expect(sharedFolder(["C:\\out\\a.pdf", "C:\\out\\b.pdf"])).toBe("C:\\out");
  expect(sharedFolder(["/home/me/a.pdf", "/home/me/b.docx"])).toBe("/home/me");
  expect(sharedFolder(["C:\\out\\a.pdf", "C:\\other\\b.pdf"])).toBeNull();
  expect(sharedFolder([])).toBeNull();
});

test("the summary counts finished, failed and left jobs", async () => {
  const { queueSummary } = await import("../../src/convert/queue");
  const job = (state: string) => ({ state }) as never;
  expect(queueSummary([job("done"), job("done"), job("error"), job("queued"), job("running"), job("cancelled")])).toEqual({ done: 2, failed: 1, left: 2 });
});

test("a save folder shows by its own name", () => {
  expect(folderLabel("C:\\Users\\me\\Reports")).toBe("Reports");
  expect(folderLabel("/home/me/تقارير/")).toBe("تقارير");
  expect(folderLabel("C:\\")).toBe("C:");
});

test("progress steps under 1% keep the same queue (no re-render per page)", () => {
  let q = run(emptyQueue, add("a.pdf"), { type: "run" });
  const id = nextJob(q)!.id;
  q = run(q, { type: "start", id }, { type: "progress", id, value: 0.5 });
  expect(q.jobs[0].progress).toBe(0.5);
  expect(run(q, { type: "progress", id, value: 0.505 })).toBe(q);
  expect(run(q, { type: "progress", id, value: 0.52 }).jobs[0].progress).toBe(0.52);
  expect(run(q, { type: "progress", id: 999, value: 0.9 })).toBe(q);
});
