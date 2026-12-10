"""The last step of npm run setup (npm ci, then npx playwright install chromium firefox webkit with the pinned Playwright, then this):
makes sure the shared test tools exist. Run once per worktree; quick when they do.
 1. the virtual environment tests/.venv in the main checkout, with requirements.txt
 2. the test fonts (fetch_fonts.py)
 3. on Windows, a copy of Playwright's full Chromium in tests/.cache/chrome/chromium-<revision> (and of Firefox in tests/.cache/firefox/firefox-<revision>), because Playwright's own copy
    under AppData does not start from Node here (SxS error, spawn UNKNOWN) while a copy elsewhere does. The forced-dark section
    needs it. The revision is the pinned Playwright's (node_modules/playwright-core/browsers.json). The copy is made in a
    temporary sibling folder and renamed into place, so a half-finished copy never looks complete."""
import glob, json, os, shutil, subprocess, sys, time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import testenv

root = testenv.common_root()
venv = os.path.join(root, 'tests', '.venv')
if not testenv.venv_python():
    print('creating', venv)
    subprocess.check_call([sys.executable, '-m', 'venv', venv])
py = testenv.venv_python()
subprocess.check_call([py, '-m', 'pip', 'install', '-q', '-r', os.path.join(HERE, 'requirements.txt')])
subprocess.check_call([py, os.path.join(HERE, 'fetch_fonts.py')])


def pid_running(pid):
    """Is a process with this id running? (tasklist: os.kill(pid, 0) would terminate it on Windows)"""
    try:
        out = subprocess.run(['tasklist', '/FI', 'PID eq %d' % pid, '/NH'], capture_output=True, text=True).stdout
        return str(pid) in out.split()
    except Exception:
        return True  # cannot tell: leave it alone


def playwright_base():
    """Playwright's browser cache: PLAYWRIGHT_BROWSERS_PATH (relative paths resolved; '0' means node_modules/playwright-core/.local-browsers),
    else %LOCALAPPDATA%/ms-playwright."""
    v = os.environ.get('PLAYWRIGHT_BROWSERS_PATH')
    if v == '0':
        return os.path.join(HERE, 'node_modules', 'playwright-core', '.local-browsers')
    if v:
        return os.path.abspath(v)
    return os.path.join(os.environ.get('LOCALAPPDATA', ''), 'ms-playwright')


def sweep_stale(cache):
    """Removes temporary copy folders left by a setup that died: its process is gone, or the folder is over an hour old.
    A copy another worktree's setup is making right now is left alone."""
    for stale in glob.glob(os.path.join(cache, '*-*.tmp-*')):
        try:
            pid = int(stale.rsplit('.tmp-', 1)[1])
        except ValueError:
            pid = 0
        old = time.time() - os.path.getmtime(stale) > 3600
        if old or not pid_running(pid):
            shutil.rmtree(stale, ignore_errors=True)


def browser_copy(name, folder, cache_name):
    """Copies Playwright's <name> build (its <folder> inside ms-playwright/<name>-<revision>) to tests/.cache/<cache_name>/<name>-<revision>/<folder>."""
    try:
        with open(os.path.join(HERE, 'node_modules', 'playwright-core', 'browsers.json'), encoding='utf-8') as f:
            rev = next(b['revision'] for b in json.load(f)['browsers'] if b['name'] == name)
    except Exception as e:
        print('cannot read the Playwright revision (run npm ci first):', e)
        return
    cache = os.path.join(root, 'tests', '.cache', cache_name)
    target = os.path.join(cache, name + '-' + rev)
    exe = os.path.join(target, folder, EXES[name])
    if os.path.isdir(cache):
        sweep_stale(cache)
    if not os.path.exists(exe):
        base = playwright_base()
        src = os.path.join(base, name + '-' + rev, folder)
        if not os.path.exists(os.path.join(src, EXES[name])):
            print('Playwright', name, rev, 'not found in', base, '(PLAYWRIGHT_BROWSERS_PATH moves it): run npx playwright install %s, then' % name + ' npm run setup again')
            return
        os.makedirs(cache, exist_ok=True)
        tmp = os.path.join(cache, '%s-%s.tmp-%d' % (name, rev, os.getpid()))
        try:
            print('copying', name, rev, 'to', target)
            os.makedirs(tmp)
            shutil.copytree(src, os.path.join(tmp, folder))
            for attempt in range(6):
                if os.path.exists(exe):  # another setup finished first: nothing left to do
                    break
                try:
                    if os.path.isdir(target):  # a folder without chrome.exe: a leftover, not a copy
                        shutil.rmtree(target, ignore_errors=True)
                    os.replace(tmp, target)
                    break
                except OSError as e:
                    if os.path.exists(exe):
                        break
                    if attempt == 5:
                        print('could not move the copy into place:', e)
                        break
                    time.sleep(0.5)  # a virus scanner or another setup may hold a handle
        finally:
            shutil.rmtree(tmp, ignore_errors=True)
    old = os.path.join(cache, 'chrome-win64')  # the unversioned copy of an earlier setup
    if os.path.isdir(old):
        shutil.rmtree(old, ignore_errors=True)


EXES = {'chromium': 'chrome.exe', 'firefox': 'firefox.exe'}
if sys.platform == 'win32':
    browser_copy('chromium', 'chrome-win64', 'chrome')
    browser_copy('firefox', 'firefox', 'firefox')
print('test tools ready')
