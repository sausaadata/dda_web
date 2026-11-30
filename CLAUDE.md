# Notes for Claude

- The DDA Dome Layout calculator is developed as a Claude artifact
  (https://claude.ai/artifact/XLGbAwXt4qdYiS2ToUHAed). Whenever it changes, bring the new version
  into this app in the same session: read the live artifact file, then run
  `node scripts/import-dome-layout.mjs <artifact index.html>`, rebuild (`npm run build`), check
  `/tools/dome-layout/` in a browser (the app is shown inside that site page from
  `/tools/apps/dome-layout/`, in dark colours), bump `VERSION` in `src/sw.js`, and commit.
- Bump `VERSION` in `src/sw.js` when cached files change, so installed apps pick up the update.
- Site content comes from the Pika export via `scripts/import-pika.mjs`; the raw export is never committed.
