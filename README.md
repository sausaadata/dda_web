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
| `src/_includes/pika-redirects.txt`, `src/redirects.njk` | Old Pika short links (for example `/opencall2025`), feed addresses and preview links, built into `_redirects` |
| `src/sw.js`, `src/manifest.webmanifest` | Offline support and the "DDA HQ" app install |
| `scripts/import-pika.mjs` | Turns a Pika JSON export into the posts and pages above |
| `src/apps/dome-layout/` | DDA Dome Layout calculator (served at `/tools/apps/dome-layout/`) |
| `src/tools/index.njk` | The Tools page: shows the calculator inside the site, at `/tools/` |
| `scripts/import-dome-layout.mjs` | Brings a new version of the Dome Layout calculator (from Claude) into the app |

## Admin panel

Open `/admin/` on the site (for example https://dda-web.element-ag6xj.workers.dev/admin/) and choose
**Sign In Using Access Token** with a GitHub token that can write to this repository. New posts are Markdown
files in `src/content/blog/`; the Pika posts and the pages can be edited as HTML. Every save is a commit,
and Cloudflare publishes it in 1–2 minutes. Settings: `src/admin/config.yml`.

Drafts and scheduled posts (dated in the future) are not published; they get a shareable preview page at
`/preview/<preview_key>/` (noindex). `.github/workflows/scheduled-posts.yml` checks every 15 minutes and makes a
small commit when a scheduled post is due, so Cloudflare rebuilds the site. The “Send as newsletter” switch is
saved with each post and will be used once a newsletter service is connected.

Pika's page variables work in every post and page, e.g. `{{ posts_by_year limit: 10 tag: "touring_dome" }}`,
`{{ photos }}`, `{{ table_of_contents }}`, `{{ newsletter_subscription_form }}` — see `src/_lib/pika-variables.js`.

## Run it on your computer

Needs [Node.js](https://nodejs.org) 18 or newer.

```bash
npm install
npm start
```

Then open http://localhost:8080. The finished site is built into `_site/` with `npm run build`.

## Records (music)

`/records/` shows the Faircamp music site inside the page. The Worker in `worker/index.js` (configured in
`wrangler.jsonc`) serves it at `/records/app/` from the R2 bucket `dda-records`; see `records/README.md`.

## Hosting

`_site/` is a plain static site. It is ready for Cloudflare Pages or Netlify:
build command `npm run build`, output folder `_site`. `_redirects` and `_headers` are read by both.

## Still to do

- Photos still load from Pika's image server. They move into this repository once the Pika Markdown + images export is in.
- The logo and app icons are placeholders until the real logo file is added.
- The newsletter form opens an email to DDA until a new mailing-list service is chosen.
