# DDA Records (Faircamp)

The Dirty Deal Audio music site, made with [Faircamp](https://faircamp.org) 2.0.2 and served from Cloudflare R2.

- `site/` – Faircamp site folder **without the audio**: `site.eno` (settings: dark theme, name-your-price
  downloads in FLAC and MP3), `Homepage/catalog.eno`, and one folder per release with `multitrack.eno` and
  `cover.jpg`. To rebuild, put each release's FLAC files back into its folder (they are in R2 under `site/`,
  per track, or in the FLAC downloads from Bandcamp).
- `albums.json` – release texts, track lists and dates copied from Bandcamp.
- `scripts/make_site.py` – makes `site/` from the Bandcamp download (albums.json, FLAC zips, covers).
- `scripts/upload_r2.py` – uploads a Faircamp build to the R2 bucket `dda-records` (prefix `site/`),
  skipping files already there. It gets short-lived R2 keys from the Cloudflare API.
- `worker/` – the Cloudflare Worker `dda-records` that serves the site from R2 (with range requests for
  audio), at https://dda-records.element-ag6xj.workers.dev and later records.dda.lv.

Build: `faircamp-cli build --site-dir site` → upload `site/.faircamp_build` with `upload_r2.py`.
