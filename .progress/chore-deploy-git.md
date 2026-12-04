# Progress: v1.1.2 Deploying by git fast-forward; server and Docker hardening (chore/deploy-git)

Branch `chore/deploy-git`, worktree `.worktrees/chore-deploy-git`. The plan is this version's section of docs/roadmap.md (copied below as the checklist); CLAUDE.md's rules apply.

## Goal
the homelab updates with a `git pull --ff-only` and a script, in the layout the user described (a compose folder holding the Dockerfile, the `.env`, the compose file and `Folio/`, a clone of this repository); and the approved hardening (improvements A and B).

## Checklist (from docs/roadmap.md)
**Goal:** the homelab updates with a `git pull --ff-only` and a script, in the layout the user described (a compose folder holding the Dockerfile, the `.env`, the compose file and `Folio/`, a clone of this repository); and the approved hardening (improvements A and B).

The repository:
- [x] The root `Dockerfile`, `docker-compose.folio.yml` and `feedback.js` go (duplicates of deploy/ and server/); `.env` leaves git with `git rm --cached` (S-infra-30; it only held the example's placeholders, and the file itself stays, ignored). The root folio.html stays as the release build.
- [x] `deploy/` holds the templates, named so a compose folder shared with other services keeps its own files: `Dockerfile.folio`, whose build context is the compose folder (it copies `Folio/server/feedback.js` and `Folio/folio.html`, runs as `USER node`, keeps the health check); `Dockerfile.folio.dockerignore`, an allow-list of just those two files (`*`, then `!Folio/server/feedback.js` and `!Folio/folio.html`), which BuildKit applies to that Dockerfile only; `docker-compose.folio.yml` (`build: {context: ., dockerfile: Dockerfile.folio}`, `env_file: .env`, `read_only` with a tmpfs `/tmp`, `cap_drop: [ALL]`, `no-new-privileges`, the data volume, the same ports); `.env.example`; and `update.sh`.
- [x] `update.sh`, run in the compose folder: `git -C Folio pull --ff-only`; each template that changed is copied over after the old one is saved as `.bak` (the compose file only if it's Folio's own; if the service lives in a shared compose file, it says what changed instead); `.env` is made from the example when missing and never overwritten, and settings the example has but `.env` lacks are named; `docker compose config` checks the result; then `docker compose up -d --build folio`. (Claude's choices, which the user can change: the `.folio` names, the `.bak` copies, and the script rebuilding the service after copying.)
- [x] The clone pulls from GitHub, so main reaches the homelab only when the user pushes it (`git push origin main --tags`); Claude never pushes. deploy/README.md says so.

The server (server/feedback.js), each change with server tests:
- [x] Panel-key attempts through `Authorization: Bearer` count against the sign-in limit (S-infra-29).
- [x] `CLIENT_IP_HEADER` is believed only from `TRUSTED_PROXIES` (address ranges; by default loopback and Docker's private ranges); the leftmost entry of a list is never trusted; IPv6 is limited per /64 (C4-8). `LOG_CLIENTS=1` logs each report's socket address and the address used, to check this on the homelab.
- [x] The panel refuses the placeholder key `change-me` (Folio itself keeps being served); keys under 16 characters get a warning in the log (S-infra-33).
- [x] Sign-in gives a random session token kept by the server, which Sign out revokes; the cookie is `Secure` when the request came over HTTPS (S-infra-32). Everyone signs in once more after the update.
- [x] A half-written last line is repaired at start; unreadable lines go to `reports.bad.jsonl` instead of being dropped at the next save (S-infra-31).
- [x] `readBody` always settles (S-infra-40); when `MAX_REPORTS` is reached, the oldest reports marked done go first, and ntfy says the store is full (S-infra-34).
- [x] The served page can't be framed (`frame-ancestors 'none'`, `X-Frame-Options: DENY`; Claude's addition to improvement A).

Docs: deploy/README.md (the new setup, moving from the old `folio/` folder while keeping its `.env`, pushing and updating, the checklist with the new checks), hosting.md's settings, decisions.md. Docker isn't installed on this machine, so the compose file and Dockerfile are checked by parsing them and by the user's homelab run at CP1.

**Done when** the server suite passes with its new checks.

## Done
- All checklist items implemented: server (trusted proxies, LOG_CLIENTS, sessions, key checks, repair, readBody, full store, frame headers) with tests (56 checks; only the known Windows sitePath check fails); deploy/ templates, update.sh, tests/deploy/test-update.sh (35 pass); README, hosting.md, decisions.md, files.md.

## Review fixes (second pass)
- [x] A1-A6 server and server tests (trusted proxies default, sockKey, Limiter.blocked and the Bearer lockout, unwritable, per-kind store-full notices, cookie check)
- [x] B1-B6 deploy/update.sh and tests/deploy/test-update.sh, 91 checks pass (edited copies, refs/folio/applied, --applied, exit 3, COMPOSE_IGNORE_ORPHANS, new test cases a-h)
- [x] C1-C5 docs (.env.example, deploy/README.md, hosting.md, decisions.md, testing.md, CLAUDE.md Deploy bullet)

- [x] Round 2 (D1-D11): IPv4-only ports, --applied via refs/folio/pending then normal flow, --full-history, test additions (105 deploy checks), neutral pull message, exit-code wording, chown hint from real ids, test child ports/timeout, docs
- [x] Round 3 (E1-E3): clean-run pending-ref test, merge-history --full-history test (both verified to fail on mutation), README panel note

## Next step
Main session: re-review the review fixes, then merge preparation (FOLIO_BUILD, root folio.html, roadmap line, delete this note). Docker files were checked by reading only (Docker not installed).

## Gotchas
- Python writes CRLF on Windows: use newline='' when rewriting sources.
- Server tests: fixed ports 18766-18768; my extra instances reuse them while the main one steps aside.
