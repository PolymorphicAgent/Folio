#!/usr/bin/env bash
# Tests deploy/update.sh without the homelab: a temporary "GitHub" repository, a compose folder with a clone of it, and a
# stand-in `docker` that only records what it was asked. Run: bash tests/deploy/test-update.sh (Git Bash on Windows works).
set -uo pipefail
here=$(cd "$(dirname "$0")/../.." && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
pass=0; fail=0
ok(){ if [ "$2" = 0 ]; then pass=$((pass+1)); else fail=$((fail+1)); echo "FAIL $1"; fi; }
has(){ grep -qF -- "$2" <<<"$1"; }

git config --global --get user.email >/dev/null 2>&1 || export GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@t GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@t
mkdir "$tmp/origin" && cd "$tmp/origin" && git init -q -b main .
mkdir -p deploy server
cp "$here"/deploy/{Dockerfile.folio,Dockerfile.folio.dockerignore,docker-compose.folio.yml,.env.example,update.sh} deploy/
echo "// feedback" > server/feedback.js; echo "<html>" > folio.html
git add -A && git commit -qm one && git tag v1.0.0

mkdir "$tmp/bin"
cat > "$tmp/bin/docker" <<'EOS'
#!/usr/bin/env bash
echo "docker $*" >> "$DOCKER_LOG"
exit "${DOCKER_FAIL:-0}"
EOS
chmod +x "$tmp/bin/docker"
export DOCKER_LOG="$tmp/docker.log" PATH="$tmp/bin:$PATH"

# --- own compose file, first run: files are made from the templates, docker is asked to check and rebuild
mkdir "$tmp/c1" && cd "$tmp/c1" && git clone -q "$tmp/origin" Folio
cp Folio/deploy/docker-compose.folio.yml .
out=$(bash Folio/deploy/update.sh 2>&1); rc=$?
ok "first run succeeds" $rc
ok "Dockerfile.folio added" $([ -f Dockerfile.folio ]; echo $?)
ok "dockerignore added" $([ -f Dockerfile.folio.dockerignore ]; echo $?)
ok "no .bak when nothing changed" $([ ! -e Dockerfile.folio.bak ]; echo $?)
ok ".env made from the example" $(cmp -s .env Folio/deploy/.env.example; echo $?)
has "$out" "Made .env"; ok "says it made .env" $?
ok "compose file is checked, then the service rebuilt (with -f)" $([ "$(cat "$DOCKER_LOG")" = "docker compose -f docker-compose.folio.yml config -q
docker compose -f docker-compose.folio.yml up -d --build folio" ]; echo $?)

# --- second run: unchanged, .env is never overwritten
echo "PANEL_KEY=my-own-long-key-0123456789" > .env; echo "CONTACT=Me" >> .env
: > "$DOCKER_LOG"
out=$(bash Folio/deploy/update.sh 2>&1); rc=$?
ok "second run succeeds" $rc
ok ".env kept" $([ "$(head -1 .env)" = "PANEL_KEY=my-own-long-key-0123456789" ]; echo $?)
has "$out" "already up to date"; ok "says up to date" $?
has "$out" "Dockerfile.folio is unchanged"; ok "says Dockerfile unchanged" $?
has "$out" "TRUSTED_PROXIES"; ok "names a setting .env lacks (a commented one)" $?
has "$out" "NTFY_TOPIC"; ok "names an active setting .env lacks" $?
if grep -q "PANEL_KEY" <<<"$(grep 'doesn.t mention' <<<"$out")"; then ok "does not name a setting .env has" 1; else ok "does not name a setting .env has" 0; fi
printf '# LOG_CLIENTS=1\nTRUSTED_PROXIES=10.0.0.0/8\n' >> .env
out=$(bash Folio/deploy/update.sh 2>&1)
if grep -E "mention.*(LOG_CLIENTS|TRUSTED_PROXIES)" <<<"$out" >/dev/null; then ok "a commented or set copy counts as mentioned" 1; else ok "a commented or set copy counts as mentioned" 0; fi

# --- a template changes upstream: pulled, old copy kept as .bak, mine replaced
cd "$tmp/origin"
echo "# newer" >> deploy/Dockerfile.folio
sed -i 's/8384:8081/8385:8081/' deploy/docker-compose.folio.yml
git commit -qam two
cd "$tmp/c1"; : > "$DOCKER_LOG"
old_df=$(cat Dockerfile.folio)
out=$(bash Folio/deploy/update.sh 2>&1); rc=$?
ok "update succeeds" $rc
ok "Dockerfile replaced" $(grep -q "# newer" Dockerfile.folio; echo $?)
ok "old Dockerfile saved as .bak" $([ "$(cat Dockerfile.folio.bak)" = "$old_df" ]; echo $?)
has "$out" "Updated Dockerfile.folio (the old one is saved as Dockerfile.folio.bak)"; ok "says so" $?
ok "dockerignore untouched (no .bak)" $([ ! -e Dockerfile.folio.dockerignore.bak ]; echo $?)
ok "own compose file replaced, old kept" $(grep -q 8385 docker-compose.folio.yml && grep -q 8384 docker-compose.folio.yml.bak; echo $?)

# --- shared compose file: no docker-compose.folio.yml here, so what changed is shown instead; docker is called without -f
mkdir "$tmp/c2" && cd "$tmp/c2" && git clone -q "$tmp/origin" Folio && git -C Folio reset -q --hard v1.0.0
echo "PANEL_KEY=my-own-long-key-0123456789" > .env
: > "$DOCKER_LOG"
out=$(bash Folio/deploy/update.sh 2>&1); rc=$?
ok "shared: succeeds" $rc
has "$out" "shared compose file"; ok "shared: says what changed in the service" $?
has "$out" "+      - \"8385:8081\""; ok "shared: shows the diff" $?
ok "shared: no compose file created" $([ ! -e docker-compose.folio.yml ]; echo $?)
ok "shared: docker without -f" $([ "$(cat "$DOCKER_LOG")" = "docker compose config -q
docker compose up -d --build folio" ]; echo $?)

# --- --no-build never touches docker; a failing config check stops before the rebuild
cd "$tmp/c2"; : > "$DOCKER_LOG"
out=$(bash Folio/deploy/update.sh --no-build 2>&1); rc=$?
ok "--no-build succeeds" $rc
ok "--no-build leaves docker alone" $([ ! -s "$DOCKER_LOG" ]; echo $?)
: > "$DOCKER_LOG"
out=$(DOCKER_FAIL=1 bash Folio/deploy/update.sh 2>&1); rc=$?
ok "a failing compose check fails the script" $([ $rc -ne 0 ]; echo $?)
ok "and the service isn't rebuilt" $([ "$(cat "$DOCKER_LOG")" = "docker compose config -q" ]; echo $?)

# --- the pull can't be forced: a clone that has diverged stops the script
cd "$tmp/c2/Folio" && echo x > local.txt && git add local.txt && git commit -qm local && cd ..
cd "$tmp/origin" && echo y > other.txt && git add other.txt && git commit -qm other && cd "$tmp/c2"
: > "$DOCKER_LOG"
out=$(bash Folio/deploy/update.sh 2>&1); rc=$?
ok "a diverged clone fails the script" $([ $rc -ne 0 ]; echo $?)
ok "and nothing is rebuilt" $([ ! -s "$DOCKER_LOG" ]; echo $?)

# --- wrong folder, bad option
mkdir "$tmp/c3" && cd "$tmp/c3"
out=$(bash "$tmp/origin/deploy/update.sh" 2>&1); rc=$?
ok "no Folio/ clone: refuses, says why" $([ $rc -ne 0 ] && has "$out" "no Folio/ clone"; echo $?)
out=$(bash "$tmp/origin/deploy/update.sh" --nope 2>&1); rc=$?
ok "unknown option is refused" $([ $rc -eq 2 ]; echo $?)

cd "$here"
ok "update.sh has LF line endings" $([ -z "$(tr -dc '\r' < deploy/update.sh)" ]; echo $?)
echo "$pass passed, $fail failed"
[ "$fail" = 0 ]
