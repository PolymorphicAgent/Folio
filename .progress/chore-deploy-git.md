# Progress: v1.1.2 Deploying by git fast-forward; server and Docker hardening (chore/deploy-git)

Branch `chore/deploy-git`, worktree `.worktrees/chore-deploy-git`. The plan is this version's section of docs/roadmap.md (copied below as the checklist); CLAUDE.md's rules apply.

## Goal
the homelab updates with a `git pull --ff-only` and a script, in the layout the user described (a compose folder holding the Dockerfile, the `.env`, the compose file and `Folio/`, a clone of this repository); and the approved hardening (improvements A and B).

## Checklist (from docs/roadmap.md)
**Goal:** the homelab updates with a `git pull --ff-only` and a script, in the layout the user described (a compose folder holding the Dockerfile, the `.env`, the compose file and `Folio/`, a clone of this repository); and the approved hardening (improvements A and B).

The repository:
- [ ] The root `Dockerfile`, `docker-compose.folio.yml` and `feedback.js` go (duplicates of deploy/ and server/); `.env` leaves git with `git rm --cached` (S-infra-30; it only held the example's placeholders, and the file itself stays, ignored). The root folio.html stays as the release build.
- [ ] `deploy/` holds the templates, named so a compose folder shared with other services keeps its own files: `Dockerfile.folio`, whose build context is the compose folder (it copies `Folio/server/feedback.js` and `Folio/folio.html`, runs as `USER node`, keeps the health check); `Dockerfile.folio.dockerignore`, an allow-list of just those two files (`*`, then `!Folio/server/feedback.js` and `!Folio/folio.html`), which BuildKit applies to that Dockerfile only; `docker-compose.folio.yml` (`build: {context: ., dockerfile: Dockerfile.folio}`, `env_file: .env`, `read_only` with a tmpfs `/tmp`, `cap_drop: [ALL]`, `no-new-privileges`, the data volume, the same ports); `.env.example`; and `update.sh`.
- [ ] `update.sh`, run in the compose folder: `git -C Folio pull --ff-only`; each template that changed is copied over after the old one is saved as `.bak` (the compose file only if it's Folio's own; if the service lives in a shared compose file, it says what changed instead); `.env` is made from the example when missing and never overwritten, and settings the example has but `.env` lacks are named; `docker compose config` checks the result; then `docker compose up -d --build folio`. (Claude's choices, which the user can change: the `.folio` names, the `.bak` copies, and the script rebuilding the service after copying.)
- [ ] The clone pulls from GitHub, so main reaches the homelab only when the user pushes it (`git push origin main --tags`); Claude never pushes. deploy/README.md says so.

The server (server/feedback.js), each change with server tests:
- [ ] Panel-key attempts through `Authorization: Bearer` count against the sign-in limit (S-infra-29).
- [ ] `CLIENT_IP_HEADER` is believed only from `TRUSTED_PROXIES` (address ranges; by default loopback and Docker's private ranges); the leftmost entry of a list is never trusted; IPv6 is limited per /64 (C4-8). `LOG_CLIENTS=1` logs each report's socket address and the address used, to check this on the homelab.
- [ ] The panel refuses the placeholder key `change-me` (Folio itself keeps being served); keys under 16 characters get a warning in the log (S-infra-33).
- [ ] Sign-in gives a random session token kept by the server, which Sign out revokes; the cookie is `Secure` when the request came over HTTPS (S-infra-32). Everyone signs in once more after the update.
- [ ] A half-written last line is repaired at start; unreadable lines go to `reports.bad.jsonl` instead of being dropped at the next save (S-infra-31).
- [ ] `readBody` always settles (S-infra-40); when `MAX_REPORTS` is reached, the oldest reports marked done go first, and ntfy says the store is full (S-infra-34).
- [ ] The served page can't be framed (`frame-ancestors 'none'`, `X-Frame-Options: DENY`; Claude's addition to improvement A).

Docs: deploy/README.md (the new setup, moving from the old `folio/` folder while keeping its `.env`, pushing and updating, the checklist with the new checks), hosting.md's settings, decisions.md. Docker isn't installed on this machine, so the compose file and Dockerfile are checked by parsing them and by the user's homelab run at CP1.

**Done when** the server suite passes with its new checks.

## Done
- Branch opened from main (v1.0.0) by the main session.

## Next step
Read the roadmap section, CLAUDE.md, docs/testing.md and the files it touches; then start on the first unchecked item.

## Gotchas
- `python`, not `python3`. Node v24.21.0. Docker is NOT installed here: check the compose file and Dockerfile by parsing (and with the server suite), not by building.
- tests/server/test.js: the Windows path check (path.resolve) and the free ports are v1.1.0's job (chore/tests-windows), which runs at the same time. Add your new checks as new blocks at the end of the file, so the two branches merge cleanly. Your runs use the fixed ports 18766-18768 until v1.1.0 merges.
- The user's homelab: folio.polimorph.dev through a Cloudflare Tunnel (service http://172.18.0.1:8383); host 8383 -> container 8080, panel 8384 -> 8081 (LAN only); data in /mnt/sata512/folio/data; ntfy topic folio_feedback_alerts. Keep these working in the new layout.
- Main reaches the homelab only when the user pushes it to GitHub; Claude never pushes.
- No installs needed.
