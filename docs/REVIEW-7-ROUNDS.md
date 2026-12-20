# Seven rounds of tool quality (2026-12-20)

The user asked for seven rounds of review and improvement of features that already exist, each tool
looked up on the web (Acrobat, iLovePDF, PDF24, Stirling-PDF, Sejda, Tesseract/ocrmypdf, Microsoft
Lens, Adobe Scan) to see what a good version of it does. One round, one release.

| Round | Area | Release |
|---|---|---|
| 1 | Merge, split, organize, compress | v0.8.1 |
| 2 | Page numbers, header and footer, watermark | v0.8.2 |
| 3 | Crop, page layout, pictures (extract, to PDF) | |
| 4 | OCR, scanning, scan cleanup, grayscale | |
| 5 | Compare, password, repair, accessibility, hidden details | |
| 6 | Reader | |
| 7 | Editor, converter, Notes and Docs | |

## Round 1: merge, split, organize, compress

What the references do: Acrobat's merge adds a bookmark per file and keeps each file's own;
PDFsam and Sejda take a page range per file; print shops ask for each document to start on a
front side. Acrobat's optimizer starts with an audit of where the space goes, sizes pictures by
dpi for the output (screen ~100, e-book ~150, print ~300), and discards thumbnails, private
editor data and unused objects (pypdf's "remove orphans"). File managers pick with Shift+click.

- [x] Merge keeps each file's table of contents (`readOutline`: explicit, named and GoTo targets).
- [x] Merge adds a bookmark per file, with its contents under it (`mergeOutlines`, option, remembered).
- [x] Merge takes a page range per file ("1-3, 7"); a chapter on a page left out is dropped.
- [x] Merge can start each file on a front side (a blank page after odd counts, its last page's size).
- [x] Merge sorts the list by name (numbers in order: 2 before 10).
- [x] Merge's file rows were unstyled when Tools was opened before Convert (convert.css loaded with it).
- [x] Compress sizes pictures by dpi for the file's largest page (`maxDimFor`): slides get less, posters more.
- [x] Compress shows where the bytes are (pictures, fonts, the rest) and says when it will save little.
- [x] Compress removes thumbnails, editors' private data and XMP on pictures (option, remembered).
- [x] Compress drops objects nothing points to (`dropUnreachable`), always.
- [x] Organize: Select menu (all, none, odd, even, invert) and Shift+click for a run of pages.
- [x] Organize: duplicate the selected pages (each copy next to its page).
- [x] Organize: reverse the order of the selected pages, or of all.

## Round 2: page numbers, header and footer, watermark

What the references do: Acrobat's header and footer take a date and the file's name, six places
(left, centre, right, top and bottom), a font size, and a page range; books put numbers on the
outer edge. PDF24 and Acrobat tile a watermark across the page, set its size, and can put it behind
the page's content ("appearance: behind page") on a page range.

- [x] Page numbers: top or bottom, three sizes, two more styles ("Page 1", "- 1 -").
- [x] Page numbers, header and footer, watermark: a "Pages" box (blank is all; "1-3, 8").
- [x] Header and footer: {date} and {file}, with buttons that add to the line last typed in.
- [x] Header and footer: the outer edge (right on odd pages, left on even, whatever the text's direction).
- [x] Header and footer: Arabic-Indic digits (١، ٢، ٣) for the numbers it fills in.
- [x] Header and footer: a preview of page 1's line.
- [x] Watermark: once in the middle, or tiled across the page along the words' own direction
      (`tileAlong`: a gap after every word, so long words never run together).
- [x] Watermark: three sizes; the preview shows the tiles and the size.
- [x] Watermark: behind the page's text (a hint says scans hide it).
