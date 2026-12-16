import { useEffect, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { useT } from "../i18n";
import { formatBytes, infoText, paperLabel, parsePdfDate, readingMinutes, restrictions } from "./docInfo";
import { countText } from "./wordCount";
import { listLayers, setLayer, type Layer } from "./layers";
import { pageText } from "../text/search";
import { ClipboardCopy, Paperclip } from "lucide-react";
import { ICON } from "../shell/icons";
import { SignatureList } from "./Signatures";
import type { SigInfo } from "../sign/verify";

type Attachment = { id: string; name: string; content?: Uint8Array | null };

type Row = [label: string, value: string];

/** Title, author, dates, size and page format of the open document. */
export default function InfoPanel({
  doc,
  name,
  sigs = [],
  onSaveFile,
  onLayers,
  onCopy,
}: {
  doc: PDFDocumentProxy;
  name: string;
  sigs?: SigInfo[];
  onSaveFile?(name: string, bytes: Uint8Array): void;
  onLayers?(): void;
  /** Copies the details as text. */
  onCopy?(text: string): void;
}) {
  const t = useT();
  const [rows, setRows] = useState<Row[] | null>(null);
  // Words and characters, counted page by page after the rest shows.
  const [count, setCount] = useState<{ words: number; chars: number; done: boolean } | null>(null);
  const [files, setFiles] = useState<Attachment[]>([]);
  const [layers, setLayers] = useState<Layer[]>([]);
  useEffect(() => {
    let live = true;
    listLayers(doc).then((l) => live && setLayers(l), () => {});
    return () => {
      live = false;
    };
  }, [doc]);
  useEffect(() => {
    let live = true;
    (async () => {
      const total = { words: 0, chars: 0 };
      for (let i = 0; i < doc.numPages && live; i++) {
        const c = countText(await pageText(doc, i).catch(() => ""));
        total.words += c.words;
        total.chars += c.chars;
        if (live && (i % 20 === 19 || i === doc.numPages - 1)) setCount({ ...total, done: i === doc.numPages - 1 });
      }
    })();
    doc
      .getAttachments()
      .then((a) => {
        if (live && a) setFiles([...a].map(([id, f]) => ({ id, name: f.filename.split(/[\\/]/).pop() || "attachment", content: f.content })));
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [doc]);
  useEffect(() => {
    let live = true;
    (async () => {
      const [meta, dl, page, perms, mark] = await Promise.all([
        doc.getMetadata().catch(() => null),
        doc.getDownloadInfo().catch(() => null),
        doc.getPage(1),
        doc.getPermissions().catch(() => null),
        doc.getMarkInfo().catch(() => null),
      ]);
      const limits = restrictions(perms).map((r) => t.infoLimits[r]);
      const info = (meta?.info ?? {}) as Record<string, unknown>;
      const str = (k: string) => (typeof info[k] === "string" ? (info[k] as string).trim() : "");
      const fmt = new Intl.DateTimeFormat(t.locale, { dateStyle: "medium", timeStyle: "short" });
      const date = (k: string) => {
        const d = parsePdfDate(str(k));
        return d ? fmt.format(d) : "";
      };
      const [, , w, h] = page.view;
      const rotated = page.rotate % 180 !== 0;
      const list: Row[] = [
        [t.infoFile, name],
        [t.infoTitle, str("Title")],
        [t.infoAuthor, str("Author")],
        [t.infoSubject, str("Subject")],
        [t.infoKeywords, str("Keywords")],
        [t.infoPages, String(doc.numPages)],
        [t.infoPaper, rotated ? paperLabel(h, w) : paperLabel(w, h)],
        [t.infoSize, dl?.length ? formatBytes(dl.length) : ""],
        [t.infoCreated, date("CreationDate")],
        [t.infoModified, date("ModDate")],
        [t.infoCreator, [str("Creator"), str("Producer")].filter(Boolean).join(" · ")],
        [t.infoVersion, str("PDFFormatVersion") ? `PDF ${str("PDFFormatVersion")}` : ""],
        // What the owner turned off; a tagged file reads well with a screen reader.
        [t.infoRestricted, limits.join(t.listSep)],
        [t.infoTagged, mark?.Marked ? t.infoYes : ""],
      ];
      if (live) setRows(list.filter(([, v]) => v));
    })().catch(() => live && setRows([]));
    return () => {
      live = false;
    };
  }, [doc, name, t]);
  if (!rows) return null;
  const nf = new Intl.NumberFormat(t.locale);
  const all: Row[] = count
    ? [
        ...rows,
        [t.infoWords, `${nf.format(count.words)}${count.done ? "" : "…"}`],
        [t.infoChars, `${nf.format(count.chars)}${count.done ? "" : "…"}`],
        ...(count.done && count.words ? ([[t.infoReading, t.infoMinutes(readingMinutes(count.words))]] as Row[]) : []),
      ]
    : rows;
  return (
    <>
      {sigs.length > 0 && <SignatureList sigs={sigs} />}
      {onCopy && (
        <div className="doc-info-acts">
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => onCopy(infoText(all))}>
            <ClipboardCopy size={ICON.sm} aria-hidden />
            {t.infoCopy}
          </button>
        </div>
      )}
      <dl className="doc-info">
        {all.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd dir="auto">{v}</dd>
          </div>
        ))}
      </dl>
      {layers.length > 0 && (
        <section className="doc-files">
          <h3>{t.infoLayers}</h3>
          <ul>
            {layers.map((l) => (
              <li key={l.id}>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={l.visible}
                    onChange={async (e) => {
                      await setLayer(doc, l.id, e.target.checked);
                      setLayers(await listLayers(doc));
                      onLayers?.();
                    }}
                  />
                  <span dir="auto">{l.name}</span>
                </label>
              </li>
            ))}
          </ul>
        </section>
      )}
      {files.length > 0 && (
        <section className="doc-files">
          <h3>{t.infoAttachments}</h3>
          <ul>
            {files.map((f, i) => (
              <li key={i}>
                <Paperclip size={ICON.sm} aria-hidden />
                <span dir="auto">{f.name}</span>
                {onSaveFile && (
                  <button
                    className="btn btn-ghost btn-sm"
                    onClick={async () => {
                      const bytes = f.content ?? (await doc.getAttachmentContent(f.id).catch(() => null));
                      if (bytes) onSaveFile(f.name, bytes);
                    }}
                  >
                    {t.infoSaveAttachment}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
