// Run by .github/workflows/scheduled-posts.yml. If a scheduled post (a post in src/content/blog whose
// date was in the future) is now due, record the time in .github/last-scheduled-publish and commit it;
// the push makes Cloudflare rebuild the site, and the post goes online.
import fs from "node:fs";
import path from "node:path";

const dir = "src/content/blog";
const stamp = ".github/last-scheduled-publish";
const last = fs.existsSync(stamp) ? new Date(fs.readFileSync(stamp, "utf8").trim()) : new Date(0);
const now = new Date();
const due = [];
for (const f of fs.existsSync(dir) ? fs.readdirSync(dir) : []) {
  if (!f.endsWith(".md")) continue;
  const fm = (fs.readFileSync(path.join(dir, f), "utf8").match(/^---\n([\s\S]*?)\n---/) || [])[1] || "";
  if (/^draft:\s*true\b/m.test(fm)) continue;
  const d = (fm.match(/^date:\s*["']?([^"'\n]+)["']?/m) || [])[1];
  const date = d ? new Date(d) : null;
  if (date && date > last && date <= now) due.push(f);
}
if (due.length) {
  fs.writeFileSync(stamp, now.toISOString() + "\n");
  console.log("Due:", due.join(", "));
  fs.appendFileSync(process.env.GITHUB_OUTPUT || "/dev/null", `due=${due.join(" ")}\n`);
} else {
  console.log("Nothing due.");
}
