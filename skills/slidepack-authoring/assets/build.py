"""Build two self-contained HTML files. Only the presenter copy includes cues."""
from html.parser import HTMLParser
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
from xml.etree import ElementTree as ET

ROOT = Path(__file__).resolve().parent
CLI = os.environ.get("SLIDEPACK_BIN", "slidepack")


class Slides(HTMLParser):
    """Read the slide IDs and reveal counts from the template's main element."""

    def __init__(self):
        super().__init__()
        self.in_main = False
        self.current = None
        self.views = {}

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if attrs.get("id") == "speaker-notes":
            raise ValueError("Remove private speaker-notes from deck/ before packing")
        if tag == "main":
            self.in_main = True
        if self.in_main and tag == "section":
            key = attrs.get("id")
            if self.current or not key or key in self.views:
                raise ValueError("Use separate slide sections with unique nonempty IDs")
            self.current = key
            self.views[key] = 1
        if self.current and "data-step" in attrs:
            self.views[self.current] += 1

    def handle_endtag(self, tag):
        if tag == "section":
            self.current = None
        if tag == "main":
            self.in_main = False


def read_notes(html):
    slides = Slides()
    slides.feed(html)
    slides.close()
    if not slides.views:
        raise ValueError("No slide sections found")
    guide = {}
    cues = (ROOT / "cues.html").read_text(encoding="utf-8")
    for fragment in re.findall(r"<article\b.*?</article>", cues, re.S):
        article = ET.fromstring(fragment.replace("&nbsp;", "&#160;"))
        stamp, content = article
        key = (stamp.findtext("code") or "").strip()
        if not key.startswith("#") or key[1:] not in slides.views or key[1:] in guide:
            raise ValueError(f"Duplicate or unknown slide cue {key!r}")
        key = key[1:]
        for node in content.iter():
            if node.tag not in {"div", "strong", "p", "b", "kbd", "em", "code", "span", "h2", "br"}:
                raise ValueError(f"Unexpected notes tag {node.tag} in {key}")
            if node.attrib.keys() - {"data-beat"}:
                raise ValueError(f"Only data-beat attributes are supported in notes for {key}")
            if not 1 <= int(node.get("data-beat", 1)) <= slides.views[key]:
                raise ValueError(f"Unknown reveal in {key}")
        body = ET.tostring(content, encoding="unicode", method="html")
        guide[key] = {"time": (stamp.text or "").strip(), "body": body}
    missing = slides.views.keys() - guide.keys()
    if missing:
        raise ValueError("Missing cues for " + ", ".join(sorted(missing)))
    return json.dumps(guide, ensure_ascii=False).replace("<", r"\u003c")


def pack(source, output):
    subprocess.run([CLI, "validate", "--strict", source], check=True)
    subprocess.run([CLI, "pack", source, "-o", output], check=True)
    subprocess.run([CLI, "validate", "--strict", output], check=True)


def main():
    deck = ROOT / "deck"
    dist = ROOT / "dist"
    if dist.resolve().is_relative_to(deck.resolve()):
        raise ValueError("Keep dist/ outside deck/")
    html = (deck / "index.html").read_text(encoding="utf-8")
    before, end, after = html.rpartition("</body>")
    if not end:
        raise ValueError("Expected a closing </body> in deck/index.html")
    data = read_notes(html)
    notes = f'<script id="speaker-notes" type="application/json">{data}</script>\n'
    dist.mkdir(exist_ok=True)
    # Stage both outputs so a failed validation cannot replace a good rehearsal build.
    with tempfile.TemporaryDirectory(dir=dist) as tmp:
        stage = Path(tmp)
        private = stage / "private"
        pack(deck, stage / "audience.html")
        shutil.copytree(deck, private, symlinks=True)
        entry = private / "index.html"
        if entry.is_symlink():
            raise ValueError("Use a regular deck/index.html")
        entry.write_text(before + notes + end + after, encoding="utf-8")
        pack(private, stage / "presenter.html")
        for name in ("audience.html", "presenter.html"):
            (stage / name).replace(dist / name)
            print(dist / name)


if __name__ == "__main__":
    try:
        main()
    except (ValueError, ET.ParseError, OSError, subprocess.CalledProcessError) as error:
        raise SystemExit(str(error))
