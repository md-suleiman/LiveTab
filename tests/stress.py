"""Reproducible mouse stress test. Only synthetic loopback shortcuts are used."""

import os
import random
import unittest
from collections import Counter

import test_stability as base


class Stress(base.LiveTab):
    # Only run the randomized test here. The main suite runs separately.
    @classmethod
    def run_stress(cls):
        return unittest.TestSuite([cls("test_paths")])

    def test_paths(self):
        p = self.page
        seed = int(os.getenv("LIVETAB_SEED", "8206"))
        count = int(os.getenv("LIVETAB_COUNT", "100"))
        rng = random.Random(seed)
        stats = Counter()
        data = base.links(60)
        initial = [dict(id=f"g{i}", name=f"Group {i}", children=data[i*6:i*6+6])
                   for i in range(3)] + data[18:]
        self.seed(initial)
        print(f"Seed {seed}, scale {p.evaluate('devicePixelRatio')}, {count} paths", flush=True)
        # Capture even briefly opened tabs and requests to unexpected targets.
        opened = []
        self.ctx.on("page", lambda page: opened.append(True))
        actions = ("swap", "swap", "swap", "edge", "edge", "return", "escape",
                   "outside", "short", "wheel", "locked", "ctrl", "middle")
        for case in range(count):
            act = rng.choice(actions)
            folder = case % 40 < 8
            if case % 40 == 0:
                # Change which folder is open and restore the same baseline.
                self.seed(initial)
                self.tile(f"g{rng.randrange(3)}").click()
                p.locator("#contents .tile").first.wait_for()
                p.wait_for_timeout(280)
            if case % 40 == 8:
                p.keyboard.press("Escape")
                p.wait_for_timeout(200)
            if not folder and case % 5 == 3:
                p.evaluate("n=>document.querySelector('#scroll').scrollLeft=n", rng.randrange(1800))
                p.wait_for_timeout(42)
            selector = "#contents" if folder else "#grid"
            slots = p.evaluate("""s=>{
              const grid=document.querySelector(s), v=s==='#grid'?grid.parentElement:grid;
              const bounds=v.getBoundingClientRect();
              return [...grid.children].filter(t=>t.dataset.id).map(t=>{
                const b=t.getBoundingClientRect();
                if (b.left<bounds.left-1 || b.right>bounds.right+1 ||
                    b.top<bounds.top-1 || b.bottom>bounds.bottom+1) return null;
                return [b.x,b.y,b.width,b.height];
              }).filter(Boolean);
            }""", selector)
            a, b = rng.sample(slots, 2)
            x, y = a[0]+a[2]*rng.uniform(.39, .61), a[1]+a[3]*rng.uniform(.24, .46)
            end = rng.choice([.1, .91]) if act == "edge" else rng.uniform(.36, .64)
            u, v = b[0]+b[2]*end, b[1]+b[3]*rng.uniform(.2, .54)
            button = "middle" if act == "middle" else "left"
            steps = rng.choice([1, 2, 3, 5, 8, 12])
            delay = rng.choice([0, 0, 4, 10, 30, 60, 95])
            before = self.saved()
            with self.subTest(seed=seed, case=case, action=act, start=(x, y), end=(u, v),
                              steps=steps, delay=delay, folder=folder):
                try:
                    if act == "locked":
                        p.evaluate("""()=>new Promise(ready=>navigator.locks.request(
                          'livetab.links',()=>new Promise(done=>{window.unlock=done;ready()})))""")
                    if act == "ctrl":
                        p.keyboard.down("Control")
                    p.mouse.move(x, y)
                    p.mouse.down(button=button)
                    if delay:
                        p.wait_for_timeout(delay)
                    if act == "short":
                        p.mouse.move(x+rng.choice([-4, -3, 3, 4]), y, steps=2)
                    elif act == "wheel":
                        p.mouse.wheel(0, rng.choice([-19, -6, 7, 15]))
                        p.wait_for_timeout(65)
                    else:
                        if steps > 1:
                            p.mouse.move((x+u)/2+rng.uniform(-52, 52),
                                         (y+v)/2+rng.uniform(-35, 35), steps=steps//2)
                        p.mouse.move(u, v, steps=steps)
                        if act == "escape":
                            p.keyboard.press("Escape")
                        if act == "outside":
                            p.mouse.move(rng.randint(20, 1200), 14, steps=3)
                        if act == "return":
                            p.mouse.move(x, y, steps=steps)
                    p.mouse.up(button=button)
                    if act == "ctrl":
                        p.keyboard.up("Control")
                    if act == "locked":
                        p.wait_for_timeout(rng.randint(30, 115))
                        if p.locator(".committed").count():
                            p.mouse.click(x, y)
                            stats["press under lock"] += 1
                        p.evaluate("unlock()")
                    self.quiet()
                    after = self.saved()
                    flat = [link for item in after for link in item.get("children", [item])]
                    self.assertCountEqual(flat, data)
                    self.assertEqual(len([g for g in after if "children" in g]), 3)
                    self.assertFalse(opened)
                    if act in ("escape", "outside", "wheel", "short", "middle", "ctrl"):
                        self.assertEqual(after, before)
                    stats[act] += 1
                    stats["changed"] += int(after != before)
                    stats["inside"] += int(folder)
                except Exception:
                    print(f"Replay with LIVETAB_SEED={seed} LIVETAB_COUNT={case+1}", flush=True)
                    raise
            if (case+1) % 100 == 0 or case+1 == count:
                print(case+1, dict(stats), flush=True)
        self.quiet()
        self.assertFalse(opened)
        print("Visits during gestures", len(self.visits), "opened tabs", len(opened), flush=True)
        # A subsequent real click must still work.
        self.seed(initial)
        self.tile("18").click()
        p.wait_for_url(base.DEST+"18")
        self.assertEqual(self.visits, [base.DEST+"18"])


if __name__ == "__main__":
    result = unittest.TextTestRunner(failfast=True).run(Stress.run_stress())
    raise SystemExit(not result.wasSuccessful())
