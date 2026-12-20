# Seven rounds of tool quality (2026-12-20)

The user asked for seven rounds of review and improvement of features that already exist, each tool
looked up on the web (Acrobat, iLovePDF, PDF24, Stirling-PDF, Sejda, Tesseract/ocrmypdf, Microsoft
Lens, Adobe Scan) to see what a good version of it does. One round, one release.

| Round | Area | Release |
|---|---|---|
| 1 | Merge, split, organize, compress | v0.8.1 |
| 2 | Page numbers, header and footer, watermark | v0.8.2 |
| 3 | Crop, page layout, pictures (extract, to PDF) | v0.8.3 |
| 4 | OCR, scanning, scan cleanup, grayscale | v0.8.4 |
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

## Round 3: crop, page layout, pictures

What the references do: Acrobat's crop sets each side on its own, applies to a page range, and
"Remove white margins"; book tools give every page the same crop so pages stay one size. Print
dialogs put 2, 4, 6 or 9 pages on real paper (turned to suit) with an optional page border.
Sejda and img2pdf turn the paper with each picture ("auto orientation"). Extractors name pictures
by page, take a page range, and skip a logo repeated on every page.

- [x] Crop: "each side" with its own amount for top, bottom, left and right.
- [x] Crop: "the same size on every page" for the automatic crop (`sameMargins`: each side's smallest).
- [x] Crop: a pages box, and a preview that steps through the pages (each with its own crop).
- [x] Crop: the chosen kind and same-size choice are remembered.
- [x] Layout: 2, 4, 6 or 9 pages a sheet (`gridFor`: the grid and the sheet's direction follow the pages).
- [x] Layout: sheets on A4, A5 or Letter paper, or the size of the pages put together.
- [x] Layout: a thin frame round each page; landscape pages two a sheet are stacked, not shrunk side by side.
- [x] Layout: the last choices come back.
- [x] Pictures to PDF: the paper turns with each picture (a wide photo gets a landscape page).
- [x] Extract pictures: a picture stored more than once is taken once (and said).
- [x] Extract pictures: named by page ("report - p3-1.jpg"), and a pages box.

## Round 4: OCR, scanning, scan cleanup

What the references do: Tesseract's own guide asks for 300 dpi or more, straight lines ("deskew
almost always improves accuracy", ocrmypdf), and adaptive binarisation where the paper's light is
uneven; it suggests reading one script when only one is there. ocrmypdf and Acrobat take a page
range and can give the text as a sidecar file. Scan cleaners (ScanTailor, Acrobat's "enhance
scans") remove the dark band a scanner leaves round the paper and drop blank sides.

- [x] OCR reads at 300 dpi (was 250).
- [x] OCR straightens a tilted page before reading and puts each line back where it sits (`unturnLine`);
      a page tilted 4° read 42 of 42 words.
- [x] OCR evens out shadows and uneven light first (the scanner's `enhance`, then the levels).
- [x] OCR languages: Arabic and English, Arabic only, or English only (remembered).
- [x] OCR: a pages box; the progress counts only the pages chosen.
- [x] OCR: the text can also be saved as a text file, page by page.
- [x] Scan cleanup: clear the dark edges a scanner leaves (`clearEdges`: only near the edge, never the text).
- [x] Scan cleanup: leave out blank pages (`isBlank`), and say how many.
- [x] Scan cleanup: its choices are remembered.

## Round 5: hidden details, password, accessibility (part 1)

References: Acrobat's "Remove hidden information" lists what it found (details, attached files,
comments, links, bookmarks) with a box for each; its password dialog offers printing at low
resolution (150 dpi); its accessibility check asks for bookmarks in long files and for Tab order to
follow the structure, and flags protection that keeps assistive technology out.

- [x] Hidden details: the file is looked at first, and each kind found is listed with its count and a box.
- [x] Hidden details: comments, links and bookmarks can be taken out too (off by default); choices remembered.
- [x] Hidden details: page thumbnails go with the details.
- [x] Password: printing only at low resolution.
- [x] Password: "Suggest a strong password" (secure random, no look-alike letters), shown with a word on keeping it.
- [x] Accessibility: bookmarks in files of 21 pages or more, Tab order (fixed in the copy), protection that keeps screen readers out.
- [ ] Compare: filters by kind and swapping the files (`changeKind`/`countKinds` are in; the screen is not yet).
