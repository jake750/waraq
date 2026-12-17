# ورق: إصلاحات الأداء (FIX-PERFORMANCE)

Runtime efficiency under load: large PDFs, scrolling, canvas memory, workers, re-renders, leaks,
big conversions and tools. Batches of 20, each shipped in a release. Each item says what changed,
where, and the gain (measured, or reasoned from the code path).

## Batch 1

1. **Search scan no longer evicts the pages on screen.** `pageLayout` (`src/text/search.ts`) called
   `page.cleanup()` on every page it read, including the ones the reader was showing, so the next
   zoom of a visible page parsed it again. New `cleanupIfIdle()` / `isLeased()` in
   `src/reader/pageLease.ts` free a visited page only when no lease holds it.
2. **`hasText` frees what it parses** (`src/pdf/openPdf.ts`): the first pages stayed parsed until the
   document closed. (`looksScanned` now reads the cached page text, from the speed batch.)
3. **Comments walks free each page** (`documentComments`, `hasComments` in `src/reader/comments.ts`):
   opening the Comments tab or checking "Print without comments" (up to 400 pages) kept every page's
   parsed content and annotations alive until close; now each idle page is freed after its visit.
4. **Printing leaves the reader's on-screen pages parsed** (`src/reader/print.ts`): it cleaned every
   page unconditionally, so after printing the pages in view re-parsed on the next zoom.
5. **Recent-list thumbnail borrows page 1 through a lease** (`src/shell/thumb.ts`): page 1 was never
   cleaned (to avoid breaking the reader's render); a lease now frees it 4 s later unless the reader holds it.
6. **OCR's "has text?" probe frees each page** (`src/ocr/ocr.ts`): it walked the whole document
   before reading and kept every page parsed until the end.
7. **Snapshot draws only the chosen part** (`renderPart`, `src/reader/snapPart.ts`): it drew the whole
   page at the snapshot scale (up to 40 MP, ~160 MB of RGBA) and then cut the part out. Now the page
   is drawn shifted into a canvas the size of the part (`partPixels`), and that canvas is freed after
   encoding. A quarter-page snapshot costs about a quarter of the memory and drawing time.
8. **Current page while scrolling: binary search** (`rowIndexAt`, `src/reader/layout.ts`; used by
   `Reader.onScroll` and `rowAt`). Each scroll event walked every row from the top: O(n) per event,
   ~2000 steps per event deep in a 2000-page book; now ~11.
9. **Page → row lookup is a map** (`rowIndex`, `Reader.tsx`): `rowOf` ran `findIndex` + `includes`
   over all rows and is called 5–7 times per render and in `goTo`; now O(1).
10. **Pages on screen stop re-rendering on every page turn** (`Reader.tsx`): `PageView` is `memo`, but
    got a new `onGoTo` arrow each render, so every scroll that changed the current page re-rendered
    every mounted page. A stable `onPageLink` reads the latest state through a ref.
11. **Search highlights built incrementally** (`pageHits`, `src/reader/highlight.ts`; `ReaderScreen`):
    each batch of 10 scanned pages rebuilt the rectangles of every hit so far (O(pages × hits)) and
    gave every page a new array, so the pages on screen rebuilt their highlight DOM each batch. Pages
    whose hits did not change now keep the same array; stepping to the next hit outlines only its page's hits.
12. **Folded page text cached between queries; offsets in a `Uint32Array`** (`fold`/`FoldCache`,
    `src/text/search.ts`): every key typed re-folded every page of the book character by character.
    The fold of each page is kept (one folding mode at a time) and its offset map takes 4 bytes per
    char instead of a JS number array (8+).
13. **No needless copies of whole files into pdf.js** (`openPdf(..., { owned: true })`): Recent-files
    search, the print-without-comments copy and Merge's page counts hand their throw-away bytes over
    instead of copying them; OCR, rasterize, the accessibility check and the editor called
    `openPdf(bytes.slice())`, which copied twice (openPdf copies already).
14. **Merge counts pages one file at a time** (`Merge`, `ToolsScreen.tsx`): picking 20 large files
    read and opened all of them at once (each held twice); now one is in memory at a time.
15. **Compress: duplicate-stream check is a plain loop** (`sameBytes`, `src/tools/compress.ts`):
    `Array.prototype.every` called a closure per byte of every candidate twin (fonts, images of MBs);
    the group list is pushed to instead of re-spread for each stream.
16. **Compress: lossless images to RGBA one word per pixel, no bitmap copy at full size**
    (`toRgba`, `encodePixels`): the per-channel loop with a branch per channel is replaced by one
    32-bit write per pixel, and an image kept at its size goes into the canvas with `putImageData`
    instead of through an extra `ImageBitmap` copy.
17. **Night/sepia recolouring uses two workers where there are ≥ 4 cores** (`nightLanes`,
    `src/reader/night.ts`): two pages on screen (spread view, a page boundary) were recoloured one
    after the other in a single worker; each job now goes to the least busy of two.
18. **Thumbnails jump, not glide, to a far page** (`Thumbnails.tsx`): a smooth scroll from page 1 to
    page 900 swept past every thumbnail between, and each one started drawing its page as it passed.
19. **Accessibility check frees each page it reads** (`A11yTool`): up to 300 pages stayed parsed until the end.
20. **A page's text content is let go once its text layer is built** (`PageView.tsx`): the full
    `getTextContent` result (every glyph run, marked content) stayed referenced for as long as the
    page was mounted, though the built layer is only rescaled afterwards.
