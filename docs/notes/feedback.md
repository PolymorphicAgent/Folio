# Feedback: the backends compared, and the plan (stage 8)

Stage 8 part 1, researched October 11, 2026. **Checked** facts came from the projects' docs, READMEs or listings that day; **unverified** ones are from Claude's earlier knowledge: confirm them in the part that relies on them.

## What decided it

- **No accounts for reporters, and no secret in the page.** Folio is one static file, so anything it carries (an API key, a bot token) is readable by anyone who opens it. The backend must accept anonymous writes and limit them itself; otherwise a relay is needed, which is more code to write, host and keep patched.
- **Reports are private.** They can hold an email address, steps and technical details, and one person triages them, so a public voting board is the wrong shape.
- **Small and maintained:** one or two containers beside Folio's, little memory, few parts to update. It faces the internet, so an abandoned project is out.
- **The published artifact can't post anywhere** (hosting.md: no requests to other sites). There the form copies or downloads the report; posting is for the homelab.

## The candidates

| | Reporters need accounts? | Setup | Storage | Moderation | Spam protection | Notifications | Privacy | State |
|---|---|---|---|---|---|---|---|---|
| **PocketBase** (added: a general backend, not a feedback product) | No: a collection whose Create rule is empty (anyone, guests too) and whose List, View, Update and Delete rules are locked (superusers only) (checked) | One Go binary with its REST API and admin UI built in (checked); v0.36.2, pre-1.0, so pin a version (checked); no official image, its docs give a minimal Dockerfile (unverified) | One SQLite file in a volume; backups built in (unverified) | Private: browse, filter and delete in the admin UI; add a status field | Built-in rate limiter with rules per route (checked); field limits in the collection; a honeypot and a time check in a JS hook | A hook on create: push via ntfy, or email through its SMTP settings | Nothing leaves the homelab; keep request logs short | Active |
| **Formbricks** | No: anonymous responses through the public client API its widget uses (unverified) | Compose: the app and Postgres, and since v4 Redis and S3-compatible storage are mandatory (checked); at least 1 vCPU, 2 GB RAM, 8 GB disk, HTTPS required (checked) | Postgres and an S3 bucket | Private responses dashboard: filters, tags, notes, export (unverified) | Rate limits on public endpoints; its captcha option was Google reCAPTCHA under the enterprise license (unverified) | Email per response, webhooks, integrations (unverified) | Self-hosted; AGPL core, some features need an enterprise license (checked) | Active |
| **GlitchTip** (crash reports) | No: a Sentry-style DSN, public by design | MIT, no paid tier or caps when self-hosted (checked); web, worker, Postgres and Redis, or one all-in-one container; takes Sentry SDK events (checked) | Postgres | Private issue list, grouped by error | Rate limits only, since the key is public | Email and webhook alerts (unverified) | Events carry browser and page details; scrub them | Active; for errors, not ideas |
| **Fider** | Yes: API keys exist only for Collaborators and Administrators, and visitors can't use authenticated endpoints (checked) | Image and Postgres; email needed for sign-in (unverified) | Postgres | Public board: respond, change status, delete with a reason (checked) | Accounts | Email (unverified) | Posts are public | Active |
| **Astuto** | No: anonymous feedback, a moderation queue and a REST API (checked) | Image and Postgres (unverified) | Postgres | Moderation queue (checked) | The queue | Webhooks (checked) | Public board once approved | **Discontinued** (checked): ruled out |
| **LogChimp** | Yes, as far as known (unverified) | Express, Postgres, Vue (checked); the official Docker image was still a work in progress (checked) | Postgres | Public boards | Accounts | Unverified | Public | Active, Apache-2.0 (checked) |
| **ClearFlask** | Unverified | Java (checked), with several backing services (unverified) | Unverified | Public boards and roadmap | Unverified | Unverified | Public | Maintained, Apache-2.0 (checked) |
| **Gitea or Forgejo issues** | Yes: filing needs an account, so Folio would need a bot token (a secret in the page) or a relay holding it | One container; often already on a homelab | Its database | Labels, close, lock, delete | Keep sign-up off: public forges attract spam | Email, webhooks | A public repository makes every report public | Active |

## Recommendation (superseded)

Superseded by the decision below; kept for the record. PocketBase as a private, write-only inbox: anonymous reporters can create reports and nothing else, and the owner reads them in its admin UI. It's the smallest thing that meets every constraint, and its whole setup (one collection, its rules, the rate limit, one hook) lives in Folio's repository as a migration and a hook file. Formbricks is the ready-made alternative if a feedback product with a dashboard is wanted (four services instead of one). GlitchTip isn't needed now: with the opt-in technical details a report already carries the last few errors; add it later only for automatic crash reports.

## Decision (after part 1)

The user chose a custom, simple backend that Claude writes, after Claude's assessment: PocketBase's setup is code too (a migration and a JS hook against a pre-1.0 API whose hook names changed in v0.23) that Claude couldn't run, while a small Node service runs inside the browser test, so the form is checked end to end against the real server. The job is one write-only endpoint, and it can match the user's other homelab service (the Navidrome downloader). What's given up is PocketBase's admin page; a small list of reports on a LAN-only port replaces it. The plan is in roadmap.md (part 3). The PocketBase notes below carry over in spirit: the same origin as Folio, only the POST exposed, the real client address taken from the proxy.

## How it fits together on the homelab

- **Compose:** `folio` (Caddy serving folio.html and folio.config.json over HTTPS, which Folio needs anyway: hosting.md) and `feedback` (PocketBase, pinned). ntfy is optional and often already running.
- **Same origin:** the proxy passes only `POST /feedback/api/collections/reports/records` to PocketBase, so the page needs no CORS and the admin UI (`/_/`) stays on the LAN. If the homelab already has a reverse proxy, the same routes go there instead of Caddy.
- **Trusted proxy:** PocketBase must trust the proxy's forwarded-for header, or its rate limiter sees one address for everyone.
- **Address in one place:** `folio.config.json` beside folio.html, for example `{"feedback": {"url": "/feedback/api/collections/reports/records", "contact": "Folio's maintainer"}}`. Folio reads it at start; missing or unreadable (as in the artifact) means copy mode. A local copy (`py -m http.server`) can post to the homelab if the config gives the full address, since PocketBase answers CORS requests from any origin unless `--origins` narrows it (unverified).
- **PocketBase versions:** its JS hook names changed in v0.23; check the current JS docs before writing the hook.

## The report

- **Fields:** kind (`problem` or `idea`); text (required, up to 5,000 characters); steps (problems only, up to 3,000); email (optional, checked for shape); details, only when ticked: Folio's build, browser, system, window size and pixel ratio, language, secure context, and the last 5 uncaught errors (message and Folio's own stack frames, with blob: and data: URLs and query strings removed). Plus `website` (the honeypot, hidden from people) and `elapsed` (seconds the dialog was open), which the hook checks and doesn't keep.
- **Never sent:** documents, file names, titles, page text, the user's fonts, the library.
- **The preview** shows exactly the text that will be sent, built by the same function.

## Spam protection

A rate-limit rule just for creating reports (a few per 10 minutes per address); field length limits in the collection; the hook answers OK but stores nothing when the honeypot is filled or `elapsed` is under 3 s; Folio waits 30 s between sends. A self-hosted proof-of-work challenge (ALTCHA, unverified) only if spam gets through anyway.

## Notifications and privacy

- **Notifications:** on create, the hook posts to an ntfy topic (its URL in an environment variable) or sends an email. The title is the kind, the body the first line; never the email address or the details.
- **Privacy note** (draft copy for the dialog): "Your documents never leave this device. A report holds what you type, your email if you add one, and technical details only if you tick the box." The config's `contact` names who receives it.
- **Retention:** a daily job in the hook clears the email from reports marked done and deletes them after a set number of days. Request logs kept short.

## Testing

Unit tests for the report builder (fields, limits, trimming, scrubbing errors) and the send states. Browser checks for both entry points, the preview matching the payload, Copy and Download, and posting against `page.route` stand-ins (created, rejected, rate-limited, server error, timeout, no config). PocketBase can't run in Claude's container (no network to fetch it), so the migration and hook get syntax checks only; the user tests the real backend with the deploy README's checklist.

## Parts

- **Part 2, the form:** done. feedback.js: the pure block (`fbReport`, `fbText`, `fbDetails`, `fbScrub`, `fbFrames`, `fbErrPush`, `fbOwn`, `fbBrowser`, `fbSystem`, `fbEmailOk`, `fbName`), `Feedback` (`open`, `caught`, `env`, `forget`), `FbErr` (the last five errors) and `Hooks.errAction` (Report this on error messages).
- **Part 3a, the service and Send:** done. server/feedback.js (hosting.md lists its settings) and tests/server/test.js; in feedback.js `FbConf` (folio.config.json), `fbSend`, `fbPayload`, `fbWhy` and `fbWait`. A field added to reports goes into `fbPayload` and the service's `validate` together.
- **Part 3b, `deploy/`:** done. The service also serves Folio (folio.polimorph.dev), and its panel searches, sorts and pages through reports; deploy/README.md.

- **Names and drafts (v1.1.3, audit C4-6, C4-7):** `fbScrub` takes out every document or file name the session has seen (`Feedback.names()`: the open documents, their sources, renamed ones as of the last error, and files chosen in a picker, dropped or pasted, noted by a capturing listener) and, for any other file name, the words before the extension (`Tax Return 2025.pdf`, `scan (1).pdf`, `my tax return.pdf`; HEIC, HEIF, AVIF and JFIF count), except ordinary words that lead into it (open, file, from, could, not, and, or ...), so for most names the fallback fails safe, but a name containing a lead word (`Smith and Jones contract.pdf`) is cut only after that word (`Smith and [file]`); names the session got without a picker must go through `Hooks.seen`. Names a session reads without a picker are noted too: `Lib.open` (the kept document's name and its sources', before loading) and the home page's list call `Hooks.seen`, which feedback.js fills. The "Folio showed" line put in the text box is scrubbed too. With an unsent draft, Report this puts that line in front of the draft instead of dropping it. Claude's choice: technical details stay unticked there (decisions.md: opt-in), unlike the audit's sketch.
- **Installed font names (v1.7.1):** `fbScrub(s,names,fonts)` takes a third list and replaces those names with "[font]" in one pass after the document names (one alternation of the escaped names, longest first, 3 characters or more; a name inside "[font]" is never replaced twice). The list is `Feedback.fonts`, a Set that gets the full name, family and postscript name of every installed face the font dialog showed or picked: only shown names, since all of a computer's fonts would blank ordinary words ("Script"). `Feedback.env()` carries it as `fonts`, and `fbDetails`, `FbErr.add`, the prefill and `caught` pass it on. Accepted limit: a shown face named like a code word also blanks that word in an error. The search never puts a font name in a toast, a thrown message or a console line. The browser checks (smoke.js, installed fonts, reports) cover `FbErr.add`, a raw error entry that `env()` must scrub itself (so `fonts` in `env()` is guarded), and the "Report this" prefill; `caught`'s third argument is backed up by `Feedback.open`'s own scrub of the prefill with the current set, so the prefill check covers it; the one case `caught` handles alone is a name added to the set after the error that lies across the 200-character cut, which `caught` makes before `open` scrubs.

**Error text (v1.1.3 review rounds):** `fbErrPush` cuts a message at 2,000 characters first, then scrubs it with every name the session saw, then cuts to 500, so a name straddling the 500 cut is never left half-shown (only one cut in half at 2,000 could be, after a scrub that took out more than 1,500 characters) and a huge message can't make the scrub slow.
