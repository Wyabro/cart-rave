"""Offline regression checks. Run with python -B scripts/test_simready.py."""
import hashlib
import math
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import simready as s


class SceneTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.rows = [s.classify(n) for n in ("pallet_collar_wood_a06", "pallet_wood_recycled_a05",
                                             "box_cardboard_a01", "box_cardboard_open_a01",
                                             "construction_trafficCone_18inch_a01")]

    def test_catalog_follows_next(self):
        rev = "b" * 40
        pages = [({"sha": rev, "cardData": {"license": "cc-by-4.0"}}, None),
                 ([{"type": "directory", "path": "box_blue_a01"}], s.API + "/tree/" + rev + "?cursor=2"),
                 ([{"type": "directory", "path": "cart_computer_a01"}], None)]
        with patch.object(s, "api", side_effect=pages):
            s.index(self.root, rev)
        self.assertEqual(len(s.read(self.root / "index.json")["assets"]), 2)

    def test_query_and_negative_filters(self):
        matches = s.search(self.rows, {"query": "Can you find me cardboard parcels without open"})
        self.assertEqual([r["id"] for r in matches], ["box_cardboard_a01"])
        self.assertEqual(s.search(self.rows, {"query": "wooden skids"})[0]["id"], "pallet_wood_recycled_a05")
        self.assertFalse(s.search(self.rows, {"query": "skids", "category": "cart"}))

    def test_missing_term_and_unused_roles(self):
        brief = {"assets": {"a": {"query": "red pallet"}, "b": {"query": "missing"}},
                 "instances": [{"name": "base", "asset": "a"}]}
        with self.assertRaisesRegex(ValueError, "Missing terms"):
            s.plan(self.rows, brief)
        brief["assets"]["a"]["query"] = "wooden shipping pallet"
        self.assertEqual(list(s.plan(self.rows, brief)), ["a"])

    def test_uniform_scale_relative_yaw_and_stack(self):
        brief = {"assets": {"role": {"fit": [1, 1, 1]}}, "instances": [
            {"name": "base", "asset": "role", "yaw": math.pi/2},
            {"name": "top", "asset": "role", "at": [0.2, 0, 0], "on": "base"}]}
        model = {"role": {"size": [2, 1, 1], "file": "a.glb"}}
        base, top = s.place(brief, model)
        self.assertEqual(base["size"], [1, .5, .5])
        self.assertAlmostEqual(top["position"][2], -.2)
        self.assertAlmostEqual(top["position"][1], .5)
        brief["instances"][1]["at"][0] = 2
        with self.assertRaisesRegex(ValueError, "Unsupported"):
            s.place(brief, model)

    def test_dedup_budget_and_repair(self):
        data = b"payload"
        sha = hashlib.sha256(data).hexdigest()
        cache = s.Cache(self.root, "a" * 40, False)
        packages = {k: {"root": self.root / k, "files": {"a.usd": (sha, len(data))}} for k in ("a", "b")}
        with patch.object(s, "request", side_effect=lambda url, f, limit: f.write(data)) as download:
            with self.assertRaisesRegex(ValueError, "budget"):
                cache.hydrate(packages, 1)
            download.assert_not_called()
            cache.hydrate(packages, len(data))
            cache.hydrate(packages, len(data))
            download.assert_called_once()
            cache.offline = True
            (self.root / "blobs" / sha).write_bytes(b"garbage")
            with self.assertRaisesRegex(ValueError, "corrupt"):
                cache.hydrate(packages, len(data))
            cache.offline = False
            cache.hydrate(packages, len(data))
            self.assertEqual(download.call_count, 2)
            for pkg in packages.values():
                self.assertEqual((pkg["root"] / "a.usd").read_bytes(), data)

    def test_bad_download_never_published(self):
        cache = s.Cache(self.root, "a" * 40, False)
        with patch.object(s, "request", side_effect=lambda url, f, limit: f.write(b"bad")):
            with self.assertRaisesRegex(ValueError, "SHA-256"):
                cache.fetch("model/a.usd", self.root / "a", 3, "0" * 64)
        self.assertEqual(list(self.root.iterdir()), [])

    def test_bad_paths(self):
        for path in ("../escape", "dir/../../file", "/file", "c:/test", "a\\..\\b", "nul.txt", "file:stream"):
            with self.assertRaises(ValueError):
                s.safe(path)

    def test_unexpected_license(self):
        cache = s.Cache(self.root, "a" * 40, True)
        s.save(self.root / cache.rev / "package" / s.MANIFEST, {"license": "changed"})
        with patch.object(cache, "fetch"), self.assertRaisesRegex(ValueError, "license"):
            cache.package("package")

    def test_credits_preserve_history_and_skip_rebuilds(self):
        path = self.root / "CREDITS.md"
        path.write_bytes(b"# Original credits\r\n")
        s.save(self.root / "box.json", {"textures": {"color": {"original": [2048, 2048], "adapted": [512, 512]}}})
        use = dict(asset="carton", scale=0.5, collider="box", yaw=0)
        scene = dict(title="Dock", instances=[use, use],
                     assets={"carton": dict(id="box", source="https://example.org/box",
                                            license="CC-BY-4.0", report="box.json")})
        brief = {"assets": {"carton": {}}}
        for changes in ("tinted blue", "tinted blue", "added label"):
            brief["assets"]["carton"]["changes"] = changes
            lines = list(s.model_credits(scene, brief, self.root))
            s.update_credits(path, lines)
        result = path.read_bytes()
        self.assertTrue(result.startswith(b"# Original credits\r\n"))
        self.assertEqual(result.count(b"https://example.org/box"), 2)
        for phrase in (b"tinted blue", b"added label", b"512 px", b"2 fixed box colliders", b"CC BY 4.0"):
            self.assertIn(phrase, result)


if __name__ == "__main__":
    unittest.main()
