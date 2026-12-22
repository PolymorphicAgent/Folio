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
- The reports are `/mnt/sata512/folio/data/reports.jsonl`, one per line (and `reports.bad.jsonl` if any line couldn't be read): back them up with the rest of /mnt/sata512.
- To check the Cloudflare setup, put `LOG_CLIENTS=1` in `.env`, restart, send a report and read `docker logs folio`: the line names the socket address (Docker's gateway, 172.18.0.1) and the address it was counted as (the visitor's). If a visitor from outside is counted as the gateway, `CLIENT_IP_HEADER` isn't arriving or the gateway isn't in `TRUSTED_PROXIES`. Remove the setting afterwards.
- `bash tests/deploy/test-update.sh` (in the repository) tests update.sh against a temporary repository with a stand-in for docker.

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

## Notes

- The ports are published on IPv4 only (`0.0.0.0:`). Docker passes an IPv6 connection to the container through its proxy from the gateway's address (172.18.0.1), which the server trusts as the tunnel's; an IPv6 client could then claim another address, and all IPv6 panel clients would share one lockout. The tunnel's route is IPv4, so nothing is lost. Keep the binding if you paste the service into another file.
- The panel listens on every IPv4 address the host has (the ports are published on IPv4 only, see above), so anything on the LAN can reach it, with the key. To narrow it to one address, publish it as `"192.168.1.x:8384:8081"`.
- On ntfy.sh anyone who knows a topic's name can read what's sent to it, so the example `.env` leaves a report's first line out of notifications (`NTFY_FIRST_LINE=no`): they say only which kind of report arrived. Set it to `yes` for the first line too, ideally with a topic name nobody would guess, or a reserved topic and `NTFY_TOKEN`.
- If Folio works on the LAN but not through Cloudflare, check that Rocket Loader is off for the domain (it rewrites a page's scripts).
- Docker's `no-new-privileges` isn't used because some Docker installs refuse it. Snap-installed Docker is one, since AppArmor confines Docker itself there. On those, the container restarts over and over and `docker logs folio` repeats `exec /usr/local/bin/docker-entrypoint.sh: operation not permitted`. If your compose file has `security_opt: [no-new-privileges:true]` from an earlier version of this README, delete it. Instead, the image takes the setuid and setgid bits off every file, which protects the same way here: no program in the container can switch users, and with every capability dropped, none could gain one anyway.
- Every setting is listed in docs/hosting.md.
