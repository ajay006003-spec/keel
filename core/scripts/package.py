"""Create a private candidate from tracked core sources and a locally built CLI."""
import hashlib
import io
from pathlib import Path
import subprocess
import sys
import zipfile

if Path.cwd() != Path(__file__).resolve().parents[1]:
    sys.exit("Run from the core directory")
if len(sys.argv) != 2:
    sys.exit("Supply a new output directory outside this tree")
dest = Path(sys.argv[1]).resolve()
if dest.is_relative_to(Path.cwd()):
    sys.exit("Keep output outside the core tree")

def git(*args):
    return subprocess.check_output(["git", *args])

if git("status", "--porcelain", "--", "."):
    sys.exit("Commit or review outstanding core changes first")
sources = zipfile.ZipFile(io.BytesIO(git("archive", "--format=zip", "HEAD")))
files = {}
for entry in sources.infolist():
    if entry.is_dir():
        continue
    name = entry.filename
    if name.split("/")[0] not in {".github", ".gitignore", ".gitattributes", "LICENSE", "README.md", "SECURITY.md", "THIRD_PARTY_NOTICES.md", "package.json", "package-lock.json", "bench", "docs", "examples", "integration", "python", "scripts", "src", "test"}:
        sys.exit("Unexpected file " + name)
    if name.startswith(("/", ".")) and not name.startswith((".github/", ".gitignore", ".gitattributes")):
        sys.exit("Unexpected hidden file " + name)
    if ".." in Path(name).parts or (entry.external_attr >> 16) & 0o170000 == 0o120000:
        sys.exit("Invalid archive path")
    files[name] = sources.read(entry)
if "src/cli.js" not in files or "LICENSE" not in files:
    sys.exit("Unexpected tree")
subprocess.run(["npm", "run", "bundle"], check=True)
files["keel.cjs"] = Path(".keel/portable/keel.cjs").read_bytes()
dest.mkdir(mode=0o700)
archive = dest / "keel-core-0.5.0-rc.1.zip"
with zipfile.ZipFile(archive, "x") as out:
    for name, body in sorted(files.items()):
        item = zipfile.ZipInfo("keel/" + name)
        item.external_attr = (0o100755 if name in ("keel.cjs", "src/cli.js") else 0o100644) << 16
        out.writestr(item, body, compress_type=zipfile.ZIP_DEFLATED)
with zipfile.ZipFile(archive) as check:
    if check.testzip() is not None or len(files) != len(check.namelist()):
        sys.exit("Broken archive")
    for name, body in files.items():
        if body != check.read("keel/" + name):
            sys.exit("Incorrect entry " + name)
digest = hashlib.sha256(archive.read_bytes()).hexdigest()
(archive.with_suffix(".zip.sha256")).write_text(digest + "  " + archive.name + "\n")
print(archive.name, len(files), "entries", digest)
