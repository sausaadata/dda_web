#!/usr/bin/env python3
"""Download every image used on the Pika site and save web-ready copies in the app.

Usage: python3 scripts/fetch-pika-media.py <pika-json-export.json> [download-cache-folder]

For each image: the original is downloaded once (kept in the cache folder, outside the
repository), turned upright, scaled down to 1200 px wide (smaller images are not enlarged),
plus a 640 px copy for phones and gallery thumbnails, and saved as WebP at high quality in src/assets/media/. Animated GIFs stay animated.
scripts/media-map.json records which Pika image became which file; scripts/import-pika.mjs
uses it to point the posts at the local copies.
"""
import concurrent.futures as cf
import hashlib
import json
import os
import re
import sys
import urllib.parse
import urllib.request

from PIL import Image, ImageOps, ImageSequence

WIDTH = 1200
SMALL = 640           # second, smaller copy for phones and gallery thumbnails
QUALITY = 82          # WebP quality: visually the same as the original, much smaller
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "src", "assets", "media")
MAP = os.path.join(ROOT, "scripts", "media-map.json")


def sources(export_path):
    """Return {id: download url} for every image in published posts and pages."""
    data = json.load(open(export_path, encoding="utf-8"))["data"]
    html = " ".join(p["html"] or "" for p in data["posts"] if p["status"] == "published")
    found = {}
    for tag in re.findall(r"<img\b[^>]*>", html):
        key = re.search(r"s3://pika-production/([a-z0-9]+)", tag)
        if key:
            orig = re.search(r'data-original-src="([^"]+)"', tag) or re.search(r'\ssrc="([^"]+)"', tag)
            found.setdefault(key.group(1), orig.group(1))
            continue
        src = re.search(r'\ssrc="([^"]+)"', tag)
        if src and "/rails/active_storage/" in src.group(1):
            url = re.sub(r"^(https?://(www\.)?dda\.lv)?(?=/rails/)", "https://pika.page", src.group(1))
            # Pika's own file links have no fixed id; name the file after the link itself.
            found.setdefault("rails-" + hashlib.sha1(src.group(1).split("/rails/", 1)[1].encode()).hexdigest()[:16], url)
    return found


def download(url, dest):
    if os.path.exists(dest) and os.path.getsize(dest) > 0:
        return
    req = urllib.request.Request(url, headers={"User-Agent": "dda-hq-media-import"})
    with urllib.request.urlopen(req, timeout=120) as r, open(dest + ".part", "wb") as f:
        f.write(r.read())
    os.replace(dest + ".part", dest)


def convert(src, dest):
    im = Image.open(src)
    frames = getattr(im, "n_frames", 1)
    if frames > 1:  # animated GIF → animated WebP
        out, durations = [], []
        for fr in ImageSequence.Iterator(im):
            f = fr.convert("RGBA")
            if f.width > WIDTH:
                f = f.resize((WIDTH, round(f.height * WIDTH / f.width)), Image.LANCZOS)
            out.append(f)
            durations.append(fr.info.get("duration", 100))
        out[0].save(dest, "WEBP", save_all=True, append_images=out[1:], duration=durations,
                    loop=im.info.get("loop", 0), quality=QUALITY, method=6)
        return out[0].size
    im = ImageOps.exif_transpose(im)
    has_alpha = im.mode in ("RGBA", "LA") or (im.mode == "P" and "transparency" in im.info)
    im = im.convert("RGBA" if has_alpha else "RGB")
    if im.width > WIDTH:
        im = im.resize((WIDTH, round(im.height * WIDTH / im.width)), Image.LANCZOS)
    im.save(dest, "WEBP", quality=QUALITY, method=6)
    if im.width > SMALL:
        small = im.resize((SMALL, round(im.height * SMALL / im.width)), Image.LANCZOS)
        small.save(dest.replace(".webp", f"-{SMALL}.webp"), "WEBP", quality=QUALITY, method=6)
    return im.size


def main():
    export = sys.argv[1]
    cache = sys.argv[2] if len(sys.argv) > 2 else os.path.join(ROOT, "exports", "media-originals")
    os.makedirs(cache, exist_ok=True)
    os.makedirs(OUT, exist_ok=True)
    found = sources(export)
    old = json.load(open(MAP)) if os.path.exists(MAP) else {}

    def work(item):
        key, url = item
        orig = os.path.join(cache, key)
        dest = os.path.join(OUT, key + ".webp")
        try:
            download(url, orig)
            small = dest.replace(".webp", f"-{SMALL}.webp")
            if key in old and os.path.exists(dest) and (os.path.exists(small) or old[key]["width"] <= SMALL or old[key].get("animated")):
                return key, old[key], None
            w, h = convert(orig, dest)
            entry = {"src": f"/assets/media/{key}.webp", "width": w, "height": h}
            if os.path.exists(small):
                entry["small"] = f"/assets/media/{key}-{SMALL}.webp"
            if getattr(Image.open(orig), "n_frames", 1) > 1:
                entry["animated"] = True
            return key, entry, None
        except Exception as e:  # keep going; report at the end
            return key, None, f"{url}: {e}"

    result, errors = {}, []
    with cf.ThreadPoolExecutor(8) as pool:
        for i, (key, entry, err) in enumerate(pool.map(work, found.items()), 1):
            if entry:
                result[key] = entry
            if err:
                errors.append(err)
            if i % 50 == 0:
                print(f"{i}/{len(found)}", flush=True)
    json.dump(dict(sorted(result.items())), open(MAP, "w"), indent=1)
    size = sum(os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT))
    orig_size = sum(os.path.getsize(os.path.join(cache, f)) for f in os.listdir(cache) if not f.endswith(".part"))
    print(f"Done: {len(result)} images, {size / 1e6:.0f} MB (originals {orig_size / 1e6:.0f} MB); {len(errors)} errors")
    for e in errors:
        print("  ", e)


if __name__ == "__main__":
    main()
