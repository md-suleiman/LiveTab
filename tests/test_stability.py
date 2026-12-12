"""Browser regression tests. See CONTRIBUTING.md for setup and commands."""

import os
import re
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

ROOT = Path(os.environ.get("LIVETAB_EXTENSION", Path(__file__).resolve().parents[1])).resolve()
DEST = None
LINKS = "livetab.links"


def links(count=48):
    return [dict(id=str(i), name=f"Site {i}", url=DEST + str(i)) for i in range(count)]


# Sample actual painted frames. Exclude only the two participants and the
# pointer overlay. Comparing content coordinates removes viewport scrolling.
MONITOR = """([selector,a,b]) => {
  const grid = document.querySelector(selector);
  const viewport = selector === '#grid' ? grid.parentElement : grid;
  const position = node => {
    const r = node.getBoundingClientRect(), v = viewport.getBoundingClientRect();
    return [r.left-v.left+viewport.scrollLeft, r.top-v.top+viewport.scrollTop];
  };
  const rows = [...grid.children].filter(n => ![a,b].includes(n.dataset.id));
  const initial = rows.map(position);
  const sample = window.sample = {frames:0,max:0,hidden:false,active:true};
  function collect() {
    sample.frames++;
    rows.forEach((node,i) => {
      const [x,y] = position(node);
      sample.max = Math.max(sample.max,Math.abs(x-initial[i][0]),Math.abs(y-initial[i][1]));
      const style = getComputedStyle(node);
      if (!node.isConnected || style.opacity!=='1' || style.visibility!=='visible' ||
          !node.offsetWidth) sample.hidden=true;
    });
    if (sample.active) requestAnimationFrame(collect);
  }
  collect();
}"""


class LiveTab(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        pw = sync_playwright().start()
        cls.addClassCleanup(pw.stop)
        profile = tempfile.TemporaryDirectory()
        cls.addClassCleanup(profile.cleanup)
        cls.ctx = pw.chromium.launch_persistent_context(
            profile.name, channel="chromium", headless=True,
            viewport={"width": 1240, "height": 820},
            args=[f"--load-extension={ROOT}", f"--disable-extensions-except={ROOT}"],
        )
        cls.addClassCleanup(cls.ctx.close)
        cls.page = cls.ctx.pages[0]
        cls.page.set_default_timeout(4500)
        cls.page.goto("chrome://newtab", wait_until="domcontentloaded")
        cls.page.wait_for_selector(".add")
        cls.base = cls.page.evaluate("chrome.runtime.getURL('')")
        assert cls.page.evaluate("localStorage.getItem('livetab.links')") is None
        assert cls.page.locator("#grid > [data-id]").count() == 0
        cls.visits = []
        cls.errors = []

        # A real loopback destination also catches the first request in
        # middle-click and Ctrl-click tabs before Playwright attaches.
        class Destination(BaseHTTPRequestHandler):
            def do_GET(self):
                if self.path[1:].isdigit():
                    cls.visits.append(DEST+self.path[1:])
                self.send_response(200)
                self.send_header("Content-Type", "text/html")
                self.end_headers()
                self.wfile.write(b"<title>Example destination</title>")

            def log_message(self, *args):
                pass

        global DEST
        server = ThreadingHTTPServer(("127.0.0.1", 0), Destination)
        DEST = f"http://127.0.0.1:{server.server_port}/"
        threading.Thread(target=server.serve_forever, daemon=True).start()
        cls.addClassCleanup(server.server_close)
        cls.addClassCleanup(server.shutdown)
        cls.page.on("pageerror", lambda e: cls.errors.append(str(e)))

    def setUp(self):
        self.errors.clear()
        self.visits.clear()
        self.page.bring_to_front()
        self.page.goto(self.base + "newtab.html", wait_until="domcontentloaded")
        self.seed(links())

    def tearDown(self):
        for p in self.ctx.pages:
            if p != self.page:
                p.close()
        self.assertEqual(self.errors, [])

    def seed(self, rows):
        self.page.evaluate("""rows=>{
          localStorage.setItem('livetab.links',JSON.stringify(rows));
          localStorage.removeItem('livetab.openNew');
        }""", rows)
        self.page.reload(wait_until="domcontentloaded")
        self.page.wait_for_selector("#grid > [data-id]")
        self.page.evaluate("""()=>{
          window.nativeDrags=window.invalidEvents=window.saves=0;
          window.addEventListener('dragstart',()=>nativeDrags++,true);
          window.addEventListener('invalid',()=>invalidEvents++,true);
          const store=Storage.prototype.setItem;
          Storage.prototype.setItem=function(k,v) {
            if(k==='livetab.links') saves++;
            return store.call(this,k,v);
          };
        }""")

    def saved(self):
        return self.page.evaluate("k=>JSON.parse(localStorage.getItem(k))", LINKS)

    def tile(self, key):
        return self.page.locator(f':is(#grid,#contents) > [data-id="{key}"]')

    def point(self, key, x=.5, y=.36):
        r = self.tile(key).bounding_box()
        self.assertIsNotNone(r)
        return r["x"] + x*r["width"], r["y"] + y*r["height"]

    def start(self, key):
        self.page.mouse.move(*self.point(key))
        self.page.mouse.down()

    def quiet(self):
        expect(self.page.locator(".ghost,.sorting,.slot-marker")).to_have_count(0)
        self.assertEqual(self.visits, [])
        self.assertEqual(len(self.ctx.pages), 1)
        self.assertEqual(self.page.evaluate("nativeDrags"), 0)
        self.assertEqual(self.page.url, self.base + "newtab.html")

    def swap(self, a, b, folder=None, steps=25):
        p = self.page
        before = self.saved()
        selector = "#contents" if folder else "#grid"
        rows = next(r["children"] for r in before if r["id"] == folder) if folder else before
        seq = [r["id"] for r in rows]
        i, j = seq.index(a), seq.index(b)
        rows[i], rows[j] = rows[j], rows[i]
        p.evaluate(MONITOR, [selector, a, b])
        target = self.point(b)
        self.start(a)
        p.mouse.move(*target, steps=steps)
        expect(p.locator(".slot-marker.exchange")).to_be_visible()
        p.wait_for_timeout(95)
        p.mouse.up()
        self.quiet()
        p.wait_for_timeout(360)
        result = p.evaluate("()=>{sample.active=false;return sample}")
        self.assertGreater(result["frames"], 5)
        self.assertLess(result["max"], .5, result)
        self.assertFalse(result["hidden"], result)
        self.assertEqual(self.saved(), before)

    def test_swap_frames(self):
        for a, b in [(0, 10), (0, 2), (1, 3), (3, 4), (0, 7), (1, 11)]:
            with self.subTest(a=a, b=b):
                self.seed(links())
                self.swap(str(a), str(b), steps=55 if a == 0 else 20)
        self.assertEqual(self.page.evaluate("saves"), 1)
        self.page.locator("#scroll").hover()
        self.page.mouse.wheel(0, 640)
        self.page.wait_for_timeout(240)
        self.assertGreater(self.page.locator("#scroll").evaluate("e=>e.scrollLeft"), 500)
        self.swap("14", "22")

    def test_folder_swap_frames(self):
        rows = links()
        self.seed([dict(id="a", name="One", children=rows[:8]), *rows[8:13],
                   dict(id="b", name="Two", children=rows[13:15]), *rows[15:]])
        self.swap("a", "b")
        self.tile("a").click()
        self.page.wait_for_timeout(290)
        self.swap("0", "3", folder="a")
        self.swap("0", "4", folder="a")

    def test_rapid_swaps(self):
        p = self.page
        first, last = self.point("0"), self.point("10")
        p.evaluate(MONITOR, ["#grid", "0", "10"])
        for index in range(8):
            p.mouse.move(*first)
            p.mouse.down()
            p.mouse.move(*last)
            p.mouse.up()
            p.wait_for_timeout(85)
            self.quiet()
            self.assertEqual(p.evaluate("saves"), index+1)
            first, last = last, first
        self.assertEqual(self.saved(), links())
        self.assertLess(p.evaluate("sample.max"), .5)
        p.evaluate("sample.active=false")

    def test_navigation_guard(self):
        p = self.page
        for fault in ("threshold", "fast", "skip-moves", "capture-error", "lost", "blur",
                      "escape", "outside", "cancel", "ctrl-drag", "tab-switch"):
            with self.subTest(fault=fault):
                self.seed(links())
                where = self.point("0")
                if fault == "skip-moves":
                    # Model a missing event stream while still using real down, up and click.
                    p.evaluate("window.addEventListener('pointermove',e=>{if(e.buttons)e.stopImmediatePropagation()},true)")
                if fault == "capture-error":
                    p.evaluate("()=>{Element.prototype.setPointerCapture=()=>{throw Error('capture unavailable')}}")
                if fault == "ctrl-drag":
                    p.keyboard.down("Control")
                if fault == "tab-switch":
                    other = self.ctx.new_page()
                    p.bring_to_front()
                self.start("0")
                if fault == "blur":
                    p.evaluate("window.dispatchEvent(new Event('blur'))")
                dx = 5 if fault == "threshold" else 19
                p.mouse.move(where[0]+dx, where[1], steps=1 if fault == "fast" else 6)
                if fault == "outside":
                    p.mouse.move(10, 140)
                elif fault == "escape":
                    p.keyboard.press("Escape")
                elif fault == "lost":
                    p.evaluate("document.documentElement.releasePointerCapture(1)")
                    p.mouse.move(where[0]+21, where[1])
                elif fault == "cancel":
                    p.evaluate("document.dispatchEvent(new PointerEvent('pointercancel',{pointerId:1}))")
                elif fault == "tab-switch":
                    p.mouse.move(*self.point("8"), steps=12)
                    other.bring_to_front()
                    p.wait_for_timeout(150)
                    p.bring_to_front()
                    other.close()
                if fault in ("cancel", "lost", "escape", "capture-error", "tab-switch"):
                    expect(p.locator(".ghost")).to_have_count(0, timeout=1500)
                p.mouse.up()
                if fault == "ctrl-drag":
                    p.keyboard.up("Control")
                self.quiet()
                self.assertEqual(self.saved(), links())
                self.assertEqual(p.evaluate("saves"), 0)
                self.tile("1").click()
                p.wait_for_url(DEST+"1")
                self.assertEqual(self.visits, [DEST+"1"])
                self.visits.clear()
                p.goto(self.base+"newtab.html", wait_until="domcontentloaded")

    def test_retarget_settling_logo(self):
        # Follow the actual moving icon, rather than repeatedly clicking
        # fixed coordinates, as one tile returns diagonally into its cell.
        p = self.page
        original = links()
        swapped = original.copy()
        swapped[1], swapped[4] = swapped[4], swapped[1]
        p.evaluate(MONITOR, ["#grid", "1", "4"])
        for index in range(8):
            start, end = self.point("1"), self.point("4")
            p.mouse.move(*start)
            p.mouse.down()
            p.mouse.move(*end)
            p.mouse.up()
            self.quiet()
            self.assertEqual(self.saved(), original if index % 2 else swapped)
            p.wait_for_timeout(75)
        self.assertLess(p.evaluate("sample.max"), .5)
        p.evaluate("sample.active=false")

    def test_gesture_returns_to_origin(self):
        p = self.page
        for source in ("0", "group"):
            with self.subTest(source=source):
                data = links()
                if source == "group":
                    data[:2] = [dict(id="group", name="Pair", children=data[:2])]
                self.seed(data)
                origin = self.point(source)
                self.start(source)
                p.mouse.move(*self.point("9"), steps=28)
                p.mouse.move(*origin, steps=12)
                p.mouse.up()
                self.quiet()
                self.assertEqual(self.saved(), data)
                expect(p.locator("#folder")).to_be_hidden()

    def test_real_click_modes(self):
        p = self.page
        for options in [{"button":"middle"}, {"modifiers":["Control"]}]:
            with self.ctx.expect_page() as opened:
                self.tile("3").click(**options)
            opened.value.wait_for_url(DEST+"3")
            opened.value.close()
        self.tile("0").focus()
        p.keyboard.press("Enter")
        p.wait_for_url(DEST+"0")
        self.assertEqual(self.visits, [DEST+"3", DEST+"3", DEST+"0"])

    def test_folder_transfer_between_groups(self):
        rows = links()
        self.seed([dict(id="a", name="First", children=rows[:1]),
                   dict(id="b", name="Second", children=rows[1:4]), *rows[4:]])
        self.tile("a").click()
        self.page.wait_for_timeout(260)
        self.start("0")
        self.page.mouse.move(*self.point("b"), steps=15)
        expect(self.page.locator(".merge-ready")).to_be_visible()
        self.page.mouse.up()
        self.quiet()
        self.assertEqual(self.saved()[0]["id"], "b")
        self.assertEqual(self.saved()[0]["children"], rows[1:4]+rows[:1])
        self.assertEqual(self.saved()[1:], rows[4:])

    def test_pending_and_failed_writes(self):
        p = self.page
        p.evaluate("""async()=>{window.blocked=new Promise(resolve=>{
          navigator.locks.request('livetab.links',()=>new Promise(unlock=>{
            window.unlock=unlock;resolve();
          }));
        });await blocked}""")
        p.evaluate(MONITOR, ["#grid", "0", "10"])
        self.start("0")
        p.mouse.move(*self.point("10"), steps=35)
        p.mouse.up()
        p.wait_for_timeout(350)
        self.assertEqual(p.evaluate("saves"), 0)
        expect(p.locator(".ghost")).to_be_visible()
        self.assertEqual(self.visits, [])
        p.evaluate("unlock()")
        self.quiet()
        p.wait_for_timeout(340)
        self.assertEqual(p.evaluate("saves"), 1)
        self.assertLess(p.evaluate("sample.max"), .5)
        p.evaluate("sample.active=false")
        before = self.saved()
        p.evaluate("()=>{Storage.prototype.setItem=()=>{throw Error('Storage full')}}")
        self.start("3")
        p.mouse.move(*self.point("9", .95), steps=30)
        p.mouse.up()
        self.quiet()
        self.assertEqual(self.saved(), before)
        expect(p.locator("#notice")).to_be_visible()
        self.tile("0").click()
        p.wait_for_url(DEST+"0")

    def test_conflict_during_drag(self):
        other = self.ctx.new_page()
        other.goto(self.base + "newtab.html", wait_until="domcontentloaded")
        self.page.bring_to_front()
        self.start("0")
        self.page.mouse.move(*self.point("8"), steps=18)
        concurrent = links()
        concurrent[1]["name"] = "Changed elsewhere"
        other.evaluate("rows=>localStorage.setItem('livetab.links',JSON.stringify(rows))", concurrent)
        self.page.wait_for_timeout(100)
        expect(self.page.locator(".ghost")).to_be_visible()
        self.page.mouse.up()
        other.close()
        self.quiet()
        self.assertEqual(self.saved(), concurrent)
        self.assertEqual(self.page.evaluate("saves"), 0)


    def field(self, name, invalid):
        field = self.page.locator("#"+name)
        error = self.page.locator("#"+name+"-error")
        self.assertEqual(field.get_attribute("aria-invalid") == "true", invalid)
        self.assertEqual(field.get_attribute("aria-describedby"), name+"-error")
        self.assertEqual(error.is_visible(), invalid)
        if invalid:
            box = field.bounding_box()
            self.assertGreaterEqual(error.bounding_box()["y"], box["y"]+box["height"]-1)
        self.assertEqual(self.page.evaluate("invalidEvents"), 0)
        self.assertTrue(field.evaluate("e=>e.form.noValidate"))

    def test_bookmark_validation(self):
        p = self.page
        p.locator(".add").click()
        name, url = p.locator("#name"), p.locator("#url")
        save = p.locator(".primary")
        for title, address in [("", ""), ("   ", "example.org"), ("Valid", ""),
                               ("Valid", "bad website"), ("Valid", "missing-tld"),
                               ("Valid", "javascript:alert(1)"), ("Valid", "ftp://example.org"),
                               ("Valid", "https:///broken"), ("Valid", "https://a..org")]:
            name.fill(title)
            url.fill(address)
            save.click()
            self.field("name", not title.strip())
            self.field("url", address != "example.org")
            expect(name if not title.strip() else url).to_be_focused()
            self.assertEqual(url.input_value(), address)
            self.assertEqual(self.saved(), links())
        url.fill("  example.org  ")
        self.field("url", False)
        name.fill("")
        save.click()
        p.locator("#cancel").click()
        self.tile("1").click(button="right")
        p.locator("#modify").click()
        self.field("name", False)
        self.field("url", False)
        url.fill("invalid")
        save.click()
        self.field("url", True)
        self.assertEqual(self.saved(), links())
        url.fill("  example.org/path  ")
        self.field("url", False)
        save.click()
        expect(p.locator("#editor")).not_to_be_visible()
        self.assertEqual(self.saved()[1]["url"], "https://example.org/path")
        self.assertEqual(p.evaluate("saves"), 1)

    def test_group_creation_and_transfers(self):
        p = self.page
        self.start("0")
        p.mouse.move(*self.point("8"), steps=30)
        p.wait_for_timeout(440)
        expect(p.locator(".slot-marker.exchange")).to_be_visible()
        expect(p.locator(".merge-preview")).to_be_visible()
        p.mouse.move(*self.point("8", .94))
        expect(p.locator(".merge-preview")).to_have_count(0)
        p.mouse.up()
        self.quiet()
        p.wait_for_timeout(340)
        self.assertEqual([r["id"] for r in self.saved()[:9]], list("123456780"))
        self.start("1")
        p.mouse.move(*self.point("4"))
        expect(p.locator(".merge-preview")).to_be_visible()
        p.mouse.up()
        expect(p.locator("#editor")).to_be_visible()
        p.locator("#name").fill("   ")
        p.locator(".primary").click()
        self.field("name", True)
        self.assertEqual(p.evaluate("saves"), 1)
        p.locator("#name").fill("Example")
        self.field("name", False)
        p.locator(".primary").click()
        self.quiet()
        folder = next(row for row in self.saved() if "children" in row)
        key = folder["id"]
        self.tile(key).click(button="right")
        p.locator("#modify").click()
        p.locator("#name").fill("")
        p.locator(".primary").click()
        self.field("name", True)
        p.locator("#cancel").click()
        self.start("6")
        p.mouse.move(*self.point(key), steps=13)
        expect(p.locator(".folder.merge-ready")).to_be_visible()
        p.mouse.up()
        self.quiet()
        self.tile(key).click()
        p.wait_for_timeout(300)
        self.start("6")
        p.mouse.move(*self.point("9", .92), steps=20)
        p.mouse.up()
        self.quiet()
        p.keyboard.press("Escape")
        self.tile(key).click(button="right")
        p.locator("#remove").click()
        expect(p.locator("#grid > [data-id]")).to_have_count(48)
        self.assertEqual(sorted(int(row["id"]) for row in self.saved()), list(range(48)))

    def test_options_sync_and_media(self):
        p = self.page
        options = self.ctx.new_page()
        options.goto(self.base+"options.html")
        options.locator("#format").select_option("12")
        options.locator("#seconds").uncheck()
        options.locator("#open-new").check()
        expect(self.tile("1")).to_have_attribute("target", "_blank")
        p.bring_to_front()
        expect(p.locator("#clock-period")).to_have_text(re.compile(r"^(AM|PM)$"))
        expect(p.locator("#clock-digits")).to_have_text(re.compile(r"^\d\d:\d\d$"))
        options.locator("#file").set_input_files(str(ROOT/"assets"/"wallpaper.mp4"))
        expect(options.locator("#status")).to_have_text("Wallpaper saved.", timeout=20000)
        expect(p.locator("#wallpaper")).to_have_attribute("src", re.compile("^blob:"))
        options.locator("#reset").click()
        expect(p.locator("#wallpaper")).to_have_attribute("src","assets/wallpaper.mp4")
        options.locator("#format").select_option("24")
        options.locator("#seconds").check()
        expect(p.locator("#clock-period")).to_be_hidden()
        expect(p.locator("#clock-digits")).to_have_text(re.compile(r"^\d\d:\d\d:\d\d$"))
        self.assertEqual(self.saved(), links())

    def test_wallpaper_validation(self):
        p = self.page
        p.goto(self.base + "options.html")
        previous = p.evaluate("localStorage.getItem('livetab.wallpaper')")
        p.evaluate("""()=>{
          window.invalidEvents=0;
          addEventListener('invalid',()=>invalidEvents++,true);
        }""")
        url = p.locator("#video-url")
        for value in ("", " ", "ftp://example.org/movie", "javascript:1", "https://.bad", "not a url"):
            url.fill(value)
            p.locator("#apply").click()
            self.field("video-url", True)
            expect(url).to_be_focused()
            expect(p.locator("#status")).to_be_empty()
        url.fill("https://example.org/movie.mp4")
        self.field("video-url", False)
        self.assertEqual(p.evaluate("localStorage.getItem('livetab.wallpaper')"), previous)


if __name__ == "__main__":
    unittest.main()
