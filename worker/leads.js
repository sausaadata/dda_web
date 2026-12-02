// Speaker Kit requests and simple visit counting for dda.lv, kept privately in the R2 bucket.
//   POST /api/lead   { type: "quote" | "reserve", name, organisation, email, country, dates, message }
//                    → saved in leads/; an email to DDA once email sending works
//   POST /api/event  { e: "kit_view" | "calc_use" | … } → a count per day (no cookies, no personal data)
//   GET  /api/admin/stats → counts per day and all requests (admin, signed in with the GitHub token)
import { isAdmin, sendEmail } from "./newsletter.js";

const EVENTS = new Set([
  "kit_view", "kit_quote_open", "kit_reserve_open", "kit_quote_sent", "kit_reserve_sent",
  "calc_open", "calc_use", "calc_download", "calc_copy",
]);
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const clean = (v, n = 500) => String(v || "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n);
const bot = (req) => /bot|crawl|spider|slurp|preview|facebookexternalhit|headless/i.test(req.headers.get("user-agent") || "");

// counts for one month in one small file: { "2026-12-02": { "kit_view": 3, … }, … }
async function count(env, name) {
  const day = new Date().toISOString().slice(0, 10);
  const key = `stats/${day.slice(0, 7)}.json`;
  const o = await env.RECORDS.get(key);
  const data = o ? await o.json() : {};
  data[day] = data[day] || {};
  data[day][name] = (data[day][name] || 0) + 1;
  await env.RECORDS.put(key, JSON.stringify(data), { httpMetadata: { contentType: "application/json" } });
}

export async function api(request, env, url, ctx) {
  const path = url.pathname;

  if (path === "/api/event" && request.method === "POST") {
    const data = await request.json().catch(() => ({}));
    if (EVENTS.has(data.e) && !bot(request)) ctx.waitUntil(count(env, data.e));
    return new Response(null, { status: 204 });
  }

  if (path === "/api/lead" && request.method === "POST") {
    const data = await request.json().catch(() => ({}));
    if (data.website) return json({ ok: true }); // a hidden field only robots fill in
    const type = data.type === "reserve" ? "reserve" : "quote";
    const lead = {
      type, name: clean(data.name, 120), organisation: clean(data.organisation, 160), email: clean(data.email, 254),
      country: clean(data.country, 80), dates: clean(data.dates, 160), message: clean(data.message, 3000),
      received: new Date().toISOString(),
    };
    if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(lead.email)) return json({ ok: false, message: "Please check the email address." }, 400);
    if (!lead.name) return json({ ok: false, message: "Please write your name." }, 400);
    const id = lead.received.replace(/[:.]/g, "-") + "-" + crypto.randomUUID().slice(0, 8);
    await env.RECORDS.put(`leads/${id}.json`, JSON.stringify(lead), { httpMetadata: { contentType: "application/json" } });
    ctx.waitUntil(count(env, `kit_${type}_sent`));
    // tell DDA by email, once email sending is switched on
    ctx.waitUntil(sendEmail(env, {
      to: "kristaps@dda.lv",
      subject: `Speaker Kit ${type === "reserve" ? "date reservation" : "quote request"}: ${lead.organisation || lead.name}`,
      text: Object.entries(lead).map(([k, v]) => `${k}: ${v}`).join("\n"),
      html: `<pre style="font:14px/1.5 monospace">${Object.entries(lead).map(([k, v]) => `${k}: ${String(v).replace(/</g, "&lt;")}`).join("\n")}</pre>`,
    }).catch(() => {}));
    return json({ ok: true, message: type === "reserve"
      ? "Thank you! We got your request and will write to you about the dates within a few days."
      : "Thank you! We got your request and will send you a quote within a few days." });
  }

  if (path === "/api/admin/stats") {
    if (!(await isAdmin(request))) return json({ ok: false, message: "Sign in to the admin panel first (GitHub token)." }, 401);
    const stats = {};
    const months = await env.RECORDS.list({ prefix: "stats/" });
    for (const o of months.objects) Object.assign(stats, await (await env.RECORDS.get(o.key)).json());
    const leads = [];
    let cursor;
    do {
      const page = await env.RECORDS.list({ prefix: "leads/", cursor });
      leads.push(...(await Promise.all(page.objects.map((o) => env.RECORDS.get(o.key).then((r) => r && r.json())))).filter(Boolean));
      cursor = page.truncated ? page.cursor : undefined;
    } while (cursor);
    leads.sort((a, b) => b.received.localeCompare(a.received));
    return json({ ok: true, stats, leads });
  }
  return json({ ok: false, message: "Not found" }, 404);
}
