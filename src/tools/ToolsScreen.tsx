import { createContext, useContext, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { PDFDocument } from "pdf-lib";
import {
  ArrowDown,
  ArrowDownAZ,
  ArrowDownUp,
  Copy,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ChevronRight,
  CheckSquare,
  ExternalLink,
  BookOpen,
  FilePen,
  FilePlus2,
  FileStack,
  FolderOpen,
  Hash,
  LayoutGrid,
  Minimize2,
  RotateCcw,
  RotateCw,
  Scissors,
  Share2,
  SquareDashed,
  Trash2,
  Undo2,
  UserX,
  X,
  Search,
  LockKeyhole,
  Droplet,
  Crop,
  ScanText,
  PanelTopBottomDashed,
  Eye,
  EyeOff,
  Columns2,
  Replace,
  Images,
  PaintBucket,
  Palette,
  GitCompareArrows,
  Contrast,
  ScanLine,
  Plus,
  TableOfContents,
  IndentIncrease,
  IndentDecrease,
  Wrench,
  Signature,
  FileKey,
  Accessibility,
  CircleCheck,
  CircleAlert,
  KeyRound,
} from "lucide-react";
import { useT, type Strings } from "../i18n";
import { PAPER, nUp, pageBackground, replacePages, resizePages } from "./layout";
import { canvasPng, extractImages } from "./images";
import { changeMarks, compareLayouts, type Comparison } from "./compare";
import { pageLayout, type PageLayout } from "../text/search";
import { writeMarks } from "../editor/write";
import { editorFonts } from "../editor/fonts";
import { useBack } from "../shell/back";
import { isAndroid } from "../platform";
import { docKey, folderOf, pickCertificate, readDocument, readShownOr, resolveName, suffixName, type DocRef } from "../files/docRef";
import { hasSignatures } from "../sign/verify";
import type { SignErrorCode } from "../sign/sign";
import { openPdf } from "../pdf/openPdf";
import { checkAccessibility, fixAccessibility, type A11yResult } from "./accessibility";
import { detectRtl } from "../text/arabic";
import { renderPageImage, renderPagePixels } from "../convert/fromPdf";
import { cleanPage, cleanedPdf, type CleanPage, type Pixels, type ScanMode } from "./scanClean";
import { canvasGrayJpeg, grayscalePdf } from "./grayscale";
import { repairPdf } from "./repair";
import { mergeOutlines, move as moveEntry, readOutline, remove as removeEntry, shift as shiftEntry, writeOutline, type Entry } from "./outlineEdit";
import { asConvertError } from "../convert/errors";
import { openOutput, revealOutput, saveOutput, shareOutput } from "../convert/native";
import type { Saved } from "../convert/queue";
import { OPEN_DOC, TOOL_DROP } from "../shell/events";
import { nearestInDirection } from "../ui/roving";
import { assemble, groupsPreview, loadPdf, outlineGroups, pageWeights, parseRanges, partName, partsUnder, repeatsEarlier, sizeGroups, splitGroups, type PageSpec, type SplitMode } from "./pages";
import { flattenOutline } from "../reader/outline";
import { deleteSel, duplicateSel, insertAfter, moveSel, pickPages, rangeKeys, reverseSel, rotateSel, type Item } from "./organize";
import MoreMenu from "../reader/MoreMenu";
import Presence from "../ui/Presence";
import { compressPdf, fitWithin, maxDimFor, sizeAudit, toRgba, type EncodePixels, type Reencode, type SizeAudit } from "./compress";
import { latinPrefix, numberPages, numbersPreview, sanitizePdf, type NumberOpts } from "./stamp";
import { MIN_PASSWORD, isProtected, passwordStrength, protectPdf, suggestPassword, unlockPdf, type Allow } from "./protect";
import { addHeaderFooter, fillTokens, renderWatermark, watermarkPdf, type HeaderFooter } from "./watermark";
import { NO_MARGINS, cropPdf, emptyMargins, sameMargins, type Margins } from "./crop";
import { pageCanvas } from "../pdf/pageCanvas";
import PdfThumb, { drawnThumbs } from "../pdf/PdfThumb";
import { turnTo, useFlip } from "../ui/useFlip";
import { useCountUp } from "../ui/useCountUp";
import { useSecureScreen } from "../ui/secureScreen";
import { pickPdfs } from "./pickPdfs";
import { matchTool, RECENT_TOOLS, toolSub } from "./toolPicker";
import { loadToolOpts, saveToolOpts } from "../prefs";
import { pushRecent } from "../files/mru";
import { appKV } from "../files/kv";
export { pickPdfs };
import "./tools.css";
// Merge's file rows (.job-list) are drawn by the converter's sheet: opened straight from Home, the
// Tools screen had them unstyled (bullets, buttons stacked) until Convert had been visited once.
import "../convert/convert.css";
import { ICON } from "../shell/icons";
import ScreenHeader from "../shell/ScreenHeader";
import type { ToastKind } from "../shell/toast";
import FileName from "../ui/FileName";

export type Tool = "organize" | "merge" | "split" | "compress" | "numbers" | "clean" | "protect" | "watermark" | "headerFooter" | "crop" | "ocr" | "layout" | "replace" | "images" | "background" | "compare" | "grayscale" | "repair" | "outline" | "scan" | "sign" | "a11y";
/** `pdf`: the pdf-lib parse made to check the file, kept so saving needn't parse it again. */
type Source = { ref: DocRef; name: string; bytes: Uint8Array; doc: PDFDocumentProxy; pdf: PDFDocument };
type Props = { onToast(msg: string, undo?: () => void, kind?: ToastKind): void; onEdit(ref: DocRef): void; initialTool?: Tool; current?: { ref: DocRef; name: string } | null };

/** The document open in the reader, offered by every tool so it needn't be picked again. */
const CurrentDoc = createContext<{ ref: DocRef; name: string } | null>(null);


/** Reads and checks a PDF for the tools (protected/corrupt files fail here, before any work). */
async function loadSource(ref: DocRef): Promise<Source> {
  // The file open in the reader comes from pdf.js's copy, not from disk again.
  const [bytes, name] = await Promise.all([readShownOr(ref), resolveName(ref)]);
  // pdf.js parses in its worker while pdf-lib parses here, instead of one after the other.
  const opening = openPdf(bytes);
  opening.catch(() => {});
  let pdf: Awaited<ReturnType<typeof loadPdf>>;
  try {
    pdf = await loadPdf(bytes);
  } catch (e) {
    opening.then((d) => d.loadingTask.destroy()).catch(() => {});
    throw e; // a protected or broken file says so, as before
  }
  return { ref, name, bytes, doc: await opening, pdf };
}

const save = (bytes: Uint8Array, name: string, src: Source) => saveOutput(bytes, name, folderOf(src.ref), "application/pdf");

export default function ToolsScreen({ onToast, onEdit, initialTool, current = null }: Props) {
  const t = useT();
  const [tool, setTool] = useState<Tool | null>(initialTool ?? null);
  // A tool's page pictures are kept while it is open (scrolling back shows them at once); they go with it.
  useEffect(() => () => drawnThumbs.clear(), [tool]);
  const [query, setQuery] = useState("");
  // The last few tools opened, shown first (as the "All tools" panels of document apps do).
  const [recent, setRecent] = useState<Tool[]>([]);
  useEffect(() => {
    void appKV()
      .get<Tool[]>("recentTools")
      .then((r) => Array.isArray(r) && setRecent(r));
  }, []);
  useBack(!!tool, () => setTool(null));
  // Keyboard: Escape leaves a tool for the list; "/" or Ctrl+F goes to the search box on the list.
  const search = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || document.querySelector('[aria-modal="true"]')) return;
      const typing = (e.target as Element | null)?.closest?.("input, textarea, select, [contenteditable]");
      if (tool && e.key === "Escape" && !typing) {
        e.preventDefault();
        setTool(null);
      } else if (!tool && ((e.key === "/" && !typing) || ((e.ctrlKey || e.metaKey) && e.code === "KeyF"))) {
        e.preventDefault();
        search.current?.focus();
        search.current?.select();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [tool]);
  const fail = (e: unknown) => onToast(t.convertErrors[asConvertError(e, "bad-input").code]);
  if (tool) {
    const back = () => setTool(null);
    const body =
      tool === "organize" ? (
        <Organize onToast={onToast} fail={fail} />
      ) : tool === "merge" ? (
        <Merge fail={fail} onToast={onToast} />
      ) : tool === "split" ? (
        <Split fail={fail} onToast={onToast} />
      ) : tool === "numbers" ? (
        <Numbers fail={fail} />
      ) : tool === "clean" ? (
        <Clean fail={fail} />
      ) : tool === "protect" ? (
        <Protect fail={fail} />
      ) : tool === "watermark" ? (
        <Watermark fail={fail} />
      ) : tool === "headerFooter" ? (
        <HeaderFooterTool fail={fail} />
      ) : tool === "crop" ? (
        <CropTool fail={fail} />
      ) : tool === "ocr" ? (
        <OcrTool fail={fail} />
      ) : tool === "layout" ? (
        <LayoutTool fail={fail} />
      ) : tool === "replace" ? (
        <ReplaceTool fail={fail} />
      ) : tool === "images" ? (
        <ImagesTool fail={fail} />
      ) : tool === "background" ? (
        <BackgroundTool fail={fail} />
      ) : tool === "compare" ? (
        <CompareTool fail={fail} />
      ) : tool === "grayscale" ? (
        <GrayscaleTool fail={fail} />
      ) : tool === "repair" ? (
        <RepairTool fail={fail} />
      ) : tool === "outline" ? (
        <OutlineTool fail={fail} />
      ) : tool === "scan" ? (
        <ScanTool fail={fail} />
      ) : tool === "sign" ? (
        <SignTool fail={fail} />
      ) : tool === "a11y" ? (
        <A11yTool fail={fail} />
      ) : (
        <Compress fail={fail} onToast={onToast} />
      );
    const title = {
      organize: t.toolOrganize,
      merge: t.toolMerge,
      split: t.toolSplit,
      compress: t.toolCompress,
      numbers: t.toolNumbers,
      clean: t.toolClean,
      protect: t.toolProtect,
      watermark: t.toolWatermark,
      headerFooter: t.toolHeaderFooter,
      crop: t.toolCrop,
      ocr: t.toolOcr,
      layout: t.toolLayout,
      replace: t.toolReplace,
      images: t.toolImages,
      background: t.toolBackground,
      compare: t.toolCompare,
      grayscale: t.toolGrayscale,
      repair: t.toolRepair,
      outline: t.toolOutline,
      scan: t.toolScan,
      sign: t.toolSign,
      a11y: t.toolA11y,
    }[tool];
    return (
      <CurrentDoc.Provider value={current}>
      {/* A tool slides in from the reading side; the list comes back with a plain entrance. */}
      <div className="tools tool-open">
        <div className="tools-inner">
          <ScreenHeader title={title} sub={toolSub(t, tool)} onBack={back} />
          {body}
        </div>
      </div>
      </CurrentDoc.Provider>
    );
  }
  const openTool = async (id: Tool | "edit") => {
    if (id !== "edit") {
      const next = pushRecent(recent, id, RECENT_TOOLS);
      setRecent(next);
      void appKV().set("recentTools", next);
      return setTool(id);
    }
    const [ref] = await pickPdfs(false);
    if (ref) onEdit(ref);
  };
  const row = (id: Tool | "edit", title: string, sub: string, icon: ReactNode) => (
    <li key={id}>
      <button className="tool-row" onClick={() => openTool(id)} title={sub}>
        <span className="tool-icon">{icon}</span>
        <span className="tool-text">
          <span className="tool-title">{marked(title, query)}</span>
          <span className="tool-sub">{sub}</span>
        </span>
        <ChevronRight size={ICON.md} className="tool-chevron flip-rtl" />
      </button>
    </li>
  );
  const groups: [string, [Tool, string, string, ReactNode][]][] = [
    [
      t.toolsGroupPages,
      [
        ["organize", t.toolOrganize, t.toolOrganizeSub, <LayoutGrid size={ICON.md} />],
        ["merge", t.toolMerge, t.toolMergeSub, <FileStack size={ICON.md} />],
        ["split", t.toolSplit, t.toolSplitSub, <Scissors size={ICON.md} />],
        ["crop", t.toolCrop, t.toolCropSub, <Crop size={ICON.md} />],
        ["layout", t.toolLayout, t.toolLayoutSub, <Columns2 size={ICON.md} />],
        ["replace", t.toolReplace, t.toolReplaceSub, <Replace size={ICON.md} />],
        ["images", t.toolImages, t.toolImagesSub, <Images size={ICON.md} />],
        ["outline", t.toolOutline, t.toolOutlineSub, <TableOfContents size={ICON.md} />],
        ["ocr", t.toolOcr, t.toolOcrSub, <ScanText size={ICON.md} />],
        ["scan", t.toolScan, t.toolScanSub, <ScanLine size={ICON.md} />],
      ],
    ],
    [t.toolsGroupSize, [["compress", t.toolCompress, t.toolCompressSub, <Minimize2 size={ICON.md} />]]],
    [
      t.toolsGroupMore,
      [
        ["numbers", t.toolNumbers, t.toolNumbersSub, <Hash size={ICON.md} />],
        ["headerFooter", t.toolHeaderFooter, t.toolHeaderFooterSub, <PanelTopBottomDashed size={ICON.md} />],
        ["watermark", t.toolWatermark, t.toolWatermarkSub, <Droplet size={ICON.md} />],
        ["background", t.toolBackground, t.toolBackgroundSub, <PaintBucket size={ICON.md} />],
        ["grayscale", t.toolGrayscale, t.toolGrayscaleSub, <Contrast size={ICON.md} />],
        ["compare", t.toolCompare, t.toolCompareSub, <GitCompareArrows size={ICON.md} />],
        ["clean", t.toolClean, t.toolCleanSub, <UserX size={ICON.md} />],
        ["protect", t.toolProtect, t.toolProtectSub, <LockKeyhole size={ICON.md} />],
        ["sign", t.toolSign, t.toolSignSub, <Signature size={ICON.md} />],
        ["a11y", t.toolA11y, t.toolA11ySub, <Accessibility size={ICON.md} />],
        ["repair", t.toolRepair, t.toolRepairSub, <Wrench size={ICON.md} />],
      ],
    ],
  ];
  const all = groups.flatMap(([, items]) => items);
  // Arrow keys move between the tools as they sit on screen (one column or two); ↑ from the top: the search.
  const onGridKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const dirs: Record<string, "up" | "down" | "left" | "right"> = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right" };
    const dir = dirs[e.key];
    const at = document.activeElement as HTMLElement | null;
    if (!dir || !at?.classList.contains("tool-row") || e.altKey || e.ctrlKey || e.metaKey) return;
    const rows = [...e.currentTarget.querySelectorAll<HTMLElement>(".tool-row")];
    const to = nearestInDirection(rows.map((r) => r.getBoundingClientRect()), rows.indexOf(at), dir);
    e.preventDefault();
    if (to !== null) rows[to].focus();
    else if (dir === "up") search.current?.focus();
  };
  const recentItems = recent.flatMap((id) => all.filter(([i]) => i === id));
  const found: [Tool | "edit", string, string, ReactNode][] = [
    ["edit", t.toolEdit, t.toolEditSub, <FilePen size={ICON.md} />] as [Tool | "edit", string, string, ReactNode],
    ...all,
  ].filter(([, title, sub]) => matchTool(query, title, sub));
  return (
    <div className="tools tool-home">
      <div className="tools-inner" onKeyDown={onGridKey}>
        <ScreenHeader title={t.toolsTitle} sub={t.toolsSub} />
        <label className="recent-filter tool-search">
          <Search size={ICON.sm} aria-hidden />
          <input
            ref={search}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              // Enter opens the first match; Escape empties the box.
              if (e.key === "Enter" && query.trim() && found[0]) openTool(found[0][0]);
              else if (e.key === "ArrowDown") {
                e.preventDefault();
                e.currentTarget.closest(".tools-inner")?.querySelector<HTMLElement>(".tool-row")?.focus();
              } else if (e.key === "Escape" && query) {
                e.preventDefault();
                setQuery("");
              }
            }}
            placeholder={t.toolsSearch}
            aria-label={t.toolsSearch}
            aria-keyshortcuts="/"
            dir="auto"
          />
          {query && (
            <button type="button" className="field-clear" onClick={() => setQuery("")} aria-label={t.clear} title={t.clear}>
              <X size={ICON.sm} />
            </button>
          )}
        </label>
        {query.trim() ? (
          found.length ? (
            <ul className="tool-list">{found.map(([id, title, sub, icon]) => row(id, title, sub, icon))}</ul>
          ) : (
            <p className="tool-none">{t.toolsNoMatch}</p>
          )
        ) : (
          <>
        <button className="tool-feature" onClick={() => openTool("edit")}>
          <span className="tool-icon">
            <FilePen size={ICON.lg} />
          </span>
          <span className="tool-text">
            <span className="tool-title">{t.toolEdit}</span>
            <span className="tool-sub">{t.toolEditSub}</span>
          </span>
          <span className="btn btn-primary btn-sm tool-feature-cta">{t.toolEditCta}</span>
        </button>
        {[...(recentItems.length ? ([[t.toolsRecent, recentItems]] as const) : []), ...groups].map(([name, items]) => (
          <section key={name} className="tool-group">
            <h2 className="section-title">
              {name}
              {name === t.toolsRecent && (
                <button
                  type="button"
                  className="link-btn section-action"
                  onClick={() => {
                    setRecent([]);
                    void appKV().set("recentTools", []);
                  }}
                >
                  {t.clear}
                </button>
              )}
            </h2>
            <ul className="tool-list">{items.map(([id, title, sub, icon]) => row(id, title, sub, icon))}</ul>
          </section>
        ))}
          </>
        )}
      </div>
    </div>
  );
}

/** `text` with the first place `query` appears in it marked (searching the tools). */
function marked(text: string, query: string): ReactNode {
  const q = query.trim();
  const at = q ? text.toLowerCase().indexOf(q.toLowerCase()) : -1;
  if (at < 0) return text;
  return (
    <>
      {text.slice(0, at)}
      <mark>{text.slice(at, at + q.length)}</mark>
      {text.slice(at + q.length)}
    </>
  );
}

/** Saved results with open / show in folder (PC) / share (phone). */
export function Results({ saved, mime = "application/pdf" }: { saved: Saved[]; mime?: string }) {
  const t = useT();
  // A result that moved or has no app to open it says so, instead of a button that does nothing.
  const [failed, setFailed] = useState(false);
  if (!saved.length) return null;
  const err = () => setFailed(true);
  return (
    <div className="tool-results" role="status">
      <span className="tool-results-text">
        {failed ? t.actionFailed : saved.length === 1 ? t.savedAs(saved[0].name) : t.savedParts(saved.length)}
      </span>
      {mime === "application/pdf" ? (
        <>
          {/* A PDF opens here, in Waraq's reader; the icon beside it hands it to another app. */}
          <button className="btn btn-ghost btn-sm" onClick={() => window.dispatchEvent(new CustomEvent(OPEN_DOC, { detail: savedRef(saved[0]) }))}>
            <BookOpen size={ICON.sm} />
            {saved.length > 1 ? t.openFirstPart : t.openInWaraq}
          </button>
          <button className="icon-btn" aria-label={t.openWithApp} title={t.openWithApp} onClick={() => openOutput(saved[0], mime).catch(err)}>
            <ExternalLink size={ICON.sm} />
          </button>
        </>
      ) : (
        <button className="btn btn-ghost btn-sm" onClick={() => openOutput(saved[0], mime).catch(err)}>
          <ExternalLink size={ICON.sm} />
          {saved.length > 1 ? t.openFirstPart : t.openFile}
        </button>
      )}
      {isAndroid() ? (
        <button className="icon-btn" aria-label={t.share} title={t.share} onClick={() => shareOutput(saved[0], mime).catch(err)}>
          <Share2 size={ICON.sm} />
        </button>
      ) : (
        <button className="icon-btn" aria-label={t.showInFolder} title={t.showInFolder} onClick={() => revealOutput(saved[0]).catch(err)}>
          <FolderOpen size={ICON.sm} />
        </button>
      )}
    </div>
  );
}

const savedRef = (s: Saved): DocRef => (s.uri ? { kind: "uri", uri: s.uri } : { kind: "path", path: s.path });


function Pick({ label, multiple, onPicked }: { label: string; multiple: boolean; onPicked(refs: DocRef[]): void }) {
  const t = useT();
  const current = useContext(CurrentDoc);
  // Files dropped on the window go to the tool waiting for them, not to the reader.
  const picked = useRef(onPicked);
  picked.current = onPicked;
  useEffect(() => {
    const on = (e: Event) => {
      const refs = (e as CustomEvent<DocRef[]>).detail;
      if (refs?.length) picked.current(multiple ? refs : refs.slice(0, 1));
    };
    window.addEventListener(TOOL_DROP, on);
    return () => window.removeEventListener(TOOL_DROP, on);
  }, [multiple]);
  return (
    <section className="dropzone">
      <div className="dropzone-icon">
        <FilePlus2 size={ICON.xl} />
      </div>
      {current && (
        <button className="btn btn-primary pick-current" onClick={() => onPicked([current.ref])}>
          <span className="pick-current-name">{t.useOpenFile(current.name)}</span>
        </button>
      )}
      <button className={current ? "btn btn-ghost" : "btn btn-primary"} onClick={async () => onPicked(await pickPdfs(multiple))}>
        {current ? t.chooseAnother : label}
      </button>
      {/* Mouse and trackpad only (tools.css): phones have no files to drag. */}
      <p className="pick-drop-hint">{t.pickDropHint(multiple)}</p>
    </section>
  );
}

/** The pages a tool acts on: blank means all (undefined), a wrong list null, else 0-based pages. */
export function onlyPages(text: string, count: number | null): number[] | undefined | null {
  if (!text.trim()) return undefined;
  return count ? parseRanges(text, count) : null;
}

/** "Pages: all" — a box for the pages a tool acts on ("1-3, 8"), with its error under it. */
function PagesField({ value, onChange, count }: { value: string; onChange(v: string): void; count: number | null }) {
  const t = useT();
  const bad = !!value.trim() && !!count && !parseRanges(value, count);
  return (
    <label className="field">
      <span className="field-label">{t.toolPages}</span>
      <input className="text-input" dir="ltr" placeholder={t.mergePagesAll} value={value} aria-invalid={bad} onChange={(e) => onChange(e.target.value)} />
      {bad && <span className="field-error">{t.badRanges}</span>}
    </label>
  );
}

/** A file's page count, read once it is picked (null until then, or when it can't be read). */
function usePageCount(file: { ref: DocRef } | null): number | null {
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    setCount(null);
    if (!file) return;
    let live = true;
    readShownOr(file.ref)
      .then(loadPdf)
      .then((d) => live && setCount(d.getPageCount()), () => {});
    return () => {
      live = false;
    };
  }, [file]);
  return count;
}

function useBusy() {
  const [busy, setBusy] = useState(false);
  const run = async (f: () => Promise<void>, fail: (e: unknown) => void) => {
    setBusy(true);
    try {
      await f();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };
  return { busy, run };
}

// ---------- Organize pages ----------

const A4: [number, number] = [595.28, 841.89];
let keySeq = 0;

function Organize({ fail }: { onToast(m: string): void; fail(e: unknown): void }) {
  const t = useT();
  const [sources, setSources] = useState<Source[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  // Pages glide to their new place, and a rotated page turns (the shortest way) instead of redrawing.
  const grid = useFlip<HTMLUListElement>();
  const turned = useRef(new Map<string, number>());
  const turnOf = (key: string, target: number) => {
    const a = turnTo(turned.current.get(key) ?? target, target);
    turned.current.set(key, a);
    return a;
  };
  // Every page edit can be undone (last 50 steps).
  const [past, setPast] = useState<Item[][]>([]);
  const edit = (next: Item[]) => {
    setPast((p) => [...p.slice(-49), items]);
    setItems(next);
  };
  const undo = () => {
    if (!past.length) return;
    setItems(past[past.length - 1]);
    setPast(past.slice(0, -1));
    setSel(new Set());
  };
  const [sel, setSel] = useState<Set<string>>(new Set());
  // The page a Shift+click runs from (the last one tapped), and the Select menu.
  const anchor = useRef<string | null>(null);
  const [selMenu, setSelMenu] = useState(false);
  const [saved, setSaved] = useState<Saved[]>([]);
  const { busy, run } = useBusy();
  const dragKey = useRef<string | null>(null);
  const sourcesRef = useRef(sources);
  sourcesRef.current = sources;
  useEffect(() => () => sourcesRef.current.forEach((s) => s.doc.loadingTask.destroy().catch(() => {})), []);
  // Keys of a file manager: Ctrl+A picks every page, Escape lets go, Ctrl+Z undoes, Delete removes the picked ones.
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {});
  useEffect(() => {
    const on = (e: KeyboardEvent) => keyRef.current(e);
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);
  keyRef.current = (e) => {
    if (!items.length || e.defaultPrevented || (e.target as HTMLElement | null)?.closest?.("input, textarea, select, [contenteditable], [role=dialog]")) return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.code === "KeyA") setSel(new Set(items.map((i) => i.key)));
    else if (mod && e.code === "KeyZ" && past.length) undo();
    else if (e.key === "Escape" && sel.size) setSel(new Set());
    else if (e.key === "Delete" && sel.size && sel.size < items.length) {
      edit(deleteSel(items, sel));
      setSel(new Set());
    } else return;
    e.preventDefault();
  };

  const addSource = async (ref: DocRef) => {
    const src = await loadSource(ref);
    const at = sourcesRef.current.length;
    setSources((s) => [...s, src]);
    return Array.from({ length: src.doc.numPages }, (_, i) => ({ key: `p${keySeq++}`, spec: { src: at, index: i, rotate: 0 } as PageSpec }));
  };

  if (!sources.length)
    return (
      <Pick
        label={t.choosePdf}
        multiple={false}
        onPicked={(refs) => refs[0] && run(async () => setItems(await addSource(refs[0])), fail)}
      />
    );

  const first = sources[0];
  // Tapping toggles a page in the selection (works the same with a mouse and on a phone);
  // Shift+click adds every page from the last one tapped.
  const toggle = (key: string, shift = false) => {
    const from = anchor.current;
    anchor.current = key;
    setSel((cur) => {
      const next = new Set(cur);
      if (shift && from) for (const k of rangeKeys(items, from, key)) next.add(k);
      else if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };
  const selItems = [
    { group: 1, label: t.selectAll, run: () => setSel(new Set(items.map((i) => i.key))) },
    { group: 1, label: t.selectNone, run: () => setSel(new Set()) },
    { group: 2, label: t.selectOdd, run: () => setSel(pickPages(items, "odd")) },
    { group: 2, label: t.selectEven, run: () => setSel(pickPages(items, "even")) },
    { group: 2, label: t.selectInvert, run: () => setSel(new Set(items.filter((i) => !sel.has(i.key)).map((i) => i.key))) },
  ];
  const blankSize = async (): Promise<[number, number]> => {
    const near = [...items].reverse().find((it) => sel.has(it.key) && "src" in it.spec) ?? items.find((it) => "src" in it.spec);
    if (!near || !("src" in near.spec)) return A4;
    const pg = await sources[near.spec.src].doc.getPage(near.spec.index + 1);
    const v = pg.getViewport({ scale: 1 });
    return [v.width, v.height];
  };
  const saveAs = (pages: Item[], suffix: string) =>
    run(async () => {
      const bytes = await assemble(
        sources.map((s) => s.pdf),
        pages.map((p) => p.spec),
      );
      setSaved([await save(bytes, suffixName(first.name, suffix), first)]);
    }, fail);

  return (
    <>
      <div className="organize-bar" role="toolbar">
        <span className="organize-count">{sel.size ? t.selectedCount(sel.size) : t.pagesTotal(items.length)}</span>
        <span className="organize-tools">
          <button className="icon-btn" title={t.edUndo} aria-label={t.edUndo} disabled={!past.length} onClick={undo}>
            <Undo2 size={ICON.md} />
          </button>
          <span className="tone-wrap">
            <button className="icon-btn" title={t.selectPages} aria-label={t.selectPages} aria-haspopup="menu" aria-expanded={selMenu} onClick={() => setSelMenu((o) => !o)}>
              <CheckSquare size={ICON.md} />
            </button>
            <Presence show={selMenu}>
              <MoreMenu label={t.selectPages} items={selItems} onClose={() => setSelMenu(false)} />
            </Presence>
          </span>
          <button className="icon-btn" title={t.rotateLeft} aria-label={t.rotateLeft} disabled={!sel.size} onClick={() => edit(rotateSel(items, sel, 270))}>
            <RotateCcw size={ICON.md} />
          </button>
          <button className="icon-btn" title={t.rotateRight} aria-label={t.rotateRight} disabled={!sel.size} onClick={() => edit(rotateSel(items, sel, 90))}>
            <RotateCw size={ICON.md} />
          </button>
          <button className="icon-btn" title={t.moveEarlier} aria-label={t.moveEarlier} disabled={!sel.size} onClick={() => edit(moveSel(items, sel, -1))}>
            <ArrowLeft size={ICON.md} className="flip-rtl" />
          </button>
          <button className="icon-btn" title={t.moveLater} aria-label={t.moveLater} disabled={!sel.size} onClick={() => edit(moveSel(items, sel, 1))}>
            <ArrowRight size={ICON.md} className="flip-rtl" />
          </button>
          <button className="icon-btn" title={t.duplicatePages} aria-label={t.duplicatePages} disabled={!sel.size} onClick={() => edit(duplicateSel(items, sel, () => `p${keySeq++}`))}>
            <Copy size={ICON.md} />
          </button>
          <button className="icon-btn" title={sel.size > 1 ? t.reverseSelected : t.reverseAll} aria-label={sel.size > 1 ? t.reverseSelected : t.reverseAll} disabled={sel.size === 1 || items.length < 2} onClick={() => edit(reverseSel(items, sel))}>
            <ArrowDownUp size={ICON.md} />
          </button>
          <button
            className="icon-btn danger"
            title={sel.size && sel.size === items.length ? t.keepOnePage : t.deletePages}
            aria-label={t.deletePages}
            aria-keyshortcuts="Delete"
            disabled={!sel.size || sel.size === items.length}
            onClick={() => {
              edit(deleteSel(items, sel));
              setSel(new Set());
            }}
          >
            <Trash2 size={ICON.md} />
          </button>
          <button className="icon-btn" title={t.insertBlank} aria-label={t.insertBlank} onClick={async () => edit(insertAfter(items, sel, [{ key: `p${keySeq++}`, spec: { blank: await blankSize() } }]))}>
            <SquareDashed size={ICON.md} />
          </button>
          <button
            className="icon-btn"
            title={t.insertFrom}
            aria-label={t.insertFrom}
            disabled={busy}
            onClick={async () => {
              const [ref] = await pickPdfs(false);
              if (ref) run(async () => edit(insertAfter(items, sel, await addSource(ref))), fail);
            }}
          >
            <FilePlus2 size={ICON.md} />
          </button>
        </span>
      </div>

      <ul className="page-grid" ref={grid}>
        {items.map((it, i) => {
          const s = it.spec;
          return (
            <li
              key={it.key}
              data-flip={it.key}
              draggable={!isAndroid()}
              onDragStart={() => (dragKey.current = it.key)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                const from = items.findIndex((x) => x.key === dragKey.current);
                if (from < 0 || from === i) return;
                const next = [...items];
                const [moved] = next.splice(from, 1);
                next.splice(i, 0, moved);
                edit(next);
              }}
            >
              <button className="page-tile" aria-pressed={sel.has(it.key)} onClick={(e) => toggle(it.key, e.shiftKey)}>
                {"src" in s ? (
                  <div className="pthumb-turn" style={{ transform: `rotate(${turnOf(it.key, s.rotate)}deg)` }}>
                    <PdfThumb className="pthumb" doc={sources[s.src].doc} index={s.index} width={120} height={120} fitBox />
                  </div>
                ) : (
                  <div className="pthumb blank" style={{ width: 120, height: 120 }}>
                    <span>{t.blankPage}</span>
                  </div>
                )}
                <span className="page-label">{i + 1}</span>
              </button>
            </li>
          );
        })}
      </ul>

      <div className="convert-actions">
        <Results saved={saved} />
        <button className="btn btn-ghost" disabled={!sel.size || busy} onClick={() => saveAs(items.filter((i) => sel.has(i.key)), "pages")}>
          {t.extractSelected}
        </button>
        <button className="btn btn-primary" disabled={busy || !items.length} onClick={() => saveAs(items, "edited")}>
          {busy ? t.working : t.saveCopy}
        </button>
      </div>
    </>
  );
}

// ---------- Merge ----------

function Merge({ fail }: { onToast(m: string): void; fail(e: unknown): void }) {
  const t = useT();
  const [list, setList] = useState<{ ref: DocRef; name: string; id: number; pages?: string }[]>([]);
  // A bookmark for each file (with its own contents under it) and a blank page after files with an
  // odd number of pages (so each starts on a front side when printed on both sides); remembered.
  const [opts, setOptsState] = useState(() => loadToolOpts("merge", { bookmarks: true, duplex: false }));
  const setOpts = (o: typeof opts) => {
    setOptsState(o);
    saveToolOpts("merge", o);
  };
  // Each file's page count, read in the background, so the order and the total are clear before merging.
  const [counts, setCounts] = useState<Record<number, number>>({});
  useEffect(() => {
    let alive = true;
    // One file at a time, its bytes handed to pdf.js (no copy): picking twenty big files used to
    // read and open all of them at once, holding every one in memory twice.
    (async () => {
      for (const f of list) {
        if (!alive) return;
        if (counts[f.id] !== undefined) continue;
        const n = await readShownOr(f.ref)
          .then((b) => openPdf(b, undefined, { owned: true, countOnly: true }))
          .then((d) => {
            d.loadingTask.destroy().catch(() => {});
            return d.numPages;
          })
          .catch(() => 0);
        if (alive) setCounts((c) => ({ ...c, [f.id]: n }));
      }
    })();
    return () => {
      alive = false;
    };
    // Only new files are counted; a count once read stays.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list]);
  // Pages each file brings: all, or the ones its "pages" box names (null when that box is wrong).
  const picked = (f: (typeof list)[number]): number[] | null => {
    const n = counts[f.id] ?? 0;
    return f.pages?.trim() ? parseRanges(f.pages, n) : Array.from({ length: n }, (_, i) => i);
  };
  const badPages = list.some((f) => counts[f.id] && f.pages?.trim() && !picked(f));
  const total = list.reduce((sum, f) => sum + (picked(f)?.length ?? 0), 0);
  const rows = useFlip<HTMLUListElement>();
  const nextId = useRef(0);
  const [saved, setSaved] = useState<Saved[]>([]);
  const { busy, run } = useBusy();
  const add = async (refs: DocRef[]) => setList([...list, ...(await Promise.all(refs.map(async (ref) => ({ ref, name: await resolveName(ref), id: nextId.current++ }))))]);
  const move = (i: number, d: number) => {
    const next = [...list];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    setList(next);
  };
  if (!list.length) return <Pick label={t.choosePdfs} multiple onPicked={add} />;
  return (
    <>
      <ul className="job-list" ref={rows}>
        {list.map((f, i) => (
          <li key={f.id} data-flip={f.id} className="job merge-row">
            <span className="job-icon">{i + 1}</span>
            <span className="job-text">
              <span className="job-name"><FileName name={f.name} /></span>
              {!!counts[f.id] && (
                <span className="job-sub">
                  {t.pagesTotal(counts[f.id])}
                  {/* The same file twice is allowed (a cover at both ends) but said, in case it was a slip. */}
                  {repeatsEarlier(list.map((o) => docKey(o.ref)), i) && <> · {t.mergeTwice}</>}
                </span>
              )}
              {!!counts[f.id] && counts[f.id] > 1 && (
                <input
                  className="text-input merge-pages"
                  dir="ltr"
                  placeholder={t.mergePagesAll}
                  value={f.pages ?? ""}
                  aria-label={t.mergePagesOf(f.name)}
                  aria-invalid={!!f.pages?.trim() && !picked(f)}
                  onChange={(e) => setList(list.map((o) => (o.id === f.id ? { ...o, pages: e.target.value } : o)))}
                />
              )}
            </span>
            <span className="job-actions">
              <button className="icon-btn" aria-label={t.moveUp} title={t.moveUp} disabled={i === 0} onClick={() => move(i, -1)}>
                <ArrowUp size={ICON.sm} />
              </button>
              <button className="icon-btn" aria-label={t.moveDown} title={t.moveDown} disabled={i === list.length - 1} onClick={() => move(i, 1)}>
                <ArrowDown size={ICON.sm} />
              </button>
              <button className="icon-btn" aria-label={t.remove} title={t.remove} onClick={() => setList(list.filter((_, k) => k !== i))}>
                <X size={ICON.sm} />
              </button>
            </span>
          </li>
        ))}
      </ul>
      {badPages && <p className="field-error">{t.badRanges}</p>}
      <div className="merge-opts">
        <label className="check">
          <input type="checkbox" checked={opts.bookmarks} onChange={(e) => setOpts({ ...opts, bookmarks: e.target.checked })} />
          <span>{t.mergeBookmarks}</span>
        </label>
        <label className="check">
          <input type="checkbox" checked={opts.duplex} onChange={(e) => setOpts({ ...opts, duplex: e.target.checked })} />
          <span>{t.mergeDuplex}</span>
        </label>
        {list.length > 2 && (
          <button className="btn btn-ghost btn-sm" onClick={() => setList([...list].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })))}>
            <ArrowDownAZ size={ICON.sm} aria-hidden /> {t.mergeSortName}
          </button>
        )}
      </div>
      <div className="convert-actions">
        <Results saved={saved} />
        <button className="btn btn-ghost" onClick={async () => add(await pickPdfs(true))}>
          {t.addMore}
        </button>
        <button
          className="btn btn-primary"
          disabled={list.length < 2 || busy || badPages}
          onClick={() =>
            run(async () => {
              const docs: PDFDocument[] = [];
              const pages: PageSpec[] = [];
              const files: Parameters<typeof mergeOutlines>[0] = [];
              for (const [k, f] of list.entries()) {
                const d = await loadPdf(await readShownOr(f.ref)); // parsed once: counted, then copied
                docs.push(d);
                const all = Array.from({ length: d.getPageCount() }, (_, i) => i);
                const keep = f.pages?.trim() ? (parseRanges(f.pages, all.length) ?? all) : all;
                files.push({ title: f.name.replace(/\.pdf$/i, ""), start: pages.length + 1, outline: readOutline(d), keep });
                for (const i of keep) pages.push({ src: k, index: i, rotate: 0 });
                if (opts.duplex && keep.length % 2 === 1 && k < list.length - 1) {
                  const { width, height } = d.getPage(keep[keep.length - 1]).getSize();
                  pages.push({ blank: [width, height] });
                }
              }
              const out = await assemble(docs, pages, { outline: mergeOutlines(files, opts.bookmarks) });
              setSaved([await saveOutput(out, suffixName(list[0].name, "merged"), folderOf(list[0].ref), "application/pdf")]);
            }, fail)
          }
        >
          {busy ? t.working : t.mergeBtn}
          {!busy && list.length > 1 && total > 0 && <span className="btn-count">{t.pagesTotal(total)}</span>}
        </button>
      </div>
    </>
  );
}

// ---------- Split ----------

function Split({ fail, onToast }: { onToast(m: string, undo?: () => void, kind?: ToastKind): void; fail(e: unknown): void }) {
  const t = useT();
  const [src, setSrc] = useState<Source | null>(null);
  const [mode, setMode] = useState<"each" | "every" | "ranges" | "outline" | "size">("each");
  const [n, setN] = useState(2);
  const [ranges, setRanges] = useState("");
  const [mb, setMb] = useState(5);
  // The file's own contents (top level), to split at each chapter.
  const [chapters, setChapters] = useState<{ page: number; title: string }[]>([]);
  const [saved, setSaved] = useState<Saved[]>([]);
  const { busy, run } = useBusy();
  useEffect(() => () => void src?.doc.loadingTask.destroy().catch(() => {}), [src]);
  useEffect(() => {
    if (!src) return;
    let live = true;
    flattenOutline(src.doc)
      .then((o) => live && setChapters(o.filter((i) => i.depth === 0)))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [src]);
  if (!src) return <Pick label={t.choosePdf} multiple={false} onPicked={(r) => r[0] && run(async () => setSrc(await loadSource(r[0])), fail)} />;
  const m: SplitMode = mode === "each" ? { kind: "each" } : mode === "every" ? { kind: "every", n } : { kind: "ranges", text: ranges };
  const byOutline = outlineGroups(chapters, src.doc.numPages);
  // By size the parts are known only once they are made.
  const groups = mode === "outline" ? (byOutline.groups.length > 1 ? byOutline.groups : null) : mode === "size" ? (mb > 0 ? [] : null) : splitGroups(src.doc.numPages, m);
  return (
    <>
      <p className="tool-file">
        <span className="job-name"><FileName name={src.name} /></span> · {t.pagesTotal(src.doc.numPages)}
      </p>
      <div className="split-modes" role="radiogroup">
        {(
          [
            ["each", t.splitEach],
            ["every", t.splitEvery],
            ["ranges", t.splitRanges],
            ["outline", byOutline.groups.length > 1 ? t.splitOutline(byOutline.groups.length) : t.splitNoOutline],
            ["size", t.splitSize],
          ] as const
        ).map(([k, label]) => (
          <label key={k} className="radio-row">
            <input type="radio" name="split" checked={mode === k} disabled={k === "outline" && byOutline.groups.length < 2} onChange={() => setMode(k)} />
            <span>{label}</span>
            {k === "size" && mode === "size" && (
              <span className="split-size">
                <input className="num-input" type="number" min={0.5} step={0.5} value={mb} onChange={(e) => setMb(Math.max(0, Number(e.target.value) || 0))} aria-label={t.splitSizeMb} />
                <span className="ed-muted">{t.splitSizeMb}</span>
              </span>
            )}
            {k === "every" && mode === "every" && (
              <input className="num-input" type="number" min={1} max={src.doc.numPages} value={n} onChange={(e) => setN(Math.max(1, Number(e.target.value) || 1))} aria-label={t.splitEveryN} />
            )}
            {k === "ranges" && mode === "ranges" && (
              <input className="text-input" dir="ltr" placeholder={t.splitRangesHint} value={ranges} onChange={(e) => setRanges(e.target.value)} aria-invalid={!groups} aria-label={t.splitRanges} aria-describedby={ranges && !groups ? "split-ranges-error" : undefined} />
            )}
          </label>
        ))}
      </div>
      {mode === "ranges" && ranges && !groups && <p className="field-error" id="split-ranges-error">{t.badRanges}</p>}
      {/* Which pages each part will hold, before anything is written. */}
      {groups && groups.length > 1 && mode !== "size" && (
        <p className="num-preview" aria-live="polite">
          <span>{t.splitPreview}</span> <bdi dir="ltr">{groupsPreview(groups)}</bdi>
        </p>
      )}
      <div className="convert-actions">
        <Results saved={saved} />
        <button
          className="btn btn-primary"
          disabled={!groups || busy}
          onClick={() =>
            run(async () => {
              const out: Saved[] = [];
              const make = (g: number[]) => assemble([src.pdf], g.map((index) => ({ src: 0, index, rotate: 0 })));
              if (mode === "size") {
                const max = mb * 1024 * 1024;
                // Grouped by an estimate a little under the limit, then any part still too big is halved.
                const parts = await partsUnder(sizeGroups(pageWeights(src.pdf), max * 0.9), max, make);
                for (const [k, p] of parts.entries()) out.push(await save(p.bytes, suffixName(src.name, `part ${k + 1}`), src));
              } else
                for (const [k, g] of groups!.entries())
                  out.push(await save(await make(g), suffixName(src.name, mode === "outline" ? partName(byOutline.names[k], `part ${k + 1}`) : `part ${k + 1}`), src));
              setSaved(out);
              onToast(t.savedParts(out.length), undefined, "success");
            }, fail)
          }
        >
          {busy ? t.working : t.splitBtn}
          {groups && groups.length > 1 ? ` (${groups.length})` : ""}
        </button>
      </div>
    </>
  );
}

// ---------- Compress ----------

// Pictures are sized for the file's own pages at these dpi (screen, e-mail and reading, print).
const PRESETS = { strong: { dpi: 100, quality: 0.55 }, balanced: { dpi: 150, quality: 0.7 }, light: { dpi: 220, quality: 0.82 } };

const reencodeJpeg: Reencode = async (jpeg, maxDim, quality, size) => {
  // PDF ignores EXIF: keep the pixels as stored, or a tagged photo comes out turned and squashed.
  // With the picture's size known (from the PDF), a big scan is decoded straight to the size it is
  // shrunk to, instead of to a full-size bitmap first (a 6000×8000 page alone is 192 MB of pixels).
  const to = size && fitWithin(size.width, size.height, maxDim);
  const blob0 = new Blob([jpeg as BlobPart], { type: "image/jpeg" });
  const bmp = await createImageBitmap(
    blob0,
    to?.scaled ? { imageOrientation: "none", resizeWidth: to.width, resizeHeight: to.height, resizeQuality: "high" } : { imageOrientation: "none" },
  );
  const fit = to?.scaled ? to : fitWithin(bmp.width, bmp.height, maxDim);
  const c = document.createElement("canvas");
  c.width = fit.width;
  c.height = fit.height;
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", quality));
  const out = blob ? { bytes: new Uint8Array(await blob.arrayBuffer()), width: c.width, height: c.height } : null;
  c.width = c.height = 0;
  return out;
};

/** Raw gray or RGB pixels → JPEG through a canvas, scaled down to `maxDim`. */
const encodePixels: EncodePixels = async ({ data, width, height, channels }, maxDim, quality) => {
  const img = new ImageData(toRgba(data, width, height, channels), width, height);
  const fit = fitWithin(width, height, maxDim);
  const c = document.createElement("canvas");
  c.width = fit.width;
  c.height = fit.height;
  // Kept at its size, the pixels go straight in; one scaled down is made at its new size while it
  // becomes a bitmap (not copied full size, then scaled).
  if (!fit.scaled) c.getContext("2d")!.putImageData(img, 0, 0);
  else {
    const bmp = await createImageBitmap(img, { resizeWidth: fit.width, resizeHeight: fit.height, resizeQuality: "high" });
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close();
  }
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", quality));
  const out = blob ? { bytes: new Uint8Array(await blob.arrayBuffer()), width: c.width, height: c.height } : null;
  c.width = c.height = 0;
  return out;
};

const mb = (b: number) => (b >= 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`);

function Compress({ fail, onToast }: { onToast(m: string): void; fail(e: unknown): void }) {
  const t = useT();
  const [file, setFile] = useState<{ ref: DocRef; name: string } | null>(null);
  // The level last used comes back.
  const [preset, setPresetState] = useState<keyof typeof PRESETS>(() => {
    const p = loadToolOpts("compress", { preset: "balanced" }).preset;
    return p in PRESETS ? (p as keyof typeof PRESETS) : "balanced";
  });
  const setPreset = (p: keyof typeof PRESETS) => {
    setPresetState(p);
    saveToolOpts("compress", { preset: p });
  };
  const [strip, setStripState] = useState(() => loadToolOpts("compressStrip", { on: true }).on);
  const setStrip = (on: boolean) => {
    setStripState(on);
    saveToolOpts("compressStrip", { on });
  };
  // Where the file's bytes are (pictures, fonts, the rest) and its page sizes, read once it is picked.
  const [info, setInfo] = useState<{ audit: SizeAudit; sizes: { width: number; height: number }[] } | null>(null);
  const [result, setResult] = useState<{ before: number; after: number } | null>(null);
  const [saved, setSaved] = useState<Saved[]>([]);
  const { busy, run } = useBusy();
  useEffect(() => {
    if (!file) return;
    let live = true;
    readShownOr(file.ref)
      .then(async (bytes) => {
        const pdf = await loadPdf(bytes);
        if (live) setInfo({ audit: sizeAudit(pdf, bytes.length), sizes: pdf.getPages().map((pg) => pg.getSize()) });
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [file]);
  if (!file) return <Pick label={t.choosePdf} multiple={false} onPicked={async (r) => r[0] && setFile({ ref: r[0], name: await resolveName(r[0]) })} />;
  const a = info?.audit;
  const share = (n: number) => (a && a.total ? Math.round((n / a.total) * 100) : 0);
  return (
    <>
      <p className="tool-file">
        <span className="job-name"><FileName name={file.name} /></span>
        {a && <> · {mb(a.total)}</>}
      </p>
      {a && (
        <div className="size-audit">
          <div className="size-bar" aria-hidden>
            {(["images", "fonts", "other"] as const).map((k) => (
              <span key={k} className={`size-${k}`} style={{ flexGrow: Math.max(share(a[k]), a[k] ? 1 : 0) }} />
            ))}
          </div>
          <ul className="size-legend">
            {(["images", "fonts", "other"] as const).map((k) => (
              <li key={k}>
                <span className={`size-dot size-${k}`} aria-hidden />
                {t.compressAudit[k]} <bdi>{share(a[k])}%</bdi>
              </li>
            ))}
          </ul>
          {share(a.images) < 15 && <p className="settings-hint">{t.compressMostlyText}</p>}
        </div>
      )}
      <div className="segmented compress-presets">
        {(
          [
            ["strong", t.compressStrong],
            ["balanced", t.compressBalanced],
            ["light", t.compressLight],
          ] as const
        ).map(([k, label]) => (
          <button key={k} aria-pressed={preset === k} onClick={() => setPreset(k)}>
            {label}
          </button>
        ))}
      </div>
      <p className="settings-hint">{t.compressDpi(PRESETS[preset].dpi)}</p>
      <label className="check">
        <input type="checkbox" checked={strip} onChange={(e) => setStrip(e.target.checked)} />
        <span>{t.compressStrip}</span>
      </label>
      {result && (
        <p className="compress-result">
          {mb(result.before)} → <strong>{mb(result.after)}</strong> (<SavedPct pct={Math.round((1 - result.after / result.before) * 100)} />%)
        </p>
      )}
      <div className="convert-actions">
        <Results saved={saved} />
        <button
          className="btn btn-primary"
          disabled={busy}
          onClick={() =>
            run(async () => {
              const bytes = await readShownOr(file.ref);
              const sizes = info?.sizes ?? (await loadPdf(bytes)).getPages().map((pg) => pg.getSize());
              const { dpi, quality } = PRESETS[preset];
              const r = await compressPdf(bytes, { maxDim: maxDimFor(sizes, dpi), quality, strip }, { jpeg: reencodeJpeg, pixels: encodePixels });
              if (!r.smaller) {
                setResult(null);
                onToast(t.alreadySmall);
                return;
              }
              setResult({ before: r.before, after: r.after });
              setSaved([await saveOutput(r.bytes, suffixName(file.name, "compressed"), folderOf(file.ref), "application/pdf")]);
            }, fail)
          }
        >
          {busy ? t.working : t.compressBtn}
        </button>
      </div>
    </>
  );
}

// ---------- Page numbers ----------

function Numbers({ fail }: { fail(e: unknown): void }) {
  const t = useT();
  const [file, setFile] = useState<{ ref: DocRef; name: string } | null>(null);
  // Position and style come back from last time; the start number belongs to the file and doesn't.
  const [opts, setOpts] = useState<NumberOpts>(() => {
    const o = loadToolOpts("numbers", { pos: "center", skipFirst: false, format: "n", prefix: "", digits: 1, edge: "bottom", size: 10 });
    const formats = ["n", "n-of", "page", "dash"] as const;
    return {
      start: 1,
      pos: o.pos === "outer" ? "outer" : "center",
      skipFirst: o.skipFirst,
      format: formats.find((f) => f === o.format) ?? "n",
      prefix: latinPrefix(o.prefix),
      digits: [1, 3, 4, 6, 8].includes(o.digits) ? o.digits : 1,
      edge: o.edge === "top" ? "top" : "bottom",
      size: [8, 10, 12].includes(o.size) ? o.size : 10,
    };
  });
  useEffect(
    () => saveToolOpts("numbers", { pos: opts.pos, skipFirst: opts.skipFirst, format: opts.format, prefix: opts.prefix ?? "", digits: opts.digits ?? 1, edge: opts.edge ?? "bottom", size: opts.size ?? 10 }),
    [opts],
  );
  const [saved, setSaved] = useState<Saved[]>([]);
  const { busy, run } = useBusy();
  // The file's page count, for the preview of the numbers and the pages box.
  const count = usePageCount(file);
  const [pages, setPages] = useState("");
  const only = onlyPages(pages, count);
  if (!file) return <Pick label={t.choosePdf} multiple={false} onPicked={async (r) => r[0] && setFile({ ref: r[0], name: await resolveName(r[0]) })} />;
  const seg = <K extends "pos" | "format" | "edge" | "size">(key: K, items: [NumberOpts[K], string][]) => (
    <div className="segmented">
      {items.map(([v, label]) => (
        <button key={String(v)} aria-pressed={opts[key] === v} onClick={() => setOpts({ ...opts, [key]: v })}>
          {/* The number styles are Latin samples: keep "1 / 12" reading left to right. */}
          <span dir={key === "format" ? "ltr" : undefined}>{label}</span>
        </button>
      ))}
    </div>
  );
  return (
    <>
      <p className="tool-file">
        <span className="job-name"><FileName name={file.name} /></span>
      </p>
      <div className="pref">
        <span className="field-label">{t.numPos}</span>
        {seg("edge", [
          ["bottom", t.numBottom],
          ["top", t.numTop],
        ])}
        {seg("pos", [
          ["center", t.numPosCenter],
          ["outer", t.numPosOuter],
        ])}
      </div>
      <div className="pref">
        <span className="field-label">{t.numFormat}</span>
        {seg("format", [
          ["n", "1"],
          ["n-of", "1 / 12"],
          ["page", "Page 1"],
          ["dash", "- 1 -"],
        ])}
      </div>
      <div className="pref">
        <span className="field-label">{t.toolTextSize}</span>
        {seg("size", [
          [8, t.sizeSmall],
          [10, t.sizeMedium],
          [12, t.sizeLarge],
        ])}
      </div>
      <PagesField value={pages} onChange={setPages} count={count} />
      <label className="check">
        <input type="checkbox" checked={opts.skipFirst} onChange={(e) => setOpts({ ...opts, skipFirst: e.target.checked })} />
        <span>{t.numSkipFirst}</span>
      </label>
      <div className="num-extra">
        <label className="field">
          <span className="field-label">{t.numRoman}</span>
          <input className="num-input" type="number" min={0} max={50} value={opts.roman ?? 0} onChange={(e) => setOpts({ ...opts, roman: Math.max(0, Math.min(50, Number(e.target.value) || 0)) })} />
        </label>
        <label className="field">
          <span className="field-label">{t.numStart}</span>
          <input className="num-input" type="number" min={0} value={opts.start} onChange={(e) => setOpts({ ...opts, start: Math.max(0, Number(e.target.value) || 0) })} />
        </label>
        <label className="field">
          <span className="field-label">{t.numPrefix}</span>
          <input className="text-input" dir="ltr" maxLength={24} placeholder="CASE-" value={opts.prefix ?? ""} onChange={(e) => setOpts({ ...opts, prefix: latinPrefix(e.target.value) })} />
        </label>
        <label className="field">
          <span className="field-label">{t.numDigits}</span>
          <select value={opts.digits ?? 1} onChange={(e) => setOpts({ ...opts, digits: Number(e.target.value) })}>
            {[1, 3, 4, 6, 8].map((d) => (
              <option key={d} value={d} dir="ltr">
                {d === 1 ? "1" : "0".repeat(d - 1) + "1"}
              </option>
            ))}
          </select>
        </label>
      </div>
      {count !== null && (
        <p className="num-preview" aria-live="polite">
          <span>{t.numPreview}</span> <bdi dir="ltr">{numbersPreview(count, opts)}</bdi>
        </p>
      )}
      <div className="convert-actions">
        <Results saved={saved} />
        <button
          className="btn btn-primary"
          disabled={busy || only === null}
          onClick={() =>
            run(async () => {
              const out = await numberPages(await readShownOr(file.ref), { ...opts, only: only ?? undefined });
              setSaved([await saveOutput(out, suffixName(file.name, "numbered"), folderOf(file.ref), "application/pdf")]);
            }, fail)
          }
        >
          {busy ? t.working : t.numBtn}
        </button>
      </div>
    </>
  );
}

// ---------- Remove metadata ----------

/** The kinds the hidden-details tool lists, in order; the last three are part of the content. */
const CLEAN_KINDS = ["details", "scripts", "files", "comments", "links", "bookmarks"] as const;
type CleanKind = (typeof CLEAN_KINDS)[number];

function Clean({ fail }: { fail(e: unknown): void }) {
  const t = useT();
  const [file, setFile] = useState<{ ref: DocRef; name: string } | null>(null);
  // What the file holds, found when it is picked; scripts count with the automatic actions.
  const [found, setFound] = useState<Record<CleanKind, number> | null>(null);
  // What to take out; content (comments, links, bookmarks) only when asked. Remembered.
  const [pick, setPick] = useState(() => loadToolOpts("cleanWhat", { details: true, scripts: true, files: true, comments: false, links: false, bookmarks: false }));
  const toggle = (k: CleanKind, v: boolean) => {
    const next = { ...pick, [k]: v };
    setPick(next);
    saveToolOpts("cleanWhat", next);
  };
  const [note, setNote] = useState("");
  const [saved, setSaved] = useState<Saved[]>([]);
  const { busy, run } = useBusy();
  const look = (f: { ref: DocRef; name: string }) =>
    run(async () => {
      const r = (await sanitizePdf(await readShownOr(f.ref), {})).found;
      setFound({ details: r.details, scripts: r.scripts + r.actions, files: r.files, comments: r.comments, links: r.links, bookmarks: r.bookmarks });
    }, fail);
  if (!file)
    return (
      <Pick
        label={t.choosePdf}
        multiple={false}
        onPicked={async (r) => {
          if (!r[0]) return;
          const f = { ref: r[0], name: await resolveName(r[0]) };
          setFile(f);
          look(f);
        }}
      />
    );
  const there = found ? CLEAN_KINDS.filter((k) => found[k] > 0) : [];
  const chosen = there.filter((k) => pick[k]);
  return (
    <>
      <p className="tool-file">
        <span className="job-name"><FileName name={file.name} /></span>
      </p>
      <p className="settings-hint">{t.cleanHint}</p>
      {!found && busy && <p className="settings-hint" role="status">{t.a11yChecking}</p>}
      {found && !there.length && <p className="settings-hint" role="status">{t.cleanNothing}</p>}
      {there.length > 0 && (
        <div className="protect-allow">
          {there.map((k) => (
            <label key={k} className="check">
              <input type="checkbox" checked={pick[k]} onChange={(e) => toggle(k, e.target.checked)} />
              <span>{t.cleanKind[k](found![k])}</span>
            </label>
          ))}
        </div>
      )}
      {there.some((k) => k === "comments" || k === "links" || k === "bookmarks") && <p className="settings-hint">{t.cleanContentHint}</p>}
      {note && <p className="settings-hint" role="status">{note}</p>}
      <div className="convert-actions">
        <Results saved={saved} />
        <button
          className="btn btn-primary"
          disabled={busy || !chosen.length}
          onClick={() =>
            run(async () => {
              const o = Object.fromEntries(chosen.map((k) => [k, true]));
              const r = await sanitizePdf(await readShownOr(file.ref), o);
              const n = Object.values(r.removed).reduce((x, y) => x + y, 0);
              setSaved([await saveOutput(r.bytes, suffixName(file.name, "clean"), folderOf(file.ref), "application/pdf")]);
              setNote(t.cleanRemovedN(n));
            }, fail)
          }
        >
          {busy && found ? t.working : t.cleanBtn}
        </button>
      </div>
    </>
  );
}

// ---------- Contents (the file's own outline) ----------

function OutlineTool({ fail }: { fail(e: unknown): void }) {
  const t = useT();
  const [src, setSrc] = useState<Source | null>(null);
  const [items, setItems] = useState<Entry[]>([]);
  const [at, setAt] = useState(-1);
  const [saved, setSaved] = useState<Saved[]>([]);
  const { busy, run } = useBusy();
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => () => void src?.doc.loadingTask.destroy().catch(() => {}), [src]);
  if (!src)
    return (
      <Pick
        label={t.choosePdf}
        multiple={false}
        onPicked={(r) =>
          r[0] &&
          run(async () => {
            const s = await loadSource(r[0]);
            setItems(await flattenOutline(s.doc).catch(() => []));
            setSrc(s);
          }, fail)
        }
      />
    );
  const n = src.doc.numPages;
  const edit = (next: Entry[], sel = at) => {
    setItems(next);
    setAt(Math.min(sel, next.length - 1));
    setSaved([]);
  };
  const focusTitle = (i: number) => requestAnimationFrame(() => list.current?.querySelectorAll<HTMLInputElement>(".ol-title")[i]?.focus());
  const add = () => {
    const after = at >= 0 ? at : items.length - 1;
    const base = items[after];
    const entry: Entry = { title: "", page: base ? base.page : 1, depth: base ? base.depth : 0 };
    // After the selected entry and the ones under it.
    let pos = after + 1;
    while (base && pos < items.length && items[pos].depth > base.depth) pos++;
    edit([...items.slice(0, pos), entry, ...items.slice(pos)], pos);
    focusTitle(pos);
  };
  const sel = at >= 0 && at < items.length;
  return (
    <>
      <p className="tool-file">
        <span className="job-name"><FileName name={src.name} /></span> · {t.pagesTotal(n)}
      </p>
      <p className="settings-hint">{items.length ? t.olHint : t.olEmpty}</p>
      <div className="ol-bar" role="toolbar" aria-label={t.toolOutline}>
        <button className="btn btn-sm" onClick={add}>
          <Plus size={ICON.sm} />
          {t.olAdd}
        </button>
        <span className="ol-gap" />
        <button className="icon-btn" disabled={!sel} onClick={() => { const r = moveEntry(items, at, -1); edit(r.items, r.at); }} aria-label={t.olUp} title={t.olUp}>
          <ArrowUp size={ICON.sm} />
        </button>
        <button className="icon-btn" disabled={!sel} onClick={() => { const r = moveEntry(items, at, 1); edit(r.items, r.at); }} aria-label={t.olDown} title={t.olDown}>
          <ArrowDown size={ICON.sm} />
        </button>
        <button className="icon-btn" disabled={!sel} onClick={() => edit(shiftEntry(items, at, -1))} aria-label={t.olOut} title={t.olOut}>
          <IndentDecrease size={ICON.sm} className="flip-rtl" />
        </button>
        <button className="icon-btn" disabled={!sel} onClick={() => edit(shiftEntry(items, at, 1))} aria-label={t.olIn} title={t.olIn}>
          <IndentIncrease size={ICON.sm} className="flip-rtl" />
        </button>
        <button className="icon-btn" disabled={!sel} onClick={() => edit(removeEntry(items, at))} aria-label={t.olDelete} title={t.olDelete}>
          <Trash2 size={ICON.sm} />
        </button>
      </div>
      {items.length > 0 && (
        <ul className="ol-list" ref={list}>
          {items.map((e, i) => (
            <li key={i} className={i === at ? "ol-row on" : "ol-row"} style={{ "--depth": e.depth } as CSSProperties} onFocusCapture={() => setAt(i)} onClick={() => setAt(i)}>
              <input
                className="text-input ol-title"
                value={e.title}
                placeholder={t.olTitle}
                aria-label={t.olTitle}
                dir="auto"
                onChange={(ev) => edit(items.map((x, k) => (k === i ? { ...x, title: ev.target.value } : x)), i)}
              />
              <input
                className="num-input ol-page"
                type="number"
                min={1}
                max={n}
                value={e.page}
                aria-label={t.olPage}
                title={t.olPage}
                onChange={(ev) => edit(items.map((x, k) => (k === i ? { ...x, page: Math.max(1, Math.min(n, Math.round(Number(ev.target.value)) || 1)) } : x)), i)}
              />
            </li>
          ))}
        </ul>
      )}
      <div className="convert-actions">
        <Results saved={saved} />
        <button
          className="btn btn-primary"
          disabled={busy}
          onClick={() =>
            run(async () => {
              const pdf = await loadPdf(src.bytes);
              writeOutline(pdf, items);
              setSaved([await save(await pdf.save(), suffixName(src.name, "contents"), src)]);
            }, fail)
          }
        >
          {busy ? t.working : t.olSave}
        </button>
      </div>
    </>
  );
}

// ---------- Clean up scans ----------

/** Pixels as a JPEG through a canvas. */
async function pixelsJpeg({ rgba, w, h }: Pixels): Promise<Uint8Array> {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  c.getContext("2d")!.putImageData(new ImageData(rgba as Uint8ClampedArray<ArrayBuffer>, w, h), 0, 0);
  const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", 0.85));
  c.width = c.height = 0;
  if (!blob) throw new Error("jpeg");
  return new Uint8Array(await blob.arrayBuffer());
}

function ScanTool({ fail }: { fail(e: unknown): void }) {
  const t = useT();
  const [src, setSrc] = useState<Source | null>(null);
  // The look and the clean-ups come back from last time.
  const [o, setO] = useState(() => {
    const v = loadToolOpts("scanClean", { mode: "gray", straighten: true, edges: true, dropBlank: false });
    return { ...v, mode: (["color", "gray", "bw"].includes(v.mode) ? v.mode : "gray") as ScanMode };
  });
  const set = (p: Partial<typeof o>) => {
    const next = { ...o, ...p };
    setO(next);
    saveToolOpts("scanClean", next);
  };
  const { mode, straighten } = o;
  const [progress, setProgress] = useState("");
  const [saved, setSaved] = useState<Saved[]>([]);
  const { busy, run } = useBusy();
  useEffect(() => () => void src?.doc.loadingTask.destroy().catch(() => {}), [src]);
  if (!src) return <Pick label={t.choosePdf} multiple={false} onPicked={(r) => r[0] && run(async () => setSrc(await loadSource(r[0])), fail)} />;
  const n = src.doc.numPages;
  return (
    <>
      <p className="tool-file">
        <span className="job-name"><FileName name={src.name} /></span> · {t.pagesTotal(n)}
      </p>
      <p className="settings-hint">{t.scanHint}</p>
      <div className="split-modes" role="radiogroup" aria-label={t.scanMode}>
        {(["color", "gray", "bw"] as const).map((k) => (
          <label key={k} className="radio-row">
            <input type="radio" name="scan-mode" checked={mode === k} onChange={() => set({ mode: k })} />
            <span>{t.scanModes[k]}</span>
          </label>
        ))}
      </div>
      <label className="check">
        <input type="checkbox" checked={straighten} onChange={(e) => set({ straighten: e.target.checked })} />
        <span>{t.scanStraighten}</span>
      </label>
      <label className="check">
        <input type="checkbox" checked={o.edges} onChange={(e) => set({ edges: e.target.checked })} />
        <span>{t.scanEdges}</span>
      </label>
      <label className="check">
        <input type="checkbox" checked={o.dropBlank} onChange={(e) => set({ dropBlank: e.target.checked })} />
        <span>{t.scanDropBlank}</span>
      </label>
      {progress && <p className="settings-hint" role="status">{progress}</p>}
      <div className="convert-actions">
        <Results saved={saved} />
        <button
          className="btn btn-primary"
          disabled={busy}
          onClick={() =>
            run(async () => {
              const pages: { page: CleanPage; size: [number, number] }[] = [];
              let turned = 0;
              let blanks = 0;
              setSaved([]);
              for (let i = 0; i < n; i++) {
                setProgress(t.scanProgress(i + 1, n));
                const page = await src.doc.getPage(i + 1);
                const vp = page.getViewport({ scale: 1 });
                const px = await renderPagePixels(src.doc, i, 200);
                const done = await cleanPage(px, { mode, straighten, edges: o.edges }, pixelsJpeg);
                if (Math.abs(done.skew) >= 0.2) turned++;
                // Blank sides are left out, but never every page.
                if (o.dropBlank && done.blank && blanks < n - 1) {
                  blanks++;
                  continue;
                }
                pages.push({ page: done, size: [vp.width, vp.height] });
              }
              const out = await cleanedPdf(pages);
              setProgress([straighten ? t.scanTurned(turned) : "", o.dropBlank && blanks ? t.scanBlanks(blanks) : ""].filter(Boolean).join(" "));
              setSaved([await save(out, suffixName(src.name, "cleaned"), src)]);
            }, (e) => {
              setProgress("");
              fail(e);
            })
          }
        >
          {busy ? t.working : t.scanBtn}
        </button>
      </div>
    </>
  );
}

// ---------- Grayscale ----------

function GrayscaleTool({ fail }: { fail(e: unknown): void }) {
  const t = useT();
  const [src, setSrc] = useState<Source | null>(null);
  const [note, setNote] = useState("");
  const [saved, setSaved] = useState<Saved[]>([]);
  const { busy, run } = useBusy();
  useEffect(() => () => void src?.doc.loadingTask.destroy().catch(() => {}), [src]);
  if (!src) return <Pick label={t.choosePdf} multiple={false} onPicked={(r) => r[0] && run(async () => setSrc(await loadSource(r[0])), fail)} />;
  return (
    <>
      <p className="tool-file">
        <span className="job-name"><FileName name={src.name} /></span> · {t.pagesTotal(src.doc.numPages)}
      </p>
      <p className="settings-hint">{t.grayHint}</p>
      {note && <p className="settings-hint" role="status">{note}</p>}
      <div className="convert-actions">
        <Results saved={saved} />
        <button
          className="btn btn-primary"
          disabled={busy}
          onClick={() =>
            run(async () => {
              const r = await grayscalePdf(src.bytes, canvasGrayJpeg);
              setNote(r.kept ? t.grayKept(r.kept) : "");
              setSaved([await save(r.bytes, suffixName(src.name, "grayscale"), src)]);
            }, fail)
          }
        >
          {busy ? t.working : t.grayBtn}
        </button>
      </div>
    </>
  );
}

// ---------- Repair ----------

/** A file pdf.js can still open, remade page by page as pictures (its text is lost). */
async function rebuildFromPictures(bytes: Uint8Array): Promise<{ bytes: Uint8Array; pages: number } | null> {
  const doc = await openPdf(bytes).catch(() => null);
  if (!doc) return null;
  try {
    const out = await PDFDocument.create();
    for (let i = 0; i < doc.numPages; i++) {
      try {
        const page = await doc.getPage(i + 1);
        const vp = page.getViewport({ scale: 1 });
        const img = await out.embedJpg(await renderPageImage(doc, i, "jpg", 150));
        out.addPage([vp.width, vp.height]).drawImage(img, { x: 0, y: 0, width: vp.width, height: vp.height });
      } catch {
        /* a page that can't be drawn is left out */
      }
    }
    return out.getPageCount() ? { bytes: await out.save(), pages: out.getPageCount() } : null;
  } finally {
    await doc.loadingTask.destroy().catch(() => {});
  }
}

function RepairTool({ fail }: { fail(e: unknown): void }) {
  const t = useT();
  const [file, setFile] = useState<{ ref: DocRef; name: string } | null>(null);
  const [note, setNote] = useState("");
  const [saved, setSaved] = useState<Saved[]>([]);
  const { busy, run } = useBusy();
  if (!file) return <Pick label={t.choosePdf} multiple={false} onPicked={async (r) => r[0] && setFile({ ref: r[0], name: await resolveName(r[0]) })} />;
  return (
    <>
      <p className="tool-file">
        <span className="job-name"><FileName name={file.name} /></span>
      </p>
      <p className="settings-hint">{t.repairHint}</p>
      {note && <p className="settings-hint" role="status">{note}</p>}
      <div className="convert-actions">
        <Results saved={saved} />
        <button
          className="btn btn-primary"
          disabled={busy}
          onClick={() =>
            run(async () => {
              const r = await repairPdf(await readShownOr(file.ref), rebuildFromPictures);
              setNote(t.repairHow[r.how](r.pages));
              setSaved([await saveOutput(r.bytes, suffixName(file.name, "repaired"), folderOf(file.ref), "application/pdf")]);
            }, fail)
          }
        >
          {busy ? t.working : t.repairBtn}
        </button>
      </div>
    </>
  );
}

// ---------- Accessibility ----------

function A11yTool({ fail }: { fail(e: unknown): void }) {
  const t = useT();
  const [file, setFile] = useState<{ ref: DocRef; name: string } | null>(null);
  const [report, setReport] = useState<{ results: A11yResult[]; lang: string } | null>(null);
  const [saved, setSaved] = useState<Saved[]>([]);
  const { busy, run } = useBusy();
  const check = (f: { ref: DocRef; name: string }) =>
    run(async () => {
      setReport(null);
      setSaved([]);
      const bytes = await readShownOr(f.ref);
      // Scanned pages and the language come from the text pdf.js finds (the first 300 pages).
      const doc = await openPdf(bytes); // a copy: the check below reads `bytes` too
      let textless = 0;
      let sample = "";
      const pages = Math.min(doc.numPages, 300);
      try {
        for (let n = 1; n <= pages; n++) {
          const page = await doc.getPage(n);
          const tc = await page.getTextContent();
          page.cleanup(); // up to 300 pages: don't keep each one parsed until the check ends
          const s = tc.items.map((it) => ("str" in it ? it.str : "")).join("");
          if (s.replace(/\s/g, "").length < 20) textless++;
          if (sample.length < 2000) sample += s;
        }
      } finally {
        doc.loadingTask.destroy().catch(() => {});
      }
      const results = await checkAccessibility(bytes, { pages, textless });
      setReport({ results, lang: detectRtl(sample) ? "ar" : "en" });
    }, fail);
  if (!file)
    return (
      <Pick
        label={t.choosePdf}
        multiple={false}
        onPicked={async (r) => {
          if (!r[0]) return;
          const f = { ref: r[0], name: await resolveName(r[0]) };
          setFile(f);
          check(f);
        }}
      />
    );
  const fixable = report?.results.some((r) => !r.ok && r.fixable);
  const rest = report?.results.some((r) => !r.ok && !r.fixable);
  return (
    <>
      <p className="tool-file">
        <span className="job-name"><FileName name={file.name} /></span>
      </p>
      <p className="settings-hint">{t.a11yHint}</p>
      {busy && !report && <p className="settings-hint" role="status">{t.a11yChecking}</p>}
      {report && (
        <ul className="a11y-list">
          {report.results.map((r) => (
            <li key={r.id} className={r.ok ? "a11y-ok" : "a11y-bad"}>
              {r.ok ? <CircleCheck size={ICON.sm} aria-hidden /> : <CircleAlert size={ICON.sm} aria-hidden />}
              <span>{r.ok ? t.a11yOk[r.id] : t.a11yBad[r.id](r.count ?? 0)}</span>
            </li>
          ))}
        </ul>
      )}
      {report && !fixable && !rest && <p className="settings-hint" role="status">{t.a11yAllGood}</p>}
      {rest && <p className="settings-hint">{t.a11yNeedsSource}</p>}
      <div className="convert-actions">
        <Results saved={saved} />
        {fixable && (
          <button
            className="btn btn-primary"
            disabled={busy}
            onClick={() =>
              run(async () => {
                const bytes = await fixAccessibility(await readShownOr(file.ref), { title: file.name.replace(/\.pdf$/i, ""), lang: report!.lang });
                setSaved([await saveOutput(bytes, suffixName(file.name, "accessible"), folderOf(file.ref), "application/pdf")]);
                setReport({ ...report!, results: await checkAccessibility(bytes, { pages: 1, textless: report!.results.find((r) => r.id === "text")?.count ?? 0 }) });
              }, fail)
            }
          >
            {busy ? t.working : t.a11yFix}
          </button>
        )}
      </div>
    </>
  );
}

// ---------- OCR ----------

function OcrTool({ fail }: { fail(e: unknown): void }) {
  const t = useT();
  const [file, setFile] = useState<{ ref: DocRef; name: string } | null>(null);
  const [progress, setProgress] = useState("");
  const [note, setNote] = useState("");
  const [saved, setSaved] = useState<Saved[]>([]);
  // Which languages are read, and a .txt copy of the text; remembered.
  const [o, setO] = useState(() => {
    const v = loadToolOpts("ocr", { langs: "both", txt: false });
    return { ...v, langs: (["both", "ara", "eng"].includes(v.langs) ? v.langs : "both") as "both" | "ara" | "eng" };
  });
  const set = (p: Partial<typeof o>) => {
    const next = { ...o, ...p };
    setO(next);
    saveToolOpts("ocr", next);
  };
  const count = usePageCount(file);
  const [pages, setPages] = useState("");
  const only = onlyPages(pages, count);
  const { busy, run } = useBusy();
  // The text reader's code (and tesseract.js) loads while a file is being picked, not after "Run".
  useEffect(() => void import("../ocr/ocr").then((m) => m.preloadOcr()).catch(() => {}), []);
  if (!file) return <Pick label={t.choosePdf} multiple={false} onPicked={async (r) => r[0] && setFile({ ref: r[0], name: await resolveName(r[0]) })} />;
  return (
    <>
      <p className="tool-file">
        <span className="job-name"><FileName name={file.name} /></span>
      </p>
      <p className="settings-hint">{t.ocrHint}</p>
      <div className="pref">
        <span className="field-label">{t.ocrLangs}</span>
        <div className="segmented">
          {([
            ["both", t.ocrBoth],
            ["ara", t.ocrArabic],
            ["eng", t.ocrEnglish],
          ] as const).map(([v, label]) => (
            <button key={v} aria-pressed={o.langs === v} onClick={() => set({ langs: v })}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <PagesField value={pages} onChange={setPages} count={count} />
      <label className="check">
        <input type="checkbox" checked={o.txt} onChange={(e) => set({ txt: e.target.checked })} />
        <span>{t.ocrTxt}</span>
      </label>
      {(progress || note) && (
        <p className="settings-hint" role="status">
          {busy ? progress : note}
        </p>
      )}
      <div className="convert-actions">
        <Results saved={saved} />
        <button
          className="btn btn-primary"
          disabled={busy || only === null}
          onClick={() =>
            run(async () => {
              setNote("");
              const { makeSearchable } = await import("../ocr/ocr");
              const r = await makeSearchable(await readShownOr(file.ref), (p) => setProgress(t.ocrReading(p.page, p.of)), undefined, { langs: o.langs, pages: only ?? undefined });
              if (!r.read) return setNote(t.ocrNothing);
              const out = [await saveOutput(r.bytes, suffixName(file.name, "searchable"), folderOf(file.ref), "application/pdf")];
              if (o.txt && r.text) out.push(await saveOutput(new TextEncoder().encode(r.text), suffixName(file.name, "text", "txt"), folderOf(file.ref), "text/plain"));
              setSaved(out);
              setNote(t.ocrDone(r.read));
            }, fail)
          }
        >
          {busy ? t.working : t.ocrBtn}
        </button>
      </div>
    </>
  );
}

// ---------- Crop ----------

/** Each page's empty margins, from a small rendering of it. */
async function findMargins(doc: PDFDocumentProxy, onPage: (i: number) => void): Promise<Margins[]> {
  const out: Margins[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    onPage(i);
    const page = await doc.getPage(i);
    const base = page.getViewport({ scale: 1 });
    const vp = page.getViewport({ scale: 240 / base.width });
    const c = pageCanvas();
    c.width = Math.ceil(vp.width);
    c.height = Math.ceil(vp.height);
    const ctx = c.getContext("2d", { willReadFrequently: true })!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, c.width, c.height);
    await page.render({ canvas: c, canvasContext: ctx, viewport: vp } as never).promise;
    out.push(emptyMargins(ctx.getImageData(0, 0, c.width, c.height).data, c.width, c.height));
    page.cleanup();
  }
  return out;
}

function CropTool({ fail }: { fail(e: unknown): void }) {
  const t = useT();
  const [src, setSrc] = useState<Source | null>(null);
  // Found by the page's own pixels, the same margin all round, or each side its own; remembered.
  const [kind, setKindState] = useState<"auto" | "even" | "sides">(() => {
    const k = loadToolOpts("crop", { kind: "auto", same: true }).kind;
    return k === "even" || k === "sides" ? k : "auto";
  });
  const [same, setSameState] = useState(() => loadToolOpts("crop", { kind: "auto", same: true }).same);
  const setKind = (k: typeof kind) => {
    setKindState(k);
    saveToolOpts("crop", { kind: k, same });
  };
  const setSame = (v: boolean) => {
    setSameState(v);
    saveToolOpts("crop", { kind, same: v });
  };
  const auto = kind === "auto";
  const [even, setEven] = useState(0.06);
  const [sides, setSides] = useState<Margins>({ top: 0.06, right: 0.06, bottom: 0.06, left: 0.06 });
  const [found, setFound] = useState<Margins[] | null>(null);
  // The page shown in the preview, and the pages the crop applies to.
  const [at, setAt] = useState(0);
  const [pages, setPages] = useState("");
  // Page 1's width over its height, so the preview box is the page's own shape.
  const [ratio, setRatio] = useState(0.75);
  const [progress, setProgress] = useState("");
  const [saved, setSaved] = useState<Saved[]>([]);
  const { busy, run } = useBusy();
  if (!src)
    return (
      <Pick
        label={t.choosePdf}
        multiple={false}
        onPicked={async (r) => {
          if (!r[0]) return;
          try {
            const s = await loadSource(r[0]);
            const vp = (await s.doc.getPage(1)).getViewport({ scale: 1 });
            setRatio(vp.width / vp.height);
            setSrc(s);
            setFound(await findMargins(s.doc, (i) => setProgress(t.cropReading(i, s.doc.numPages))));
            setProgress("");
          } catch (e) {
            fail(e);
          }
        }}
      />
    );
  const evenM: Margins = kind === "sides" ? sides : { top: even, right: even, bottom: even, left: even };
  const only = onlyPages(pages, src.doc.numPages);
  const chosen = only ? found?.filter((_, i) => only.includes(i)) : found;
  const union = found && same ? sameMargins(chosen ?? found) : null;
  const marginsOf = (i: number): Margins | null => (only && !only.includes(i) ? null : !auto ? evenM : (union ?? found?.[i] ?? null));
  const first = marginsOf(at) ?? NO_MARGINS;
  const pct = (v: number) => `${v * 100}%`;
  const n = src.doc.numPages;
  return (
    <>
      <p className="tool-file">
        <span className="job-name"><FileName name={src.name} /></span>
      </p>
      <div className="segmented">
        {([
          ["auto", t.cropAuto],
          ["even", t.cropEven],
          ["sides", t.cropSides],
        ] as const).map(([k, label]) => (
          <button key={k} aria-pressed={kind === k} onClick={() => setKind(k)}>
            {label}
          </button>
        ))}
      </div>
      <p className="settings-hint">{auto ? t.cropAutoHint : kind === "sides" ? t.cropSidesHint : t.cropEvenHint}</p>
      {auto && (
        <label className="check">
          <input type="checkbox" checked={same} onChange={(e) => setSame(e.target.checked)} />
          <span>{t.cropSame}</span>
        </label>
      )}
      {kind === "even" && (
        <label className="field">
          <span className="field-label">{t.cropAmount(Math.round(even * 100))}</span>
          <input type="range" min={0} max={0.25} step={0.01} value={even} onChange={(e) => setEven(Number(e.target.value))} />
        </label>
      )}
      {kind === "sides" && (
        <div className="crop-sides">
          {(["top", "bottom", "right", "left"] as const).map((k) => (
            <label key={k} className="field">
              <span className="field-label">
                {t.cropSide[k]} · <bdi>{Math.round(sides[k] * 100)}%</bdi>
              </span>
              <input type="range" min={0} max={0.4} step={0.01} value={sides[k]} onChange={(e) => setSides({ ...sides, [k]: Number(e.target.value) })} />
            </label>
          ))}
        </div>
      )}
      <PagesField value={pages} onChange={setPages} count={n} />
      {/* The page shown, with what stays outlined; the rest is dimmed. */}
      <div className="crop-preview">
        <PdfThumb key={at} doc={src.doc} index={at} width={Math.round(240 * ratio)} height={240} fitBox />
        <span className="crop-keep" style={{ top: pct(first.top), right: pct(first.right), bottom: pct(first.bottom), left: pct(first.left) }} />
      </div>
      {n > 1 && (
        <div className="crop-pager">
          <button className="icon-btn" aria-label={t.prevPage} title={t.prevPage} disabled={at === 0} onClick={() => setAt(at - 1)}>
            <ArrowLeft size={ICON.sm} className="flip-rtl" />
          </button>
          <span aria-live="polite">{t.cropPageOf(at + 1, n)}</span>
          <button className="icon-btn" aria-label={t.nextPage} title={t.nextPage} disabled={at === n - 1} onClick={() => setAt(at + 1)}>
            <ArrowRight size={ICON.sm} className="flip-rtl" />
          </button>
        </div>
      )}
      {progress && <p className="settings-hint" role="status">{progress}</p>}
      <div className="convert-actions">
        <Results saved={saved} />
        <button
          className="btn btn-primary"
          disabled={busy || (auto && !found) || only === null}
          onClick={() =>
            run(async () => {
              const out = await cropPdf(src.bytes, marginsOf);
              setSaved([await saveOutput(out, suffixName(src.name, "cropped"), folderOf(src.ref), "application/pdf")]);
            }, fail)
          }
        >
          {busy ? t.working : t.cropBtn}
        </button>
      </div>
    </>
  );
}

// ---------- Watermark ----------

const WATERMARK_INKS = { grey: "#6b7280", red: "#c0262d", blue: "#2c58b0" } as const;

function Watermark({ fail }: { fail(e: unknown): void }) {
  const t = useT();
  const [file, setFile] = useState<{ ref: DocRef; name: string } | null>(null);
  // The last watermark's words and look come back (a stamp is often the same each time).
  const [last] = useState(() => loadToolOpts("watermark", { text: "", ink: "grey", opacity: 0.18, diagonal: true }));
  const [text, setText] = useState(last.text);
  const [ink, setInk] = useState<keyof typeof WATERMARK_INKS>(last.ink in WATERMARK_INKS ? (last.ink as keyof typeof WATERMARK_INKS) : "grey");
  const [opacity, setOpacity] = useState(Math.min(1, Math.max(0.05, last.opacity)));
  const [diagonal, setDiagonal] = useState(last.diagonal);
  // Repeated across the page, its size, and under the page's own text; remembered too.
  const [look, setLook] = useState(() => {
    const o = loadToolOpts("watermarkLook", { tile: false, scale: 1, behind: false });
    return { ...o, scale: [0.6, 1, 1.4].includes(o.scale) ? o.scale : 1 };
  });
  useEffect(() => saveToolOpts("watermark", { text, ink, opacity, diagonal }), [text, ink, opacity, diagonal]);
  useEffect(() => saveToolOpts("watermarkLook", look), [look]);
  const count = usePageCount(file);
  const [pages, setPages] = useState("");
  const only = onlyPages(pages, count);
  const [saved, setSaved] = useState<Saved[]>([]);
  const { busy, run } = useBusy();
  if (!file) return <Pick label={t.choosePdf} multiple={false} onPicked={async (r) => r[0] && setFile({ ref: r[0], name: await resolveName(r[0]) })} />;
  return (
    <>
      <p className="tool-file">
        <span className="job-name"><FileName name={file.name} /></span>
      </p>
      <label className="field">
        <span className="field-label">{t.wmText}</span>
        <span className="input-wrap">
          <input dir="auto" maxLength={40} value={text} placeholder={t.wmPlaceholder} onChange={(e) => setText(e.target.value)} />
        </span>
      </label>
      {/* A preview in the chosen ink, angle and strength. */}
      <div className={`wm-preview${look.tile ? " wm-tiled" : ""}`} aria-hidden>
        {Array.from({ length: look.tile ? 6 : 1 }, (_, k) => (
          <span key={k} style={{ color: WATERMARK_INKS[ink], opacity: Math.min(1, opacity * 2.2), transform: `${diagonal ? "rotate(-35deg) " : ""}scale(${look.scale})` }}>
            {text || t.wmPlaceholder}
          </span>
        ))}
      </div>
      <div className="pref">
        <span className="field-label">{t.wmInk}</span>
        <div className="segmented">
          {(Object.keys(WATERMARK_INKS) as (keyof typeof WATERMARK_INKS)[]).map((k) => (
            <button key={k} aria-pressed={ink === k} onClick={() => setInk(k)}>
              {t.wmInks[k]}
            </button>
          ))}
        </div>
      </div>
      <div className="pref">
        <span className="field-label">{t.wmStrength}</span>
        <div className="segmented">
          {([
            [0.12, t.wmLight],
            [0.22, t.wmMedium],
            [0.35, t.wmStrong],
          ] as const).map(([v, label]) => (
            <button key={v} aria-pressed={Math.abs(opacity - v) < 0.05} onClick={() => setOpacity(v)}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="pref">
        <span className="field-label">{t.wmAngle}</span>
        <div className="segmented">
          <button aria-pressed={diagonal} onClick={() => setDiagonal(true)}>
            {t.wmDiagonal}
          </button>
          <button aria-pressed={!diagonal} onClick={() => setDiagonal(false)}>
            {t.wmStraight}
          </button>
        </div>
      </div>
      <div className="pref">
        <span className="field-label">{t.wmLayout}</span>
        <div className="segmented">
          <button aria-pressed={!look.tile} onClick={() => setLook({ ...look, tile: false })}>
            {t.wmOnce}
          </button>
          <button aria-pressed={look.tile} onClick={() => setLook({ ...look, tile: true })}>
            {t.wmTile}
          </button>
        </div>
      </div>
      <div className="pref">
        <span className="field-label">{t.toolTextSize}</span>
        <div className="segmented">
          {([
            [0.6, t.sizeSmall],
            [1, t.sizeMedium],
            [1.4, t.sizeLarge],
          ] as const).map(([v, label]) => (
            <button key={v} aria-pressed={look.scale === v} onClick={() => setLook({ ...look, scale: v })}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <label className="check">
        <input type="checkbox" checked={look.behind} onChange={(e) => setLook({ ...look, behind: e.target.checked })} />
        <span>{t.wmBehind}</span>
      </label>
      {look.behind && <p className="settings-hint">{t.wmBehindHint}</p>}
      <PagesField value={pages} onChange={setPages} count={count} />
      <div className="convert-actions">
        <Results saved={saved} />
        <button
          className="btn btn-primary"
          disabled={busy || !text.trim() || only === null}
          onClick={() =>
            run(async () => {
              const img = await renderWatermark(text.trim(), WATERMARK_INKS[ink]);
              const out = await watermarkPdf(await readShownOr(file.ref), img, { opacity, diagonal, ...look, only: only ?? undefined });
              setSaved([await saveOutput(out, suffixName(file.name, "watermarked"), folderOf(file.ref), "application/pdf")]);
            }, fail)
          }
        >
          {busy ? t.working : t.wmBtn}
        </button>
      </div>
    </>
  );
}

// ---------- Header and footer ----------

function HeaderFooterTool({ fail }: { fail(e: unknown): void }) {
  const t = useT();
  const [file, setFile] = useState<{ ref: DocRef; name: string } | null>(null);
  const [opts, setOpts] = useState<HeaderFooter>(() => {
    const o = loadToolOpts("headerFooter", { header: "", footer: "", align: "center", size: 10, skipFirst: false, digits: "latin" });
    return {
      ...o,
      align: o.align === "start" || o.align === "end" || o.align === "outer" ? o.align : "center",
      size: Math.min(24, Math.max(6, o.size)),
      digits: o.digits === "arabic" ? "arabic" : "latin",
    };
  });
  useEffect(() => saveToolOpts("headerFooter", { header: opts.header, footer: opts.footer, align: opts.align, size: opts.size, skipFirst: opts.skipFirst, digits: opts.digits ?? "latin" }), [opts]);
  const count = usePageCount(file);
  const [pages, setPages] = useState("");
  const only = onlyPages(pages, count);
  // Which line the token buttons add to: the one last typed in.
  const [focusKey, setFocusKey] = useState<"header" | "footer">("header");
  const [saved, setSaved] = useState<Saved[]>([]);
  const { busy, run } = useBusy();
  if (!file) return <Pick label={t.choosePdf} multiple={false} onPicked={async (r) => r[0] && setFile({ ref: r[0], name: await resolveName(r[0]) })} />;
  const line = (key: "header" | "footer", label: string, example: string) => (
    <label className="field">
      <span className="field-label">{label}</span>
      <span className="input-wrap">
        <input dir="auto" maxLength={120} value={opts[key]} placeholder={example} onFocus={() => setFocusKey(key)} onChange={(e) => setOpts({ ...opts, [key]: e.target.value })} />
      </span>
    </label>
  );
  const addToken = (token: string) => {
    const v = opts[focusKey];
    setOpts({ ...opts, [focusKey]: `${v}${v && !v.endsWith(" ") ? " " : ""}${token}` });
  };
  const lang = `${t.locale.split("-u-")[0]}-u-nu-${opts.digits === "arabic" ? "arab" : "latn"}`;
  const extra = { date: new Intl.DateTimeFormat(lang, { dateStyle: "long" }).format(new Date()), file: file.name.replace(/\.pdf$/i, ""), digits: opts.digits };
  return (
    <>
      <p className="tool-file">
        <span className="job-name"><FileName name={file.name} /></span>
      </p>
      <p className="settings-hint">{t.hfHint}</p>
      {line("header", t.hfHeader, t.hfHeaderExample)}
      {line("footer", t.hfFooter, t.hfFooterExample)}
      <div className="hf-tokens" role="group" aria-label={t.hfInsert(focusKey === "header" ? t.hfHeader : t.hfFooter)}>
        {([
          ["{n}", t.hfAddNumber],
          ["{total}", t.hfAddTotal],
          ["{date}", t.hfAddDate],
          ["{file}", t.hfAddFile],
        ] as const).map(([tok, label]) => (
          <button key={tok} type="button" className="btn btn-ghost btn-sm" onMouseDown={(e) => e.preventDefault()} onClick={() => addToken(tok)}>
            {label}
          </button>
        ))}
      </div>
      {(opts.header.trim() || opts.footer.trim()) && (
        <p className="num-preview" aria-live="polite">
          <span>{t.hfPreview}</span> <bdi>{fillTokens(opts.header || opts.footer, 1, count ?? 1, extra)}</bdi>
        </p>
      )}
      <div className="pref">
        <span className="field-label">{t.hfAlign}</span>
        <div className="segmented">
          {([
            ["start", t.hfStart],
            ["center", t.hfCenter],
            ["end", t.hfEnd],
            ["outer", t.numPosOuter],
          ] as const).map(([v, label]) => (
            <button key={v} aria-pressed={opts.align === v} onClick={() => setOpts({ ...opts, align: v })}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <label className="check">
        <input type="checkbox" checked={opts.skipFirst} onChange={(e) => setOpts({ ...opts, skipFirst: e.target.checked })} />
        <span>{t.numSkipFirst}</span>
      </label>
      <label className="check">
        <input type="checkbox" checked={opts.digits === "arabic"} onChange={(e) => setOpts({ ...opts, digits: e.target.checked ? "arabic" : "latin" })} />
        <span>{t.hfArabicDigits}</span>
      </label>
      <PagesField value={pages} onChange={setPages} count={count} />
      <div className="convert-actions">
        <Results saved={saved} />
        <button
          className="btn btn-primary"
          disabled={busy || !(opts.header.trim() || opts.footer.trim()) || only === null}
          onClick={() =>
            run(async () => {
              const out = await addHeaderFooter(await readShownOr(file.ref), { ...opts, ...extra, only: only ?? undefined });
              setSaved([await saveOutput(out, suffixName(file.name, "header"), folderOf(file.ref), "application/pdf")]);
            }, fail)
          }
        >
          {busy ? t.working : t.hfBtn}
        </button>
      </div>
    </>
  );
}

// ---------- Page size and layout ----------

type LayoutMode = "resize" | "nup" | "booklet";

function LayoutTool({ fail }: { fail(e: unknown): void }) {
  const t = useT();
  const [file, setFile] = useState<{ ref: DocRef; name: string } | null>(null);
  // The last layout, its paper and pages per sheet come back.
  const [o, setO] = useState(() => {
    const v = loadToolOpts("layout", { mode: "resize", paper: "a4", sheet: "auto", per: 2, border: false, rtl: document.documentElement.dir === "rtl" });
    return {
      ...v,
      mode: (["resize", "nup", "booklet"].includes(v.mode) ? v.mode : "resize") as LayoutMode,
      paper: (v.paper in PAPER ? v.paper : "a4") as keyof typeof PAPER,
      sheet: (v.sheet in PAPER ? v.sheet : "auto") as keyof typeof PAPER | "auto",
      per: ([2, 4, 6, 9].includes(v.per) ? v.per : 2) as 2 | 4 | 6 | 9,
    };
  });
  const set = (p: Partial<typeof o>) => {
    const next = { ...o, ...p };
    setO(next);
    saveToolOpts("layout", next);
  };
  const { mode, paper, rtl } = o;
  const [saved, setSaved] = useState<Saved[]>([]);
  const { busy, run } = useBusy();
  if (!file) return <Pick label={t.choosePdf} multiple={false} onPicked={async (r) => r[0] && setFile({ ref: r[0], name: await resolveName(r[0]) })} />;
  const paperSeg = (value: string, onPick: (v: string) => void, auto: boolean) => (
    <div className="segmented">
      {[...(auto ? (["auto"] as const) : []), ...(["a4", "a5", "letter"] as const)].map((v) => (
        <button key={v} aria-pressed={value === v} onClick={() => onPick(v)}>
          {v === "auto" ? t.layPaperAuto : <span dir="ltr">{v === "letter" ? "Letter" : v.toUpperCase()}</span>}
        </button>
      ))}
    </div>
  );
  return (
    <>
      <p className="tool-file">
        <span className="job-name"><FileName name={file.name} /></span>
      </p>
      <div className="pref">
        <div className="segmented">
          {([
            ["resize", t.layResize],
            ["nup", t.layNup],
            ["booklet", t.layBooklet],
          ] as const).map(([v, label]) => (
            <button key={v} aria-pressed={mode === v} onClick={() => set({ mode: v })}>
              {label}
            </button>
          ))}
        </div>
      </div>
      {mode === "nup" && (
        <div className="pref">
          <span className="field-label">{t.layPer}</span>
          <div className="segmented">
            {([2, 4, 6, 9] as const).map((v) => (
              <button key={v} aria-pressed={o.per === v} onClick={() => set({ per: v })}>
                {v}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="pref">
        <span className="field-label">{t.layPaper}</span>
        {mode === "resize" ? paperSeg(paper, (v) => set({ paper: v as keyof typeof PAPER }), false) : paperSeg(o.sheet, (v) => set({ sheet: v as keyof typeof PAPER | "auto" }), true)}
      </div>
      {mode !== "resize" && (
        <label className="check">
          <input type="checkbox" checked={rtl} onChange={(e) => set({ rtl: e.target.checked })} />
          <span>{t.layRtl}</span>
        </label>
      )}
      {mode === "nup" && (
        <label className="check">
          <input type="checkbox" checked={o.border} onChange={(e) => set({ border: e.target.checked })} />
          <span>{t.layBorder}</span>
        </label>
      )}
      <p className="settings-hint">{mode === "booklet" ? t.layBookletHint : t.layLinksNote}</p>
      <div className="convert-actions">
        <Results saved={saved} />
        <button
          className="btn btn-primary"
          disabled={busy}
          onClick={() =>
            run(async () => {
              const bytes = await readShownOr(file.ref);
              const sheet = o.sheet === "auto" ? undefined : PAPER[o.sheet];
              const out =
                mode === "resize" ? await resizePages(bytes, PAPER[paper]) : await nUp(bytes, { per: mode === "booklet" ? 2 : o.per, booklet: mode === "booklet", rtl, paper: sheet, border: mode === "nup" && o.border });
              setSaved([await saveOutput(out, suffixName(file.name, mode === "resize" ? paper : mode === "booklet" ? "booklet" : `${o.per}-up`), folderOf(file.ref), "application/pdf")]);
            }, fail)
          }
        >
          {busy ? t.working : t.layBtn}
        </button>
      </div>
    </>
  );
}

// ---------- Replace pages ----------

function ReplaceTool({ fail }: { fail(e: unknown): void }) {
  const t = useT();
  const [src, setSrc] = useState<Source | null>(null);
  const [other, setOther] = useState<{ ref: DocRef; name: string; pages: number } | null>(null);
  const [from, setFrom] = useState(1);
  const [count, setCount] = useState(1);
  const [saved, setSaved] = useState<Saved[]>([]);
  const { busy, run } = useBusy();
  if (!src) return <Pick label={t.choosePdf} multiple={false} onPicked={(r) => r[0] && run(async () => setSrc(await loadSource(r[0])), fail)} />;
  const n = src.doc.numPages;
  return (
    <>
      <p className="tool-file">
        <span className="job-name"><FileName name={src.name} /></span>
        <span className="ed-muted">{t.pagesTotal(n)}</span>
      </p>
      <label className="field">
        <span className="field-label">{t.repFrom}</span>
        <input className="num-input" type="number" min={1} max={n} value={from} onChange={(e) => setFrom(Math.max(1, Math.min(n, Number(e.target.value) || 1)))} />
      </label>
      <label className="field">
        <span className="field-label">{t.repCount}</span>
        <input className="num-input" type="number" min={0} max={n - from + 1} value={count} onChange={(e) => setCount(Math.max(0, Math.min(n - from + 1, Number(e.target.value) || 0)))} />
      </label>
      <div className="field">
        <span className="field-label">{t.repWith}</span>
        {other ? (
          <p className="tool-file">
            <span className="job-name"><FileName name={other.name} /></span>
            <span className="ed-muted">{t.pagesTotal(other.pages)}</span>
          </p>
        ) : (
          <Pick
            label={t.repPickOther}
            multiple={false}
            onPicked={(r) =>
              r[0] &&
              run(async () => {
                const o = await loadSource(r[0]);
                setOther({ ref: o.ref, name: o.name, pages: o.doc.numPages });
              }, fail)
            }
          />
        )}
      </div>
      <div className="convert-actions">
        <Results saved={saved} />
        <button
          className="btn btn-primary"
          disabled={busy || !other}
          onClick={() =>
            run(async () => {
              const out = await replacePages(src.bytes, await readShownOr(other!.ref), from - 1, count);
              setSaved([await save(out, suffixName(src.name, "replaced"), src)]);
            }, fail)
          }
        >
          {busy ? t.working : t.repBtn}
        </button>
      </div>
    </>
  );
}

// ---------- Compare files ----------

/** Changes listed on screen; the marked copy has them all. */
const SHOWN_CHANGES = 100;
const clip = (s: string) => (s.length > 240 ? s.slice(0, 240) + "…" : s);

function CompareTool({ fail }: { fail(e: unknown): void }) {
  const t = useT();
  const [a, setA] = useState<Source | null>(null);
  const [b, setB] = useState<Source | null>(null);
  const [progress, setProgress] = useState("");
  const [result, setResult] = useState<{ c: Comparison | null; layoutsB: PageLayout[]; noText: boolean } | null>(null);
  const [saved, setSaved] = useState<Saved[]>([]);
  const { busy, run } = useBusy();
  if (!a) return <Pick label={t.choosePdf} multiple={false} onPicked={(r) => r[0] && run(async () => setA(await loadSource(r[0])), fail)} />;
  const total = a.doc.numPages + (b?.doc.numPages ?? 0);
  const layouts = async (s: Source, before: number) => {
    const out: PageLayout[] = [];
    for (let i = 0; i < s.doc.numPages; i++) {
      setProgress(t.cmpReading(before + i + 1, total));
      out.push(await pageLayout(s.doc, i));
    }
    return out;
  };
  const compare = () =>
    run(async () => {
      try {
        const la = await layouts(a, 0);
        const lb = await layouts(b!, a.doc.numPages);
        const noText = !la.some((l) => l.text.trim()) || !lb.some((l) => l.text.trim());
        setResult({ c: noText ? null : compareLayouts(la, lb), layoutsB: lb, noText });
        setSaved([]);
      } finally {
        setProgress("");
      }
    }, fail);
  const c = result?.c;
  return (
    <>
      <div className="field">
        <span className="field-label">{t.cmpOld}</span>
        <p className="tool-file">
          <span className="job-name"><FileName name={a.name} /></span>
          <span className="ed-muted">{t.pagesTotal(a.doc.numPages)}</span>
        </p>
      </div>
      <div className="field">
        <span className="field-label">{t.cmpNew}</span>
        {b ? (
          <p className="tool-file">
            <span className="job-name"><FileName name={b.name} /></span>
            <span className="ed-muted">{t.pagesTotal(b.doc.numPages)}</span>
          </p>
        ) : (
          <Pick label={t.cmpPickNew} multiple={false} onPicked={(r) => r[0] && run(async () => setB(await loadSource(r[0])), fail)} />
        )}
      </div>
      {result && (
        <section className="cmp-result" aria-live="polite">
          {result.noText ? (
            <p className="field-error">{t.cmpNoText}</p>
          ) : !c ? (
            <p className="field-error">{t.cmpTooDifferent}</p>
          ) : !c.changes.length ? (
            <p className="cmp-summary">{t.cmpNone}</p>
          ) : (
            <>
              <p className="cmp-summary">{t.cmpSummary(c.added, c.removed)}</p>
              <ol className="cmp-list">
                {c.changes.slice(0, SHOWN_CHANGES).map((ch, i) => (
                  <li key={i} className="cmp-item">
                    <span className="cmp-page">{t.cmpPage(ch.pageB + 1)}</span>
                    {ch.removed && <del dir="auto">{clip(ch.removed)}</del>}
                    {ch.added && <ins dir="auto">{clip(ch.added)}</ins>}
                  </li>
                ))}
              </ol>
              {c.changes.length > SHOWN_CHANGES && <p className="ed-muted">{t.cmpMore(c.changes.length - SHOWN_CHANGES)}</p>}
              <p className="ed-muted">{t.cmpSaveHint}</p>
            </>
          )}
        </section>
      )}
      <div className="convert-actions">
        <Results saved={saved} />
        {progress && <span className="ed-muted" role="status">{progress}</span>}
        {c && c.changes.length > 0 && (
          <button
            className="btn btn-ghost"
            disabled={busy}
            onClick={() =>
              run(async () => {
                const marks = changeMarks(c, result!.layoutsB, t.cmpRemoved);
                const out = await writeMarks(b!.bytes, marks, await editorFonts(marks), { flatten: false });
                setSaved([await save(out, suffixName(b!.name, "compared"), b!)]);
              }, fail)
            }
          >
            {t.cmpSave}
          </button>
        )}
        <button className="btn btn-primary" disabled={busy || !b} onClick={compare}>
          {busy ? t.working : t.cmpBtn}
        </button>
      </div>
    </>
  );
}

// ---------- Extract images ----------

function ImagesTool({ fail }: { fail(e: unknown): void }) {
  const t = useT();
  const [file, setFile] = useState<{ ref: DocRef; name: string } | null>(null);
  const [saved, setSaved] = useState<Saved[]>([]);
  const [note, setNote] = useState("");
  const count = usePageCount(file);
  const [pages, setPages] = useState("");
  const only = onlyPages(pages, count);
  const { busy, run } = useBusy();
  if (!file) return <Pick label={t.choosePdf} multiple={false} onPicked={async (r) => r[0] && setFile({ ref: r[0], name: await resolveName(r[0]) })} />;
  return (
    <>
      <p className="tool-file">
        <span className="job-name"><FileName name={file.name} /></span>
      </p>
      <p className="settings-hint">{t.imgHint}</p>
      <PagesField value={pages} onChange={setPages} count={count} />
      {note && <p className="settings-hint" role="status">{note}</p>}
      <div className="convert-actions">
        <Results saved={saved} mime={saved[0]?.name.endsWith(".png") ? "image/png" : "image/jpeg"} />
        <button
          className="btn btn-primary"
          disabled={busy || only === null}
          onClick={() =>
            run(async () => {
              const { images, skipped, repeats } = await extractImages(await readShownOr(file.ref), canvasPng, 16, { pages: only ?? undefined });
              const base = file.name.replace(/\.pdf$/i, "");
              const out: Saved[] = [];
              // Named by page ("report - p3-1.jpg"), so a picture can be found again in the file.
              const nth = new Map<number, number>();
              for (const im of images) {
                const k = (nth.get(im.page) ?? 0) + 1;
                nth.set(im.page, k);
                out.push(await saveOutput(im.bytes, `${base} - p${im.page}-${k}.${im.ext}`, folderOf(file.ref), im.ext === "jpg" ? "image/jpeg" : "image/png"));
              }
              setSaved(out);
              setNote([!images.length ? t.imgNone : skipped ? t.imgSkipped(skipped) : "", repeats ? t.imgRepeats(repeats) : ""].filter(Boolean).join(" "));
            }, fail)
          }
        >
          {busy ? t.working : t.imgBtn}
        </button>
      </div>
    </>
  );
}

// ---------- Page colour ----------

const PAPER_COLOURS: [keyof Strings & ("bgCream" | "bgGrey" | "bgBlue" | "bgGreen"), [number, number, number]][] = [
  ["bgCream", [0.99, 0.96, 0.88]],
  ["bgGrey", [0.93, 0.93, 0.93]],
  ["bgBlue", [0.9, 0.94, 0.99]],
  ["bgGreen", [0.91, 0.97, 0.9]],
];

function BackgroundTool({ fail }: { fail(e: unknown): void }) {
  const t = useT();
  const [file, setFile] = useState<{ ref: DocRef; name: string } | null>(null);
  const [color, setColor] = useState<[number, number, number]>(PAPER_COLOURS[0][1]);
  const [saved, setSaved] = useState<Saved[]>([]);
  const { busy, run } = useBusy();
  if (!file) return <Pick label={t.choosePdf} multiple={false} onPicked={async (r) => r[0] && setFile({ ref: r[0], name: await resolveName(r[0]) })} />;
  const hex = "#" + color.map((v) => Math.round(v * 255).toString(16).padStart(2, "0")).join("");
  return (
    <>
      <p className="tool-file">
        <span className="job-name"><FileName name={file.name} /></span>
      </p>
      <div className="bg-swatches" role="radiogroup" aria-label={t.toolBackground}>
        {PAPER_COLOURS.map(([k, c]) => (
          <button key={k} role="radio" aria-checked={c.join() === color.join()} className="bg-swatch" title={t[k]} aria-label={t[k]} style={{ background: `rgb(${c.map((v) => Math.round(v * 255)).join(",")})` }} onClick={() => setColor(c)} />
        ))}
        <label className="bg-swatch bg-custom" title={t.bgCustom}>
          <Palette size={ICON.md} aria-hidden />
          <input
            type="color"
            aria-label={t.bgCustom}
            value={hex}
            onChange={(e) => {
              const m = e.target.value.match(/[0-9a-f]{2}/gi);
              if (m) setColor(m.map((x) => parseInt(x, 16) / 255) as [number, number, number]);
            }}
          />
        </label>
      </div>
      <div className="convert-actions">
        <Results saved={saved} />
        <button
          className="btn btn-primary"
          disabled={busy}
          onClick={() =>
            run(async () => {
              const out = await pageBackground(await readShownOr(file.ref), color);
              setSaved([await saveOutput(out, suffixName(file.name, "coloured"), folderOf(file.ref), "application/pdf")]);
            }, fail)
          }
        >
          {busy ? t.working : t.bgBtn}
        </button>
      </div>
    </>
  );
}

// ---------- Password ----------

function Protect({ fail }: { fail(e: unknown): void }) {
  const t = useT();
  const [file, setFile] = useState<{ ref: DocRef; name: string; locked: boolean } | null>(null);
  const [pw, setPw] = useState("");
  const [again, setAgain] = useState("");
  const [show, setShow] = useState(false);
  useSecureScreen(show); // Android: a password shown in clear stays out of screenshots and the recent-apps preview
  const [saved, setSaved] = useState<Saved[]>([]);
  // Ask for the password to open, or open freely with limits (the password lifts them).
  const [limit, setLimit] = useState(false);
  const [allow, setAllow] = useState<Allow>({ print: true, copy: false, edit: false, lowPrint: false });
  // A suggested password is shown in clear, with a word on keeping it.
  const [suggested, setSuggested] = useState(false);
  const { busy, run } = useBusy();
  if (!file)
    return (
      <Pick
        label={t.choosePdf}
        multiple={false}
        onPicked={async (r) => {
          if (!r[0]) return;
          try {
            const locked = await isProtected(await readShownOr(r[0]));
            setFile({ ref: r[0], name: await resolveName(r[0]), locked });
          } catch (e) {
            fail(e);
          }
        }}
      />
    );
  // A protected file gets its password taken off; any other file gets one.
  const adding = !file.locked;
  const mismatch = adding && again.length > 0 && again !== pw;
  const ready = adding ? pw.length >= MIN_PASSWORD && again === pw : pw.length > 0;
  const go = () =>
    ready &&
    run(async () => {
      const bytes = await readShownOr(file.ref);
      const out = adding ? await protectPdf(bytes, pw, limit ? allow : undefined) : await unlockPdf(bytes, pw);
      setSaved([await saveOutput(out, suffixName(file.name, adding ? (limit ? "limited" : "protected") : "unlocked"), folderOf(file.ref), "application/pdf")]);
      setPw("");
      setAgain("");
    }, fail);
  const field = (value: string, set: (v: string) => void, label: string, auto: string) => (
    <label className="field">
      <span className="field-label">{label}</span>
      <span className="input-wrap">
        <input
          type={show ? "text" : "password"}
          dir="auto"
          autoComplete={auto}
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          value={value}
          onChange={(e) => set(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && go()}
        />
      </span>
    </label>
  );
  return (
    <>
      <p className="tool-file">
        <span className="job-name"><FileName name={file.name} /></span>
      </p>
      {adding && (
        <div className="pref">
          <div className="segmented">
            <button aria-pressed={!limit} onClick={() => setLimit(false)}>
              {t.protectModeOpen}
            </button>
            <button aria-pressed={limit} onClick={() => setLimit(true)}>
              {t.protectModeLimit}
            </button>
          </div>
        </div>
      )}
      <p className="settings-hint">{adding ? (limit ? t.protectLimitHint : t.protectHint) : t.unlockHint}</p>
      {adding && limit && (
        <div className="protect-allow">
          {([
            ["print", t.protectAllowPrint],
            ["copy", t.protectAllowCopy],
            ["edit", t.protectAllowEdit],
          ] as const).map(([k, label]) => (
            <label key={k} className="check">
              <input type="checkbox" checked={allow[k]} onChange={(e) => setAllow({ ...allow, [k]: e.target.checked })} />
              <span>{label}</span>
            </label>
          ))}
          {allow.print && (
            <label className="check protect-sub">
              <input type="checkbox" checked={!!allow.lowPrint} onChange={(e) => setAllow({ ...allow, lowPrint: e.target.checked })} />
              <span>{t.protectLowPrint}</span>
            </label>
          )}
        </div>
      )}
      {field(
        pw,
        (v) => {
          setPw(v);
          setSuggested(false);
        },
        adding ? t.protectNew : t.protectCurrent,
        adding ? "new-password" : "current-password",
      )}
      {adding && field(again, setAgain, t.protectAgain, "new-password")}
      {mismatch && <p className="field-error" role="alert">{t.protectMismatch}</p>}
      {adding && pw.length > 0 && pw.length < MIN_PASSWORD && <p className="settings-hint">{t.protectShort(MIN_PASSWORD)}</p>}
      {/* How hard the new password is to guess, as a three-step bar and a word (read out as it changes). */}
      {adding && pw.length >= MIN_PASSWORD && (
        <p className={`pw-strength pw-${passwordStrength(pw)}`} aria-live="polite">
          <span className="pw-bar" aria-hidden>
            <i />
            <i />
            <i />
          </span>
          {t.protectStrength[passwordStrength(pw)]}
        </p>
      )}
      {suggested && <p className="settings-hint" role="status">{t.protectKeepIt}</p>}
      <div className="protect-row">
        <button type="button" className="btn btn-ghost btn-sm protect-show" onClick={() => setShow((s) => !s)} aria-pressed={show}>
          {show ? <EyeOff size={ICON.sm} /> : <Eye size={ICON.sm} />}
          {show ? t.protectHide : t.protectShow}
        </button>
        {adding && (
          <button
            type="button"
            className="btn btn-ghost btn-sm protect-show"
            onClick={() => {
              const s = suggestPassword();
              setPw(s);
              setAgain(s);
              setShow(true);
              setSuggested(true);
            }}
          >
            <KeyRound size={ICON.sm} aria-hidden />
            {t.protectSuggest}
          </button>
        )}
      </div>
      <div className="convert-actions">
        <Results saved={saved} />
        <button className="btn btn-primary" disabled={busy || !ready} onClick={go}>
          {busy ? t.working : adding ? t.protectBtn : t.unlockBtn}
        </button>
      </div>
    </>
  );
}

// ---------- Sign with a certificate ----------

function SignTool({ fail }: { fail(e: unknown): void }) {
  const t = useT();
  const [file, setFile] = useState<{ ref: DocRef; name: string; signed: boolean } | null>(null);
  const [cert, setCert] = useState<{ name: string; bytes: Uint8Array } | null>(null);
  const [pw, setPw] = useState("");
  const [show, setShow] = useState(false);
  useSecureScreen(show); // Android: a password shown in clear stays out of screenshots and the recent-apps preview
  const [reason, setReason] = useState("");
  const [place, setPlace] = useState("");
  const [error, setError] = useState<SignErrorCode | null>(null);
  const [saved, setSaved] = useState<Saved[]>([]);
  const { busy, run } = useBusy();
  // The signing code (node-forge, ~300 KB) loads while the file and certificate are being chosen.
  useEffect(() => void import("../sign/sign").catch(() => {}), []);
  if (!file)
    return (
      <Pick
        label={t.choosePdf}
        multiple={false}
        onPicked={async (r) => {
          if (!r[0]) return;
          try {
            const signed = hasSignatures(await readShownOr(r[0]));
            setFile({ ref: r[0], name: await resolveName(r[0]), signed });
          } catch (e) {
            fail(e);
          }
        }}
      />
    );
  const chooseCert = async () => {
    try {
      const ref = await pickCertificate(isAndroid());
      if (!ref) return;
      setCert({ name: await resolveName(ref), bytes: await readDocument(ref) });
      setError(null);
    } catch (e) {
      fail(e);
    }
  };
  const ready = !!cert && pw.length > 0;
  const go = () =>
    ready &&
    run(async () => {
      setError(null);
      const { readIdentity, signPdf, SignError } = await import("../sign/sign");
      try {
        const id = readIdentity(cert.bytes, pw);
        const out = await signPdf(await readShownOr(file.ref), id, { reason: reason.trim() || undefined, location: place.trim() || undefined });
        setSaved([await saveOutput(out, suffixName(file.name, "signed"), folderOf(file.ref), "application/pdf")]);
        setPw("");
      } catch (e) {
        if (e instanceof SignError) setError(e.code);
        else throw e;
      }
    }, fail);
  const errorText = error && { "wrong-password": t.signWrongPassword, "unsupported-key": t.signUnsupportedKey, "bad-certificate": t.signBadCertificate, protected: t.signProtected, "too-large": t.signBadCertificate }[error];
  const text = (value: string, set: (v: string) => void, label: string) => (
    <label className="field">
      <span className="field-label">{label}</span>
      <span className="input-wrap">
        <input dir="auto" value={value} onChange={(e) => set(e.target.value)} />
      </span>
    </label>
  );
  return (
    <>
      <p className="tool-file">
        <span className="job-name"><FileName name={file.name} /></span>
      </p>
      <p className="settings-hint">{file.signed ? t.signAlreadySigned : t.signHint}</p>
      <div className="sign-cert">
        <button type="button" className="btn btn-ghost" onClick={chooseCert}>
          <FileKey size={ICON.sm} aria-hidden />
          {cert ? t.signOtherCertificate : t.signChooseCertificate}
        </button>
        {cert && (
          <span className="job-name">
            <FileName name={cert.name} />
          </span>
        )}
      </div>
      {cert && (
        <>
          <label className="field">
            <span className="field-label">{t.signPassword}</span>
            <span className="input-wrap">
              <input
                type={show ? "text" : "password"}
                dir="auto"
                autoComplete="off"
                value={pw}
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                onChange={(e) => {
                  setPw(e.target.value);
                  setError(null);
                }}
                onKeyDown={(e) => e.key === "Enter" && go()}
              />
            </span>
          </label>
          <button type="button" className="btn btn-ghost btn-sm protect-show" onClick={() => setShow((s) => !s)} aria-pressed={show}>
            {show ? <EyeOff size={ICON.sm} /> : <Eye size={ICON.sm} />}
            {show ? t.protectHide : t.protectShow}
          </button>
          {text(reason, setReason, t.signReason)}
          {text(place, setPlace, t.signLocation)}
        </>
      )}
      {errorText && (
        <p className="field-error" role="alert">
          {errorText}
        </p>
      )}
      <div className="convert-actions">
        <Results saved={saved} />
        <button className="btn btn-primary" disabled={busy || !ready} onClick={go}>
          {busy ? t.working : t.signBtn}
        </button>
      </div>
    </>
  );
}

/** The share saved by compressing counts up once, so the result gets a moment of attention. */
function SavedPct({ pct }: { pct: number }) {
  return <span className="count">{useCountUp(pct)}</span>;
}
