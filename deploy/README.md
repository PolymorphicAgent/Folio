# Running Folio on the homelab

Folio and its feedback service run as one small container beside Navidrome and the downloader, on the official Node image (no npm packages). Its public port serves Folio itself (folio.html, and a folio.config.json that points the feedback form back at it) and takes reports; the panel's port lists the reports, for the LAN only. Folio is free: nothing here adds an account, ads or tracking.

| Host port | In the container | What | Reached from |
|---|---|---|---|
| 8383 | 8080 | Folio and its feedback API | the Cloudflare Tunnel (folio.polimorph.dev) and the LAN |
| 8384 | 8081 | the feedback panel | the LAN only (no tunnel route), with `PANEL_KEY` |

## The layout

The compose folder (the one with Navidrome's docker-compose.yml) holds:

```
docker-compose.yml              the shared one (or docker-compose.folio.yml, Folio's own)
Dockerfile.folio                copied from Folio/deploy/ by update.sh
Dockerfile.folio.dockerignore   the same: an allow-list, so the build sees only feedback.js and folio.html
.env                            yours: never overwritten, never committed
Folio/                          a git clone of this repository
```

The container runs as the unprivileged `node` user, read-only (only /tmp and the data folder are writable), with every capability dropped, and no program in it can switch users: the image takes the setuid and setgid bits off every file (Notes says why that stands in for Docker's `no-new-privileges`).

## Setting it up

1. In the compose folder: `git clone <the repository's GitHub address> Folio`.
2. `bash Folio/deploy/update.sh --no-build` copies `Dockerfile.folio` and `Dockerfile.folio.dockerignore` here and makes `.env` from `.env.example`. Fill in `PANEL_KEY` (16 or more characters; the panel stays off while it is `change-me`) and `CONTACT`.
3. Make the data folder and give it to the container's user: `sudo mkdir -p /mnt/sata512/folio/data && sudo chown -R 1000:1000 /mnt/sata512/folio/data`.
4. The service: either paste the `folio:` service from `Folio/deploy/docker-compose.folio.yml` under `services:` in docker-compose.yml, or, to keep it apart, `cp Folio/deploy/docker-compose.folio.yml .` and update.sh will use that file (with `-f`) and keep it current: it never overwrites a copy you edited (see Updating). Compose treats both files as one project, so when you run the shared docker-compose.yml itself it lists `folio` as an orphan: never add `--remove-orphans` there, it would remove Folio (update.sh sets `COMPOSE_IGNORE_ORPHANS=true` for its own calls). In a shared file, `env_file` is `./.env` and `build` is `context: .` with `dockerfile: Dockerfile.folio`.
5. `bash Folio/deploy/update.sh` builds and starts it. `docker logs folio` should end with `Folio feedback: site serving folio.html from /app/site; reports on port 8080; the panel on 8081 (key set); 0 kept; ntfy on`.
6. In Cloudflare, add a published application route to the tunnel: `folio.polimorph.dev` with the service `http://172.18.0.1:8383`, like the others. Leave 8384 without one.
7. Subscribe the phone's ntfy app to `folio_feedback_alerts`.

### Moving from the old `folio/` folder

1. Rename the old folder out of the way (`mv folio folio-old`), then make the clone as above (`Folio/`).
2. `cp -n folio-old/.env .env`: it keeps its values (if the folder already has a `.env`, `cp -n` leaves it alone: merge Folio's settings into it by hand). Run `bash Folio/deploy/update.sh --no-build`: it names the new settings your `.env` doesn't mention (`TRUSTED_PROXIES`, `LOG_CLIENTS`, `MAX_REPORTS`). The defaults suit this homelab: the tunnel arrives from Docker's own network, which is trusted, and the LAN isn't, so a LAN machine can't claim another address.
3. Run `sudo chown -R 1000:1000 /mnt/sata512/folio/data` (harmless if the folder is already 1000's): the container's user must be able to write the reports files, and the service refuses to start if it can't.
4. In the compose file, change the service's `build: ./folio` to `build: {context: ., dockerfile: Dockerfile.folio}`, `env_file` to `./.env`, and add `read_only: true`, `tmpfs: [/tmp]` and `cap_drop: [ALL]` (the template shows where), or replace the service with the template's. Keep the ports, but with the IPv4-only binding (`"0.0.0.0:8383:8080"` and `"0.0.0.0:8384:8081"`, as in the template; anyone pasting the service copies it), and the data volume: the reports stay where they are.
5. `bash Folio/deploy/update.sh`. Everyone signs in to the panel once more (sessions are kept by the server now). Then delete `folio-old/`.

## Updating

- The user pushes main to GitHub (`git push origin main --tags`, from the development machine; Claude never pushes). Nothing reaches the homelab until then.
- On the homelab, in the compose folder: `bash Folio/deploy/update.sh`. It runs `git -C Folio pull --ff-only` (it stops if the clone has diverged or has changes of its own), copies a missing template, replaces an unedited copy of any version of a template (the old one saved as `.bak`), names settings `.env` lacks, checks `docker compose config`, then `docker compose up -d --build folio`. `--no-build` stops before Docker. After the pull it prints the page's own version and commit ("The page says Folio v1.6.1 · 7c2e9d0."): the same as the last line of Folio's home page once the container is rebuilt. That hash is the release's own commit ("Release vX: ..."; the "Release page for vX" commit right after it names that hash in its message), not main's tip or the merge, so don't compare it with the newest commit in GitHub's log; search the log for it. The update.sh that runs is the one from before the pull, so the line first appears on the deploy after the one that brought it.
- A copy you edited is never overwritten. If its template changed since the folder was last brought up to date, update.sh keeps your file, writes the new template next to it as `<name>.new`, prints what changed in the template and stops with exit code 3 before Docker. Merge each `.new` into its file, then run `bash Folio/deploy/update.sh --applied`: it takes the changes you were shown as applied (deleting the `.new` files), then updates as usual, so a newer change, a missing template or an out-of-date unedited copy is dealt with in the same run, and anything new is shown and stops again. If the service lives in a shared compose file and its template changed, it prints the diff and stops the same way: edit the `folio:` service there, then run `--applied`. Until then a plain rerun shows the same change and stops again, even after a manual `git -C Folio pull`. With nothing waiting, `--applied` says so and is a plain update; it combines with `--no-build`. Exit codes: 0 ok, 2 a bad option, 3 changes of yours to apply first; any other non-zero status is an error.
- Rolling back: in the compose folder, `git -C Folio checkout v1.6.0` (a checkpoint tag, or any commit), then `docker compose up -d --build folio`. update.sh refuses to run while the clone is on a tag or a commit, not on a branch: it stops before the pull, changes nothing and says "Folio/ is not on a branch (a rollback?): run git -C Folio checkout main first." So the rollback stays until you go back: `git -C Folio checkout main` before the next `bash Folio/deploy/update.sh`. Roll back by checking out, not by `git reset` on main: a reset branch would be pulled straight back to GitHub's main by the next update.
- To skip the rebuild for a new folio.html alone, mount a folder over the site instead (`- /mnt/sata512/folio/site:/app/site:ro` under `volumes:`) and copy folio.html there; the service notices a changed file by itself.
- The reports are `/mnt/sata512/folio/data/reports.jsonl`, one per line (and `reports.bad.jsonl` if any line couldn't be read): Leave this folder out of the backups, or keep them only a few days: a backup keeps a report for as long as the backup itself is kept, also after Folio has deleted it (the reports of Master Procrastinator below are promised to be gone after a year, or 30 days once done).
- To check the Cloudflare setup, put `LOG_CLIENTS=1` in `.env`, restart, send a report and read `docker logs folio`: the line names the socket address (Docker's gateway, 172.18.0.1) and the address it was counted as (the visitor's). If a visitor from outside is counted as the gateway, `CLIENT_IP_HEADER` isn't arriving or the gateway isn't in `TRUSTED_PROXIES`. Remove the setting afterwards.
- `bash tests/deploy/test-update.sh` (in the repository) tests update.sh against a temporary repository with a stand-in for docker.

## Master Procrastinator's reports

Folio's service can also take the reports of Master Procrastinator, another app on the same host. Its own server (never a visitor's browser) hands each report to `POST /api/feedback/mp` on this container's port 8080, over a private Docker network called `mp-feedback`, with a key both `.env` files hold. No host port is opened or changed. The route is on the public port like the rest of the API (the tunnel reaches it too), and only the key opens it: without it a request is refused with 403 and nothing is kept.

What Folio does with such a report:

- It keeps what that app's preview showed (kind, text, steps, email, technical details), marked `app: "mp"`; the panel names each report's app and can show one app's alone.
- The alert names only the kind (`Master Procrastinator: a problem` or `an idea`), whatever `NTFY_FIRST_LINE` says.
- It is kept 365 days, 30 once done, whatever `KEEP_DAYS` and `KEEP_DONE_DAYS` say. **Backups of the data folder are outside this: leave the folder out of them, or keep them only a few days, since a backup keeps a report for as long as the backup itself is kept.**
- No address is kept or logged, `LOG_CLIENTS=1` too. The limits are Folio's numbers, counted apart, so one app's senders don't use up the other's. A report sent within 3 seconds of opening the form is dropped, whatever `MIN_SECONDS` says. `MAX_REPORTS` is shared by both apps.

### Turning it on

The order matters: that app's compose file makes the network, and Folio's `up` fails while the network doesn't exist.

1. Deploy Master Procrastinator's site first (its own `deploy/README.md`). `docker network ls` then lists `mp-feedback`. Never make it by hand.
2. Here, update as usual: `bash Folio/deploy/update.sh`.
3. Join the network. In `docker-compose.folio.yml`, uncomment the line under the service's `networks:` and the two lines under `networks:` at the end. In a shared `docker-compose.yml`, give the `folio:` service `networks:` with both `default` and `mp-feedback` (without `default` it loses its published ports), and add under the file's top-level `networks:` the entry `mp-feedback:` with `external: true`. With a shared file, a plain `docker compose up -d` there then fails for its other services too while `mp-feedback` is missing (The network, below). There update.sh stops once to show the template's change (exit code 3): make the edit, and run it with `--applied`.
4. Make a key, `openssl rand -hex 32`, and put it in Folio's `.env` as `FEEDBACK_PROXY_KEY=<the key>`, without quotes. Never commit it.
5. `bash Folio/deploy/update.sh` (with `--applied` if it stopped) recreates the container with the key; `docker compose restart` doesn't read `.env` again. The `Folio feedback:` line in `docker logs folio` now ends with `Master Procrastinator's reports on (alerts name only the kind; kept 365 days, 30 once done)`.
6. Put the same key in that site's `.env` and recreate its container (its README says how), then send one test report and look for it in the panel.

A copy of `docker-compose.folio.yml` that you edited counts as yours: from now on, when its template changes, update.sh shows the change and waits for `--applied`.

### What the log says

| In `docker logs folio` | What it means, and what to do |
|---|---|
| `Master Procrastinator's reports on (...)`, at the end of the `Folio feedback:` line | The route is on. |
| `FEEDBACK_PROXY_KEY is not 32 to 256 letters, digits, - or _` | The route is off. Fix the value in `.env` (no quotes, no spaces), then run update.sh. |
| `refused a request for Master Procrastinator's reports: no key, or a wrong one` (once an hour at most) | The two `.env` files hold different keys, or someone else called the route: nothing was kept. |

### Changing the key, turning it off

- To change the key, put the new one in both `.env` files and recreate both containers; in between, the app says its report couldn't be delivered.
- To turn it off, remove `FEEDBACK_PROXY_KEY` from `.env` and run update.sh. Kept reports stay and go as before. You can then comment the network lines out again.
- `docker inspect folio` shows the key, as it shows `PANEL_KEY`: whoever can run Docker on the host can read it.

### The network

- **Once Folio has joined, it needs `mp-feedback` to start.** On Master Procrastinator's side use `stop` and `up -d`, not `down`. With Folio running, `down` there can't remove the network and says so (harmless); with Folio stopped it does remove it, as `docker network prune` does, and Folio's next `up` fails because the network isn't found. The way out: `up -d` that site first, which makes the network again, then `up -d` Folio (add `--force-recreate` if it still says the network isn't found). Or comment Folio's lines out again, which is the only way if that site was rolled back to a version without the network. In a shared `docker-compose.yml`, a plain `docker compose up -d` there fails for the other services too while the network is missing, with the same way out; keeping Folio in its own `docker-compose.folio.yml` avoids that.
- That app's container can reach the panel's port over this network, so `PANEL_KEY` must be set.
- `mp-feedback` normally lies in the default `TRUSTED_PROXIES`, so that container would also be believed about a visitor's address on Folio's own `/api/feedback`. To leave it out, set `TRUSTED_PROXIES` to loopback and the subnet of Folio's own default network: `docker inspect folio -f '{{range $n, $v := .NetworkSettings.Networks}}{{println $n}}{{end}}'` lists the networks Folio's container is on, and its own default network is the one that isn't `mp-feedback`; `docker network inspect -f '{{range .IPAM.Config}}{{.Subnet}}{{end}}' <name>` prints the subnet, and the setting is `TRUSTED_PROXIES=127.0.0.0/8,::1,<that subnet>`. Look again after the network has been removed and made anew, and run check 10 of the test checklist below.
- Rolled back to a version from before this, Folio takes no new reports of that app, shows the kept ones as its own and keeps them by `KEEP_DAYS` and `KEEP_DONE_DAYS` (with `KEEP_DAYS=0`, open ones for ever: delete them in the panel yourself).

## Test checklist

1. On the LAN, `http://192.168.1.x:8383/` opens Folio, and Send feedback shows a Send button and "Reports go to Peter."
2. `https://folio.polimorph.dev/` opens Folio from outside too (a phone off Wi-Fi).
3. Send a problem with technical details from there: Folio says "Thanks. Your report was sent." and the phone's ntfy app shows "Folio: a problem".
4. `http://192.168.1.x:8384/` asks for the access key, refuses a wrong one and shows the report with the right one. Try the search, the sort, the "Show 10 per page" dropdown at the bottom and the page buttons (they appear once there are more reports than fit a page), then Done, Reopen and Delete.
5. `docker compose restart folio`: the reports, and which are done, are still there; the panel asks for the key again.
6. From outside the LAN, nothing reaches the panel.
7. A sixth report from the same place within ten minutes is refused with a message to try later (Folio itself waits 30 seconds between sends).
8. With `PANEL_KEY=change-me` (try it once) the panel says it is off, `docker logs folio` says why, and Folio still opens.
9. Sign out in the panel, then press Back: the panel asks for the key.
10. With `LOG_CLIENTS=1`, a report from outside is logged with the visitor's address as the counted address (see Updating); two visitors on different networks aren't limited together.
11. `docker exec folio touch /app/x` fails (read-only), `docker inspect folio` shows `CapDrop ALL` and user 1000, and `docker exec folio find / -xdev -perm /6000 -type f 2>/dev/null` prints nothing (no program can switch users).
12. `docker compose ps` shows folio as healthy, and the build sends about 1.5 MB of context (folio.html and feedback.js), not the whole folder (the allow-list works). `docker exec folio ls -la /app /app/site` lists only feedback.js, data and site/folio.html.
13. `bash Folio/deploy/update.sh` twice in a row: the second says everything is unchanged and finishes without errors.
14. Folio opened inside another site's frame is refused.
15. From a LAN machine, send six reports, each with a different `cf-connecting-ip`, and check that the sixth is refused with 429 (a LAN machine can't claim other addresses); then delete the test reports in the panel. Replace 192.168.1.x with the host's address:
    ```
    for i in 1 2 3 4 5 6; do curl -s -o /dev/null -w '%{http_code}\n' -H 'Content-Type: application/json' -H "cf-connecting-ip: 1.2.3.$i" -d '{"kind":"idea","text":"address test","elapsed":5}' http://192.168.1.x:8383/api/feedback; done
    ```
    It should print 201 five times, then 429.
16. Eleven wrong panel keys from a LAN machine reach 429 even with rotated headers, and after that even the right key is refused until the ten minutes pass.
17. With Master Procrastinator's reports on: a report sent from that app is in the panel under Master Procrastinator and not under Folio, the alert says only the kind, and checks 10 and 15 still pass.

## Notes

- The ports are published on IPv4 only (`0.0.0.0:`). Docker passes an IPv6 connection to the container through its proxy from the gateway's address (172.18.0.1), which the server trusts as the tunnel's; an IPv6 client could then claim another address, and all IPv6 panel clients would share one lockout. The tunnel's route is IPv4, so nothing is lost. Keep the binding if you paste the service into another file.
- The panel listens on every IPv4 address the host has (the ports are published on IPv4 only, see above), so anything on the LAN can reach it, with the key. To narrow it to one address, publish it as `"192.168.1.x:8384:8081"`.
- On ntfy.sh anyone who knows a topic's name can read what's sent to it, so the example `.env` leaves a report's first line out of notifications (`NTFY_FIRST_LINE=no`): they say only which kind of report arrived. Set it to `yes` for the first line too, ideally with a topic name nobody would guess, or a reserved topic and `NTFY_TOKEN`.
- If Folio works on the LAN but not through Cloudflare, check that Rocket Loader is off for the domain (it rewrites a page's scripts).
- Docker's `no-new-privileges` isn't used because some Docker installs refuse it. Snap-installed Docker is one, since AppArmor confines Docker itself there. On those, the container restarts over and over and `docker logs folio` repeats `exec /usr/local/bin/docker-entrypoint.sh: operation not permitted`. If your compose file has `security_opt: [no-new-privileges:true]` from an earlier version of this README, delete it. Instead, the image takes the setuid and setgid bits off every file, which protects the same way here: no program in the container can switch users, and with every capability dropped, none could gain one anyway.
- Once Folio has joined `mp-feedback`, it needs that network to start (Master Procrastinator's reports, The network).
- Every setting is listed in docs/hosting.md.
