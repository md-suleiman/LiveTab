"""Browser regression tests. See CONTRIBUTING.md for setup and commands."""

import io
import json
import math
import os
import re
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from PIL import Image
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
            profile.name, channel="chromium", headless=os.getenv("LIVETAB_HEADED") != "1",
            device_scale_factor=float(os.getenv("LIVETAB_SCALE", "1")),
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

    def test_reverse_on_first_frame(self):
        p = self.page
        left, right = self.point("0"), self.point("10")
        self.start("10")
        p.mouse.move(*left)
        p.mouse.up()
        self.quiet()
        # Reproduce a busy compositor. On a right-to-left swap the departing
        # tile would otherwise win hit testing solely because of DOM order.
        p.evaluate("""()=>{
          for (const a of document.getAnimations()) {
            if (!a.effect.target.matches('.tile')) continue;
            a.pause();
            a.currentTime=0;
          }
        }""")
        self.assertEqual(p.evaluate("""([x,y])=>
            document.elementFromPoint(x,y).closest('.tile').dataset.id""", left), "10")
        p.mouse.move(*left)
        p.mouse.down()
        p.mouse.move(*right)
        p.mouse.up()
        self.quiet()
        self.assertEqual(self.saved(), links())
        self.assertEqual(p.evaluate("saves"), 2)

    def test_press_held_across_commit(self):
        p = self.page
        for mode in ("left", "middle", "cross", "failure"):
            with self.subTest(mode=mode):
                self.seed(links())
                p.evaluate("""()=>new Promise(ready=>navigator.locks.request(
                    'livetab.links',()=>new Promise(done=>{window.unlock=done;ready()})))""")
                self.start("0")
                p.mouse.move(*self.point("8"), steps=6)
                p.mouse.up()
                expect(p.locator(".committed")).to_have_count(1)
                p.mouse.move(*self.point("3"))
                button = "middle" if mode == "middle" else "left"
                p.mouse.down(button=button)
                if mode == "failure":
                    p.evaluate("()=>{Storage.prototype.setItem=()=>{throw Error('Full')}}")
                if mode in ("cross", "failure"):
                    p.evaluate("unlock()")
                    self.quiet()
                p.mouse.up(button=button)
                if mode in ("left", "middle"):
                    p.evaluate("unlock()")
                self.quiet()
                self.assertEqual(p.evaluate("saves"), 0 if mode == "failure" else 1)
                # A stationary non-participant remains available during settling.
                self.tile("3").click()
                p.wait_for_url(DEST+"3")
                self.assertEqual(self.visits, [DEST+"3"])
                self.visits.clear()
                p.goto(self.base+"newtab.html", wait_until="domcontentloaded")

    def test_pressed_scroll_and_layout(self):
        p = self.page
        for cause in ("wheel", "round-trip", "layout", "replace"):
            with self.subTest(cause=cause):
                self.seed(links())
                self.start("3")
                if cause == "wheel":
                    p.mouse.wheel(0, 12)
                    p.wait_for_timeout(90)
                if cause == "round-trip":
                    for pos in (18, 0):
                        p.locator("#scroll").evaluate("(e,x)=>e.scrollLeft=x", pos)
                        p.wait_for_timeout(45)
                if cause == "layout":
                    p.locator("#grid").evaluate("e=>e.style.transform='translateX(13px)'")
                if cause == "replace":
                    self.tile("3").evaluate("e=>e.replaceWith(e.cloneNode(true))")
                p.mouse.up()
                self.quiet()
                self.assertEqual(self.saved(), links())

    def test_short_pickup_during_flight(self):
        p = self.page
        self.start("10")
        p.mouse.move(*self.point("0"))
        p.mouse.up()
        self.quiet()
        saved = self.saved()
        # Stop a returning tile between slots, above another bookmark.
        pos = self.tile("0").evaluate("""e=>{
          const a=e.getAnimations().find(a=>a.effect.getKeyframes()[0].transform);
          a.pause();a.currentTime=29;
          const r=e.getBoundingClientRect();
          const x=r.left+r.width/2,y=r.top+r.height*.38;
          return [x,y,document.elementFromPoint(x,y).closest('.tile')?.dataset.id];
        }""")
        self.assertEqual(pos[2], "0")
        p.mouse.move(*pos[:2])
        p.mouse.down()
        p.mouse.move(pos[0]+3, pos[1])
        p.mouse.up()
        self.quiet()
        self.assertEqual(self.saved(), saved)

    def test_click_during_settle(self):
        p = self.page
        self.start("0")
        p.mouse.move(*self.point("8"), steps=6)
        p.keyboard.press("Enter")
        self.assertEqual(self.visits, [])
        p.mouse.up()
        p.wait_for_selector(".ghost", state="detached")
        # Playwright locator.click() waits for stability and would miss the
        # exact interval under test. Aim directly at the moving artwork.
        p.wait_for_timeout(45)
        pos = self.tile("0").evaluate("""e=>{
          const r=e.firstElementChild.getBoundingClientRect();
          return [r.x+r.width/2,r.y+r.height/2,e.getAnimations().some(a=>a.playState==='running')];
        }""")
        self.assertTrue(pos[2])
        self.assertEqual(self.visits, [])
        p.mouse.click(*pos[:2])
        self.quiet()
        self.tile("0").click()
        p.wait_for_url(DEST+"0")
        self.assertEqual(self.visits, [DEST+"0"])

    def test_reject_unpaired_activations(self):
        p = self.page
        self.assertEqual(p.locator("#grid [href],#contents [href]").count(), 0)
        self.assertEqual(p.get_by_role("link").count(), 48)
        self.tile("1").focus()
        self.tile("1").evaluate("""e=>{
          e.click();
          for (const detail of [0, 1]) {
            e.dispatchEvent(new MouseEvent('click',{detail,bubbles:true,cancelable:true}));
            e.dispatchEvent(new PointerEvent('click',{detail,pointerId:1,pointerType:'mouse',
              bubbles:true,cancelable:true}));
            e.dispatchEvent(new PointerEvent('auxclick',{detail,pointerId:1,pointerType:'mouse',
              button:1,bubbles:true,cancelable:true}));
          }
          e.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
        }""")
        self.quiet()
        # Interrupt the release itself. Chrome still dispatches a trusted
        # click. Neither that click nor a later replay can authorize a visit.
        p.evaluate("""window.addEventListener('pointerup',e=>{
          e.preventDefault(); e.stopImmediatePropagation();
        },{capture:true,once:true})""")
        self.tile("1").click()
        p.evaluate("window.dispatchEvent(new Event('blur'))")
        p.wait_for_timeout(140)
        self.tile("1").evaluate("""e=>e.dispatchEvent(new MouseEvent('click',{
          detail:1,bubbles:true,cancelable:true}))""")
        self.quiet()
        self.start("1")
        p.mouse.move(*self.point("7"), steps=22)
        p.mouse.up()
        self.quiet()
        p.wait_for_timeout(380)
        self.tile("1").evaluate("""e=>e.dispatchEvent(new MouseEvent('click',{
          detail:0,bubbles:true,cancelable:true}))""")
        self.quiet()
        self.tile("1").focus()
        p.keyboard.press("Enter")
        p.wait_for_url(DEST+"1")
        self.assertEqual(self.visits, [DEST+"1"])

    def test_incomplete_pointer_sequences(self):
        p = self.page
        for kind in ("micro", "raw-return", "outside", "lost-before-move",
                     "resize", "coalesced", "late-up", "middle-drag"):
            with self.subTest(kind=kind):
                self.seed(links())
                pos = self.point("0")
                if kind == "raw-return":
                    p.evaluate("""window.addEventListener('pointermove',e=>{
                      if(e.buttons)e.stopImmediatePropagation()
                    },true)""")
                button = "middle" if kind == "middle-drag" else "left"
                p.mouse.move(*pos)
                p.mouse.down(button=button)
                if kind == "micro":
                    p.mouse.move(pos[0]+3, pos[1], steps=3)
                elif kind == "outside":
                    p.mouse.move(-10, -10, steps=18)
                elif kind == "lost-before-move":
                    self.tile("0").evaluate("""e=>e.dispatchEvent(new PointerEvent(
                      'lostpointercapture',{pointerId:1,bubbles:true}))""")
                elif kind == "coalesced":
                    self.tile("0").evaluate("""e=>{
                      const move=new PointerEvent('pointermove',{buttons:1,pointerId:1,
                        clientX:e.getBoundingClientRect().left+e.offsetWidth*.5,
                        clientY:e.getBoundingClientRect().top+e.offsetHeight*.36,bubbles:true});
                      Object.defineProperty(move,'getCoalescedEvents',{value:()=>[
                        {clientX:6,clientY:7}]});
                      e.dispatchEvent(move);
                    }""")
                else:
                    p.mouse.move(*self.point("4"), steps=10)
                    if kind == "resize":
                        p.set_viewport_size({"width": 1220, "height": 800})
                    if kind == "late-up":
                        p.keyboard.press("Escape")
                        p.wait_for_timeout(350)
                    p.mouse.move(*pos)
                p.mouse.up(button=button)
                self.quiet()
                self.assertEqual(self.saved(), links())
                self.assertEqual(p.evaluate("saves"), 0)
                p.set_viewport_size({"width": 1240, "height": 820})

    def test_preview_pixels_and_settle(self):
        p = self.page
        # Known, contrasting test art keeps pixel assertions independent of
        # network access, changing brands and cross-origin canvas policies.
        p.evaluate("""async()=>{
          document.querySelector('video').pause();
          const tiles=document.querySelectorAll('#grid [role=link]');
          window.originals=[];
          for (const [index,fill] of [[0,'#ff00da'],[8,'#00ff83']]) {
            const c=document.createElement('canvas');
            c.width=c.height=96;
            const ctx=c.getContext('2d');
            ctx.fillStyle=fill; ctx.fillRect(0,0,96,96);
            const img=new Image(); img.src=c.toDataURL(); img.draggable=false;
            await img.decode();
            tiles[index].querySelector('.logo').replaceChildren(img);
            originals.push([tiles[index],img]);
          }
        }""")

        def frame():
            return Image.open(io.BytesIO(p.screenshot(scale="css"))).convert("RGB")

        def pixel(image, node):
            b = node.bounding_box()
            x, y = round(b["x"]+b["width"]/2), round(b["y"]+b["height"]/2)
            return image.getpixel((x, y))

        src = self.tile("0").locator("img")
        dst = self.tile("8").locator("img")
        baseline = frame()
        source_color, target_color = pixel(baseline, src), pixel(baseline, dst)
        self.start("0")
        p.mouse.move(*self.point("8"), steps=25)
        p.wait_for_timeout(100)
        ghost = p.locator(".ghost img")
        swap = frame()
        self.assertEqual(pixel(swap, dst), target_color)
        self.assertEqual(pixel(swap, ghost), source_color)
        self.assertNotEqual(pixel(swap, src), source_color)
        opacity = self.tile("0").evaluate("e=>Number(getComputedStyle(e).opacity)")
        self.assertGreater(opacity, 0)
        self.assertLess(opacity, 1)
        marker = p.locator(".slot-marker")
        self.assertTrue(marker.evaluate("""e=>{
          const bg=getComputedStyle(e,'::before');
          return bg.content==='none' && getComputedStyle(e).backgroundColor==='rgba(0, 0, 0, 0)';
        }"""))
        self.assertTrue(p.locator(".ghost").evaluate("e=>e.inert&&!e.querySelector('[href]')"))
        p.mouse.move(*self.point("8", .94))
        insert = frame()
        self.assertEqual(pixel(insert, dst), target_color)
        rect = marker.bounding_box()
        x = round(rect["x"] + rect["width"])
        y = round(rect["y"] + rect["height"] * .68)
        self.assertTrue(any(insert.getpixel((x-dx, y)) == (199, 221, 255) for dx in range(1, 5)))
        self.assertTrue(marker.evaluate("""e=>{
          const line=getComputedStyle(e,'::before');
          return parseFloat(line.width)<=4 && parseFloat(line.height)>10 &&
            line.backgroundColor!=='rgba(0, 0, 0, 0)';
        }"""))
        p.mouse.move(*self.point("8"))
        expect(p.locator(".merge-preview img")).to_have_count(2)
        p.wait_for_timeout(275)
        group = frame()
        mini = p.locator(".merge-preview img")
        self.assertEqual(pixel(group, mini.first), target_color)
        self.assertEqual(pixel(group, mini.last), source_color)
        p.mouse.move(*self.point("8", .90))
        p.mouse.move(*self.point("8"))
        expect(p.locator(".merge-preview")).to_have_count(0)
        # Sample the actual logo rather than the tile with its label.
        p.evaluate("""()=>{
          const center=e=>{const r=e.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]};
          window.trace=[center(document.querySelector('.ghost img'))];
          function record(){
            if (!document.querySelector('.ghost')) trace.push(center(originals[0][1]));
            if(trace.length<10) requestAnimationFrame(record);
          }
          requestAnimationFrame(record);
        }""")
        p.mouse.up()
        self.quiet()
        p.wait_for_timeout(540)
        trace = p.evaluate("trace")
        self.assertGreater(len(trace), 2)
        self.assertLess(math.dist(trace[0], trace[1]), 30)
        self.assertLess(max(math.dist(trace[0], xy) for xy in trace), 55)
        self.assertTrue(p.evaluate("originals.every(([tile,img])=>tile.querySelector('img')===img)"))

    def test_overlay_during_wheel(self):
        p = self.page
        self.start("0")
        p.mouse.move(*self.point("8"), steps=18)
        p.mouse.wheel(0, 220)
        p.wait_for_timeout(210)
        self.assertTrue(p.evaluate("""()=>{
          const view=document.querySelector('#scroll');
          const r=view.getBoundingClientRect(), m=document.querySelector('.slot-marker');
          const b=m.getBoundingClientRect(), g=document.querySelector('.ghost').getBoundingClientRect();
          return view.scrollLeft>0 && g.left>=r.left-1 && g.right<=r.right+1 &&
            [...view.querySelectorAll('[data-id]')].some(n=>{
              const a=n.getBoundingClientRect();
              return Math.abs(a.x-b.x)<1 && Math.abs(a.y-b.y)<1;
            });
        }"""))
        p.keyboard.press("Escape")
        p.mouse.up()
        self.quiet()
        self.assertEqual(self.saved(), links())

    def test_options_sync_and_media(self):
        p = self.page
        options = self.ctx.new_page()
        options.goto(self.base+"options.html")
        options.locator("#format").select_option("12")
        options.locator("#seconds").uncheck()
        options.locator("#open-new").check()
        p.bring_to_front()
        with self.ctx.expect_page(timeout=5000) as opened:
            self.tile("1").click()
        opened.value.wait_for_url(DEST+"1")
        opened.value.close()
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

    def test_corrupt_storage_and_recovery(self):
        p = self.page
        original = links()
        pair = dict(id="pair", name="Pair", children=original[:2])
        bad = ["{invalid", "null", "{}", "false", json.dumps([pair, original[0]]),
               json.dumps([dict(id="outer", name="Outer", children=[pair])]),
               json.dumps([dict(original[0], children=[])]),
               json.dumps([dict(original[0], url="javascript:void(0)")]),
               json.dumps([dict(original[0], name=" ")])]
        for value in bad:
            with self.subTest(sample=value[:15]):
                p.evaluate("v=>localStorage.setItem('livetab.links',v)", value)
                p.reload(wait_until="domcontentloaded")
                expect(p.locator("#notice")).to_be_visible()
                p.locator(".add").click()
                p.locator("#name").fill("Example")
                p.locator("#url").fill("example.org")
                p.locator(".primary").click()
                expect(p.locator("#error")).to_be_visible()
                self.assertEqual(p.evaluate("localStorage.getItem('livetab.links')"), value)
                p.locator("#cancel").click()
        self.seed(original)
        # A malformed in-memory edit must fail before storage is touched.
        self.assertTrue(p.evaluate("""async()=>{
          try { await Bookmarks.change(list=>list.push(list[0])); }
          catch { return true; }
          return false;
        }"""))
        self.assertEqual(self.saved(), original)
        self.assertEqual(p.evaluate("saves"), 0)
        self.quiet()

    def test_wallpaper_ownership_and_limits(self):
        video = (ROOT / "assets" / "wallpaper.mp4").read_bytes()
        started = threading.Event()
        resume = threading.Event()
        requests = []

        class Media(BaseHTTPRequestHandler):
            def do_GET(self):
                dest = self.headers.get("Sec-Fetch-Dest")
                requests.append((self.path, dest))
                if self.path == "/slow":
                    started.set()
                    resume.wait(10)
                invalid = self.path == "/invalid"
                body = b"not a movie" if invalid else video
                self.send_response(200)
                self.send_header("Access-Control-Allow-Origin", "*")
                self.send_header("Content-Type", "video/mp4")
                stream = self.path == "/unknown" and dest != "video"
                if not stream:
                    large = self.path == "/large" and dest != "video"
                    self.send_header("Content-Length", str(64*1024*1024 if large else len(body)))
                self.end_headers()
                try:
                    if stream:
                        for _ in range(544):
                            self.wfile.write(b"x"*65536)
                    else:
                        self.wfile.write(body)
                except OSError:
                    pass  # Expected cancellation at the size limit or on a newer selection.

            def log_message(self, *args):
                pass

        server = ThreadingHTTPServer(("127.0.0.1", 0), Media)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        self.addCleanup(resume.set)
        root = f"http://127.0.0.1:{server.server_port}"
        a, b = self.ctx.new_page(), self.ctx.new_page()
        for page in (a, b):
            page.on("pageerror", lambda e: self.errors.append(str(e)))
            page.goto(self.base+"options.html")
        self.page.evaluate("""()=>{
          window.revoked=[];
          const release=URL.revokeObjectURL;
          URL.revokeObjectURL=url=>{revoked.push(url);release(url)};
        }""")

        def apply(page, path):
            page.bring_to_front()
            page.locator("#video-url").fill(root+path)
            page.locator("#apply").click()

        def stored():
            return a.evaluate("localStorage.getItem('livetab.wallpaper')")

        apply(a, "/slow")
        self.assertTrue(started.wait(5))
        apply(b, "/good")
        expect(b.locator("#status")).to_have_text("Wallpaper saved.", timeout=15000)
        expect(self.page.locator("#wallpaper")).to_have_attribute("src", re.compile("^blob:"))
        blob_url = self.page.locator("#wallpaper").get_attribute("src")
        resume.set()
        a.wait_for_timeout(400)
        good = stored()
        self.assertEqual(json.loads(good)["url"], root+"/good")
        self.assertEqual(sum(path == "/good" for path, _ in requests), 1)
        apply(a, "/invalid")
        expect(a.locator("#status.error")).to_be_visible()
        self.assertEqual(stored(), good)
        self.assertEqual(a.locator("#video-url").input_value(), root+"/invalid")
        # Even a failed newer selection must supersede an older pending one.
        started.clear()
        resume.clear()
        apply(b, "/slow")
        self.assertTrue(started.wait(5))
        apply(b, "/invalid")
        expect(b.locator("#status.error")).to_be_visible()
        resume.set()
        b.wait_for_timeout(250)
        self.assertEqual(stored(), good)
        for path in ("/large", "/unknown"):
            apply(a, path)
            expect(a.locator("#status")).to_contain_text("streamed", timeout=20000)
            self.assertEqual(json.loads(stored())["kind"], "url")
            self.assertEqual(json.loads(stored())["url"], root+path)
        self.assertIn(blob_url, self.page.evaluate("revoked"))
        a.locator("#reset").click()
        expect(a.locator("#status")).to_have_text("Original wallpaper restored.")
        expect(self.page.locator("#wallpaper")).to_have_attribute("src", "assets/wallpaper.mp4")
        self.assertIsNone(a.evaluate("id=>LT.getBlob(id)", json.loads(good)["id"]))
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
