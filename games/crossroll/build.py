"""Build index.html from template.html, solver.js, words.txt and common.txt. Run: python3 build.py"""
from pathlib import Path
here = Path(__file__).parent
words = (here / "words.txt").read_text().split()
known = set(words)
common = [w for w in (here / "common.txt").read_text().split() if w in known]
page = (here / "template.html").read_text()
for key, value in (("SOLVER", (here / "solver.js").read_text()), ("COMMON", " ".join(common)), ("DICT", " ".join(words))):
    page = page.replace(f"@@{key}@@", value)
(here / "index.html").write_text(page)
