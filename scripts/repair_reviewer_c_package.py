"""Rebuild the pinned Reviewer C release and keep its legacy ID mapping owner-side."""

import base64
import csv
import hashlib
import re
import shutil
import tempfile
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

SOURCE_HASH = "5a55c3e6cbe772ab2581ebd0c7a76a130fdd0b90407179d4ad93b0a3605fb9bc"
PACKAGE_DIR = Path("data/processed/drone-pilot-review")
SOURCE = "AURORA_Reviewer_C_Package.zip"
DESTINATION = "AURORA_Reviewer_C_Package_FIXED.zip"
KEY = "reviewer-C-owner-id-map.csv"
MEDIA = {f"media/item-{i:02d}.{'webm' if i in {5, 7, 10} else 'jpg'}" for i in range(1, 17)}
DOCS = {"Reviewer-C.html", "START-HERE.txt", "CLASSIFICATION-GUIDE.html", "CREDITS.html"}

START = """AURORA REVIEWER C | START HERE

1. Save the ZIP to your laptop. Right-click it in Windows File Explorer and
   select Extract All, then Extract. Open the new folder created by Windows.
   Double-clicking a file inside the ZIP may open a temporary copy by itself.
2. In the extracted folder, right-click Reviewer-C.html and choose Open with >
   Microsoft Edge or Google Chrome. Keep the media folder next to the HTML.
   Use the extracted copy for the entire review. Internet is optional and no
   AURORA repository, Python or installation is needed.
3. Read the guide and review all 16 items independently. Play each full video
   and use its seek bar as needed. Add a note for Mixed, Uncertain, Unable to
   view, or every Low-confidence response. Keep the credits closed until you
   have submitted because the source titles can describe the scenes.
4. To pause, click Save draft JSON. Open the same review page later and use
   Restore draft to select that JSON. This also accepts the original package's
   draft format. Save a draft before closing or refreshing the page.
5. When all 16 are complete, click Export Reviewer C decisions. Send only
   reviewer-C-completed.csv privately to the project owner.

If a picture or video reports an error, check that media is beside the HTML
and has 16 files. Extract the original ZIP again into a new folder if anything
is missing. If a clip still will not play in Chrome or Edge, tell the owner
the item number and the message on the page. Open CREDITS.html after submission.
"""

MEDIA_SCRIPT = """
const mediaHelp='Extract the entire ZIP with Extract All. Open Reviewer-C.html from the extracted folder in Chrome or Edge and keep the media folder beside it.';
for(const card of cards){
 const media=card.querySelector('img, video'), status=card.querySelector('.media-status');
 const missing=()=>{
  const item=card.querySelector('h2').textContent;
  status.classList.add('media-error');
  status.textContent=item+' could not load or decode its media. '+mediaHelp+' If the problem persists, tell the project owner the item number.';
 };
 const ready=message=>{
  status.classList.remove('media-error');
  status.textContent=message;
 };
 media.addEventListener('error',missing);
 if(media.tagName==='IMG'){
  media.addEventListener('load',()=>ready('Image ready.'));
  if(media.complete) media.naturalWidth ? ready('Image ready.') : missing();
 }else{
  const found=()=>ready('Video found. Press Play and use the seek bar to review.');
  media.addEventListener('loadedmetadata',found);
  media.addEventListener('playing',()=>ready('Video playing.'));
  if(media.error) missing();
  else if(media.readyState>=1) found();
 }
}
"""


def revise_html(original):
    mapping = []

    def replace_card(match):
        old_key, number = match.groups()
        neutral = f"item-{number}"
        mapping.append((neutral, base64.b64decode(old_key, validate=True).decode("ascii"),
                        hashlib.sha256(old_key.encode("ascii")).hexdigest()))
        return f'<article data-key="{neutral}"><h2>Item {number}</h2>'

    html = re.sub(r'<article data-key="([A-Za-z0-9+/=]+)"><h2>Item (\d\d)</h2>', replace_card, original)
    if [item for item, _, _ in mapping] != [f"item-{i:02d}" for i in range(1, 17)]:
        raise ValueError("Reviewer C item order or count changed.")
    html = html.replace('<section id="guide">',
                        '<p><strong>Windows:</strong> use <strong>Extract All</strong> before opening this page. '
                        'Keep the <code>media</code> folder beside <code>Reviewer-C.html</code>. '
                        'See <a href="START-HERE.txt" target="_blank" rel="noopener">START-HERE</a> for help.</p>'
                        '<noscript><p>Enable JavaScript in Chrome or Edge to save drafts and export the CSV.</p></noscript>'
                        '<section id="guide">')
    html = html.replace("</style>", ".media-status{margin:.3em 0 .8em}.media-error{color:#8b1818;font-weight:600}\n</style>")
    html = re.sub(r'<a href="(media/item-\d\d\.jpg)">', r'<a href="\1" target="_blank" rel="noopener">', html)
    html = html.replace('preload="none"', 'preload="metadata" playsinline')
    html = re.sub(r'<video ([^>]+) src="(media/item-\d\d\.webm)"([^>]+)></video>',
                  r'<video \1 src="\2"\3></video><a href="\2" target="_blank" rel="noopener">Open video in a new tab</a>', html)
    html = html.replace('<label>Scene ', '<p class="media-status" role="status">Waiting for media.</p><label>Scene ')
    html = html.replace('const identity=card=>atob(card.dataset.key);',
                        'const identity=card=>card.dataset.key;\n' + MEDIA_SCRIPT)
    html = html.replace("version:'AURORA-C-1.0'", "version:'AURORA-C-1.1'")
    hashes = repr([digest for _, _, digest in mapping])
    html = html.replace("function restore(data){", f"""const legacyKeys={hashes};
async function draftKeyMatches(key,index,legacy){{
 if(!legacy) return key===cards[index].dataset.key;
 if(typeof key!=='string'||!globalThis.crypto?.subtle) return false;
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key));
 return Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('')===legacyKeys[index];
}}
async function restore(data){{
 const legacy=data?.version==='AURORA-C-1.0';""")
    html = html.replace("if(data.version!=='AURORA-C-1.0'||", "if((!legacy&&data?.version!=='AURORA-C-1.1')||")
    html = html.replace("!row||row.key!==cards[i].dataset.key||", "!row||")
    html = html.replace("data.rows.some((row,i)=>", "data.rows.some(row=>")
    html = html.replace(" data.rows.forEach((row,i)=>", """ const keys=await Promise.all(data.rows.map((row,i)=>draftKeyMatches(row.key,i,legacy)));
 if(!keys.every(Boolean)) throw Error('Draft does not match this review package.');
 data.rows.forEach((row,i)=>""")
    html = html.replace("restore(JSON.parse(await file.text()))", "await restore(JSON.parse(await file.text()))")
    return html, mapping


def build(folder):
    source, destination, owner_map = (folder / name for name in (SOURCE, DESTINATION, KEY))
    if destination.exists() or owner_map.exists():
        raise FileExistsError("Preserve existing outputs. Use a fresh staging folder to rebuild.")
    with source.open("rb") as handle:
        if hashlib.file_digest(handle, "sha256").hexdigest() != SOURCE_HASH:
            raise ValueError("The original ZIP does not match the pinned release.")
    if shutil.disk_usage(folder).free < 20_000_000_000 + source.stat().st_size + 1_000_000:
        raise OSError("The 20 GB free-space reserve would be exceeded.")
    with tempfile.TemporaryDirectory(prefix="reviewer-c-repair-", dir=folder) as work:
        staging = Path(work)
        with ZipFile(source) as incoming:
            if len(incoming.infolist()) != 20 or set(incoming.namelist()) != DOCS | MEDIA:
                raise ValueError("Unexpected original package structure.")
            html, mapping = revise_html(incoming.read("Reviewer-C.html").decode("utf-8"))
            with ZipFile(staging / DESTINATION, "w", ZIP_DEFLATED) as output:
                output.writestr("Reviewer-C.html", html)
                output.writestr("START-HERE.txt", START.replace("\n", "\r\n"))
                for name in sorted((DOCS - {"Reviewer-C.html", "START-HERE.txt"}) | MEDIA):
                    with incoming.open(name) as before, output.open(name, "w") as after:
                        shutil.copyfileobj(before, after)
        with (staging / KEY).open("w", encoding="utf-8", newline="") as handle:
            writer = csv.writer(handle)
            writer.writerow(("reviewer_c_item_id", "original_item_id"))
            writer.writerows((item, original) for item, original, _ in mapping)
        (staging / KEY).rename(owner_map)
        (staging / DESTINATION).rename(destination)
    return destination


if __name__ == "__main__":
    print(build(Path(__file__).resolve().parents[1] / PACKAGE_DIR))
