#!/usr/bin/env python3
"""Build the site into _site/ from the content lists and photo folders.

Runs on GitHub after every push (see .github/workflows/deploy.yml), so adding
a fish, fly, river photo or spot never needs anything but an upload or a form.
Run it locally to preview:

    python3 scripts/build.py --serve      # then open http://localhost:8000

What it does:
  * copies the page (index.html, app.js, style.css, admin/) and all photos
  * converts iPhone .heic photos to .jpg (browsers can't show .heic)
  * makes a small version of every photo in images/thumbs/ for the page;
    the full-size photo only loads when someone clicks to enlarge it
  * adds any photo dropped into images/photo_strip/ that isn't listed in
    content/river.json to the rotating strip, captioned from its file name
  * builds the Secret Spots map from secret_spot_list.csv (a Google Maps
    "saved list" export) plus the spots added in content/spots.json
"""
import argparse, csv, functools, hashlib, http.server, json, re, shutil, subprocess, sys, tempfile, urllib.request
from pathlib import Path

from PIL import Image, ImageOps

try:  # HEIC support on Linux (GitHub); on a Mac we fall back to `sips`.
    from pillow_heif import register_heif_opener
    register_heif_opener()
    HEIF_NATIVE = True
except ImportError:
    HEIF_NATIVE = False

ROOT = Path(__file__).resolve().parent.parent
PAGE_FILES = ["index.html", "app.js", "style.css"]
PHOTO_EXTS = {".jpg", ".jpeg", ".png", ".heic", ".heif", ".webp", ".gif"}
# Shortest side of the small on-page version, per folder (sized for the
# card/strip slot it fills, at 2x for sharp phone/retina screens).
THUMB_SHORT_SIDE = {"images/fish_used": 700, "images/photo_strip": 900, "images/flies": 500}
COORDS = re.compile(r"(-?\d{1,3}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)")
GMAPS_3D4D = re.compile(r"!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)")


def load_json(rel):
    return json.loads((ROOT / rel).read_text(encoding="utf-8"))


def open_image(path):
    if path.suffix.lower() in (".heic", ".heif") and not HEIF_NATIVE:
        tmp = Path(tempfile.mkdtemp()) / (path.stem + ".jpg")
        subprocess.run(["sips", "-s", "format", "jpeg", str(path), "--out", str(tmp)],
                       check=True, capture_output=True)
        path = tmp
    return ImageOps.exif_transpose(Image.open(path)).convert("RGB")


def fresh(out, src):
    return out.exists() and out.stat().st_mtime >= src.stat().st_mtime


class Photos:
    """Copies photos into the site and makes their small versions."""

    def __init__(self, out):
        self.out = out
        self.done = {}
        # Which source each small version was made from (by content, since a
        # fresh GitHub checkout gives every file a new timestamp), so cached
        # small versions are reused and only new or changed photos are redone.
        self.manifest_path = out / "images/thumbs/.sources.json"
        try:
            self.manifest = json.loads(self.manifest_path.read_text())
        except (OSError, ValueError):
            self.manifest = {}

    def save_manifest(self):
        self.manifest_path.parent.mkdir(parents=True, exist_ok=True)
        self.manifest_path.write_text(json.dumps(self.manifest, indent=1, sort_keys=True))

    def add(self, rel):
        """Return (full, thumb) site paths for a repo photo path, or None."""
        if not rel:
            return None
        if rel in self.done:
            return self.done[rel]
        src = ROOT / rel
        if not src.is_file():
            print(f"  ! missing photo: {rel}", file=sys.stderr)
            self.done[rel] = None
            return None
        p = Path(rel)
        heic = p.suffix.lower() in (".heic", ".heif")
        full = p.with_suffix(".jpg").as_posix() if heic else rel
        full_out = self.out / full
        full_out.parent.mkdir(parents=True, exist_ok=True)
        if not fresh(full_out, src):
            if heic:
                open_image(src).save(full_out, quality=88, optimize=True, progressive=True)
            else:
                shutil.copy2(src, full_out)

        thumb = ("images/thumbs/" + p.relative_to("images").with_suffix(".jpg").as_posix())
        thumb_out = self.out / thumb
        thumb_out.parent.mkdir(parents=True, exist_ok=True)
        digest = hashlib.sha1(src.read_bytes()).hexdigest()
        if not (thumb_out.exists() and self.manifest.get(thumb) == digest):
            short = next((v for k, v in THUMB_SHORT_SIDE.items() if rel.startswith(k)), 700)
            im = open_image(src)
            scale = short / min(im.size)
            if scale < 1:
                im = im.resize((round(im.width * scale), round(im.height * scale)), Image.LANCZOS)
            im.save(thumb_out, quality=82, optimize=True, progressive=True)
            self.manifest[thumb] = digest
        self.done[rel] = (full, thumb)
        return self.done[rel]


def with_photo(items, photos):
    kept = []
    for item in items:
        paths = photos.add(item.get("photo", ""))
        if not paths:
            continue
        item = dict(item, photo=paths[0], thumb=paths[1])
        kept.append(item)
    return kept


def caption_from_filename(name):
    return re.sub(r"[_\s]+", " ", Path(name).stem).strip()


def build_river(photos):
    listed = load_json("content/river.json").get("photos", [])
    stems = {Path(p.get("photo", "")).with_suffix("").as_posix().lower() for p in listed}
    folder = ROOT / "images/photo_strip"
    for f in sorted(folder.iterdir(), key=lambda f: f.stat().st_mtime):
        rel = f.relative_to(ROOT).as_posix()
        key = Path(rel).with_suffix("").as_posix().lower()
        # Skip anything already listed, including a .heic whose .jpeg twin is.
        if f.suffix.lower() in PHOTO_EXTS and key not in stems:
            listed.append({"photo": rel, "caption": caption_from_filename(f.name), "focus": "center"})
            stems.add(key)
            print(f"  + river photo from folder: {f.name}")
    return with_photo(listed, photos)


def coords_from(*texts):
    for t in texts:
        if not t:
            continue
        m = GMAPS_3D4D.search(t) or COORDS.search(t)
        if m:
            lat, lng = float(m.group(1)), float(m.group(2))
            if -90 <= lat <= 90 and -180 <= lng <= 180:
                return round(lat, 6), round(lng, 6)
    return None


def expand_short_link(url):
    """Phone "Share" links (maps.app.goo.gl/…) hide the coordinates behind a
    redirect; follow it to the full Google Maps URL."""
    if not re.match(r"https?://(maps\.app\.goo\.gl|goo\.gl/maps)/", url or ""):
        return url
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=15) as r:
            return r.geturl()
    except Exception as e:
        print(f"  ! couldn't open short link {url}: {e}", file=sys.stderr)
        return url


def spot_name(title):
    t = (title or "").strip()
    if not t or t.lower() == "dropped pin" or COORDS.search(t) or "°" in t:
        return None
    return t


def build_spots():
    cache = load_json("content/spot_coords.json")
    rows = []
    csv_path = ROOT / "secret_spot_list.csv"
    if csv_path.exists():
        with open(csv_path, encoding="utf-8-sig", newline="") as f:
            for r in csv.DictReader(f):
                url = (r.get("URL") or "").strip()
                if url:
                    rows.append({"name": spot_name(r.get("Title")), "note": (r.get("Note") or "").strip(),
                                 "url": url, "title": r.get("Title")})
    for s in load_json("content/spots.json").get("spots", []):
        rows.append({"name": (s.get("name") or "").strip() or None, "note": (s.get("note") or "").strip(),
                     "url": (s.get("link") or "").strip(), "lat": s.get("lat"), "lng": s.get("lng")})

    pins, unmapped, seen = [], [], set()
    for r in rows:
        if r["url"] and r["url"] in seen:
            continue
        seen.add(r["url"])
        if r.get("lat") not in (None, "") and r.get("lng") not in (None, ""):
            ll = (float(r["lat"]), float(r["lng"]))
        else:
            ll = (coords_from(r["url"], r.get("title")) or (tuple(cache[r["url"]]) if r["url"] in cache else None)
                  or coords_from(expand_short_link(r["url"])))
        if ll:
            if not r["url"]:
                r["url"] = f"https://www.google.com/maps/search/{ll[0]},{ll[1]}"
            pins.append({"name": r["name"], "note": r["note"], "url": r["url"], "lat": ll[0], "lng": ll[1]})
        elif r["url"]:
            unmapped.append({"name": r["name"], "note": r["note"], "url": r["url"]})
    return pins, unmapped


def build(out):
    out.mkdir(exist_ok=True)
    for name in PAGE_FILES:
        shutil.copy2(ROOT / name, out / name)
    if (ROOT / "admin").is_dir():
        shutil.copytree(ROOT / "admin", out / "admin", dirs_exist_ok=True)
    (out / "images").mkdir(exist_ok=True)
    shutil.copy2(ROOT / "images/cast_silhouette.png", out / "images/cast_silhouette.png")

    photos = Photos(out)
    content = {
        "fish": with_photo(load_json("content/fish.json").get("fish", []), photos),
        "flies": with_photo(load_json("content/flies.json").get("flies", []), photos),
        "river": build_river(photos),
    }
    photos.save_manifest()
    (out / "content.json").write_text(json.dumps(content, ensure_ascii=False, indent=1), encoding="utf-8")

    pins, unmapped = build_spots()
    (out / "secret_spots_data.js").write_text(
        "// Built by scripts/build.py from secret_spot_list.csv + content/spots.json\n"
        f"const SECRET_SPOTS = {json.dumps(pins, ensure_ascii=False, indent=1)};\n"
        f"const SECRET_SPOTS_UNMAPPED = {json.dumps(unmapped, ensure_ascii=False, indent=1)};\n",
        encoding="utf-8")
    (out / ".nojekyll").touch()
    print(f"Built {out.relative_to(ROOT)}/: {len(content['fish'])} fish, {len(content['flies'])} flies, "
          f"{len(content['river'])} river photos, {len(pins)} pinned + {len(unmapped)} unmapped spots")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--out", default="_site")
    ap.add_argument("--serve", action="store_true", help="serve the built site on http://localhost:8000")
    args = ap.parse_args()
    out = (ROOT / args.out).resolve()
    build(out)
    if args.serve:
        handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(out))
        print("Serving on http://localhost:8000  (Ctrl+C to stop)")
        http.server.ThreadingHTTPServer(("", 8000), handler).serve_forever()


if __name__ == "__main__":
    main()
