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

# files exactly as committed (a Windows core.autocrlf would make checked-out copies differ from the templates' hashes)
export GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.autocrlf GIT_CONFIG_VALUE_0=false
git config --global --get user.email >/dev/null 2>&1 || export GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@t GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@t
mkdir "$tmp/origin" && cd "$tmp/origin" && git init -q -b main .
mkdir -p deploy server
cp "$here"/deploy/{Dockerfile.folio,Dockerfile.folio.dockerignore,docker-compose.folio.yml,.env.example,update.sh} deploy/
echo "// feedback" > server/feedback.js
# a stand-in page with the two lines update.sh reads (the stamp line, then the version in the script)
printf "<html>\n<script>const FOLIO_COMMIT='7c2e9d0';</script>\n<script>\nconst FOLIO_BUILD='v1.6.1';\n</script>\n" > folio.html
git add -A && git commit -qm one && git tag v1.0.0
tplfile=deploy/docker-compose.folio.yml

mkdir "$tmp/bin"
cat > "$tmp/bin/docker" <<'EOS'
#!/usr/bin/env bash
echo "docker $*" >> "$DOCKER_LOG"
echo "COMPOSE_IGNORE_ORPHANS=${COMPOSE_IGNORE_ORPHANS:-}" >> "$DOCKER_ENV"
exit "${DOCKER_FAIL:-0}"
EOS
chmod +x "$tmp/bin/docker"
unset COMPOSE_IGNORE_ORPHANS
export DOCKER_LOG="$tmp/docker.log" DOCKER_ENV="$tmp/docker.env" PATH="$tmp/bin:$PATH"

# --- own compose file, first run: files are made from the templates, docker is asked to check and rebuild
mkdir "$tmp/c1" && cd "$tmp/c1" && git clone -q "$tmp/origin" Folio
cp Folio/deploy/docker-compose.folio.yml .
out=$(bash Folio/deploy/update.sh 2>&1); rc=$?
ok "first run succeeds" $rc
has "$out" "The page says Folio v1.6.1 · 7c2e9d0."; ok "prints the page's own version and commit" $?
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
git commit -qam two && git tag v-two
cd "$tmp/c1"; : > "$DOCKER_LOG"
old_df=$(cat Dockerfile.folio)
out=$(bash Folio/deploy/update.sh 2>&1); rc=$?
ok "update succeeds" $rc
ok "Dockerfile replaced" $(grep -q "# newer" Dockerfile.folio; echo $?)
ok "old Dockerfile saved as .bak" $([ "$(cat Dockerfile.folio.bak)" = "$old_df" ]; echo $?)
has "$out" "Updated Dockerfile.folio (the old one is saved as Dockerfile.folio.bak)"; ok "says so" $?
ok "dockerignore untouched (no .bak)" $([ ! -e Dockerfile.folio.dockerignore.bak ]; echo $?)
ok "own compose file replaced, old kept" $(grep -q 8385 docker-compose.folio.yml && grep -q 8384 docker-compose.folio.yml.bak; echo $?)

# --- shared compose file: no docker-compose.folio.yml here, so what changed in the template is shown and the script stops (exit 3)
mkdir "$tmp/c2" && cd "$tmp/c2" && git clone -q "$tmp/origin" Folio && git -C Folio reset -q --hard v1.0.0
echo "PANEL_KEY=my-own-long-key-0123456789" > .env
: > "$DOCKER_LOG"; : > "$DOCKER_ENV"
out=$(bash Folio/deploy/update.sh 2>&1); rc=$?
ok "shared: stops with exit 3" $([ $rc -eq 3 ]; echo $?)
has "$out" "shared compose file"; ok "shared: says what changed in the service" $?
has "$out" "+      - \"0.0.0.0:8385:8081\""; ok "shared: shows the diff" $?
has "$out" "--applied"; ok "shared: says how to go on" $?
ok "shared: no compose file created" $([ ! -e docker-compose.folio.yml ]; echo $?)
ok "shared: docker not called while pending" $([ ! -s "$DOCKER_LOG" ]; echo $?)
ok "shared: the applied ref stays at the commit before the pull (v1.0.0)" $([ "$(git -C Folio rev-parse refs/folio/applied 2>/dev/null)" = "$(git -C Folio rev-parse v1.0.0)" ]; echo $?)
ok "shared: the pending ref records the commit that was shown" $([ "$(git -C Folio rev-parse refs/folio/pending 2>/dev/null)" = "$(git -C Folio rev-parse HEAD)" ]; echo $?)
out=$(bash Folio/deploy/update.sh 2>&1); rc=$?
ok "shared: a rerun stops again" $([ $rc -eq 3 ] && has "$out" "8385:8081"; echo $?)
out=$(bash Folio/deploy/update.sh --applied 2>&1); rc=$?
ok "shared: --applied goes on" $rc
ok "shared: docker without -f, and without COMPOSE_IGNORE_ORPHANS" $([ "$(cat "$DOCKER_LOG")" = "docker compose config -q
docker compose up -d --build folio" ] && ! grep -q "=true" "$DOCKER_ENV"; echo $?)
out=$(bash Folio/deploy/update.sh --no-build 2>&1); rc=$?
ok "shared: nothing pending afterwards" $rc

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
cd "$tmp/c2"; df_before=$(cksum < Dockerfile.folio)
cd "$tmp/c2/Folio" && echo x > local.txt && git add local.txt && git commit -qm local && cd ..
cd "$tmp/origin" && echo y > other.txt && git add other.txt && git commit -qm other && cd "$tmp/c2"
: > "$DOCKER_LOG"
out=$(bash Folio/deploy/update.sh 2>&1); rc=$?
ok "a diverged clone fails the script" $([ $rc -ne 0 ]; echo $?)
ok "and nothing is rebuilt" $([ ! -s "$DOCKER_LOG" ]; echo $?)
ok "the refusal mentions the fast-forward" $(grep -qi "fast-forward" <<<"$out"; echo $?)
ok "Dockerfile.folio is unchanged" $([ "$(cksum < Dockerfile.folio)" = "$df_before" ]; echo $?)

# --- wrong folder, bad option
mkdir "$tmp/c3" && cd "$tmp/c3"
out=$(bash "$tmp/origin/deploy/update.sh" 2>&1); rc=$?
ok "no Folio/ clone: refuses, says why" $([ $rc -ne 0 ] && has "$out" "no Folio/ clone"; echo $?)
out=$(bash "$tmp/origin/deploy/update.sh" --nope 2>&1); rc=$?
ok "unknown option is refused" $([ $rc -eq 2 ]; echo $?)


# --- more cases, each in its own compose folder. mk <folder> <rev>: a clone reset to rev, a .env, empty logs, the Dockerfiles in place
mk(){ mkdir "$tmp/$1" && cd "$tmp/$1" && git clone -q "$tmp/origin" Folio && git -C Folio reset -q --hard "$2"
  echo "PANEL_KEY=my-own-long-key-0123456789" > .env; cp Folio/deploy/Dockerfile.folio Folio/deploy/Dockerfile.folio.dockerignore .; : > "$DOCKER_LOG"; : > "$DOCKER_ENV"; }
run(){ out=$(bash Folio/deploy/update.sh "$@" 2>&1); rc=$?; }
tplchange(){ ( cd "$tmp/origin" && echo "# change $1" >> $tplfile && git commit -qam "template $1" ); }
BUILT='docker compose -f docker-compose.folio.yml config -q
docker compose -f docker-compose.folio.yml up -d --build folio'

# (a) an edited own compose file, the template unchanged: kept, builds, no .new
mk ca v-two; cp Folio/$tplfile .; echo "# mine" >> docker-compose.folio.yml
run
ok "a: succeeds" $rc
ok "a: the edited file is kept" $(grep -q "# mine" docker-compose.folio.yml; echo $?)
ok "a: no .new and no .bak" $([ ! -e docker-compose.folio.yml.new ] && [ ! -e docker-compose.folio.yml.bak ]; echo $?)
has "$out" "has changes of your own: kept"; ok "a: says it kept it" $?
ok "a: builds" $([ "$(cat "$DOCKER_LOG")" = "$BUILT" ]; echo $?)
ok "e: own-file mode passes COMPOSE_IGNORE_ORPHANS=true to docker" $([ "$(sort -u "$DOCKER_ENV")" = "COMPOSE_IGNORE_ORPHANS=true" ]; echo $?)

# (b) an edited own compose file and an upstream template change: kept, .new, the diff, exit 3; --applied goes on
tplchange b; : > "$DOCKER_LOG"
run
ok "b: stops with exit 3" $([ $rc -eq 3 ]; echo $?)
ok "b: the edited file is kept" $(grep -q "# mine" docker-compose.folio.yml; echo $?)
ok "b: .new is the new template" $(cmp -s docker-compose.folio.yml.new Folio/$tplfile; echo $?)
has "$out" "+# change b"; ok "b: the diff is shown" $?
ok "b: docker not called" $([ ! -s "$DOCKER_LOG" ]; echo $?)
run
ok "b: a plain rerun stops again, with the diff" $([ $rc -eq 3 ] && has "$out" "+# change b"; echo $?)
ok "b: and still no docker call" $([ ! -s "$DOCKER_LOG" ]; echo $?)
run --applied
ok "b: --applied succeeds" $rc
ok "b: --applied removes .new" $([ ! -e docker-compose.folio.yml.new ]; echo $?)
ok "b: --applied builds" $([ "$(cat "$DOCKER_LOG")" = "$BUILT" ]; echo $?)
: > "$DOCKER_LOG"; run
ok "b: a plain run after that builds with nothing pending" $([ $rc -eq 0 ] && [ "$(cat "$DOCKER_LOG")" = "$BUILT" ] && [ ! -e docker-compose.folio.yml.new ]; echo $?)
ok "b: and its template change is not found again" $(! has "$out" "the template changed"; echo $?)

# (c) an unedited copy of an OLDER template after a manual pull that bypassed the script: replaced from the history
mk cc v-two; cp Folio/$tplfile .
run
ok "c: first run builds" $rc
tplchange c
git -C Folio pull -q --ff-only
rm -f docker-compose.folio.yml.bak; : > "$DOCKER_LOG"; run
ok "c: succeeds" $rc
ok "c: the old copy is replaced by the template" $(cmp -s docker-compose.folio.yml Folio/$tplfile; echo $?)
ok "c: the old copy is saved as .bak and there is no .new" $([ -e docker-compose.folio.yml.bak ] && [ ! -e docker-compose.folio.yml.new ]; echo $?)
ok "c: builds" $([ "$(cat "$DOCKER_LOG")" = "$BUILT" ]; echo $?)

# (d) shared mode and a template change: the diff, exit 3, no docker; a rerun stops again; --applied builds (also with --no-build)
mk cd1 "$(git -C "$tmp/origin" rev-parse HEAD)"
run
ok "d: first run builds" $([ $rc -eq 0 ] && [ "$(cat "$DOCKER_LOG")" = "docker compose config -q
docker compose up -d --build folio" ]; echo $?)
tplchange d; : > "$DOCKER_LOG"
run
ok "d: stops with exit 3 and shows the diff" $([ $rc -eq 3 ] && has "$out" "+# change d"; echo $?)
ok "d: no docker call" $([ ! -s "$DOCKER_LOG" ]; echo $?)
run
ok "d: a rerun stops again" $([ $rc -eq 3 ] && has "$out" "+# change d"; echo $?)
run --applied
ok "d: --applied builds" $([ $rc -eq 0 ] && [ "$(cat "$DOCKER_LOG")" = "docker compose config -q
docker compose up -d --build folio" ]; echo $?)
tplchange d2; : > "$DOCKER_LOG"
run
ok "d: a second change stops too" $([ $rc -eq 3 ]; echo $?)
run --applied --no-build
ok "d: --applied combines with --no-build (no docker)" $([ $rc -eq 0 ] && [ ! -s "$DOCKER_LOG" ]; echo $?)
run --no-build
ok "d: and nothing is pending afterwards" $rc
ok "e: shared mode doesn't pass COMPOSE_IGNORE_ORPHANS" $(! grep -q "=true" "$DOCKER_ENV"; echo $?)


# --applied after a manual pull of another change: that one is shown too (exit 3, no build); a second --applied builds
mk ci "$(git -C "$tmp/origin" rev-parse HEAD)"; cp Folio/$tplfile .; echo "# mine" >> docker-compose.folio.yml
run
ok "i: first run keeps the edited file and builds" $([ $rc -eq 0 ] && [ "$(cat "$DOCKER_LOG")" = "$BUILT" ]; echo $?)
tplchange i1; run
ok "i: a template change stops (exit 3)" $([ $rc -eq 3 ]; echo $?)
shown=$(git -C Folio rev-parse HEAD)
ok "i: the pending ref records the shown commit, the applied ref stays behind" $([ "$(git -C Folio rev-parse refs/folio/pending)" = "$shown" ] && [ "$(git -C Folio rev-parse refs/folio/applied)" != "$shown" ]; echo $?)
tplchange i2; git -C Folio pull -q --ff-only; : > "$DOCKER_LOG"
run --applied
ok "i: --applied shows the newer change and stops again" $([ $rc -eq 3 ] && has "$out" "+# change i2" && ! has "$out" "+# change i1"; echo $?)
ok "i: no docker call, and the applied ref is the commit that was shown" $([ ! -s "$DOCKER_LOG" ] && [ "$(git -C Folio rev-parse refs/folio/applied)" = "$shown" ]; echo $?)
run --applied
ok "i: a second --applied builds" $([ $rc -eq 0 ] && [ "$(cat "$DOCKER_LOG")" = "$BUILT" ] && [ ! -e docker-compose.folio.yml.new ]; echo $?)
ok "i: the --applied run drops the pending ref and moves the applied ref to HEAD" $(! git -C Folio rev-parse -q --verify refs/folio/pending >/dev/null && [ "$(git -C Folio rev-parse refs/folio/applied)" = "$(git -C Folio rev-parse HEAD)" ]; echo $?)

# --applied on a fresh folder with nothing waiting: a plain update, with one line saying so; missing templates are copied
mkdir "$tmp/cfresh" && cd "$tmp/cfresh" && git clone -q "$tmp/origin" Folio; echo "PANEL_KEY=my-own-long-key-0123456789" > .env; : > "$DOCKER_LOG"
run --applied
ok "fresh: --applied succeeds" $rc
ok "fresh: says once that nothing was waiting" $([ "$(grep -c "Nothing was waiting" <<<"$out")" = 1 ]; echo $?)
ok "fresh: the missing templates were copied" $([ -f Dockerfile.folio ] && [ -f Dockerfile.folio.dockerignore ]; echo $?)
ok "fresh: builds" $([ "$(cat "$DOCKER_LOG")" = "docker compose config -q
docker compose up -d --build folio" ]; echo $?)

# an unedited copy OLDER than the applied ref is still recognised and replaced (with a .bak)
mk co "$(git -C "$tmp/origin" rev-parse HEAD)"; git -C Folio show v1.0.0:$tplfile > docker-compose.folio.yml; cp docker-compose.folio.yml old.copy
git -C Folio update-ref refs/folio/applied v-two
run
ok "older: the old unedited copy is replaced and saved as .bak" $([ $rc -eq 0 ] && cmp -s docker-compose.folio.yml Folio/$tplfile && cmp -s docker-compose.folio.yml.bak old.copy; echo $?)

# a .new left beside a file that now equals the template is removed by a plain run
mk cn "$(git -C "$tmp/origin" rev-parse HEAD)"; cp Folio/$tplfile .; echo stale > docker-compose.folio.yml.new
run
ok "stale .new: removed when the file equals the template" $([ $rc -eq 0 ] && [ ! -e docker-compose.folio.yml.new ]; echo $?)

# a clean run drops the pending ref: a stop, the .new merged by hand (here: copied over), then a plain run
mk ce "$(git -C "$tmp/origin" rev-parse HEAD)"; cp Folio/$tplfile .; echo "# mine" >> docker-compose.folio.yml
run
tplchange e1; run
ok "e1: a template change stops and records the pending ref" $([ $rc -eq 3 ] && git -C Folio rev-parse -q --verify refs/folio/pending >/dev/null; echo $?)
cp docker-compose.folio.yml.new docker-compose.folio.yml; : > "$DOCKER_LOG"
run
ok "e1: a plain run after merging builds" $([ $rc -eq 0 ] && [ "$(cat "$DOCKER_LOG")" = "$BUILT" ]; echo $?)
ok "e1: the clean run drops the pending ref" $(! git -C Folio rev-parse -q --verify refs/folio/pending >/dev/null; echo $?)
ok "e1: and moves the applied ref to HEAD" $([ "$(git -C Folio rev-parse refs/folio/applied)" = "$(git -C Folio rev-parse HEAD)" ]; echo $?)

# a version that a later --no-ff merge overrode: default history simplification skips it, --full-history finds it
( cd "$tmp/origin" && P=$(git rev-parse HEAD) && echo "# Z" >> $tplfile && git commit -qam "template Z" && git rev-parse HEAD > "$tmp/zrev" \
  && git checkout -q -b side "$P" && echo "# Y" >> $tplfile && git commit -qam "template Y" \
  && git checkout -q main && { git merge --no-ff --no-commit side >/dev/null 2>&1 || true; } && git checkout side -- $tplfile && git commit -qm "merge side" )
mk cm "$(cat "$tmp/zrev")"; cp Folio/$tplfile .
run
ok "merge: an unedited copy of a version a merge overrode is replaced by the merged template" $([ $rc -eq 0 ] && cmp -s docker-compose.folio.yml Folio/$tplfile && grep -q "# Y" docker-compose.folio.yml && ! grep -q "# Z" docker-compose.folio.yml; echo $?)
ok "merge: with a .bak holding the old copy, and no .new" $(grep -q "# Z" docker-compose.folio.yml.bak && [ ! -e docker-compose.folio.yml.new ]; echo $?)

# (g) a dirty clone: the pull would overwrite a local change
( cd "$tmp/origin" && git rev-parse HEAD > "$tmp/before" && echo "<!-- upstream -->" >> folio.html && git commit -qam "folio.html changed" )
mk cg "$(cat "$tmp/before")"; cp Folio/$tplfile .
echo "local" >> Folio/folio.html
run
ok "g: a dirty clone fails the script" $([ $rc -ne 0 ]; echo $?)
ok "g: no docker call" $([ ! -s "$DOCKER_LOG" ]; echo $?)
ok "g: no .bak files" $([ -z "$(ls *.bak 2>/dev/null)" ]; echo $?)
ok "g: says the pull was refused" $(grep -qi "fast-forward" <<<"$out"; echo $?)

# (h) a clone on a tag (a rollback): not on a branch, so it says so, instead of blaming local changes or GitHub
mk ch "$(git -C "$tmp/origin" rev-parse HEAD)"; cp Folio/$tplfile .
git -C Folio checkout -q v1.0.0
run
ok "h: a clone not on a branch fails the script" $([ $rc -ne 0 ]; echo $?)
ok "h: it says the clone is not on a branch and how to go back" $(has "$out" "not on a branch (a rollback?): run git -C Folio checkout main first."; echo $?)
ok "h: it doesn't blame local changes or GitHub" $(! grep -qi "diverged\|GitHub" <<<"$out"; echo $?)
ok "h: no docker call, and the clone is where it was" $([ ! -s "$DOCKER_LOG" ] && [ "$(git -C Folio rev-parse HEAD)" = "$(git -C Folio rev-parse v1.0.0)" ]; echo $?)
git -C Folio checkout -q main; run
ok "h: back on main, it updates as usual" $rc

# (f) the pull replaces update.sh itself, with a much longer one and then a much shorter one, together with a template change
# (these go last: they leave a changed update.sh in the test repository)
for kind in long short; do
  mk cf$kind "$(git -C "$tmp/origin" rev-parse HEAD)"; cp Folio/$tplfile .
  run
  ok "f ($kind): first run builds" $rc
  (cd "$tmp/origin"
   if [ $kind = long ]; then { head -n 17 deploy/update.sh; for i in $(seq 400); do echo "# padding line $i of a much longer script"; done; tail -n +18 deploy/update.sh; } > "$tmp/new.sh"
   else printf '#!/usr/bin/env bash\nmain(){ echo short; }\nmain "$@"; exit\n' > "$tmp/new.sh"; fi
   cp "$tmp/new.sh" deploy/update.sh; echo "# f $kind" >> deploy/Dockerfile.folio; git commit -qam "script and template $kind")
  : > "$DOCKER_LOG"; run
  ok "f ($kind): the old script finishes with exit 0" $rc
  ok "f ($kind): the template was copied" $(grep -q "# f $kind" Dockerfile.folio; echo $?)
  ok "f ($kind): no stray output or errors" $(! grep -Eqi "not found|syntax error|unexpected|No such file" <<<"$out"; echo $?)
  ok "f ($kind): builds" $([ "$(cat "$DOCKER_LOG")" = "$BUILT" ]; echo $?)
  ok "f ($kind): the clone has the new script" $(cmp -s Folio/deploy/update.sh "$tmp/new.sh"; echo $?)
done

cd "$here"
ok "update.sh has LF line endings" $([ -z "$(tr -dc '\r' < deploy/update.sh)" ]; echo $?)
echo "$pass passed, $fail failed"
[ "$fail" = 0 ]
