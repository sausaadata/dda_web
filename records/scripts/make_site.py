#!/usr/bin/env python3
"""Build a Faircamp site folder from the Bandcamp download (albums.json + FLAC zips + covers).
Usage: make_site.py <bc folder> <site folder> [slug ...]   (no slugs = all releases)"""
import json, os, sys, zipfile, shutil, re
from datetime import datetime

bc, site = sys.argv[1], sys.argv[2]
only = set(sys.argv[3:])
albums = json.load(open(os.path.join(bc, "albums.json")))
os.makedirs(site, exist_ok=True)

def linkify(text):
    """Bare web addresses (with http(s):// or starting with www.) become Markdown links,
    so they are clickable on the music site."""
    end = r'[^\s<>()\[\]]*[^\s<>()\[\].,;:!?"\']'
    text = re.sub(r'(?<![<(\[/\w])(https?://' + end + ')', r'<\1>', text or "")
    return re.sub(r'(?<![<(\[/\w.])(www\.' + end + ')', r'<https://\1>', text)

def eno_block(key, text):
    text = linkify(text).strip()
    return f"-- {key}\n{text}\n-- {key}\n" if text else ""

open(os.path.join(site, "site.eno"), "w").write("""title: Dirty Deal Audio Records
base_url: https://records.dda.lv/
language: en

*.theme.mode: dark
*.theme.font: system-mono
*.theme.dark:
dynamic_range = 100
base_chroma = 0
accent_chroma = 60
accent_hue = 255
accent_brightening = 60

*.download_access: paycurtain
*.price: EUR 0+
*.download_formats:
- flac
- mp3

-- *.payment_info
All Dirty Deal Audio releases are **name your price**: download for free,
or support the artists and DDA's work with an amount of your choice.

To support us, write to [kristaps@dda.lv](mailto:kristaps@dda.lv) — we'll send
you the details. Thank you!
-- *.payment_info

links:
- Dirty Deal Audio https://www.dda.lv/
- Mastodon https://mastodon.social/@dirtydealaudio
""")

home = os.path.join(site, "Homepage"); os.makedirs(home, exist_ok=True)
shutil.copy(os.path.join(bc, "..", "..", "..", "..", "..", "..", "home", "user", "dda_web", "src", "assets", "logo.png") if False else "/home/user/dda_web/src/assets/logo.png", os.path.join(home, "logo.png"))
open(os.path.join(home, "catalog.eno"), "w").write("""title: Dirty Deal Audio
image: logo.png
image_description: The Dirty Deal Audio logo: a drawn creature holding a floppy disk

-- synopsis
Monitoring and keeping an ear out for the Latvian grassroots music scene,
exploring spatial sound, running an Ambisonics studio at Laidi Palace
Residency and a touring Ambisonics dome.
-- synopsis
""")

for a in albums:
    if only and a["slug"] not in only:
        continue
    d = os.path.join(site, "Releases", a["slug"])
    os.makedirs(d, exist_ok=True)
    z = os.path.join(bc, "flac", a["slug"] + ".zip")
    with zipfile.ZipFile(z) as zf:
        for n in zf.namelist():
            if n.lower().endswith(".flac") and not os.path.exists(os.path.join(d, os.path.basename(n))):
                with zf.open(n) as src, open(os.path.join(d, os.path.basename(n)), "wb") as dst:
                    shutil.copyfileobj(src, dst)
    cover_src = os.path.join(bc, "covers", a["slug"] + ".jpg")
    shutil.copy(cover_src, os.path.join(d, "cover.jpg"))
    released = ""
    if a.get("release_date"):
        try: released = datetime.strptime(a["release_date"], "%d %b %Y %H:%M:%S %Z").strftime("%Y-%m-%d")
        except ValueError: pass
    more = "\n\n".join(x for x in [a.get("about"), ("Credits:\n\n" + a["credits"]) if a.get("credits") else ""] if x)
    tags = [t for t in (a.get("tags") or []) if t and t.lower() not in ("latvia", "riga")][:6]
    eno = [f"title: {a['title']}", f"permalink: {a['slug']}"]
    if released: eno.append(f"released: {released}")
    eno += ["artists:", f"- {a['artist']}", "cover: cover.jpg", f"cover_description: Cover of {a['title']} by {a['artist']}", ""]
    if more: eno.append(eno_block("more", more))
    open(os.path.join(d, "multitrack.eno"), "w").write("\n".join(eno) + "\n")
    print("release", a["slug"], len([f for f in os.listdir(d) if f.endswith('.flac')]), "tracks")
