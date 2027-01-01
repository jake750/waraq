// The notes on this device, one copy shared by every screen: their list, folders, tasks, templates
// and the hidden ones behind their password. Changes show at once and are written behind.

import { useSyncExternalStore } from "react";
import { EMPTY, validRich, type Rich } from "../write/engine";
import { appBackend, Library, newItemId, type Backend } from "../write/library";
import { keepVersion, versionDue } from "../write/versions";
import { blankMeta, digest, expiredTrash, withWords, type Folder, type Look, type NoteBody, type NoteMeta, type Task } from "./notes";
import { syncReminders } from "./reminders";
import { createVault, openVault, seal, unseal, type Sealed, type Vault, type VaultInfo } from "./vault";

export type UserTemplate = { id: string; title: string; doc: Rich };
export type NotesState = {
  ready: boolean;
  /** The list could not be read: shown, with a way to try again. */
  failed: boolean;
  notes: NoteMeta[];
  folders: Folder[];
  tasks: Task[];
  templates: UserTemplate[];
  hasVault: boolean;
  /** The hidden notes, readable while the vault is open; null while it is locked. */
  hidden: NoteMeta[] | null;
};

// Kept beside the notes in the same folder, under names a note never has.
const EXTRAS = { folders: "x-folders", tasks: "x-tasks", templates: "x-templates", vault: "x-vault" } as const;
type Meta = NoteMeta | { id: string; extra: true };
type Inner = { meta: NoteMeta; body: NoteBody };
type Body = NoteBody | { sealed: Sealed } | { value: unknown };

/** Draws a small picture of the note's first image for its card. */
export type Thumb = (src: string) => Promise<string | undefined>;

export class NotesStore {
  private lib: Library<Meta, Body>;
  private state: NotesState = { ready: false, failed: false, notes: [], folders: [], tasks: [], templates: [], hasVault: false, hidden: null };
  private subs = new Set<() => void>();
  private vault: Vault | null = null;
  private info: VaultInfo | null = null;
  private loading: Promise<void> | null = null;
  private thumbs = new Map<string, string | undefined>();
  /** Notes deleted for good: a save still on its way does not bring them back. */
  private gone = new Set<string>();

  constructor(
    backend: Backend = appBackend(),
    private thumb: Thumb = async () => undefined,
    /** A save that failed is told here: the words are still on screen, but not on the disk. */
    public onError: (e: unknown) => void = () => {},
  ) {
    this.lib = new Library<Meta, Body>("notes", backend);
  }

  get = () => this.state;
  subscribe = (f: () => void) => {
    this.subs.add(f);
    return () => void this.subs.delete(f);
  };
  private set(patch: Partial<NotesState>) {
    const before = this.state.notes;
    this.state = { ...this.state, ...patch };
    if (patch.notes && patch.notes !== before) syncReminders(patch.notes);
    this.subs.forEach((f) => f());
  }
  private write = (p: Promise<void>) => p.catch((e) => this.onError(e));

  load(): Promise<void> {
    this.loading ??= (async () => {
      try {
        const metas = await this.lib.load();
        const extra = async <T>(id: string, fallback: T): Promise<T> => {
          if (!metas.some((m) => m.id === id)) return fallback;
          return ((await this.lib.body(id)) as { value: T } | null)?.value ?? fallback;
        };
        const [folders, tasks, templates, info] = await Promise.all([extra<Folder[]>(EXTRAS.folders, []), extra<Task[]>(EXTRAS.tasks, []), extra<UserTemplate[]>(EXTRAS.templates, []), extra<VaultInfo | null>(EXTRAS.vault, null)]);
        let notes = metas.filter((m): m is NoteMeta => !("extra" in m));
        const old = expiredTrash(notes, Date.now());
        if (old.length) {
          notes = notes.filter((n) => !old.includes(n.id));
          void this.write(this.lib.remove(old));
        }
        this.info = info;
        this.set({ ready: true, failed: false, notes, folders, tasks, templates, hasVault: !!info });
      } catch (e) {
        this.loading = null;
        this.set({ failed: true });
        this.onError(e);
      }
    })();
    return this.loading;
  }

  private saveExtra = (id: string, value: unknown) => this.write(this.lib.save({ id, extra: true }, { value }));

  // ---- notes ----

  private isHidden = (id: string) => !!this.state.hidden?.some((n) => n.id === id);

  async body(id: string): Promise<NoteBody | null> {
    const b = await this.lib.body(id);
    if (!b) return null;
    const body = "sealed" in b ? (this.vault ? (await unseal<Inner>(this.vault, b.sealed)).body : null) : (b as NoteBody);
    if (!body) return null;
    return validRich(body.doc) ? body : { ...body, doc: EMPTY };
  }

  /**
   * Saves a note's words; the list's line about it follows. Of `meta` only the words count for a note
   * that is already here: beside an open note the list may have pinned, coloured or moved it since.
   */
  async save(meta: NoteMeta, doc: Rich, opts: { version?: boolean } = {}): Promise<NoteMeta> {
    const { image, ...d } = digest(doc);
    let thumb: string | undefined;
    if (image) {
      if (!this.thumbs.has(image)) {
        this.thumbs.clear(); // one note is edited at a time: its picture is enough to remember
        this.thumbs.set(image, await this.thumb(image).catch(() => undefined));
      }
      thumb = this.thumbs.get(image);
    }
    const raw = await this.lib.body(meta.id).catch(() => null);
    const open = raw && "doc" in raw ? raw : null;
    // The words before this save are looked at only when a version of them is due (or when they are encrypted).
    const old = open && (opts.version === false || !versionDue(open.versions, meta.updated)) ? open : await this.body(meta.id).catch(() => null);
    const versions = old && opts.version !== false ? keepVersion(old.versions, { at: meta.updated, title: meta.title, doc: old.doc }, doc) : old?.versions;
    const body: NoteBody = { doc, ...(versions?.length ? { versions } : {}) };
    const said: NoteMeta = { ...meta, ...d, thumb, updated: Date.now() };
    if (this.gone.has(meta.id)) return said;
    // Read last, with nothing to wait for before it is put back.
    const here = (meta.sealed ? this.state.hidden : this.state.notes)?.find((n) => n.id === meta.id);
    const next = here ? withWords(here, said) : said;
    if (meta.sealed) await this.putSealed({ meta: next, body });
    else {
      this.put(next);
      await this.write(this.lib.save(next, body));
    }
    return next;
  }

  private put(meta: NoteMeta) {
    const has = this.state.notes.some((n) => n.id === meta.id);
    this.set({ notes: has ? this.state.notes.map((n) => (n.id === meta.id ? meta : n)) : [meta, ...this.state.notes] });
  }

  create(look: Look, folder: string | null, doc: Rich = EMPTY, title = ""): { meta: NoteMeta; doc: Rich } {
    return { meta: { ...blankMeta(newItemId(), look, folder, Date.now()), title }, doc };
  }

  /** Changes what is said about notes (pin, folder, colour …), not their words or their time. */
  async patch(ids: string[], patch: Partial<NoteMeta>): Promise<void> {
    const changed: NoteMeta[] = [];
    const notes = this.state.notes.map((n) => {
      if (!ids.includes(n.id) || n.sealed) return n; // a hidden one changes inside its encrypted part, below
      const next = { ...n, ...patch };
      changed.push(next);
      return next;
    });
    if (changed.length) {
      this.set({ notes });
      await this.write(this.lib.saveMetas(changed));
    }
    for (const id of ids.filter(this.isHidden)) {
      const body = await this.body(id);
      const meta = this.state.hidden?.find((n) => n.id === id);
      if (body && meta) await this.putSealed({ meta: { ...meta, ...patch }, body });
    }
  }

  async remove(ids: string[]): Promise<void> {
    ids.forEach((id) => this.gone.add(id));
    this.set({ notes: this.state.notes.filter((n) => !ids.includes(n.id)), hidden: this.state.hidden?.filter((n) => !ids.includes(n.id)) ?? null });
    await this.write(this.lib.remove(ids));
  }

  async duplicate(id: string, title: (old: string) => string): Promise<void> {
    const meta = this.state.notes.find((n) => n.id === id);
    const body = await this.body(id);
    if (!meta || !body) return;
    const copy: NoteMeta = { ...meta, id: newItemId(), title: title(meta.title), created: Date.now(), updated: Date.now(), pinned: false, remind: undefined };
    this.put(copy);
    await this.write(this.lib.save(copy, { doc: body.doc }));
  }

  // ---- folders, tasks, templates ----

  setFolders(folders: Folder[]) {
    this.set({ folders });
    void this.saveExtra(EXTRAS.folders, folders);
  }
  /** The folder goes; its notes stay, in no folder. */
  async removeFolder(id: string) {
    await this.patch(this.state.notes.filter((n) => n.folder === id).map((n) => n.id), { folder: null });
    this.setFolders(this.state.folders.filter((f) => f.id !== id));
  }
  setTasks(tasks: Task[]) {
    this.set({ tasks });
    void this.saveExtra(EXTRAS.tasks, tasks);
  }
  setTemplates(templates: UserTemplate[]) {
    this.set({ templates });
    void this.saveExtra(EXTRAS.templates, templates);
  }

  // ---- hidden notes ----

  private async putSealed(inner: Inner): Promise<void> {
    if (!this.vault) throw new Error("locked");
    const meta: NoteMeta = { ...inner.meta, sealed: true };
    const hidden = this.state.hidden ?? [];
    this.set({ hidden: hidden.some((n) => n.id === meta.id) ? hidden.map((n) => (n.id === meta.id ? meta : n)) : [meta, ...hidden] });
    // Outside the encrypted part there is only an id: no title, no words, no date.
    const shell: NoteMeta = { ...blankMeta(meta.id, { color: "plain", paper: "none", font: "sans", size: 1, loose: false }, null, 0), sealed: true };
    const notes = this.state.notes.filter((n) => n.id !== meta.id);
    this.set({ notes: [...notes, shell] });
    await this.write(this.lib.save(shell, { sealed: await seal(this.vault, { meta, body: inner.body } satisfies Inner) }));
  }

  async makeVault(password: string): Promise<void> {
    const { info, vault } = await createVault(password);
    this.info = info;
    this.vault = vault;
    this.set({ hasVault: true, hidden: [] });
    await this.saveExtra(EXTRAS.vault, info);
  }

  /** False when the password is wrong. */
  async unlock(password: string): Promise<boolean> {
    const vault = this.info && (await openVault(this.info, password));
    if (!vault) return false;
    this.vault = vault;
    const hidden: NoteMeta[] = [];
    for (const n of this.state.notes.filter((x) => x.sealed)) {
      const b = await this.lib.body(n.id);
      if (b && "sealed" in b) {
        const inner = await unseal<Inner>(vault, b.sealed).catch(() => null);
        if (inner) hidden.push(inner.meta);
      }
    }
    this.set({ hidden });
    return true;
  }

  lock = () => {
    this.vault = null;
    if (this.state.hidden) this.set({ hidden: null });
  };

  async hide(id: string): Promise<void> {
    const meta = this.state.notes.find((n) => n.id === id);
    const body = await this.body(id);
    if (!meta || !body || !this.vault) return;
    // Reminders say the title on the lock screen: a hidden note has none.
    await this.putSealed({ meta: { ...meta, remind: undefined, pinned: false }, body });
  }

  async reveal(id: string): Promise<void> {
    const meta = this.state.hidden?.find((n) => n.id === id);
    const body = await this.body(id);
    if (!meta || !body) return;
    const open: NoteMeta = { ...meta, sealed: undefined };
    this.set({ hidden: this.state.hidden!.filter((n) => n.id !== id) });
    this.put(open);
    await this.write(this.lib.save(open, body));
  }

  /** Every hidden note is encrypted again with the new password's key before the old one is let go. */
  async changePassword(old: string, next: string): Promise<boolean> {
    if (!(await this.unlock(old))) return false;
    const all: Inner[] = [];
    for (const meta of this.state.hidden ?? []) {
      const body = await this.body(meta.id);
      if (!body) return false;
      all.push({ meta, body });
    }
    const { info, vault } = await createVault(next);
    const before = this.info!;
    // Both passwords' data are kept until every note is written: a crash half way loses nothing.
    await this.lib.save({ id: "x-vault-old", extra: true }, { value: { info: before, notes: await Promise.all(all.map((n) => seal(this.vault!, n))) } });
    this.info = info;
    this.vault = vault;
    await this.saveExtra(EXTRAS.vault, info);
    for (const n of all) await this.putSealed(n);
    await this.lib.remove(["x-vault-old"]);
    return true;
  }

  // ---- backup ----

  /** Everything, for a backup file. Hidden notes go in as they are: encrypted. */
  async backup(): Promise<string> {
    const items: { meta: Meta; body: Body }[] = [];
    for (const n of this.state.notes) {
      const body = await this.lib.body(n.id);
      if (body) items.push({ meta: n, body });
    }
    const { folders, tasks, templates } = this.state;
    return JSON.stringify({ waraq: "notes", v: 1, items, folders, tasks, templates, vault: this.info });
  }

  /** Adds a backup's notes to those here (the newer of two copies stays). Returns how many were added. */
  async restore(text: string): Promise<number> {
    const d = JSON.parse(text) as { waraq?: string; items?: { meta: NoteMeta; body: Body }[]; folders?: Folder[]; tasks?: Task[]; templates?: UserTemplate[]; vault?: VaultInfo | null };
    if (d?.waraq !== "notes" || !Array.isArray(d.items)) throw new Error("not a backup");
    const mine = new Map(this.state.notes.map((n) => [n.id, n]));
    let added = 0;
    // Hidden notes can only come along when they open with the password this device already uses.
    const sameVault = !this.info || this.info.salt === d.vault?.salt;
    for (const { meta, body } of d.items) {
      if (typeof meta?.id !== "string" || !/^[a-z0-9-]{3,64}$/.test(meta.id) || !body) continue;
      const here = mine.get(meta.id);
      if (meta.sealed ? here || !sameVault || !d.vault : here && here.updated >= meta.updated) continue;
      if (!meta.sealed && !validRich((body as NoteBody).doc)) continue;
      this.gone.delete(meta.id);
      this.put(meta);
      await this.write(this.lib.save(meta, body));
      added++;
    }
    if (!this.info && d.vault) {
      this.info = d.vault;
      this.set({ hasVault: true });
      await this.saveExtra(EXTRAS.vault, d.vault);
    }
    const join = <T extends { id: string }>(a: T[], b: T[] | undefined) => [...a, ...(b ?? []).filter((x) => !a.some((y) => y.id === x.id))];
    this.setFolders(join(this.state.folders, d.folders));
    this.setTasks(join(this.state.tasks, d.tasks));
    this.setTemplates(join(this.state.templates, d.templates));
    return added;
  }
}

/** A card-sized picture. */
async function cardThumb(src: string): Promise<string | undefined> {
  const img = new Image();
  img.src = src;
  await img.decode();
  const k = Math.min(1, 360 / img.naturalWidth);
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(img.naturalWidth * k));
  c.height = Math.max(1, Math.round(Math.min(img.naturalHeight, img.naturalWidth * 1.2) * k));
  const g = c.getContext("2d")!;
  g.fillStyle = "#ffffff";
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(img, 0, 0, c.width, Math.round(img.naturalHeight * k));
  return c.toDataURL("image/jpeg", 0.72);
}

let shared: NotesStore | null = null;
export const notesStore = () => (shared ??= new NotesStore(appBackend(), cardThumb));
export function useNotes(): [NotesState, NotesStore] {
  const s = notesStore();
  return [useSyncExternalStore(s.subscribe, s.get), s];
}
