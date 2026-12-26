"""Index NVIDIA's official packages, resolve a scene brief and stage verified assets."""
import argparse
import collections
import concurrent.futures
import hashlib
import json
import math
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import time
from urllib.error import HTTPError, URLError
from urllib.parse import quote
from urllib.request import Request, urlopen

DATASET = "nvidia/simready-assets"
SITE = "https://huggingface.co/datasets/" + DATASET
API = "https://huggingface.co/api/datasets/" + DATASET
MANIFEST = "com.nvidia.simready.packaging.json"
BOM = "com.nvidia.simready.packaging.bom.json"
ROOTS = ".metadata/com.nvidia.simready.root_usds.json"
LICENSE = ".metadata/LICENSE.txt"
LICENSE_URL = "https://creativecommons.org/licenses/by/4.0/"
MIB = 1024 * 1024


def require(condition, message):
    if not condition:
        raise ValueError(message)


def read(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def save(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    if not isinstance(data, bytes):
        data = json.dumps(data, indent=2, allow_nan=False).encode() + b"\n"
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as tmp:
        tmp.write(data)
    os.replace(tmp.name, path)


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def safe(path):
    for part in path.split("/"):
        require(re.fullmatch(r"[A-Za-z0-9_ .@()+,-]+", part) and
                not part.endswith((".", " ")) and
                not re.fullmatch(r"(?i:con|nul|prn|aux|com\d|lpt\d)(\..*)?", part),
                f"Unsafe path in package: {path}")
    return path


def request(url, output, limit):
    for attempt in range(3):
        try:
            with urlopen(Request(url, headers={"User-Agent": "simready-assets/1.0"}), timeout=60) as res:
                n = 0
                while chunk := res.read(MIB):
                    n += len(chunk)
                    require(n <= limit, f"Download exceeds expected size: {url}")
                    output.write(chunk)
                return res.headers
        except (URLError, TimeoutError, ConnectionError) as exc:
            if attempt == 2 or (isinstance(exc, HTTPError) and exc.code not in (429, 500, 502, 503, 504)):
                raise
            time.sleep(2 ** attempt)
            output.seek(0)
            output.truncate()


def api(url):
    from io import BytesIO
    data = BytesIO()
    headers = request(url, data, 8 * MIB)
    link = re.search(r'<([^>]+)>;\s*rel="next"', headers.get("Link", ""))
    return json.loads(data.getvalue()), link[1] if link else None


def revision(value):
    require(re.fullmatch(r"[0-9a-f]{40}", value), "Expected a full dataset commit ID")
    return value


# Keep names and categories from NVIDIA. Normalize common requests without a model service.
ALIASES = {
    "parcel": "box", "carton": "box", "package": "box", "corrugated": "cardboard",
    "wooden": "wood", "timber": "wood", "lumber": "wood", "skid": "pallet",
    "trolley": "cart", "buggy": "cart", "garbage": "trash", "rubbish": "trash",
    "waste": "trash", "refuse": "trash", "dustbin": "bin", "soda": "drink",
    "beverage": "drink", "automobile": "car", "wrench": "spanner", "grey": "gray",
    "shelves": "shelf", "shelve": "shelf", "forklifttruck": "forklift", "groceries": "grocery",
    "fridge": "refrigerator", "sofa": "couch", "veggie": "vegetable",
}
STOP = set("a an the for of at to with and in on me my some i need find get show looking "
           "please that is are this use as 3d model asset prop scene shipping storeroom "
           "we want would like put add place next near by our from load".split())
GROUPS = {
    "packing": "box crate pallet drum bin container cart conveyor warehouse rack storage",
    "market": "food grocery dishware cookware kitchenware bottle",
    "workshop": "tool equipment construction factory hardware machine",
    "interior": "decor furniture appliance fixture chair desk cleaning cabinet",
    "vehicle": "engine drivetrain body brake automotive exhaust cooling",
    "medical": "medical xray hospital surgical iv",
}


def words(text):
    text = re.sub(r"([a-z])([A-Z])", r"\1 \2", text).lower()
    text = re.sub(r"\b(?:road|safety|construction) cones?\b", "traffic cone", text)
    text = re.sub(r"\b(?:hand (?:carts?|trolleys?)|dolly)\b", "hand truck", text)
    text = re.sub(r"\b(\d+)[ -]inch(?:es)?\b", r"\1inch", text)
    text = re.sub(r"\bcan you\b", "", text)
    result = []
    for word in re.findall("[a-z0-9]+", text):
        if word not in ALIASES:
            if word.endswith("xes"):
                word = word[:-2]
            elif len(word) > 3 and word.endswith("s") and not word.endswith(("ss", "us")):
                word = word[:-1]
        if word not in STOP:
            result.append(ALIASES.get(word, word))
    return result


def classify(name):
    category = name.split("_")[0]
    tags = words(re.sub(r"_[a-z]\d+$", "", name)) or [category.lower()]
    if "plywood" in tags:
        tags.append("wood")
    if "produce" in tags and set(tags) & {"apple", "banana", "lemon", "orange", "pear", "mango", "grape"}:
        tags.append("fruit")
    group = next((g for g, terms in GROUPS.items() if set(words(category)) & set(terms.split())), category)
    return {"id": name, "category": category, "group": group, "tags": tags}


def index(cache, pin=None):
    info, _ = api(API + ("/revision/" + revision(pin) if pin else "") + "?expand[]=sha&expand[]=cardData")
    rev = revision(info["sha"])
    require(not pin or pin == rev, "Revision mismatch")
    require(info["cardData"]["license"].lower() == "cc-by-4.0", "Review changed dataset license")
    # The siblings field is truncated on large repositories. Follow every root tree page.
    base = API + "/tree/" + rev + "?"
    url = base + "limit=1000"
    seen, rows = set(), []
    while url:
        require(url.startswith(base) and url not in seen, "Unexpected catalog pagination link")
        seen.add(url)
        page, url = api(url)
        for row in page:
            if row["type"] == "directory" and not row["path"].startswith("."):
                name = safe(row["path"])
                require("/" not in name, "Root tree expected")
                rows.append(classify(name))
    require(rows and len({x["id"] for x in rows}) == len(rows), "Empty or duplicate catalog")
    save(cache / "index.json", {"source": SITE, "revision": rev, "license": "CC-BY-4.0", "assets": rows})
    print(json.dumps(dict(revision=rev, pages=len(seen), candidates=len(rows),
                          categories=len({r["category"] for r in rows}))))


def search(rows, spec):
    query, *negatives = re.split(r"\b(?:without|excluding|except|not|no)\b", spec["query"], flags=re.I)
    terms = set(words(query))
    excluded = set(words(" ".join([*negatives, *spec.get("exclude", [])])))
    frequency = collections.Counter(tag for row in rows for tag in set(row["tags"]))
    ranked = []
    for row in rows:
        if any(row[key] != spec[key] for key in ("category", "group", "id") if key in spec):
            continue
        tags = set(row["tags"])
        if tags & excluded:
            continue
        hits = tags & terms
        exact = row["id"] == spec.get("id", spec["query"])
        if not exact and (not hits or len(hits) * 2 < len(terms)):
            continue
        score = sum(12 + math.log(len(rows) / frequency[t]) for t in sorted(hits))
        if not terms - tags:
            score += 50
        score += 1000 * exact + 2 * (row["tags"][0] in terms) - len(tags - terms)
        score -= 3 * len((tags - terms) & {"assembly", "collar", "composition"})
        ranked.append(dict(row, score=round(score, 3), matched=sorted(hits),
                           unmatched=[] if exact else sorted(terms - tags)))
    return sorted(ranked, key=lambda r: (-r["score"], r["id"]))


def plan(rows, brief):
    result = {}
    for name in dict.fromkeys(i["asset"] for i in brief["instances"]):
        spec = brief["assets"][name]
        matches = search(rows, spec)
        require(matches, f"No safe match for {name}: {spec['query']}. Refine query or filters.")
        require(not matches[0]["unmatched"],
                f"Missing terms for {name}: {matches[0]['unmatched']}. Use search to refine or pin id.")
        result[name] = matches[0]
    require(result and brief["instances"], "Empty scene")
    # Catch invalid references and transforms before making network requests.
    place(brief, {name: {"size": [1, 1, 1], "file": ""} for name in result}, validate_only=True)
    return result


class Cache:
    def __init__(self, directory, rev, offline):
        self.directory = directory
        self.rev = revision(rev)
        self.offline = offline
        self.transfers = []

    def fetch(self, key, path, limit, sha=None):
        if path.is_file():
            if sha and path.stat().st_size == limit and digest(path) == sha:
                return
            if not sha and path.with_name(path.name + ".sha256").exists():
                if digest(path) == path.with_name(path.name + ".sha256").read_text():
                    return
        require(not self.offline, f"Missing or corrupt cached file: {key}")
        path.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as tmp:
            part = Path(tmp.name)
        try:
            with part.open("wb") as output:
                request(f"{SITE}/resolve/{self.rev}/{quote(safe(key))}", output, limit)
            actual = digest(part)
            if sha:
                require(part.stat().st_size == limit and actual == sha, f"Bad size or SHA-256: {key}")
            else:
                save(path.with_name(path.name + ".sha256"), actual.encode())
            os.replace(part, path)
            self.transfers.append(path.stat().st_size)
        finally:
            part.unlink(missing_ok=True)

    def package(self, name):
        require("/" not in safe(name), "Expected top-level package")
        root = self.directory / self.rev / name
        for filename in [MANIFEST, ROOTS, LICENSE]:
            self.fetch(f"{name}/{filename}", root / filename, 2 * MIB)
        manifest = read(root / MANIFEST)
        require(manifest["license"].upper() == "CC-BY-4.0", f"Review package license for {name}")
        require(b"Attribution 4.0" in (root / LICENSE).read_bytes(), f"Unexpected license for {name}")
        expected = {m["name"]: m["hash"]["sha256"] for m in manifest["metadata"]}[BOM]
        bom = ".metadata/" + BOM
        self.fetch(f"{name}/{bom}", root / bom, 8 * MIB)
        require(digest(root / bom) == expected, f"Unverified bill of materials for {name}")
        files = {}
        for item in read(root / bom)["items"]:
            key = safe(item["relative_path"])
            if "/.thumbs/" in key:
                continue
            sha, size = item["hash"]["sha256"], item["size"]
            require(re.fullmatch("[a-f0-9]{64}", sha) and isinstance(size, int) and size >= 0,
                    f"Invalid bill of materials for {key}")
            require(key.startswith("simready_usd/") and key not in files, f"Unexpected file: {key}")
            files[key] = (sha, size)
        roots = read(root / ROOTS)["entries"]
        require(len(roots) == 1 and roots[0] in files, f"Ambiguous or missing USD root for {name}")
        return dict(root=root, usd=roots[0], files=files, package=manifest["package_id"],
                    license=manifest["license"], source=f"{SITE}/tree/{self.rev}/{quote(name)}")

    def hydrate(self, packages, limit):
        # One writer and one transfer per content hash, even across revisions and packages.
        blobs = {}
        for name, pkg in packages.items():
            for key, (sha, size) in pkg["files"].items():
                blobs.setdefault(sha, (f"{name}/{key}", self.directory / "blobs" / sha, size))
        total = sum(size for _, _, size in blobs.values())
        require(total <= limit, f"Unique payload is {total} bytes, over {limit} byte scene budget")
        with concurrent.futures.ThreadPoolExecutor(5) as pool:
            futures = [pool.submit(self.fetch, key, path, size, sha) for sha, (key, path, size) in blobs.items()]
            for future in futures:
                future.result()
        for pkg in packages.values():
            for key, (sha, _) in pkg["files"].items():
                src, dest = blobs[sha][1], pkg["root"] / key
                dest.parent.mkdir(parents=True, exist_ok=True)
                if dest.exists():
                    if dest.samefile(src) or digest(dest) == sha:
                        continue
                    dest.unlink()
                try:
                    os.link(src, dest)
                except OSError:
                    shutil.copyfile(src, dest)
        return total


def sync(cache, catalog, brief):
    selections = plan(catalog["assets"], brief)
    packages = {key: cache.package(key) for key in sorted({r["id"] for r in selections.values()})}
    total = cache.hydrate(packages, brief.get("maxMiB", 128) * MIB)
    print(json.dumps({"packages": list(packages), "uniquePayloadBytes": total,
                      "downloads": len(cache.transfers), "downloadedBytes": sum(cache.transfers)}), flush=True)
    return selections, packages


def blender(executable, argument):
    choices = sorted(Path("C:/Program Files/Blender Foundation").glob("Blender */blender.exe"), reverse=True)
    exe = (executable or os.getenv("BLENDER") or shutil.which("blender") or
           next(iter(choices), "/Applications/Blender.app/Contents/MacOS/Blender"))
    script = Path(__file__).with_name("convert.py").resolve()
    with tempfile.TemporaryDirectory() as home:
        # Leave the artist's preferences, extension cache and thumbnails alone.
        env = dict(os.environ, BLENDER_USER_RESOURCES=home, HOME=home, USERPROFILE=home)
        subprocess.run([str(exe), "--background", "--factory-startup", "--disable-autoexec",
                        "--python-exit-code", "1", "--python", str(script), "--", str(argument)],
                       check=True, env=env)


def place(brief, models, validate_only=False):
    instances = {}
    for entry in brief["instances"]:
        name, asset = entry["name"], entry["asset"]
        require(name and name not in instances, f"Duplicate or empty instance name: {name}")
        spec = brief["assets"][asset]
        original = models[asset]["size"]
        fit = spec.get("fit", original)
        require(len(fit) == 3 and all(math.isfinite(n) and n > 0 for n in fit), f"Bad fit for {asset}")
        scale = min(a / b for a, b in zip(fit, original))
        size = [v * scale for v in original]
        x, y, z = entry.get("at", [0, 0, 0])
        yaw = entry.get("yaw", 0)
        require(all(map(math.isfinite, [x, y, z, yaw])), f"Invalid transform for {name}")
        if "on" in entry:
            parent = instances[entry["on"]]
            w, h, d = parent["size"]
            if not validate_only:
                require(abs(x) <= w/2 and abs(z) <= d/2 and y >= 0, f"Unsupported placement: {name}")
            # Offsets are in the supporting instance's local axes.
            c, s = math.cos(parent["yaw"]), math.sin(parent["yaw"])
            px, py, pz = parent["position"]
            x, y, z = px + c*x + s*z, py + h + y, pz - s*x + c*z
            yaw += parent["yaw"]
        collider = entry.get("collider", spec.get("collider", "box"))
        require(collider in ("box", "none"), f"Unknown collider: {collider}")
        instances[name] = dict(name=name, asset=asset, file=models[asset]["file"], position=[x, y, z],
                               yaw=yaw, size=size, scale=scale, collider=collider)
    return list(instances.values())


def model_credits(scene, brief, stage):
    title = " ".join((scene.get("title") or "Untitled scene").split())
    for name in sorted({info["id"] for info in scene["assets"].values()}):
        roles = [role for role, info in scene["assets"].items() if info["id"] == name]
        info = scene["assets"][roles[0]]
        uses = [i for i in scene["instances"] if i["asset"] in roles]
        report = read(stage / info["report"])
        changes = ["converted USD to GLB with PBR materials"]
        resized = [max(t["adapted"]) for t in report["textures"].values() if t["original"] != t["adapted"]]
        if resized:
            changes.append(f"reduced textures to {max(resized)} px maximum")
        scales = sorted({f"{i['scale']:.4g}×" for i in uses if abs(i["scale"] - 1) > 0.00001})
        if scales:
            changes.append("scaled to " + " and ".join(scales))
        changes.append("placed " + ("one instance" if len(uses) == 1 else f"{len(uses)} instances"))
        if any(i["yaw"] for i in uses):
            changes.append("adjusted rotation")
        boxes = sum(i["collider"] == "box" for i in uses)
        if boxes:
            changes.append("added " + ("a fixed box collider" if boxes == 1 else f"{boxes} fixed box colliders"))
        for role in roles:
            extra = " ".join(brief["assets"][role].get("changes", "").split()).rstrip(".")
            if extra and extra not in changes:
                changes.append(extra)
        details = f"{title} · {', '.join(changes)}."
        require("<!--" not in details, "Invalid credit text")
        yield (f"{name} by NVIDIA · {info['source']} · {info['license']} {LICENSE_URL} · {details}",
               f"- [`{name}`]({info['source']}) by NVIDIA · [CC BY 4.0]({LICENSE_URL}) · {details}")


def update_credits(path, credits):
    if path is None:
        project = Path("docs/reference/CREDITS.md")
        path = project if project.exists() else Path("CREDITS.md")
    start, end = "<!-- simready-credits:start -->", "<!-- simready-credits:end -->"
    original = path.read_bytes() if path.exists() else b""
    text = original.decode("utf-8")
    newline = "\r\n" if "\r\n" in text else "\n"
    if start not in text and end not in text:
        text += newline * (2 if text else 0) + "## NVIDIA SimReady Assets" + newline * 2 + start + newline + end + newline
    require(text.count(start) == text.count(end) == 1 and text.index(start) < text.index(end),
            f"Check SimReady credit markers in {path}")
    before, after = text.split(end)
    existing = set(before.split(start)[1].splitlines())
    for _, row in credits:
        if row not in existing:
            before += row + newline
            existing.add(row)
    result = (before + end + after).encode("utf-8")
    if original != result:
        require((path.read_bytes() if path.exists() else b"") == original, f"Credits changed during build: {path}")
        save(path, result)
    print(f"Checked model credits in {path}")


def build(args, catalog, brief, selections, packages):
    out = args.out.resolve()
    out.mkdir(exist_ok=True, parents=True)
    limit = brief.get("textureLimit", 1024)
    require(isinstance(limit, int) and 16 <= limit <= 8192, "textureLimit must be 16..8192")
    jobs = []
    records = {}
    with tempfile.TemporaryDirectory(dir=out) as temp:
        stage = Path(temp)
        for name, package in packages.items():
            source = package["source"]
            credit = (f"NVIDIA SimReady Assets / {name} by NVIDIA. {source} | "
                      f"{package['license']} {LICENSE_URL} | Converted from USD to glTF, "
                      f"PBR materials, textures limited to {limit}px.")
            notices = stage / "licenses" / name
            notices.mkdir(parents=True)
            for path in [LICENSE, MANIFEST, ".metadata/" + BOM, ROOTS]:
                shutil.copyfile(package["root"] / path, notices / Path(path).name)
            jobs.append(dict(path=str(package["root"] / package["usd"]), output=str(stage / (name + ".glb")),
                             textureLimit=limit, credit=credit))
        save(stage / "jobs.json", jobs)
        blender(args.blender, stage / "jobs.json")
        (stage / "jobs.json").unlink()
        for role, selection in selections.items():
            name = selection["id"]
            package = packages[name]
            report = read(stage / (name + ".json"))
            spec = brief["assets"][role]
            if spec.get("textured", True):
                require(any("baseColorTexture" in m["maps"] for m in report["exported"]),
                        f"No base color map on {name}. Inspect material or choose another asset.")
            if spec.get("requirePhysics"):
                require(any("PhysicsCollisionAPI" in r["schemas"] for r in report["physics"]),
                        f"No authored collision on {name}")
            records[role] = dict(id=name, file=name + ".glb", report=name + ".json",
                                 source=package["source"], package=package["package"],
                                 license=package["license"], size=report["size"], matched=selection["matched"],
                                 sha256=digest(stage / (name + ".glb")))
        scene = dict(title=brief.get("title") or args.brief.stem, dataset=SITE, revision=catalog["revision"], assets=records,
                     instances=place(brief, records))
        credits = list(model_credits(scene, brief, stage))
        save(stage / "scene.json", scene)
        save(stage / "brief.json", brief)
        save(stage / "ATTRIBUTION.txt", ("\n\n".join(text for text, _ in credits) + "\n").encode())
        if args.blend:
            blender(args.blender, stage)
            scene["assembledSha256"] = digest(stage / "scene.glb")
            save(stage / "scene.json", scene)
        update_credits(args.credits, credits)
        # Publish the manifest last so a failed import never replaces a working scene.
        for path in sorted(stage.rglob("*"), key=lambda p: p.name == "scene.json"):
            if path.is_file():
                dest = out / path.relative_to(stage)
                dest.parent.mkdir(parents=True, exist_ok=True)
                os.replace(path, dest)
    print(f"Built {len(scene['instances'])} placements from {len(jobs)} models in {out}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, default=Path(".diag-captures/simready/cache"))
    subs = parser.add_subparsers(dest="action", required=True)
    subs.add_parser("index").add_argument("--revision")
    search_cmd = subs.add_parser("search")
    search_cmd.add_argument("query")
    search_cmd.add_argument("--category")
    search_cmd.add_argument("--group")
    search_cmd.add_argument("--exclude", action="append", default=[])
    search_cmd.add_argument("--limit", type=int, default=8)
    for action in ("plan", "fetch", "build"):
        cmd = subs.add_parser(action)
        cmd.add_argument("brief", type=Path)
        if action != "plan":
            cmd.add_argument("--offline", action="store_true")
        if action == "build":
            cmd.add_argument("--out", type=Path, required=True)
            cmd.add_argument("--blend", action="store_true")
            cmd.add_argument("--blender")
            cmd.add_argument("--credits", type=Path, help="Project Markdown credits file")
    args = parser.parse_args()
    folder = args.cache.resolve()
    if args.action == "index":
        return index(folder, args.revision)
    require((folder / "index.json").is_file(), "Run index first")
    catalog = read(folder / "index.json")
    if args.action == "search":
        spec = {k: v for k, v in vars(args).items() if v is not None}
        print(json.dumps(search(catalog["assets"], spec)[:args.limit], indent=2))
        return
    brief = read(args.brief)
    if args.action == "plan":
        print(json.dumps(plan(catalog["assets"], brief), indent=2))
        return
    cache = Cache(folder, catalog["revision"], args.offline)
    selected, packages = sync(cache, catalog, brief)
    if args.action == "build":
        build(args, catalog, brief, selected, packages)


if __name__ == "__main__":
    try:
        main()
    except (ValueError, KeyError, OSError, subprocess.CalledProcessError) as error:
        sys.exit(f"SimReady: {error}")
