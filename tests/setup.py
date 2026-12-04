"""The last step of npm run setup (npm ci, then npx playwright install chromium with the pinned Playwright, then this):
makes sure the shared test tools exist. Run once per worktree; quick when they do.
 1. the virtual environment tests/.venv in the main checkout, with requirements.txt
 2. the test fonts (fetch_fonts.py)
 3. on Windows, a copy of Playwright's full Chromium in tests/.cache/chrome/chromium-<revision>, because Playwright's own copy
    under AppData does not start from Node here (SxS error, spawn UNKNOWN) while a copy elsewhere does. The forced-dark section
    needs it. The revision is the pinned Playwright's (node_modules/playwright-core/browsers.json). The copy is made in a
    temporary sibling folder and renamed into place, so a half-finished copy never looks complete."""
import glob, json, os, shutil, subprocess, sys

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


def chromium_copy():
    try:
        with open(os.path.join(HERE, 'node_modules', 'playwright-core', 'browsers.json'), encoding='utf-8') as f:
            rev = next(b['revision'] for b in json.load(f)['browsers'] if b['name'] == 'chromium')
    except Exception as e:
        print('cannot read the Playwright revision (run npm ci first):', e)
        return
    cache = os.path.join(root, 'tests', '.cache', 'chrome')
    dest = os.path.join(cache, 'chromium-' + rev, 'chrome-win64')
    if not os.path.exists(os.path.join(dest, 'chrome.exe')):
        src = os.path.join(os.environ.get('LOCALAPPDATA', ''), 'ms-playwright', 'chromium-' + rev, 'chrome-win64')
        if not os.path.exists(os.path.join(src, 'chrome.exe')):
            print('Playwright Chromium', rev, 'not found: run npx playwright install chromium, then npm run setup again')
            return
        for stale in glob.glob(os.path.join(cache, 'chromium-*.tmp-*')):
            shutil.rmtree(stale, ignore_errors=True)
        tmp = os.path.join(cache, 'chromium-%s.tmp-%d' % (rev, os.getpid()))
        print('copying Chromium', rev, 'to', dest)
        os.makedirs(tmp)
        shutil.copytree(src, os.path.join(tmp, 'chrome-win64'))
        os.replace(tmp, os.path.dirname(dest))
    old = os.path.join(cache, 'chrome-win64')  # the unversioned copy of an earlier setup
    if os.path.isdir(old):
        shutil.rmtree(old, ignore_errors=True)


if sys.platform == 'win32':
    chromium_copy()
print('test tools ready')
