# Running Folio on the homelab

Folio and its feedback service run as one small container beside Navidrome and the downloader, built the same way as the downloader but on the official Node image (no npm packages). Its public port serves Folio itself (folio.html, and a folio.config.json that points the feedback form back at it) and takes reports; the panel's port lists the reports, for the LAN only.

| Host port | In the container | What | Reached from |
|---|---|---|---|
| 8383 | 8080 | Folio and its feedback API | the Cloudflare Tunnel (folio.polimorph.dev) and the LAN |
| 8384 | 8081 | the feedback panel | the LAN only (no tunnel route), with `PANEL_KEY` |

## Setting it up

1. Next to the docker-compose.yml that runs Navidrome, make a `folio` folder with four files: `Dockerfile` (from `deploy/folio/`), `feedback.js` (the repository's `server/feedback.js`), `folio.html` (the newest build: the published page's download, or the zip's `folio.html`) and `.env` (a copy of `deploy/folio/.env.example`, with `PANEL_KEY` and `CONTACT` filled in).
2. Make the data folder and give it to the container's user: `sudo mkdir -p /mnt/sata512/folio/data && sudo chown 1000:1000 /mnt/sata512/folio/data`.
3. Paste the `folio:` service from `docker-compose.folio.yml` under `services:` in that docker-compose.yml, then run `docker compose up -d --build folio`.
4. `docker logs folio` should end with `Folio feedback: site serving folio.html from /app/site; reports on port 8080; the panel on 8081 (key set); 0 kept; ntfy on`.
5. In Cloudflare, add a published application route to the tunnel: `folio.polimorph.dev` with the service `http://172.18.0.1:8383`, like the others. Leave 8384 without one.
6. Subscribe the phone's ntfy app to `folio_feedback_alerts`.

## Updating

- Folio: replace `folio/folio.html` and run `docker compose up -d --build folio`. To skip the rebuild, mount a folder over the site instead (`- /mnt/sata512/folio/site:/app/site:ro` under `volumes:`) and copy folio.html there; the service notices a changed file by itself.
- The service: replace `folio/feedback.js` and rebuild the same way.
- The reports are `/mnt/sata512/folio/data/reports.jsonl`, one per line: back it up with the rest of /mnt/sata512.

## Test checklist

1. On the LAN, `http://192.168.1.x:8383/` opens Folio, and Send feedback shows a Send button and "Reports go to Peter."
2. `https://folio.polimorph.dev/` opens Folio from outside too (a phone off Wi-Fi).
3. Send a problem with technical details from there: Folio says "Thanks. Your report was sent." and the phone's ntfy app shows "Folio: a problem".
4. `http://192.168.1.x:8384/` asks for the access key, refuses a wrong one and shows the report with the right one. Try the search, the sort, the "Show 10 per page" dropdown at the bottom and the page buttons (they appear once there are more reports than fit a page), then Done, Reopen and Delete.
5. `docker compose restart folio`: the reports, and which are done, are still there.
6. From outside the LAN, nothing reaches the panel.
7. A sixth report from the same place within ten minutes is refused with a message to try later (Folio itself waits 30 seconds between sends).

## Notes

- The panel listens on every address the server has, so anything on the LAN can reach it, with the key. To narrow it to one address, publish it as `"192.168.1.x:8384:8081"`.
- On ntfy.sh anyone who knows a topic's name can read what's sent to it, so the example `.env` leaves a report's first line out of notifications (`NTFY_FIRST_LINE=no`): they say only which kind of report arrived. Set it to `yes` for the first line too, ideally with a topic name nobody would guess, or a reserved topic and `NTFY_TOKEN`.
- If Folio works on the LAN but not through Cloudflare, check that Rocket Loader is off for the domain (it rewrites a page's scripts).
- Every setting is listed in docs/hosting.md.
