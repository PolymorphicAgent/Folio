#!/usr/bin/env bash
# Updates Folio on the homelab. Run it in the compose folder (the one holding .env and the Folio/ clone):
#   bash Folio/deploy/update.sh            pull, refresh the templates, rebuild and restart the folio service
#   bash Folio/deploy/update.sh --no-build the same without Docker: pull and refresh the files, then stop
# What it does, in order (deploy/README.md has the picture):
#   1. git -C Folio pull --ff-only          (the clone pulls from GitHub; it never merges or rewrites anything)
#   2. Dockerfile.folio and Dockerfile.folio.dockerignore: copied from Folio/deploy/ when they changed, the old copy saved as .bak
#   3. docker-compose.folio.yml: the same, if that file is in this folder (Folio's own compose file); if the service lives in
#      a shared docker-compose.yml, it shows what changed in the template and leaves the file to you
#   4. .env: made from .env.example when missing, never overwritten; settings the example has and .env doesn't mention are named
#   5. docker compose config -q, then docker compose up -d --build folio
# The whole script is read before it runs, so the pull can replace this very file safely.
set -euo pipefail

main(){
  local build=1 arg
  for arg in "$@"; do
    case "$arg" in
      --no-build) build=0;;
      -h|--help) sed -n '2,13p' "$0"; return 0;;
      *) echo "update.sh: unknown option $arg (use --no-build or --help)" >&2; return 2;;
    esac
  done

  local clone=Folio tpl=Folio/deploy
  if [ ! -d "$clone/.git" ]; then
    echo "update.sh: there is no Folio/ clone here. Run this in the compose folder (the one with .env), after: git clone <repository> Folio" >&2
    return 1
  fi

  local old new
  old=$(git -C "$clone" rev-parse HEAD)
  echo "Pulling Folio (fast-forward only)..."
  git -C "$clone" pull --ff-only
  new=$(git -C "$clone" rev-parse HEAD)
  if [ "$old" = "$new" ]; then echo "Folio was already up to date ($(git -C "$clone" describe --tags --always))."
  else echo "Folio is now at $(git -C "$clone" describe --tags --always) (was $(git -C "$clone" rev-parse --short "$old"))."; fi

  # a template copied over its older copy, which is kept as <name>.bak
  sync_file(){
    local name=$1
    if [ ! -f "$tpl/$name" ]; then echo "update.sh: $tpl/$name is missing from the clone" >&2; return 1; fi
    if [ ! -f "$name" ]; then cp "$tpl/$name" "$name"; echo "Added $name."
    elif cmp -s "$tpl/$name" "$name"; then echo "$name is unchanged."
    else cp "$name" "$name.bak"; cp "$tpl/$name" "$name"; echo "Updated $name (the old one is saved as $name.bak)."; fi
  }
  sync_file Dockerfile.folio
  sync_file Dockerfile.folio.dockerignore

  local compose=()
  if [ -f docker-compose.folio.yml ]; then
    sync_file docker-compose.folio.yml
    compose=(-f docker-compose.folio.yml)
  elif [ "$old" != "$new" ] && ! git -C "$clone" diff --quiet "$old" "$new" -- deploy/docker-compose.folio.yml; then
    echo "The folio: service in Folio/deploy/docker-compose.folio.yml changed. This folder has no docker-compose.folio.yml, so the"
    echo "service is in a shared compose file: apply this change to it by hand:"
    git -C "$clone" diff "$old" "$new" -- deploy/docker-compose.folio.yml | sed 's/^/    /'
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

  if [ "$build" = 0 ]; then echo "--no-build: stopping before Docker."; return 0; fi
  docker compose ${compose[@]+"${compose[@]}"} config -q
  docker compose ${compose[@]+"${compose[@]}"} up -d --build folio
  echo "Done. Check: docker logs folio"
}
main "$@"; exit
