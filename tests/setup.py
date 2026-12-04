"""npm run setup, after npm ci: makes sure the shared test tools exist. Run once per worktree (quick when they do).
 1. the virtual environment tests/.venv in the main checkout, with requirements.txt
 2. the test fonts (fetch_fonts.py)
 3. a copy of Playwright's full Chromium in tests/.cache/chrome, when the original cannot be started from Node
    (SxS error, spawn UNKNOWN, seen on Windows 11 when it is run from AppData); the forced-dark section needs it.
Playwright's browsers themselves come from `npx playwright install chromium`, once per user."""
import glob, os, shutil, subprocess, sys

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

dest = os.path.join(root, 'tests', '.cache', 'chrome', 'chrome-win64')
if sys.platform == 'win32' and not os.path.exists(os.path.join(dest, 'chrome.exe')):
    base = os.path.join(os.environ.get('LOCALAPPDATA', ''), 'ms-playwright')
    found = sorted(glob.glob(os.path.join(base, 'chromium-*', 'chrome-win64')))
    if found:
        print('copying Chromium to', dest)
        shutil.copytree(found[-1], dest)
    else:
        print('no Playwright Chromium found: run npx playwright install chromium, then npm run setup again')
print('test tools ready')
