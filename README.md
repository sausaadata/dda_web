# DDA HQ web app

The Dirty Deal Audio website ([dda.lv](https://www.dda.lv)) rebuilt as a fast, installable web app (PWA) that also works offline.
This first version is a copy of the current Pika site: the same menu, posts, pages, look and addresses. New features (DDA Speaker Kit tools, PeerTube video, Mastodon and Pixelfed feeds, an editor for posting) come next.

## What's inside

| Path | What it is |
| --- | --- |
| `src/content/posts/` | Blog posts, one HTML file each, with title, date, address (slug) and tags at the top |
| `src/content/pages/` | Pages (About, Residency, Touring dome, Tutorials …); `_home.html` is the home page |
| `src/_data/site.json` | Site name, menu, footer links, newsletter text |
| `src/_includes/` | Page templates (layout, blog list, post page) |
| `src/assets/` | CSS, JavaScript, fonts and app icons |
| `src/_redirects` | Old Pika short links (for example `/opencall2025`) pointing to their posts |
| `src/sw.js`, `src/manifest.webmanifest` | Offline support and the "DDA HQ" app install |
| `scripts/import-pika.mjs` | Turns a Pika JSON export into the posts and pages above |
| `src/apps/dome-layout/` | DDA Dome Layout calculator (served at `/tools/apps/dome-layout/`) |
| `src/tools/dome-layout.njk` | The site page that shows the calculator inside the site, at `/tools/dome-layout/` |
| `scripts/import-dome-layout.mjs` | Brings a new version of the Dome Layout calculator (from Claude) into the app |

## Run it on your computer

Needs [Node.js](https://nodejs.org) 18 or newer.

```bash
npm install
npm start
```

Then open http://localhost:8080. The finished site is built into `_site/` with `npm run build`.

## Hosting

`_site/` is a plain static site. It is ready for Cloudflare Pages or Netlify:
build command `npm run build`, output folder `_site`. `_redirects` and `_headers` are read by both.

## Still to do

- Photos still load from Pika's image server. They move into this repository once the Pika Markdown + images export is in.
- The logo and app icons are placeholders until the real logo file is added.
- The newsletter form opens an email to DDA until a new mailing-list service is chosen.
