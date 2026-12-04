"""Import only the reviewed HTML exports from the original local ZIP."""
import argparse
from pathlib import Path, PurePosixPath
import re
from zipfile import ZipFile

parser = argparse.ArgumentParser()
parser.add_argument("archive", type=Path)
args = parser.parse_args()
target = Path(__file__).parent / "designs"
target.mkdir(exist_ok=True)
with ZipFile(args.archive) as archive:
    exports = [entry for entry in archive.infolist()
               if re.fullmatch(r"PROJECT_GUARDIAN/[a-z0-9_]+/code\.html", entry.filename)]
    names = [PurePosixPath(entry.filename).parent.name for entry in exports]
    if len(set(names)) != 13 or len(exports) != 13 or any(entry.file_size > 100_000 for entry in exports):
        raise SystemExit("Unexpected Stitch HTML inventory")
    for name, entry in zip(names, exports, strict=True):
        html = archive.read(entry).decode("utf-8")
        html = re.sub(r"<(/?)(?:form)(\b[^>]*)>", r"<\1div\2>", html, flags=re.I)
        html = re.sub(r'<script\b[^>]*>.*?</script>', lambda match: match[0] if
                      ("cdn.tailwindcss.com" in match[0] or "tailwind.config" in match[0]) else "",
                      html, flags=re.S)
        html = re.sub(r"\son\w+\s*=\s*(?:\"[^\"]*\"|'[^']*')", "", html, flags=re.I)
        html = re.sub(r'<img\b[^>]*\bsrc="https://lh3\.googleusercontent\.com/[^"]+"[^>]*>', "", html)
        html = re.sub(r' style="background-image: url\([^"]*https://lh3\.googleusercontent\.com/[^"]*\);"', "", html)
        html = html.replace("</head>", '<link rel="stylesheet" href="../stitch.css"><script defer src="../app.js"></script></head>', 1)
        html = "\n".join(line.rstrip() for line in html.splitlines()).rstrip() + "\n"
        (target / f"{name}.html").write_text(html, encoding="utf-8")
