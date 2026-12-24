# Folio

> **NOTE:** this app was created entirely by claude, as a result of over 80 well-crafted prompts and several custom skills.

Folio is a PDF editor that runs in your browser, in one self-contained HTML file. Open a PDF, change it, and download it. Your files never leave your device.

**Folio is completely free:** no account, no subscription, no ads, and nothing added to your downloads.

Use it at **https://folio.polimorph.dev**, or run your own copy (below). The last line of the home page names the version and the commit the page was built from (for example "Folio v1.6.1 · 7c2e9d0"); that commit is the release's own ("Release vX: ..."), which is not the newest commit on GitHub.

## What it does

- **View:** smooth zoom (Ctrl+wheel, pinch, double-tap, or the Zoom tool), thumbnails, bookmarks, document properties, and Find across the whole document (Ctrl+F), which also finds the text you added and the words of your edits (not the text an edit replaced).
- **Annotate:** sticky notes with replies; highlight, underline and strikethrough; text boxes, the pen and an eraser (E; it rubs out where it passes or removes whole strokes, it also erases ink drawn with Chrome's or Opera's PDF pen, and a stylus's eraser end works too), shapes and arrows (click a tool again for its color, thickness and opacity, remembered; the pen can ignore fingers and draw with a stylus only); stamps (presets, your own text, or images); measurements of distance, perimeter and area at a scale you set (drag corners, add and remove them, type an exact length, snap to other objects, the page edge, text and the PDF's own lines with Ctrl to turn it off, labels that stay upright and snap back to their line, rounded lengths and fractions of an inch, and a scale you can set from any measurement). They're saved as real PDF comments that other viewers show.
- **Edit:** change the PDF's own text (keeping its font where it can) or add new text; place images and edit the ones already in the PDF (move, crop, flip, rotate, replace, fade); whiteout; links; crop pages; headers and footers with page and Bates numbers; watermarks; bring things forward or send them back, in front of or behind anything, the PDF's own images included (one stacking order per page, the same on screen and in the saved file). Shapes, lines, pen drawings, text boxes and stamps from Annotate can go behind too: they then become part of the page, and other PDF apps no longer list them as comments. Emoji and every script (Chinese, Arabic, Hebrew, Indic and more) are saved as they look on screen, as picture glyphs the text stays searchable in, in form fields too. Add your own fonts (TrueType, OpenType and collections), kept in your browser. Pasted objects, pictures and text land where your pointer is; Ctrl+Shift+V pastes in place.
- **Font matching:** editing a line of the PDF's text, Folio compares the line's letters with its fonts and picks the closest; More fonts… lists the five closest with percents and previews, and one choice can be used for all text in that font. Where the browser allows it, Search installed fonts… compares the fonts on your computer too.
- **Math:** write `$x^2$` (or `$$…$$` for a line of its own) in any text you add: Folio typesets it as LaTeX, shows it while you type, and saves it as sharp vector drawing whose text can still be searched and copied. It works offline once a document has its formulas; Settings has a switch.
- **Fill & Sign:** fill in a PDF's form; draw, type or upload your signature and initials, kept on your device; add the date, check marks, crosses and dots, and text anywhere on a form that has no fields.
- **Forms:** make fillable forms with text, multi-line, checkbox, radio, dropdown, signature and initials fields, and get a warning when required fields are empty.
- **Organize:** drag pages to reorder them; rotate, duplicate and delete; copy, cut and paste pages (Ctrl+C, X, V), within a document or into another open one; insert blank pages, other PDFs and images; extract pages, or split the document into several files.
- **Redact:** true redaction. Mark text or an area, or every result of a search; text and pictures under a mark are removed from the saved file, not just covered (line drawings are only hidden). Remove hidden information too.
- **OCR:** recognize the text in scans (33 languages) so you can select, search and copy it, and keep it in the saved file; straighten tilted scans.
- **Export:** download the PDF with your changes (flattened, or with real comments and form fields); protect it with a password (AES-256) and limits on printing, changing and copying; shrink its pictures to make it smaller, or flatten every page into a picture (Download options); print; save pages as images, the text as a .txt file, or every image in a zip.
- **Your documents:** several documents open at once in tabs, each kept in your browser as you work and reopened as you left it; a home page with search, pinning and how much space they use; Images to PDF; one-file backup and restore.
- **A tour:** a tutorial PDF with something to try on every page. Open it from the home page.

Press **?** in Folio for every keyboard shortcut, and Ctrl+, for Settings: themes in eight palettes (light and dark), autosave, how long documents are kept, and more.

## Your files stay yours

Folio has no upload and no processing on a server: PDFs are opened, changed and saved inside your browser. The documents you keep live in your browser's own storage on your device; Settings › Delete all data removes everything Folio stored.

Found a problem or have an idea? **Send feedback** is on the home page. It sends only what you type, plus technical details (browser, window size, recent errors) if you tick the box. Never your documents.

## Browsers

Folio is made for Chromium browsers (Chrome, Edge, Opera) on a computer, and works with touch screens and pens. Firefox and Safari should work but are tested less. A few features need a secure page (HTTPS, or localhost): password protection, copying images to the clipboard, and asking the browser to keep Folio's storage.

## Coming in version 2.0

[docs/roadmap.md](docs/roadmap.md) has the plan, version by version.

## Running your own copy

Folio is a single HTML file, so any web server will do. The root `folio.html` is the latest release, ready to serve as it is. To build from the sources (on Windows, use Git Bash; you need Node and Python):

```bash
bash build.sh                        # writes dist/folio.html
python -m http.server 8000 -d dist   # then open http://localhost:8000/folio.html
```

To run Folio with its feedback service in Docker, as on the homelab, see [deploy/README.md](deploy/README.md).

## For developers

- [CLAUDE.md](CLAUDE.md): how the project is built, tested and worked on.
- [docs/](docs/): what works and the known gaps (status.md), the decisions behind it, the data model, how to extend Folio, and notes on how things work.
- The app is `src/*.js` and `src/head.html`, joined by `build.sh` in a fixed order: no framework, no bundler, no npm packages at run time.
- Tests: `python tests/run_unit_tests.py` (unit), `node tests/server/test.js` (the feedback service), and a Playwright suite in `tests/browser/` that drives the built page and checks the PDFs it saves.
- Folio was built in eight stages in claude.ai; since December 2026 the work continues in Claude Code.

## Built with

- [PDF.js](https://mozilla.github.io/pdf.js/) 3.11.174 (Apache 2.0) renders PDFs.
- [pdf-lib](https://pdf-lib.js.org/) 1.17.1 (MIT) writes them.
- [tesseract.js](https://tesseract.projectnaptha.com/) 7.0.0 (Apache 2.0) recognizes text.
- Fonts: IBM Plex Sans for the interface; Arimo, Tinos and Cousine for text; Carlito and Caladea, bundled, as look-alikes of Calibri and Cambria; Dancing Script, Great Vibes and Caveat for typed signatures. All under the SIL Open Font License or Apache 2.0.
