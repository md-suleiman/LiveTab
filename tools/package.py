"""Build and verify the exact unpacked extension using only the standard library."""

from hashlib import sha256
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import sys
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

ROOT = Path(__file__).resolve().parents[1]
RUNTIME = {
    "manifest.json", "newtab.html", "options.html", "newtab.css", "shelf.css", "options.css",
    "bookmarks.js", "newtab.js", "options.js", "shelf.js", "site-icons.js", "sorting.js",
    "startup.js", "state.js", "wallpaper.js", "assets/wallpaper.jpg", "assets/wallpaper.mp4",
    "icons/16.png", "icons/32.png", "icons/48.png", "icons/128.png",
}


class LocalAssets(HTMLParser):
    def __init__(self):
        super().__init__()
        self.files = set()

    def handle_starttag(self, tag, attrs):
        if tag in ("link", "script"):
            self.files.add(dict(attrs)["href" if tag == "link" else "src"])


def read(name):
    data = (ROOT / name).read_bytes()
    return data if name.startswith(("assets/", "icons/")) else data.replace(b"\r\n", b"\n")


def build(output):
    manifest = json.loads(read("manifest.json"))
    assert manifest["name"] == "LiveTab" and manifest["manifest_version"] == 3
    assert set(manifest["permissions"]) == {"search", "favicon", "unlimitedStorage"}
    assert not manifest.get("host_permissions") and not manifest.get("action")
    assert manifest["options_ui"]["open_in_tab"] is False
    assert manifest["content_security_policy"]["extension_pages"].startswith("script-src 'self';")
    pages = {manifest["chrome_url_overrides"]["newtab"], manifest["options_ui"]["page"]}
    files = pages | set(manifest["icons"].values()) | {"manifest.json"}
    for page in pages:
        parser = LocalAssets()
        parser.feed(read(page).decode())
        files.update(parser.files)
    for name in RUNTIME:
        if name.endswith((".css", ".js")):
            files.update(re.findall(r"""['"](assets/[^'"]+|icons/[^'"]+)['"]""", read(name).decode()))
    assert files == RUNTIME, files ^ RUNTIME
    output.parent.mkdir(parents=True, exist_ok=True)
    with ZipFile(output, "w") as archive:
        for name in sorted(RUNTIME):
            entry = ZipInfo(name)
            entry.external_attr = 0o100644 << 16
            archive.writestr(entry, read(name), compress_type=ZIP_DEFLATED, compresslevel=9)
    with ZipFile(output) as archive:
        assert archive.testzip() is None
        assert archive.namelist() == sorted(RUNTIME)
        for name in RUNTIME:
            assert archive.read(name) == read(name)
    print(output.name, len(RUNTIME), "files", sha256(output.read_bytes()).hexdigest())


if __name__ == "__main__":
    build(Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "build" / "LiveTab.zip")
