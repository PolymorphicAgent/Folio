# Folio: hosting rules, libraries and the container

## The published page

- **External scripts** load only from `https://cdnjs.cloudflare.com` (preferred), `https://cdn.jsdelivr.net/npm/`, `https://cdn.tailwindcss.com` and `https://code.jquery.com`, using UMD builds with exact versions.
- **Stylesheets and fonts:** stylesheets only from `fonts.googleapis.com`; font files from `fonts.gstatic.com`.
- **No other network requests.** That includes fetching fonts from JS.
- **Browser storage works:** localStorage and IndexedDB, each wrapped in try/catch.
- **No native dialogs:** never use `alert`, `confirm` or `prompt`; use `Dialog`.
- **Runtime capability types:** `runtime-types/*.d.ts` (from the user's original upload) describe what a published page can ask for (`downloads`, `db`, `files`, `assets`, `user` and more). Folio uses only `downloads`. They're a reference: before using any capability, call the Artifact tool's `capabilities` action for the current contract.
- **Downloads** must use the runtime `downloads` capability, because plain download links do nothing inside a published page. `Save.file(blob, name)` (fillsign.js) does this: `await window.claude.use('downloads')`, then `save({filename, data})`, where the viewer confirms (`declined` is not an error). Without `window.claude` (a copy opened elsewhere, like the user's local testing) it uses an ordinary download link. Allowed extensions include png, jpg, pdf, zip, csv, json, txt and svg. Use `Save.file` for all stage 4 export.
- **PDF.js 3.11.174** (`pdf.min.js` from cdnjs) runs through one shared `PDFWorker` (`pdfWorker()` in viewer.js). It uses a real background worker when the page allows one and falls back to the main thread automatically. The console logs which mode it's in. **Don't** add a `<script>` tag for `pdf.worker.min.js`: that forces main-thread mode and caused the zoom lag.
- **Planned libraries** (verify the URLs before relying on them):
  - pdf-lib 1.17.1, in use since stage 4 part 2: loaded on the first save from cdnjs (`https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js`, verified on cdnjs.com), falling back to jsdelivr. Folio writes zips itself (`zipStore`), so JSZip isn't needed.
  - (`@pdf-lib/fontkit` was planned for custom fonts but isn't used: Folio embeds its bundled twins itself.)
  - IndexedDB `folio-docs` (stage 7) keeps documents, per browser and per address Folio is served from; it works in the artifact's frame too.
  - tesseract.js 7.0.0 (stage 6), from jsDelivr: the script `tesseract.js@7.0.0/dist/tesseract.min.js`, its worker `dist/worker.min.js` and core `tesseract.js-core@7.0.0`, all loaded as scripts, which the hosting rules allow; and the language data `@tesseract.js-data/<lang>/4.0.0_best_int/<lang>.traineddata.gz`, fetched, which the rules probably block in the published page (Folio then asks for the file once). The user confirmed the page may fetch them.

## The container

- `node`, Python with Pillow and reportlab, Playwright with Chromium (`/opt/pw-browsers`) and a global `pdfjs-dist` 5.x are available; that's all the browser test needs.
- Also available: **pdf-lib 1.17.1**, the exact planned version (`$(npm root -g)/pdf-lib/dist/pdf-lib.min.js`; the smoke test routes the CDN URL to it with `page.route`), fontTools, the Carlito and Caladea fonts (metric twins of Calibri and Cambria) with Liberation, DejaVu and others in `/usr/share/fonts`, and the native `tesseract` binary. Python also has pikepdf and pypdfium2, which `tests/browser/check_pdf.py` uses to inspect saved files. There is no `@pdf-lib/fontkit` here, and Folio doesn't need it: its bundled twin fonts are embedded by its own TrueType embedder (`PdfWriter.twinsDone`).
- The tests use fonts from the container: DejaVu (`/usr/share/fonts/truetype/dejavu`), Latin Modern (`/usr/share/texmf/fonts/opentype/public/lm`, CFF outlines keyed by glyph names) and GNU Unifont (`/usr/share/fonts/opentype/unifont`, CID-keyed CFF); fontTools builds the test collections (.ttc, .otc).
- Bash has no network access, so no npm installs.
- Background processes don't survive between tool calls. Start servers inside the same command, as `run.sh` does.
- Use explicit loops, not `{a,b}` brace expansion.

## Self-hosting (the user's plan)

Folio will live on the user's homelab (decisions.md), not as a Claude artifact; the artifact stays where each part is published for testing, so the code must keep working under the rules above too. On the homelab they don't apply: the OCR language data downloads, and downloads go through ordinary links (`Save.file` falls back to them without `window.claude`). Serve it over HTTPS (or localhost): some browser features work only in a secure context, among them `crypto.subtle` (password protection since stage 7 part 6a: without it, Protect says so and downloads aren't encrypted), writing images to the clipboard, and `navigator.storage.persist` (stage 7 part 3); IndexedDB and the rest work either way.

## Folio and its feedback service on the homelab (stage 8 parts 3a and 3b)

`server/feedback.js` serves Folio and is the backend for its feedback form: one file, Node 18 or later, no dependencies. `deploy/` runs it in Docker beside Navidrome (deploy/README.md has the setup, updating and a test checklist): Folio at folio.polimorph.dev through the Cloudflare Tunnel (host port 8383), the panel on the LAN only (8384).

Folio sends feedback when `folio.config.json` beside folio.html names the service; the service makes that file itself (`{"feedback": {"url": "api/feedback", "contact": CONTACT}}`). For a copy of Folio served elsewhere, write the file by hand (`url` a path on that server or a full http(s) address) and set `ALLOW_ORIGINS` on the service. Without the file, as in the artifact, the form copies or downloads reports. Settings are environment variables (`deploy/folio/.env.example`):

- **Ports:** `PORT` (8080) serves Folio, `POST /api/feedback` and `GET /health`; `PANEL_PORT` (8081) is the panel. `BIND_HOST` and `PANEL_BIND_HOST` (0.0.0.0) are the addresses they listen on.
- **Folio:** `SITE_DIR` (the image's /app/site) holds folio.html, served at / (gzipped, with an ETag, read again when it changes); `CONTACT` ends the form's "Reports go to …".
- **The panel:** `PANEL_KEY`, its access key: a sign-in page sets a cookie for 30 days, and scripts can send the key as `Authorization: Bearer`. Without one the panel is open to the whole network. It searches every field ("quoted words" stay together), sorts newest or oldest first, problems first or ideas first, shows 10, 25 or 50 a page with page buttons, and marks done, reopens and deletes; `GET /api/reports` gives every report as JSON.
- **Data:** `DATA_DIR` (/app/data) holds `reports.jsonl`, one report per line; it must be writable by the container's user (1000).
- **Addresses:** `CLIENT_IP_HEADER` (behind Cloudflare, `cf-connecting-ip`) or `TRUST_PROXY` (how many proxies are in front, read from X-Forwarded-For), so the rate limits see each reporter's address.
- **Another origin:** `ALLOW_ORIGINS` (comma-separated, or `*`) when a page on another address posts to the service; not needed when the service serves Folio.
- **Limits:** `RATE_MAX` (5) per `RATE_MINUTES` (10) and `DAY_MAX` (20) a day per address; `HOUR_MAX` (100) an hour from everyone; `MAX_BYTES` (65536) a report; `MAX_REPORTS` (5000) kept; `MIN_SECONDS` (3), how long the form must have been open (sooner, or a filled-in hidden field, and the report is dropped while answered as kept). The panel's sign-in allows 10 tries in 10 minutes per address.
- **Keeping:** `KEEP_DONE_DAYS` (30) after a report is marked done; `KEEP_DAYS` (365) at most.
- **Notifications:** `NTFY_SERVER` (https://ntfy.sh) and `NTFY_TOPIC`, or a whole `NTFY_URL`; `NTFY_TOKEN` if the topic needs one; `NTFY_CLICK`, what tapping a notification opens; `NTFY_FIRST_LINE` (yes): the report's first line as well as its kind. Never the email or the details.
