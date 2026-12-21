// The documents on this device: their list, shared by the screens, each in a file of its own.

import { useSyncExternalStore } from "react";
import { DOMSerializer, Node as PMNode } from "@tiptap/pm/model";
import { EMPTY, richSchema, validRich, type Rich } from "../write/engine";
import { exportBody, type PageSetup } from "../write/export";
import { appBackend, Library, newItemId, type Backend } from "../write/library";
import { keepVersion, versionDue } from "../write/versions";
import { cleanSources } from "./cite";
import { blankDoc, cleanSetup, docDigest, TRASH_DAYS, type DocBody, type DocMeta } from "./docs";

export type DocTemplate = { id: string; title: string; doc: Rich; setup: PageSetup };
export type DocFolder = { id: string; name: string };
export type DocsState = { ready: boolean; failed: boolean; docs: DocMeta[]; templates: DocTemplate[]; folders: DocFolder[] };
type Meta = DocMeta | { id: string; extra: true };
type Body = DocBody | { value: unknown };
const TPL = "x-templates";
const FOLDERS = "x-folders";

/** The first blocks of a text as clean HTML for its small page (big pictures left out). */
export function previewOf(doc: Rich): string {
  if (typeof document === "undefined") return "";
  const schema = richSchema();
  const top: Rich = { type: "doc", content: (doc.content ?? []).slice(0, 14) };
  const box = document.createElement("div");
  box.append(DOMSerializer.fromSchema(schema).serializeFragment(PMNode.fromJSON(schema, top).content));
  for (const i of box.querySelectorAll("img")) if ((i.getAttribute("src") ?? "").length > 60_000) i.replaceWith(Object.assign(document.createElement("p"), { className: "dc-pic", textContent: "▨" }));
  return exportBody(box.innerHTML).slice(0, 90_000);
}

export class DocsStore {
  private lib: Library<Meta, Body>;
  private state: DocsState = { ready: false, failed: false, docs: [], templates: [], folders: [] };
  private subs = new Set<() => void>();
  private loading: Promise<void> | null = null;
  constructor(
    backend: Backend = appBackend(),
    public onError: (e: unknown) => void = () => {},
    private preview: (d: Rich) => string = previewOf,
  ) {
    this.lib = new Library<Meta, Body>("docs", backend);
  }
  get = () => this.state;
  subscribe = (f: () => void) => {
    this.subs.add(f);
    return () => void this.subs.delete(f);
  };
  private set(p: Partial<DocsState>) {
    this.state = { ...this.state, ...p };
    this.subs.forEach((f) => f());
  }
  private write = (p: Promise<void>) => p.catch((e) => this.onError(e));

  load(): Promise<void> {
    this.loading ??= (async () => {
      try {
        const metas = await this.lib.load();
        const extra = async <T>(id: string, fallback: T) => (metas.some((m) => m.id === id) ? (((await this.lib.body(id)) as { value: T } | null)?.value ?? fallback) : fallback);
        const [templates, folders] = await Promise.all([extra<DocTemplate[]>(TPL, []), extra<DocFolder[]>(FOLDERS, [])]);
        let docs = metas.filter((m): m is DocMeta => !("extra" in m));
        const old = docs.filter((d) => d.trashed && Date.now() - d.trashed > TRASH_DAYS * 86_400_000).map((d) => d.id);
        if (old.length) {
          docs = docs.filter((d) => !old.includes(d.id));
          void this.write(this.lib.remove(old));
        }
        this.set({ ready: true, failed: false, docs, templates, folders });
      } catch (e) {
        this.loading = null;
        this.set({ failed: true });
        this.onError(e);
      }
    })();
    return this.loading;
  }

  async body(id: string): Promise<DocBody | null> {
    const b = (await this.lib.body(id)) as DocBody | null;
    if (!b) return null;
    const tabs = Array.isArray(b.tabs) ? b.tabs.filter((t) => t && typeof t.id === "string" && validRich(t.doc)).map((t) => ({ ...t, name: String(t.name ?? "") })) : undefined;
    return { ...b, ...(b.sources ? { sources: cleanSources(b.sources) } : {}), ...(tabs ? { tabs } : {}), doc: validRich(b.doc) ? b.doc : EMPTY, setup: cleanSetup(b.setup), comments: Array.isArray(b.comments) ? b.comments : [] };
  }

  create(title = "", folder: string | null = null): DocMeta {
    return { ...blankDoc(newItemId(), Date.now()), title, folder };
  }
  private put(meta: DocMeta) {
    const has = this.state.docs.some((d) => d.id === meta.id);
    this.set({ docs: has ? this.state.docs.map((d) => (d.id === meta.id ? meta : d)) : [meta, ...this.state.docs] });
  }

  async save(meta: DocMeta, body: DocBody): Promise<DocMeta> {
    const next: DocMeta = { ...meta, ...docDigest(body.tabs?.length ? { type: "doc", content: [body.doc, ...body.tabs.map((t) => t.doc)].flatMap((d) => d.content ?? []) } : body.doc), preview: this.preview(body.doc), color: body.setup.color, updated: Date.now() };
    // The text before this save is looked at only when a version of it is due.
    const raw = (await this.lib.body(meta.id).catch(() => null)) as DocBody | null;
    const old = raw && versionDue(raw.versions, meta.updated) ? await this.body(meta.id).catch(() => null) : null;
    const versions = old ? keepVersion(old.versions, { at: meta.updated, title: meta.title, doc: old.doc, ...(old.tabs?.length ? { tabs: old.tabs } : {}) }, body.doc) : raw?.versions;
    this.put(next);
    await this.write(this.lib.save(next, { ...body, ...(versions?.length ? { versions } : {}) }));
    return next;
  }
  /** Keeps the document as it is now under a name. */
  async nameVersion(id: string, name: string): Promise<void> {
    const meta = this.state.docs.find((d) => d.id === id);
    const body = await this.body(id);
    if (!meta || !body) return;
    const now = { at: Date.now(), title: meta.title, name, doc: body.doc, ...(body.tabs?.length ? { tabs: body.tabs } : {}) };
    await this.write(this.lib.save(meta, { ...body, versions: [now, ...(body.versions ?? [])] }));
  }
  async patch(ids: string[], patch: Partial<DocMeta>): Promise<void> {
    const changed: DocMeta[] = [];
    const docs = this.state.docs.map((d) => {
      if (!ids.includes(d.id)) return d;
      changed.push({ ...d, ...patch });
      return changed[changed.length - 1];
    });
    if (!changed.length) return;
    this.set({ docs });
    await this.write(this.lib.saveMetas(changed));
  }
  async remove(ids: string[]): Promise<void> {
    this.set({ docs: this.state.docs.filter((d) => !ids.includes(d.id)) });
    await this.write(this.lib.remove(ids));
  }
  async duplicate(id: string, title: (old: string) => string): Promise<DocMeta | null> {
    const meta = this.state.docs.find((d) => d.id === id);
    const body = await this.body(id);
    if (!meta || !body) return null;
    return this.save({ ...meta, id: newItemId(), title: title(meta.title), created: Date.now(), starred: false }, { ...body, versions: undefined });
  }
  setTemplates(templates: DocTemplate[]) {
    this.set({ templates });
    void this.write(this.lib.save({ id: TPL, extra: true }, { value: templates }));
  }
  setFolders(folders: DocFolder[]) {
    this.set({ folders });
    void this.write(this.lib.save({ id: FOLDERS, extra: true }, { value: folders }));
  }
}

let shared: DocsStore | null = null;
export const docsStore = () => (shared ??= new DocsStore());
export function useDocs(): [DocsState, DocsStore] {
  const s = docsStore();
  return [useSyncExternalStore(s.subscribe, s.get), s];
}
