// Tagged PDFs carry their structure (headings, paragraphs, lists, tables, figures with alt text)
// in a structure tree. This turns pdf.js's copy of it into an invisible accessibility tree over the
// page's text layer: each node gets its ARIA role and "owns" the text spans it covers, so a screen
// reader (TalkBack, Narrator, VoiceOver) reads the page as headings and paragraphs in their order.
// Untagged files have no tree and are read from the text layer as before.

/** A node of pdf.js's `getStructTree()`: a structure element, or a piece of the page's content. */
export type StructNode = { role?: string; alt?: string; lang?: string; children?: StructNode[]; type?: string; id?: string };

type Aria = { role?: string; level?: number };

/** The ARIA role for a PDF structure role (null: no role of its own, its children still count). */
export function ariaFor(role: string): Aria | null {
  const h = /^H([1-6])$/.exec(role);
  if (h) return { role: "heading", level: Number(h[1]) };
  switch (role) {
    case "H":
    case "Title":
      return { role: "heading", level: 1 };
    case "P":
    case "BlockQuote":
    case "Caption":
      return { role: "paragraph" };
    case "L":
      return { role: "list" };
    case "LI":
      return { role: "listitem" };
    case "Table":
      return { role: "table" };
    case "TR":
      return { role: "row" };
    case "TH":
      return { role: "columnheader" };
    case "TD":
      return { role: "cell" };
    case "Figure":
    case "Formula":
      return { role: "figure" };
    case "Link":
      return { role: "link" };
    case "Note":
    case "FENote":
      return { role: "note" };
    default:
      return null; // Document, Part, Sect, Div, Span, NonStruct…: groups only
  }
}

/**
 * The accessibility tree for `root` (its children), or null when it holds nothing to read.
 * `exists(id)`: whether the text layer has a span with that id (content we can't point at is skipped).
 */
export function buildStructTree(root: StructNode, doc: Document, exists: (id: string) => boolean): HTMLElement | null {
  let any = false;
  const walk = (node: StructNode, into: HTMLElement) => {
    if (node.type === "content" || node.type === "object" || node.type === "annotation") {
      if (node.id && exists(node.id)) {
        const own = doc.createElement("span");
        own.setAttribute("aria-owns", node.id);
        into.append(own);
        any = true;
      }
      return;
    }
    const aria = node.role ? ariaFor(node.role) : null;
    let el = into;
    if (aria || node.alt || node.lang) {
      el = doc.createElement("span");
      if (aria?.role) el.setAttribute("role", aria.role);
      if (aria?.level) el.setAttribute("aria-level", String(aria.level));
      if (node.lang) el.setAttribute("lang", node.lang);
      if (node.alt) {
        // A figure is read by its alt text, not by any text drawn inside it.
        if (aria?.role === "figure") el.setAttribute("role", "img");
        el.setAttribute("aria-label", node.alt);
        any = true;
      }
      into.append(el);
    }
    if (!(node.alt && aria?.role === "figure")) for (const c of node.children ?? []) walk(c, el);
  };
  const top = doc.createElement("div");
  top.className = "struct-tree";
  for (const c of root.children ?? []) walk(c, top);
  return any ? top : null;
}
