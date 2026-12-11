// DDA calendar and bookings: event tickets (free reservations or paid), studio days, residencies (on
// request, paid after approval) and listening sessions, all in one calendar. Events, prices, rooms and
// opening times come from the website (/events/data.json, written in the admin panel); bookings are kept
// privately in R2 (folder "bookings/"). Payments go through Montonio, like the shop.
//
//   GET  /api/book/availability?from=YYYY-MM-DD&to=YYYY-MM-DD   free days, rooms, session seats, tickets left
//   POST /api/book/checkout          a ticket or a booking; returns the Montonio payment address (or a confirmation)
//   POST /api/book/montonio          Montonio's notification that a payment went through
//   GET  /api/book/status?ref=       booking status for the thank-you page
//   GET  /api/book/pay?ref=&key=     pay for an approved residency request (link in the approval email)
//   GET  /api/admin/bookings, POST /api/admin/bookings   (admin: list; approve, decline, paid, cancel, check in)
import { sign, verify } from "./jwt.js";
import { isAdmin, sendEmail } from "./newsletter.js";

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const clean = (v, n = 200) => String(v ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n);
const round = (n) => Math.round(n * 100) / 100;
const ADMIN = "kristaps@dda.lv";
const DAY = /^\d{4}-\d{2}-\d{2}$/;

const stargate = (env) => (env.MONTONIO_ENV === "live" ? "https://stargate.montonio.com/api" : "https://sandbox-stargate.montonio.com/api");
const montonioReady = (env) => !!(env.MONTONIO_ACCESS_KEY && env.MONTONIO_SECRET_KEY);

// ---------- dates (all in Riga time) ----------
const today = () => new Date().toLocaleString("sv-SE", { timeZone: "Europe/Riga" }).slice(0, 10);
const addDays = (d, n) => new Date(Date.parse(d + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const weekday = (d) => new Date(d + "T00:00:00Z").getUTCDay();
function daysBetween(from, to) { // inclusive
  const out = [];
  for (let d = from; d <= to && out.length < 400; d = addDays(d, 1)) out.push(d);
  return out;
}
const covers = (from, to, day) => from <= day && day <= to;

// ---------- data ----------
async function catalog(env, origin) {
  const r = await env.ASSETS.fetch(new Request(origin + "/events/data.json"));
  return r.json();
}
const key = (ref) => `bookings/${ref}.json`;
const getBooking = async (env, ref) => { const o = await env.RECORDS.get(key(ref)); return o ? o.json() : null; };
const putBooking = (env, b) => env.RECORDS.put(key(b.ref), JSON.stringify(b), { httpMetadata: { contentType: "application/json" } });
async function allBookings(env) {
  const out = [];
  let cursor;
  do {
    const page = await env.RECORDS.list({ prefix: "bookings/", cursor });
    out.push(...(await Promise.all(page.objects.map((o) => env.RECORDS.get(o.key).then((r) => r && r.json())))).filter(Boolean));
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return out;
}
// a booking holds its places while it is confirmed, paid, approved or requested, and for a while when not paid yet
function holds(b, now = Date.now()) {
  if (["confirmed", "paid", "approved", "requested"].includes(b.status)) return true;
  if (["pending", "awaiting_transfer"].includes(b.status)) return !b.holdUntil || Date.parse(b.holdUntil) > now;
  return false;
}

// ---------- availability ----------
function availability(cat, bookings, from, to, except) {
  const live = bookings.filter((b) => holds(b) && b.ref !== except);
  const now = today();
  const listening = cat.offers.find((o) => o.kind === "listening");
  const days = {};
  for (const day of daysBetween(from, to)) {
    const closed = (cat.closed || []).find((c) => covers(c.from, c.to || c.from, day));
    const event = cat.events.find((e) => e.blocksStudio && covers(e.start.slice(0, 10), e.end.slice(0, 10), day));
    const studioBooked = live.some((b) => b.type === "booking" && ["studio", "residency"].includes(b.kind) && covers(b.from, b.to, day));
    const sessionGuests = live.some((b) => b.kind === "listening" && b.from === day);
    // "sessions": listening-session guests are booked, so the studio itself can't be booked that day
    const studio = day < now ? "past" : closed ? "closed" : event ? "event" : studioBooked ? "booked" : sessionGuests ? "sessions" : "free";
    const rooms = {};
    for (const r of cat.rooms) rooms[r.id] = Math.max(0, r.count - live.filter((b) => b.type === "booking" && b.rooms && covers(b.from, b.to, day)).reduce((a, b) => a + (b.rooms[r.id] || 0), 0));
    const sessions = {};
    if (listening && ["free", "sessions"].includes(studio) && (listening.weekdays || []).map(Number).includes(weekday(day)))
      for (const t of listening.times || []) sessions[t] = Math.max(0, (listening.capacity || 0) - live.filter((b) => b.kind === "listening" && b.from === day && b.time === t).reduce((a, b) => a + (b.people || 0), 0));
    days[day] = { studio, rooms, sessions, note: closed?.note || (event ? event.title : "") };
  }
  const tickets = {};
  for (const e of cat.events) if (e.tickets?.mode && e.tickets.mode !== "none" && e.tickets.capacity)
    tickets[e.id] = Math.max(0, e.tickets.capacity - live.filter((b) => b.type === "ticket" && b.event?.id === e.id).reduce((a, b) => a + (b.qty || 0), 0));
  return { days, tickets };
}

// ---------- pricing (on the server, from the published settings) ----------
function price(cat, bookings, d) {
  const now = today();
  if (d.type === "ticket") {
    const e = cat.events.find((x) => x.id === clean(d.event, 120));
    if (!e || !e.tickets || e.tickets.mode === "none") throw new Error("This event has no tickets.");
    if (e.end.slice(0, 10) < now) throw new Error("This event is over.");
    const qty = Math.max(1, Math.min(10, parseInt(d.qty, 10) || 1));
    const left = availability(cat, bookings, now, now).tickets[e.id];
    if (left != null && left < qty) throw new Error(left ? `Only ${left} places left.` : "Sold out — no places left.");
    const each = e.tickets.mode === "paid" ? e.tickets.price : 0;
    return { type: "ticket", kind: e.kind, event: { id: e.id, title: e.title, start: e.start, url: e.url }, qty, from: e.start.slice(0, 10), to: e.end.slice(0, 10),
      lines: [{ title: `${e.title} — ${e.start.replace("T", " ")}`, qty, price: each, total: round(each * qty) }], total: round(each * qty), approval: false };
  }
  const offer = cat.offers.find((o) => o.id === clean(d.offer, 40));
  if (!offer) throw new Error("Please choose what to book.");
  const from = clean(d.from, 10);
  if (!DAY.test(from) || from < now) throw new Error("Please choose a date from today on.");
  if (offer.kind === "listening") {
    const time = clean(d.time, 5), people = Math.max(1, Math.min(offer.capacity || 10, parseInt(d.people, 10) || 1));
    const left = availability(cat, bookings, from, from).days[from].sessions[time];
    if (left == null) throw new Error("There is no listening session at that time. Please pick a time shown in the calendar.");
    if (left < people) throw new Error(left ? `Only ${left} places left at ${time}.` : `The ${time} session is full.`);
    return { type: "booking", kind: "listening", offer: { id: offer.id, name: offer.name }, from, to: from, time, people,
      lines: [{ title: `${offer.name}, ${from} ${time}`, qty: people, price: offer.price, total: round(offer.price * people) }], total: round(offer.price * people), approval: !!offer.approval };
  }
  const to = clean(d.to, 10) || from;
  if (!DAY.test(to) || to < from) throw new Error("The last day must be on or after the first day.");
  const days = daysBetween(from, to);
  if (days.length < (offer.minDays || 1)) throw new Error(`${offer.name}: at least ${offer.minDays} days.`);
  if (offer.maxDays && days.length > offer.maxDays) throw new Error(`${offer.name}: at most ${offer.maxDays} days.`);
  const av = availability(cat, bookings, from, to);
  const busy = days.filter((day) => av.days[day].studio !== "free");
  if (busy.length) throw new Error(`The studio is not free on ${busy.slice(0, 5).join(", ")}${busy.length > 5 ? "…" : ""}. Please pick other dates.`);
  const rooms = {}, lines = [{ title: `${offer.name}, ${from} – ${to}`, qty: days.length, price: offer.price, total: round(offer.price * days.length) }];
  if (offer.rooms) for (const r of cat.rooms) {
    const n = Math.max(0, Math.min(r.count, parseInt(d.rooms?.[r.id], 10) || 0));
    if (!n) continue;
    const short = days.filter((day) => av.days[day].rooms[r.id] < n);
    if (short.length) throw new Error(`Not enough ${r.label.toLowerCase()} free on ${short.slice(0, 5).join(", ")}.`);
    rooms[r.id] = n;
    lines.push({ title: `${r.label} × ${n}, ${days.length} days`, qty: n * days.length, price: r.price, total: round(r.price * n * days.length) });
  }
  return { type: "booking", kind: offer.kind, offer: { id: offer.id, name: offer.name }, from, to, days: days.length, rooms, people: Math.max(1, Math.min(50, parseInt(d.people, 10) || 1)),
    lines, total: round(lines.reduce((a, l) => a + l.total, 0)), approval: !!offer.approval };
}

// ---------- Montonio ----------
async function montonio(env, origin, b, method, bank, bankCountry, locale) {
  const [firstName, ...rest] = b.customer.name.split(" ");
  const person = { firstName: firstName || b.customer.name, lastName: rest.join(" ") || "-", email: b.customer.email, phoneNumber: b.customer.phone || undefined, country: "LV" };
  const payload = {
    accessKey: env.MONTONIO_ACCESS_KEY,
    merchantReference: b.ref,
    returnUrl: `${origin}/book/thanks/?ref=${b.ref}`,
    notificationUrl: `${origin}/api/book/montonio`,
    currency: "EUR",
    grandTotal: b.total,
    locale: ["lv", "et", "lt", "en", "fi", "de", "ru", "pl"].includes(locale) ? locale : "en",
    billingAddress: person,
    lineItems: b.lines.map((l) => ({ name: l.title.slice(0, 120), quantity: l.qty, finalPrice: l.price })),
    payment: method === "card"
      ? { method: "cardPayments", amount: b.total, currency: "EUR" }
      : { method: "paymentInitiation", amount: b.total, currency: "EUR",
          methodOptions: { paymentDescription: `Dirty Deal Audio ${b.ref}`, preferredCountry: ["LV", "EE", "LT", "FI", "PL"].includes(bankCountry) ? bankCountry : "LV", ...(bank ? { preferredProvider: clean(bank, 20) } : {}) } },
  };
  const token = await sign(payload, env.MONTONIO_SECRET_KEY, 10);
  const r = await fetch(stargate(env) + "/orders", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ data: token }) });
  const res = await r.json().catch(() => ({}));
  if (!r.ok || !res.paymentUrl) throw new Error("The payment could not be started: " + (Array.isArray(res.message) ? res.message.join(", ") : res.message || r.status));
  b.payment = { ...b.payment, method, montonioUuid: res.uuid };
  return res.paymentUrl;
}

// ---------- emails ----------
const what = (b) => b.type === "ticket" ? `${b.qty} × ${b.event.title} (${b.event.start.replace("T", " ")})` : b.kind === "listening" ? `${b.offer.name}, ${b.from} at ${b.time}, ${b.people} people` : `${b.offer.name}, ${b.from} – ${b.to}`;
const summary = (b) => b.lines.map((l) => `${l.title}: ${l.qty} × €${l.price.toFixed(2)} = €${l.total.toFixed(2)}`).join("\n") + `\nTotal: €${b.total.toFixed(2)}`;
async function mail(env, to, subject, text) {
  await sendEmail(env, { to, subject, text, html: `<pre style="font:14px/1.6 monospace;white-space:pre-wrap">${text.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</pre>` }).catch(() => {});
}
async function confirmed(env, b) {
  const place = b.type === "ticket" ? `See you at ${b.event.title}! Give your name at the door; reference ${b.ref}.` : `We look forward to having you. We will write before your visit with directions to Laidi Palace.`;
  await mail(env, b.customer.email, `Confirmed: ${what(b)} (${b.ref})`, `Hello ${b.customer.name},\n\nYour booking is confirmed:\n${what(b)}\n\n${summary(b)}\n\n${place}\n\nDirty Deal Audio · ${ADMIN}`);
  await mail(env, ADMIN, `New ${b.type === "ticket" ? "ticket" : "booking"}: ${what(b)} (${b.ref})`, `${b.customer.name} <${b.customer.email}> ${b.customer.phone || ""}\n${what(b)}\n\n${summary(b)}\n\n${b.message || ""}`);
}

async function markPaid(env, b, info) {
  if (["paid", "confirmed"].includes(b.status)) return b;
  b.status = "paid"; b.paidAt = new Date().toISOString(); b.payment = { ...b.payment, ...info };
  await putBooking(env, b);
  await confirmed(env, b);
  return b;
}

const publicView = (b) => ({ ref: b.ref, type: b.type, status: b.status, what: what(b), total: b.total, lines: b.lines.map(({ title, qty, total }) => ({ title, qty, total })), test: b.test,
  transfer: b.status === "awaiting_transfer" ? b.transfer : undefined });

export async function bookings(request, env, url, ctx) {
  const path = url.pathname, origin = url.origin;
  try {
    if (path === "/api/book/availability") {
      const from = clean(url.searchParams.get("from"), 10) || today();
      let to = clean(url.searchParams.get("to"), 10) || addDays(from, 41);
      if (!DAY.test(from) || !DAY.test(to)) return json({ ok: false, message: "Dates as YYYY-MM-DD." }, 400);
      if (to > addDays(from, 400)) to = addDays(from, 400);
      const [cat, all] = await Promise.all([catalog(env, origin), allBookings(env)]);
      return json({ ok: true, today: today(), ...availability(cat, all, from, to), payments: { online: montonioReady(env), transfer: !!cat.bankTransfer?.enabled } });
    }

    if (path === "/api/book/checkout" && request.method === "POST") {
      const d = await request.json().catch(() => ({}));
      if (d.website) return json({ ok: false, message: "Not sent." }, 400);
      const customer = { name: clean(d.name, 120), email: clean(d.email, 254), phone: clean(d.phone, 40) };
      if (!customer.name || !/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(customer.email)) return json({ ok: false, message: "Please write your name and a valid email address." }, 400);
      const [cat, all] = await Promise.all([catalog(env, origin), allBookings(env)]);
      const priced = price(cat, all, d);
      const ref = "DDB-" + new Date().toISOString().slice(2, 10).replace(/-/g, "") + "-" + crypto.randomUUID().slice(0, 6).toUpperCase();
      const b = { ref, created: new Date().toISOString(), test: !!cat.testMode, customer, message: clean(d.message, 3000), ...priced, payment: {} };

      if (b.approval) { // residency: a request first; we approve it and send the payment link
        b.status = "requested"; b.payKey = crypto.randomUUID();
        await putBooking(env, b);
        await mail(env, customer.email, `We got your request: ${what(b)} (${b.ref})`, `Hello ${customer.name},\n\nThank you! We received your request:\n${what(b)}\n\n${summary(b)}\n\nWe will look at it and write to you within a few days. When we confirm it, you get a link to pay.\n\nDirty Deal Audio · ${ADMIN}`);
        await mail(env, ADMIN, `Residency request: ${what(b)} (${b.ref})`, `${customer.name} <${customer.email}> ${customer.phone}\n${what(b)}\n\n${summary(b)}\n\nMessage:\n${b.message}\n\nApprove or decline: ${origin}/admin/bookings.html`);
        return json({ ok: true, ref, status: b.status, requested: true });
      }
      if (b.total === 0) { // free reservation
        b.status = "confirmed";
        await putBooking(env, b);
        await confirmed(env, b);
        return json({ ok: true, ref, status: b.status, confirmed: true });
      }
      const method = ["bank", "card", "transfer"].includes(d.payment) ? d.payment : "bank";
      if (method === "transfer") {
        if (!cat.bankTransfer?.enabled) return json({ ok: false, message: "Bank transfer is not available." }, 400);
        b.status = "awaiting_transfer"; b.payment = { method };
        b.holdUntil = new Date(Date.now() + (cat.transferDays || 7) * 864e5).toISOString();
        b.transfer = { recipient: cat.bankTransfer.recipient, iban: cat.bankTransfer.iban, bic: cat.bankTransfer.bic, amount: b.total, reference: ref, payBy: b.holdUntil.slice(0, 10) };
        await putBooking(env, b);
        await mail(env, customer.email, `Please pay: ${what(b)} (${ref})`, `Hello ${customer.name},\n\nWe keep your place until ${b.transfer.payBy}:\n${what(b)}\n\n${summary(b)}\n\nBank transfer to ${b.transfer.recipient}, IBAN ${b.transfer.iban}, BIC ${b.transfer.bic}, reference ${ref}.\n\nDirty Deal Audio · ${ADMIN}`);
        await mail(env, ADMIN, `Waiting for transfer: ${what(b)} (${ref})`, `${customer.name} <${customer.email}>\n${summary(b)}`);
        return json({ ok: true, ref, status: b.status, transfer: b.transfer });
      }
      if (!montonioReady(env)) return json({ ok: false, message: "Online payment is not switched on yet. Please choose bank transfer, or write to " + ADMIN + "." }, 503);
      b.status = "pending"; b.holdUntil = new Date(Date.now() + (cat.holdMinutes || 30) * 60e3).toISOString();
      const paymentUrl = await montonio(env, origin, b, method, d.bank, clean(d.bankCountry, 2), d.locale);
      await putBooking(env, b);
      return json({ ok: true, ref, paymentUrl });
    }

    if (path === "/api/book/montonio" && request.method === "POST") {
      const body = await request.json().catch(() => ({}));
      const t = await verify(body.orderToken, env.MONTONIO_SECRET_KEY || "");
      if (!t || t.accessKey !== env.MONTONIO_ACCESS_KEY) return json({ ok: false }, 400);
      const b = await getBooking(env, t.merchantReference);
      if (!b) return json({ ok: true });
      if (t.paymentStatus === "PAID" && (!b.payment?.montonioUuid || b.payment.montonioUuid === t.uuid)) ctx.waitUntil(markPaid(env, b, { status: "PAID", bank: t.paymentProviderName || "", montonioUuid: t.uuid }));
      else if (["ABANDONED", "VOIDED"].includes(t.paymentStatus) && b.status === "pending") { b.status = "cancelled"; await putBooking(env, b); }
      return json({ ok: true });
    }

    if (path === "/api/book/status") {
      const ref = clean(url.searchParams.get("ref"), 40);
      let b = await getBooking(env, ref);
      if (!b) return json({ ok: false, message: "Booking not found." }, 404);
      const tok = url.searchParams.get("order-token");
      if (tok && montonioReady(env)) {
        const t = await verify(tok, env.MONTONIO_SECRET_KEY);
        if (t && t.accessKey === env.MONTONIO_ACCESS_KEY && t.merchantReference === ref && t.paymentStatus === "PAID") b = await markPaid(env, b, { status: "PAID", bank: t.paymentProviderName || "", montonioUuid: t.uuid });
      }
      return json({ ok: true, booking: publicView(b) });
    }

    if (path === "/api/book/pay") { // approved request → payment
      const b = await getBooking(env, clean(url.searchParams.get("ref"), 40));
      if (!b || !b.payKey || b.payKey !== url.searchParams.get("key")) return new Response("This payment link is not valid.", { status: 404 });
      if (["paid", "confirmed"].includes(b.status)) return Response.redirect(`${origin}/book/thanks/?ref=${b.ref}`, 302);
      if (b.status !== "approved") return new Response("This booking is not open for payment. Please write to " + ADMIN + ".", { status: 409 });
      if (!montonioReady(env)) return new Response("Online payment is not switched on yet. Please pay by bank transfer (see the email) or write to " + ADMIN + ".", { status: 503 });
      const paymentUrl = await montonio(env, origin, b, url.searchParams.get("method") === "card" ? "card" : "bank", "", "LV", "en");
      await putBooking(env, b);
      return Response.redirect(paymentUrl, 302);
    }

    // ---------- admin ----------
    if (path === "/api/admin/bookings") {
      if (!(await isAdmin(request))) return json({ ok: false, message: "Sign in to the admin panel first (GitHub token)." }, 401);
      if (request.method === "GET") {
        const list = (await allBookings(env)).sort((a, b) => b.created.localeCompare(a.created));
        return json({ ok: true, bookings: list.map((b) => ({ ...b, holding: holds(b) })), montonio: montonioReady(env) ? env.MONTONIO_ENV || "sandbox" : "not connected" });
      }
      const d = await request.json().catch(() => ({}));
      const b = await getBooking(env, clean(d.ref, 40));
      if (!b) return json({ ok: false, message: "Booking not found." }, 404);
      if (d.action === "approve" && b.status === "requested") {
        const cat = await catalog(env, origin);
        if (b.total === 0) { b.status = "confirmed"; await putBooking(env, b); await confirmed(env, b); return json({ ok: true }); }
        b.status = "approved"; b.approvedAt = new Date().toISOString();
        await putBooking(env, b);
        const link = `${origin}/api/book/pay?ref=${b.ref}&key=${b.payKey}`;
        const transfer = cat.bankTransfer?.enabled ? `\n\nOr pay by bank transfer to ${cat.bankTransfer.recipient}, IBAN ${cat.bankTransfer.iban}, BIC ${cat.bankTransfer.bic}, reference ${b.ref}.` : "";
        await mail(env, b.customer.email, `Approved: ${what(b)} (${b.ref})`, `Hello ${b.customer.name},\n\nGood news: your request is approved.\n${what(b)}\n\n${summary(b)}\n\nPay online with your bank: ${link}\nPay by card: ${link}&method=card${transfer}\n\n${clean(d.note, 2000)}\n\nDirty Deal Audio · ${ADMIN}`);
        return json({ ok: true, payLink: link });
      }
      if (d.action === "decline" || d.action === "cancel") {
        b.status = "cancelled"; b.cancelledAt = new Date().toISOString(); await putBooking(env, b);
        if (d.action === "decline") await mail(env, b.customer.email, `About your request ${b.ref}`, `Hello ${b.customer.name},\n\nThank you for your request (${what(b)}). Unfortunately we cannot take it this time.\n\n${clean(d.note, 2000)}\n\nDirty Deal Audio · ${ADMIN}`);
        return json({ ok: true });
      }
      if (d.action === "paid") { await markPaid(env, b, { status: "PAID", manual: true }); return json({ ok: true }); }
      if (d.action === "checkin") { b.checkedIn = !b.checkedIn; await putBooking(env, b); return json({ ok: true }); }
      return json({ ok: false, message: "Unknown action." }, 400);
    }
  } catch (e) {
    return json({ ok: false, message: e.message }, 400);
  }
  return json({ ok: false, message: "Not found" }, 404);
}
