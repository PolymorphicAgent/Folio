# feat/mp-feedback

**Goal:** Folio's feedback service takes Master Procrastinator's reports through MP's server (MP's v1.9.1). MP's server checks a
report and forwards it over a private Docker network to a route of its own, `POST /api/feedback/mp`, authenticated with a shared key.
Folio stores the report with `app: "mp"`. Its panel shows and filters reports by app, and the per-app rules hold for `mp` (a kind-only alert,
retention pinned at 365 days, 30 once done). Folio's own reports are treated as before.

The brief is MP's `docs/progress/v1.9.1.md` (items 1 to 3 and 6 are Folio's). Committed here, never pushed or merged by an agent:
the owner merges and pushes it. Run `node tests/server/test.js` and `bash tests/deploy/test-update.sh` (no setup needed). The unit and
browser suites are not run on this branch (their setup downloads): the owner runs them before the merge.

## Checklist

- [x] Item 1: the route `POST /api/feedback/mp`, `FEEDBACK_PROXY_KEY`, the forwarded address, its own limiter, `app` stored, the mp rules (kind-only alert, pinned retention, no address in logs), the shared report vectors (Folio 1).
- [x] Item 2: the panel's by-app view and filter (Folio 2).
- [x] Item 3: `deploy/` (the `mp-feedback` network, commented join lines, `.env.example`, README) (Folio 2).
- [x] Item 6: the docs (Folio 2).

## Done

- `tests/server/report-vectors.json` (the rows both repositories hold byte for byte: MP's 15 `VECTORS` and "app in a body is dropped") and its check in `tests/server/test.js`.
- The route `POST /api/feedback/mp`: `FEEDBACK_PROXY_KEY`, the order of refusals, the forwarded address, its own limiter, `app: "mp"` in the
  record. `take()` in `publicHandler` is now the one path both routes keep a report by.
- The mp rules: the alert names only the kind, kept 365 days and 30 once done whatever the settings say, no address in the log, 3 seconds
  whatever `MIN_SECONDS` says, the start line.
- The two other files: `Store.trimBad()` (at the start and each sweep) drops an unreadable mp line after a year, `load()` removes a leftover
  `.tmp` (of either file), and a failed append no longer runs into the next report.

- The panel by app: `app` in `viewOf`/`qs` (all, folio, mp), the filter, the tabs' counts, the app row and the card's name only with an mp
  report kept or an app chosen, `detailsText(d,app)`. With no mp report the page's bytes are those of a75e784 (a hash in the test, made
  with a75e784's own `server/feedback.js`; a change to the panel's page on purpose means a new hash).

- `deploy/`: the two `mp-feedback` places commented out in the template (checked with `docker compose config` as is and uncommented; a
  server test pins them commented), `# FEEDBACK_PROXY_KEY=` in `.env.example`, a section in the README. Docker itself was not run.

- The docs: `hosting.md`, `notes/feedback.md`, `decisions.md`, `status.md`, `files.md`, `testing.md` (104 server checks).

- MP's integration (December 2026): both real servers together with a stand-in ntfy, on this branch's server and on a75e784's. A report
  sent from MP's form is kept as `app: "mp"` in the order id, at, done, app; the panel shows it under Master Procrastinator and not
  under Folio; ntfy got the kind alone; neither log held the report, the key or an address. a75e784's server takes nothing (404).
  Server 104/104, deploy 117/117; `tests/server/report-vectors.json` is byte for byte MP's file; `docker compose config` reads the
  template as it is and uncommented. Three more mutations of the mp route's address and refusal line were caught.
- The browser suite's feedback sections (`tests/browser/smoke.js`, stage 8 parts 3a and 3b, and the served-by-feedback.js formula row)
  were read against the new code, not run: with no mp report every path they take answers as before (the page's bytes too), so no
  check is expected to change.

- MP's review's findings, fixed here: a save of reports.jsonl that fails (a sweep's, or the panel's Done or Delete) is retried by the
  next sweep and logged, never reported as dropped; the refused-key log line has the README's apostrophe; the shared vectors hold every
  limit at its value and one over (23 rows); the README says to leave the data folder out of backups, what a shared compose file does
  without the network, and how to find Folio's own default network. Server 106/106, deploy 117/117.

## Next step

MP's review. Before the merge the user runs the unit and browser suites (not run here: their setup downloads). The branch's last commit
deletes this note, after what matters in it is in docs/notes/feedback.md.

## Gotchas

- `tests/server/test.js`: `X(env)` starts a second service on the main ports (the main one is down there); the sweep is run by catching
  `setInterval` around an in-process `S.start`. The tests can't run from a folder below a `"type": "module"` package.
- For `docs/testing.md`: `node tests/server/test.js` prints 92 checks after Folio 1, 104 with the panel and the templates.
