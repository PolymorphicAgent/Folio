#!/usr/bin/env bash
# Updates Folio on the homelab. Run it in the compose folder (the one holding .env and the Folio/ clone):
#   bash Folio/deploy/update.sh             pull, refresh the templates, rebuild and restart the folio service
#   bash Folio/deploy/update.sh --no-build  the same without Docker: pull and refresh the files, then stop
#   bash Folio/deploy/update.sh --applied   after a stop for changes of yours (exit 3): take those as done, then update as usual
# What it does, in order (deploy/README.md has the picture):
#   1. git -C Folio pull --ff-only          (the clone pulls from GitHub; it never merges or rewrites anything), then prints the version
#      and commit the page (Folio/folio.html) says it is, as the home page's last line will show it
#   2. Dockerfile.folio, Dockerfile.folio.dockerignore and (if it is in this folder) docker-compose.folio.yml: a missing one is
#      copied; an unedited copy of any version is replaced (the old one saved as .bak); a copy you edited is NEVER overwritten:
#      if the template changed since this folder was last brought up to date, the new one is written as <name>.new, the change
#      is shown, and the script stops (exit 3). A shared compose file (no docker-compose.folio.yml here) gets the same stop.
#   3. .env: made from .env.example when missing, never overwritten; settings the example has and .env doesn't mention are named
#   4. docker compose config -q, then docker compose up -d --build folio (with COMPOSE_IGNORE_ORPHANS=true for Folio's own file,
#      so Compose never offers to remove the other services of a shared folder)
# "Brought up to date" is the ref refs/folio/applied in the clone. A stop for changes records the commit it showed (refs/folio/pending)
# and leaves the ref alone, so a plain rerun shows the same change again. --applied moves the ref to that commit, then runs the
# normal steps above, so anything newer is shown too. Exit codes: 0 ok, 2 a bad option, 3 changes of yours to apply first;
# any other non-zero status is an error.
# The whole script is read before it runs, so the pull can replace this very file safely.
set -euo pipefail

main(){
  local build=1 applied=0 arg
  for arg in "$@"; do
    case "$arg" in
      --no-build) build=0;;
      --applied) applied=1;;
      -h|--help) sed -n '2,20p' "$0"; return 0;;
      *) echo "update.sh: unknown option $arg (use --no-build, --applied or --help)" >&2; return 2;;
    esac
  done

  local clone=Folio tpl=Folio/deploy ref=refs/folio/applied
  if [ ! -d "$clone/.git" ]; then
    echo "update.sh: there is no Folio/ clone here. Run this in the compose folder (the one with .env), after: git clone <repository> Folio" >&2
    return 1
  fi

  local compose=() own=0 pending=0 base head names=(Dockerfile.folio Dockerfile.folio.dockerignore) pref=refs/folio/pending
  head=$(git -C "$clone" rev-parse HEAD)
  if [ -f docker-compose.folio.yml ]; then own=1; compose=(-f docker-compose.folio.yml); names+=(docker-compose.folio.yml); fi

  if [ "$applied" = 1 ]; then
    local shown n
    shown=$(git -C "$clone" rev-parse -q --verify "$pref^{commit}" 2>/dev/null || true)
    if [ -n "$shown" ]; then
      git -C "$clone" update-ref "$ref" "$shown"; git -C "$clone" update-ref -d "$pref"
      for n in "${names[@]}"; do rm -f "$n.new"; done
      echo "Taking the changes you were shown as applied."
    else
      echo "Nothing was waiting for --applied; updating as usual."
    fi
  fi
  if true; then
    local old new
    # a clone on a tag or a commit (a rollback) isn't on a branch: a pull can't work there, and it isn't a problem with local changes or GitHub
    if ! git -C "$clone" symbolic-ref -q HEAD >/dev/null; then
      echo "update.sh: Folio/ is not on a branch (a rollback?): run git -C Folio checkout main first. Nothing was changed." >&2
      return 1
    fi
    old=$(git -C "$clone" rev-parse HEAD)
    echo "Pulling Folio (fast-forward only)..."
    if ! git -C "$clone" pull --ff-only; then
      echo "update.sh: the pull failed (git says why above; it is refused when Folio/ has changes of its own or has diverged, since only a fast-forward is allowed, and it needs GitHub to be reachable). Nothing was changed." >&2
      return 1
    fi
    new=$(git -C "$clone" rev-parse HEAD)
    if [ "$old" = "$new" ]; then echo "Folio was already up to date ($(git -C "$clone" describe --tags --always))."
    else echo "Folio is now at $(git -C "$clone" describe --tags --always) (was $(git -C "$clone" rev-parse --short "$old"))."; fi
    head=$new
    # what the live page itself says (its version and the commit it was built from), to compare with the page in the browser
    local pv pc
    pv=$(sed -nE "s/^const FOLIO_BUILD='([^']*)'.*/\1/p" "$clone/folio.html" 2>/dev/null | head -1 || true)
    pc=$(sed -nE "s/^<script>const FOLIO_COMMIT='([^']*)'.*/\1/p" "$clone/folio.html" 2>/dev/null | head -1 || true)
    if [ -n "$pv" ]; then echo "The page says Folio $pv${pc:+ · $pc}."; fi
    # the commit whose templates this folder was last brought up to date with (the commit before this pull, the first time)
    base=$(git -C "$clone" rev-parse -q --verify "$ref^{commit}" 2>/dev/null || true)
    # the first time there is no ref yet: it is set to base now, so that a stop for changes shows them again on the next run
    if [ -z "$base" ]; then base=$old; git -C "$clone" update-ref "$ref" "$base"; fi

    # whether the template changed between base and head (also when base has no such file)
    tpl_changed(){
      git -C "$clone" cat-file -e "$base:deploy/$1" 2>/dev/null || return 0
      ! git -C "$clone" diff --quiet "$base" "$head" -- "deploy/$1"
    }
    # whether a file is an unedited copy of any version of the template in the clone's history
    known_copy(){
      local h c
      h=$(git hash-object --no-filters "$1")
      for c in $(git -C "$clone" rev-list --full-history "$head" -- "deploy/$1"); do
        [ "$(git -C "$clone" rev-parse -q --verify "$c:deploy/$1" 2>/dev/null || true)" = "$h" ] && return 0
      done
      return 1
    }
    sync_file(){
      local name=$1
      if [ ! -f "$tpl/$name" ]; then echo "update.sh: $tpl/$name is missing from the clone" >&2; return 1; fi
      if [ ! -f "$name" ]; then cp "$tpl/$name" "$name"; rm -f "$name.new"; echo "Added $name."
      elif cmp -s "$tpl/$name" "$name"; then rm -f "$name.new"; echo "$name is unchanged."
      elif known_copy "$name"; then cp "$name" "$name.bak"; cp "$tpl/$name" "$name"; rm -f "$name.new"; echo "Updated $name (the old one is saved as $name.bak)."
      elif tpl_changed "$name"; then
        cp "$tpl/$name" "$name.new"; pending=1
        echo "$name has changes of your own and the template changed: your file is kept, the new template is in $name.new. What changed in the template:"
        if git -C "$clone" cat-file -e "$base:deploy/$name" 2>/dev/null; then git -C "$clone" diff "$base" "$head" -- "deploy/$name" | sed 's/^/    /'
        else diff -u "$name" "$name.new" | sed 's/^/    /' || true; fi
      else echo "$name has changes of your own: kept (the template hasn't changed)."; fi
    }
    local n
    for n in "${names[@]}"; do sync_file "$n"; done

    if [ "$own" = 0 ] && tpl_changed docker-compose.folio.yml; then
      pending=1
      echo "The folio: service in Folio/deploy/docker-compose.folio.yml changed. This folder has no docker-compose.folio.yml, so the"
      echo "service is in a shared compose file: apply this change to the folio: service there by hand:"
      if git -C "$clone" cat-file -e "$base:deploy/docker-compose.folio.yml" 2>/dev/null; then git -C "$clone" diff "$base" "$head" -- deploy/docker-compose.folio.yml | sed 's/^/    /'
      else git -C "$clone" show "$head:deploy/docker-compose.folio.yml" | sed 's/^/    /'; fi
    fi
  fi

  if [ ! -f .env ]; then
    cp "$tpl/.env.example" .env
    echo "Made .env from .env.example: fill in PANEL_KEY (16 or more characters; the panel stays off while it is change-me) and CONTACT."
  else
    local missing=() k
    while IFS= read -r k; do
      grep -Eq "^[[:space:]]*#?[[:space:]]*$k=" .env || missing+=("$k")
    done < <(sed -nE 's/^[[:space:]]*#?[[:space:]]*([A-Z][A-Z0-9_]*)=.*/\1/p' "$tpl/.env.example" | sort -u)
    if [ ${#missing[@]} -gt 0 ]; then
      echo "Settings in Folio/deploy/.env.example that .env doesn't mention (the defaults apply; see the example's comments): ${missing[*]}"
    fi
  fi

  if [ "$pending" = 1 ]; then
    git -C "$clone" update-ref "$pref" "$head"
    echo "Stopping before Docker: apply the changes shown (merge each <name>.new into its file; for a shared compose file, edit the folio: service), then run: bash Folio/deploy/update.sh --applied"
    return 3
  fi
  git -C "$clone" update-ref "$ref" HEAD
  git -C "$clone" update-ref -d "$pref" || true
  if [ "$build" = 0 ]; then echo "--no-build: stopping before Docker."; return 0; fi
  # Folio's own file shares a Compose project with the shared docker-compose.yml: without this Compose would list the other services as orphans
  if [ "$own" = 1 ]; then export COMPOSE_IGNORE_ORPHANS=true; fi
  docker compose ${compose[@]+"${compose[@]}"} config -q
  docker compose ${compose[@]+"${compose[@]}"} up -d --build folio
  echo "Done. Check: docker logs folio"
}
main "$@"; exit
