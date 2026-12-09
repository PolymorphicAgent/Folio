# fix/checkpoint-1 (v1.3.2): what the user's testing at checkpoint 1 finds

Goal: fix what the user reports from the CP1 checklist (docs/roadmap.md, "Checkpoint 1"), then merge as v1.3.2 before v1.4.0 and v1.5.0.
The user is still testing; more findings may come. Merge only once their batch is in (or they say to merge).

## Findings

1. [x] Homelab: the folio container restarts over and over; `docker logs folio` repeats
   `exec /usr/local/bin/docker-entrypoint.sh: operation not permitted`.
   - Cause: v1.0.0's template added `security_opt: [no-new-privileges:true]` (the stage-8 setup, same image and user, had no
     hardening options). EPERM at runc's exec, before the entrypoint runs, is what an AppArmor-confined Docker gives under
     no-new-privileges (snap-installed Docker: Launchpad bug 1908448). cap_drop, read_only and tmpfs can't cause EPERM at exec.
   - Fix: the compose template drops exactly the two `security_opt` lines (nothing else, so a homelab copy edited by deleting
     them is byte-identical to the new template and update.sh says "unchanged"); Dockerfile.folio strips setuid/setgid bits
     (`find / -xdev -perm /6000 -type f -exec chmod a-s {} +`); README (hardening line, migration step 4, checklist 11, a Notes
     bullet) and decisions.md say why.
   - Confirmed by the user (2026-12-09): with the two lines deleted on the homelab the container starts, and `docker logs folio`
     ends with the normal start line (its 6 old reports kept, ntfy on). The new Dockerfile line isn't tested yet (no Docker
     access on this machine): v1.3.2's update on the homelab is its test, so the release message should ask for checklist item
     11 (`docker exec folio find / -xdev -perm /6000 -type f 2>/dev/null` prints nothing) after update.sh rebuilds.

## Next step

Wait for the rest of the user's CP1 report (they're running the checklist now). Then: more fixes if any; the suites (unit, server, deploy, browser); an Opus review; the browser
check; release prep (FOLIO_BUILD v1.3.2, root folio.html, roadmap History line, delete this note); merge --no-ff.

## Gotchas

- Keep the compose template's change to the two deleted lines: any other edit makes the user's hand-edited copy differ from
  the template, and update.sh would stop with exit 3 until `--applied`.
