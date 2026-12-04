# Folio: hosting rules, libraries and the container

## Where Folio runs, and what it may load

Since December 2026 Folio is a normal web page: the user's homelab over HTTPS (folio.polimorph.dev, below) and localhost for development. The claude.ai artifact where stages 1 to 8 were published is retired, so new features needn't fit its sandbox; the code that served it (the `window.claude` path in `Save.file`) stays.

- **Scripts** load from `https://cdnjs.cloudflare.com` (preferred) or `https://cdn.jsdelivr.net/npm/`, as UMD builds at exact versions, when a feature first needs them (pdf-lib on the first save, tesseract.js on the first recognition).
- **Network:** besides those CDNs, only Google Fonts (stylesheets from `fonts.googleapis.com`, font files from `fonts.gstatic.com`) and Folio's own server (`folio.config.json` and the feedback form). No analytics or tracking, and documents never leave the device. Prefer what works offline where it costs nothing.
- **A secure context** (HTTPS or localhost) is needed for password protection (`crypto.subtle`), writing images to the clipboard, `navigator.storage.persist` and Local Font Access. Check for it and say plainly when a feature can't run; IndexedDB and the rest work either way.
- **Browser storage:** localStorage and IndexedDB, each wrapped in try/catch. IndexedDB `folio-docs` (stage 7) keeps documents, per browser and per address Folio is served from.
- **No native dialogs:** never use `alert`, `confirm` or `prompt`; use `Dialog`.
- **Downloads** go through `Save.file(blob, name)` (fillsign.js): an ordinary download link, or, where `window.claude` exists (the old artifact), the runtime's `downloads` capability, where the viewer confirms (`declined` is not an error).
- **PDF.js 3.11.174** (`pdf.min.js` from cdnjs) runs through one shared `PDFWorker` (`pdfWorker()` in viewer.js). It uses a real background worker when the page allows one and falls back to the main thread automatically. The console logs which mode it's in. **Don't** add a `<script>` tag for `pdf.worker.min.js`: that forces main-thread mode and caused the zoom lag.
- **Libraries:**
  - pdf-lib 1.17.1, loaded on the first save from cdnjs (`https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js`), falling back to jsDelivr. Folio writes zips itself (`zipStore`), so JSZip isn't needed. `@pdf-lib/fontkit` isn't used: Folio embeds fonts with its own TrueType embedder.
  - tesseract.js 7.0.0 (stage 6), from jsDelivr: the script `tesseract.js@7.0.0/dist/tesseract.min.js`, its worker `dist/worker.min.js` and core `tesseract.js-core@7.0.0`, and the language data `@tesseract.js-data/<lang>/4.0.0_best_int/<lang>.traineddata.gz` (fetched; where a download fails, Folio asks for the file once).
- **`runtime-types/*.d.ts`** describe the artifact runtime's capabilities (from the user's original upload); reference only now.

## The claude.ai container (until December 2026)

The tests were written for this Linux container; v1.1.0 ports them to Windows (docs/testing.md then describes the new setup). What it had:


- `node`, Python with Pillow and reportlab, Playwright with Chromium (`/opt/pw-browsers`) and a global `pdfjs-dist` 5.x are available; that's all the browser test needs.
- Also available: **pdf-lib 1.17.1**, the exact planned version (`$(npm root -g)/pdf-lib/dist/pdf-lib.min.js`; the smoke test routes the CDN URL to it with `page.route`), fontTools, the Carlito and Caladea fonts (metric twins of Calibri and Cambria) with Liberation, DejaVu and others in `/usr/share/fonts`, and the native `tesseract` binary. Python also has pikepdf and pypdfium2, which `tests/browser/check_pdf.py` uses to inspect saved files. There is no `@pdf-lib/fontkit` here, and Folio doesn't need it: its bundled twin fonts are embedded by its own TrueType embedder (`PdfWriter.twinsDone`).
- The tests use fonts from the container: DejaVu (`/usr/share/fonts/truetype/dejavu`), Latin Modern (`/usr/share/texmf/fonts/opentype/public/lm`, CFF outlines keyed by glyph names) and GNU Unifont (`/usr/share/fonts/opentype/unifont`, CID-keyed CFF); fontTools builds the test collections (.ttc, .otc).
- Bash has no network access, so no npm installs.
- Background processes don't survive between tool calls. Start servers inside the same command, as `run.sh` does.
- Use explicit loops, not `{a,b}` brace expansion.

## Folio and its feedback service on the homelab (stage 8 parts 3a and 3b)

`server/feedback.js` serves Folio and is the backend for its feedback form: one file, Node 18 or later, no dependencies. `deploy/` runs it in Docker beside Navidrome (deploy/README.md has the setup, updating and a test checklist): The served page can't be framed (`X-Frame-Options: DENY`, `frame-ancestors 'none'`). Folio at folio.polimorph.dev through the Cloudflare Tunnel (host port 8383), the panel on the LAN only (8384).

Folio sends feedback when `folio.config.json` beside folio.html names the service; the service makes that file itself (`{"feedback": {"url": "api/feedback", "contact": CONTACT}}`). For a copy of Folio served elsewhere, write the file by hand (`url` a path on that server or a full http(s) address) and set `ALLOW_ORIGINS` on the service. Without the file, as in the artifact, the form copies or downloads reports. Settings are environment variables (`deploy/.env.example`):

- **Ports:** `PORT` (8080) serves Folio, `POST /api/feedback` and `GET /health`; `PANEL_PORT` (8081) is the panel. `BIND_HOST` and `PANEL_BIND_HOST` (0.0.0.0) are the addresses they listen on.
- **Folio:** `SITE_DIR` (the image's /app/site) holds folio.html, served at / (gzipped, with an ETag, read again when it changes); `CONTACT` ends the form's "Reports go to …".
- **The panel:** `PANEL_KEY`, its access key: a sign-in gives a random session token (a cookie for 30 days, `Secure` when the request came over HTTPS), which the server remembers and Sign out revokes; a restart signs everyone out. Scripts can send the key as `Authorization: Bearer`; wrong keys sent that way count against the sign-in limit. The placeholder `change-me` is refused (the panel answers 503 and the log says so; Folio itself is still served) and a key under 16 characters is warned about in the log. Without a key the panel is open to the whole network. It searches every field ("quoted words" stay together), sorts newest or oldest first, problems first or ideas first, shows 10, 25 or 50 a page with page buttons, and marks done, reopens and deletes; `GET /api/reports` gives every report as JSON.
- **Data:** `DATA_DIR` (/app/data) holds `reports.jsonl`, one report per line, and `reports.bad.jsonl`, where lines that couldn't be read are moved at start (a half-written last line is repaired); it must be writable by the container's user (1000).
- **Addresses:** `CLIENT_IP_HEADER` (behind Cloudflare, `cf-connecting-ip`) or `TRUST_PROXY` (how many proxies are in front, read from X-Forwarded-For), so the rate limits see each reporter's address. Those are believed only when the connection comes from `TRUSTED_PROXIES` (comma-separated addresses and ranges; default `127.0.0.0/8,::1,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16,fc00::/7`, which covers the tunnel arriving through Docker; `none` trusts no one); from anywhere else the header is ignored. In a list of addresses the client is the first one from the right that isn't a trusted proxy, never simply the leftmost. IPv6 addresses are limited per /64. `LOG_CLIENTS=1` logs each report's socket address and the address it was counted as, to check this (off by default; nothing else about requests is logged).
- **Another origin:** `ALLOW_ORIGINS` (comma-separated, or `*`) when a page on another address posts to the service; not needed when the service serves Folio.
- **Limits:** `RATE_MAX` (5) per `RATE_MINUTES` (10) and `DAY_MAX` (20) a day per address; `HOUR_MAX` (100) an hour from everyone; `MAX_BYTES` (65536) a report; `MAX_REPORTS` (5000) kept (when full, the oldest report marked done goes to make room; with none done, reports are refused with 503; ntfy says so, at most once an hour); `MIN_SECONDS` (3), how long the form must have been open (sooner, or a filled-in hidden field, and the report is dropped while answered as kept). The panel's sign-in allows 10 tries in 10 minutes per address.
- **Keeping:** `KEEP_DONE_DAYS` (30) after a report is marked done; `KEEP_DAYS` (365) at most.
- **Notifications:** `NTFY_SERVER` (https://ntfy.sh) and `NTFY_TOPIC`, or a whole `NTFY_URL`; `NTFY_TOKEN` if the topic needs one; `NTFY_CLICK`, what tapping a notification opens; `NTFY_FIRST_LINE` (yes): the report's first line as well as its kind. Never the email or the details.
