"""Where the test tools live, shared by the Python runners (the Node side has testenv.js with the same rules).
Worktrees share the main checkout's virtual environment and fonts, found through `git rev-parse --git-common-dir`.
Environment variables: FOLIO_PY (Python with the test packages), FOLIO_FONTS (the test fonts), FOLIO_PDFJS_DIR
(a pdfjs-dist 5.x folder), FOLIO_PDFJS (3 or 5: which PDF.js the page runs), FOLIO_PDFJS3_DIR (the 3.11.174 folder), FOLIO_PORT (first port of a run), FOLIO_TIMEOUT (seconds the smoke test may take)."""
import os, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)


def common_root():
    """The main checkout's root: where tests/.venv and tests/.cache live, also for a worktree."""
    try:
        g = subprocess.check_output(['git', 'rev-parse', '--path-format=absolute', '--git-common-dir'], cwd=ROOT, stderr=subprocess.DEVNULL).decode().strip()
        return os.path.dirname(g) if os.path.basename(g) == '.git' else ROOT
    except Exception:
        return ROOT


def venv_python():
    base = os.path.join(common_root(), 'tests', '.venv')
    for p in (os.path.join(base, 'Scripts', 'python.exe'), os.path.join(base, 'bin', 'python')):
        if os.path.exists(p):
            return p
    return None


PY = os.environ.get('FOLIO_PY') or venv_python() or sys.executable
FONTS = os.environ.get('FOLIO_FONTS') or os.path.join(common_root(), 'tests', '.cache', 'fonts')
PDFJS_DIR = os.environ.get('FOLIO_PDFJS_DIR') or os.path.join(HERE, 'node_modules', 'pdfjs-dist')
PDFJS3_DIR = os.environ.get('FOLIO_PDFJS3_DIR') or os.path.join(HERE, 'node_modules', 'pdfjs-dist-3')  # pdfjs-dist 3.11.174: the build Folio loads from cdnjs
PDFJS_MODE = os.environ.get('FOLIO_PDFJS') or '3'  # '3' (the default): the real PDF.js 3.11 build; '5': the PDF.js 5 stand-in


def font(name):
    """Path of a test font, or None when fetch_fonts.py has not fetched it."""
    p = os.path.join(FONTS, name)
    return p if os.path.exists(p) else None
