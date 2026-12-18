// Where notes and documents live: one file each (library.rs), holding `{ meta, body }`, and an index
// of every `meta` so the list shows without reading all of them. The index can always be rebuilt:
// an item missing from it is read from its own file.

import { invoke } from "@tauri-apps/api/core";

export type Kind = "notes" | "docs";
export type Backend = {
  list(kind: Kind): Promise<string[]>;
  read(kind: Kind, id: string): Promise<string | null>;
  write(kind: Kind, id: string, text: string): Promise<void>;
  remove(kind: Kind, id: string): Promise<void>;
};

const INDEX = "index";

const tauriBackend: Backend = {
  list: (kind) => invoke("library_list", { kind }),
  read: (kind, id) => invoke<string>("library_read", { kind, id }).catch((e) => (String(e).startsWith("file-missing") ? null : Promise.reject(e))),
  write: (kind, id, text) => invoke("library_write", { kind, id, text }),
  remove: (kind, id) => invoke("library_remove", { kind, id }),
};

/** The browser preview keeps them in localStorage. */
const webBackend: Backend = {
  list: async (kind) =>
    Object.keys(localStorage)
      .filter((k) => k.startsWith(`waraq.${kind}/`))
      .map((k) => k.slice(kind.length + 7)),
  read: async (kind, id) => localStorage.getItem(`waraq.${kind}/${id}`),
  write: async (kind, id, text) => localStorage.setItem(`waraq.${kind}/${id}`, text),
  remove: async (kind, id) => localStorage.removeItem(`waraq.${kind}/${id}`),
};

export const appBackend = (): Backend => (typeof window !== "undefined" && "__TAURI_INTERNALS__" in window ? tauriBackend : webBackend);

/** Time first, so ids sort by age; lower case and digits only (library.rs checks). */
export const newItemId = (now = Date.now()) => `${now.toString(36)}-${crypto.getRandomValues(new Uint32Array(1))[0].toString(36)}`;

type File<M, B> = { v: 1; meta: M; body: B };

export class Library<M extends { id: string }, B> {
  /** Reads and writes run one after another, in order: a later save never lands before an earlier one. */
  private queue: Promise<unknown> = Promise.resolve();
  private metas = new Map<string, M>();

  constructor(
    private kind: Kind,
    private backend: Backend = appBackend(),
  ) {}

  private run<T>(job: () => Promise<T>): Promise<T> {
    const next = this.queue.then(job, job);
    this.queue = next.catch(() => {});
    return next;
  }

  private writeIndex = () => this.backend.write(this.kind, INDEX, JSON.stringify([...this.metas.values()]));

  /** Every item's `meta`. An item whose file cannot be read is left alone and not listed. */
  load(): Promise<M[]> {
    return this.run(async () => {
      const ids = new Set((await this.backend.list(this.kind)).filter((id) => id !== INDEX));
      let index: M[] = [];
      try {
        const v: unknown = JSON.parse((await this.backend.read(this.kind, INDEX)) ?? "[]");
        if (Array.isArray(v)) index = v.filter((m): m is M => !!m && typeof m === "object" && ids.has((m as M).id));
      } catch {
        /* a broken index: rebuilt from the files below */
      }
      const known = new Map(index.map((m) => [m.id, m]));
      for (const id of ids) {
        if (known.has(id)) continue;
        const f = await this.readFile(id).catch(() => null);
        if (f?.meta?.id === id) known.set(id, f.meta);
      }
      this.metas = known;
      return [...known.values()];
    });
  }

  private async readFile(id: string): Promise<File<M, B> | null> {
    const text = await this.backend.read(this.kind, id);
    return text === null ? null : (JSON.parse(text) as File<M, B>);
  }

  body(id: string): Promise<B | null> {
    return this.run(async () => (await this.readFile(id))?.body ?? null);
  }

  save(meta: M, body: B): Promise<void> {
    return this.run(async () => {
      await this.backend.write(this.kind, meta.id, JSON.stringify({ v: 1, meta, body } satisfies File<M, B>));
      this.metas.set(meta.id, meta);
      await this.writeIndex();
    });
  }

  /** Changes only what the list knows about items (pin, folder, colour …); their text is kept. */
  saveMetas(metas: M[]): Promise<void> {
    return this.run(async () => {
      for (const meta of metas) {
        const f = await this.readFile(meta.id);
        if (!f) continue;
        await this.backend.write(this.kind, meta.id, JSON.stringify({ ...f, meta }));
        this.metas.set(meta.id, meta);
      }
      await this.writeIndex();
    });
  }

  remove(ids: string[]): Promise<void> {
    return this.run(async () => {
      for (const id of ids) {
        await this.backend.remove(this.kind, id);
        this.metas.delete(id);
      }
      await this.writeIndex();
    });
  }
}
