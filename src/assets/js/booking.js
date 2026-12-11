// DDA HQ web app — calendar, tickets and bookings. Events, prices and opening times come from
// /events/data.json (written in the admin panel); free places from /api/book/availability.
// The server checks every price and place again before anyone pays.
(() => {
  const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
  const money = (n) => "€" + Number(n || 0).toFixed(2).replace(/\.00$/, "");
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const WD = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const iso = (y, m, d) => `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const addDays = (d, n) => new Date(Date.parse(d + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
  const nice = (d) => { const t = new Date(d + "T00:00:00Z"); return `${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][t.getUTCDay()]} ${t.getUTCDate()} ${MONTHS[t.getUTCMonth()]}`; };
  const between = (from, to) => { const out = []; for (let d = from; d <= to && out.length < 400; d = addDays(d, 1)) out.push(d); return out; };
  let dataP = null;
  const data = () => (dataP ||= fetch("/events/data.json").then((r) => r.json()));
  const avail = (from, to) => fetch(`/api/book/availability?from=${from}&to=${to}`).then((r) => r.json()).catch(() => ({ ok: false }));
  const post = (body) => fetch("/api/book/checkout", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...body, locale: document.documentElement.lang || "en" }) }).then((r) => r.json());

  // payment choice + contact fields, shared by tickets and bookings
  const contact = () => `<label>Name <input name="name" autocomplete="name" required></label>
    <label>Email <input name="email" type="email" autocomplete="email" required></label>
    <label>Phone (optional) <input name="phone" type="tel" autocomplete="tel"></label>
    <input class="hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">`;
  const payChoice = (cat) => `<fieldset class="pay-choice"><legend>Payment</legend>
    <label class="radio"><input type="radio" name="payment" value="bank" checked> Pay with your bank (Montonio)</label>
    <label class="radio"><input type="radio" name="payment" value="card"> Card (Visa, Mastercard, Apple Pay, Google Pay)</label>
    ${cat.bankTransfer?.enabled ? `<label class="radio"><input type="radio" name="payment" value="transfer"> Bank transfer (we hold your place for ${cat.transferDays} days)</label>` : ""}</fieldset>`;
  async function send(form, body, note) {
    const f = new FormData(form);
    note.textContent = "Sending…";
    form.querySelector("button[type=submit]").disabled = true;
    try {
      const out = await post({ ...body, name: f.get("name"), email: f.get("email"), phone: f.get("phone"), website: f.get("website"), payment: f.get("payment") || "bank", message: f.get("message") || "" });
      if (!out.ok) throw new Error(out.message || "Something went wrong.");
      if (out.paymentUrl) { location.href = out.paymentUrl; return; }
      location.href = `/book/thanks/?ref=${encodeURIComponent(out.ref)}`;
    } catch (e) { note.textContent = e.message; form.querySelector("button[type=submit]").disabled = false; }
  }

  // ---------- tickets on an event page ----------
  async function tickets(box) {
    const id = box.dataset.tickets, wrap = box.querySelector("[data-ticket-form]");
    const [cat, av] = await Promise.all([data(), avail(new Date().toISOString().slice(0, 10), new Date().toISOString().slice(0, 10))]);
    const e = cat.events.find((x) => x.id === id);
    if (!e) { wrap.innerHTML = ""; return; }
    const left = av.ok ? av.tickets[id] : null, paid = e.tickets.mode === "paid";
    const seats = box.querySelector("[data-seats]");
    if (seats && left != null) seats.textContent = left ? `${left} of ${e.tickets.capacity} places left` : "sold out";
    if (e.end.slice(0, 10) < (av.today || new Date().toISOString().slice(0, 10))) { wrap.innerHTML = `<p class="muted">This event is over.</p>`; return; }
    if (left === 0) { wrap.innerHTML = `<p><strong>Sold out.</strong> Write to <a href="mailto:kristaps@dda.lv">kristaps@dda.lv</a> to get on the waiting list.</p>`; return; }
    const max = Math.max(1, Math.min(10, left ?? 10));
    wrap.innerHTML = `<form class="checkout-form" novalidate>
      <label>${paid ? "Tickets" : "Places"} <select name="qty">${Array.from({ length: max }, (_, i) => `<option>${i + 1}</option>`).join("")}</select></label>
      ${contact()}${paid ? payChoice(cat) : ""}
      <p><button class="button" type="submit">${paid ? "Pay " + money(e.tickets.price) : "Reserve"}</button></p>
      <p class="newsletter-note" aria-live="polite"></p></form>`;
    const form = wrap.querySelector("form"), btn = form.querySelector("button[type=submit]");
    const label = () => { const q = +form.qty.value; btn.textContent = paid ? (form.payment.value === "transfer" ? "Reserve and pay by transfer " : "Pay ") + money(q * e.tickets.price) : `Reserve ${q} ${q > 1 ? "places" : "place"}`; };
    form.addEventListener("change", label); label();
    form.addEventListener("submit", (ev) => { ev.preventDefault(); send(form, { type: "ticket", event: id, qty: form.qty.value }, form.querySelector(".newsletter-note")); });
  }

  // ---------- the calendar ----------
  async function calendar(root) {
    const cat = await data();
    const now = new Date(); let y = now.getFullYear(), m = now.getMonth(), sel = null, filter = "all", av = { days: {}, tickets: {} };
    const listening = cat.offers.find((o) => o.kind === "listening");
    const kinds = [["all", "Everything"], ...["concert", "workshop", "lecture", "listening", "residency", "studio"].map((k) => [k, { studio: "Free studio days", residency: "Residencies" }[k] || cat.kinds[k] + "s"])];
    const eventsOn = (day) => cat.events.filter((e) => e.start.slice(0, 10) <= day && day <= e.end.slice(0, 10) && (filter === "all" || e.kind === filter));
    async function load() {
      const first = iso(y, m, 1), start = addDays(first, -((new Date(first + "T00:00:00Z").getUTCDay() + 6) % 7));
      root.querySelector(".cal-grid")?.classList.add("loading");
      av = await avail(start, addDays(start, 41));
      draw(start);
    }
    function draw(start) {
      const today = av.today || new Date().toISOString().slice(0, 10);
      const cells = between(start, addDays(start, 41)).map((day) => {
        const a = av.days?.[day] || {}, evs = eventsOn(day), other = +day.slice(5, 7) !== m + 1;
        const seats = Object.values(a.sessions || {}).reduce((x, n) => x + n, 0);
        const showStudio = filter === "all" || filter === "studio" || filter === "residency";
        const studio = showStudio && a.studio === "free" ? `<span class="cal-free" title="Studio free">studio free</span>` : showStudio && a.studio === "booked" ? `<span class="cal-booked">booked</span>` : a.studio === "closed" ? `<span class="cal-booked">closed${a.note ? " · " + esc(a.note) : ""}</span>` : "";
        const sess = (filter === "all" || filter === "listening") && seats ? `<span class="cal-sess">listening ${Object.keys(a.sessions).length}×</span>` : "";
        return `<button type="button" class="cal-day${other ? " other" : ""}${day === today ? " today" : ""}${day === sel ? " sel" : ""}${day < today ? " past" : ""}" data-day="${day}">
          <span class="cal-num">${+day.slice(8)}</span>
          ${evs.slice(0, 3).map((e) => `<span class="cal-ev kind-${e.kind}">${esc(e.start.slice(0, 10) === day ? e.start.slice(11, 16) + " " : "")}${esc(e.title)}</span>`).join("")}${evs.length > 3 ? `<span class="muted">+${evs.length - 3}</span>` : ""}
          ${studio}${sess}</button>`;
      }).join("");
      root.innerHTML = `<div class="cal-filter">${kinds.map(([k, l]) => `<button type="button" class="chip${k === filter ? " on" : ""}" data-filter="${k}">${esc(l)}</button>`).join("")}</div>
        <div class="cal-head"><button type="button" class="button secondary" data-move="-1" aria-label="Previous month">←</button><h2>${MONTHS[m]} ${y}</h2><button type="button" class="button secondary" data-move="1" aria-label="Next month">→</button></div>
        <div class="cal-grid">${WD.map((w) => `<span class="cal-wd">${w}</span>`).join("")}${cells}</div>
        <p class="muted cal-legend"><span class="cal-free">studio free</span> can be booked · <span class="cal-booked">booked</span> · coloured: events</p>
        <div class="cal-panel" aria-live="polite">${sel ? panel(sel) : `<p class="muted">Pick a day to see events and free times.</p>`}</div>`;
    }
    function panel(day) {
      const a = av.days?.[day] || {}, evs = eventsOn(day), today = av.today || "";
      const ev = evs.map((e) => `<div class="event-card"><p class="event-when"><span class="event-kind kind-${e.kind}">${esc(cat.kinds[e.kind] || e.kind)}</span> ${esc(e.start.slice(11, 16))}</p>
        <h3><a href="${e.url}">${esc(e.title)}</a></h3><p class="event-where">${esc(e.location)}</p>${e.summary ? `<p>${esc(e.summary)}</p>` : ""}
        ${e.tickets.mode !== "none" ? `<p><a class="button" href="${e.url}#tickets">${e.tickets.mode === "paid" ? "Buy tickets · " + money(e.tickets.price) : "Reserve a seat"}</a> <span class="muted">${av.tickets?.[e.id] != null ? (av.tickets[e.id] ? av.tickets[e.id] + " places left" : "sold out") : ""}</span></p>` : ""}</div>`).join("");
      let book = "";
      if (day >= today) {
        if (a.studio === "free") book += `<p><a class="button" href="/book/?offer=studio&from=${day}">Book the studio from this day</a> <a class="button secondary" href="/book/?offer=residency&from=${day}">Apply for a residency</a></p>`;
        else if (a.studio === "booked") book += `<p class="muted">The studio is booked on this day.</p>`;
        else if (a.studio === "closed") book += `<p class="muted">Closed${a.note ? ": " + esc(a.note) : ""}.</p>`;
        else if (a.studio === "event") book += `<p class="muted">The studio is used for an event on this day.</p>`;
        else if (a.studio === "sessions") book += `<p class="muted">Listening sessions are booked on this day, so the studio can't be booked.</p>`;
        const s = Object.entries(a.sessions || {});
        if (s.length) book += `<p><strong>${esc(listening.name)}</strong> · ${money(listening.price)} per person</p><p>${s.map(([t, n]) => n ? `<a class="button secondary" href="/book/?offer=listening&from=${day}&time=${t}">${t} · ${n} left</a>` : `<span class="button secondary disabled">${t} · full</span>`).join(" ")}</p>`;
      }
      return `<h2>${nice(day)}</h2>${ev || (book ? "" : `<p class="muted">Nothing on this day.</p>`)}${book}`;
    }
    root.addEventListener("click", (e) => {
      const d = e.target.closest("[data-day]"), mv = e.target.closest("[data-move]"), f = e.target.closest("[data-filter]");
      if (d) { sel = d.dataset.day; root.querySelectorAll(".cal-day.sel").forEach((x) => x.classList.remove("sel")); d.classList.add("sel"); root.querySelector(".cal-panel").innerHTML = panel(sel); root.querySelector(".cal-panel").scrollIntoView({ block: "nearest", behavior: "smooth" }); }
      if (mv) { m += +mv.dataset.move; if (m < 0) { m = 11; y--; } if (m > 11) { m = 0; y++; } sel = null; load(); }
      if (f) { filter = f.dataset.filter; const first = iso(y, m, 1); draw(addDays(first, -((new Date(first + "T00:00:00Z").getUTCDay() + 6) % 7))); }
    });
    load();
  }

  // ---------- the booking form ----------
  async function book(root) {
    const cat = await data(), q = new URLSearchParams(location.search);
    const offers = cat.offers;
    let offer = offers.find((o) => o.id === q.get("offer")) || offers[0];
    const today = new Date().toISOString().slice(0, 10);
    const st = { from: q.get("from") || today, to: q.get("to") || "", time: q.get("time") || "", people: 1, rooms: {} };
    let av = null;
    async function check() {
      const to = offer.kind === "listening" ? st.from : (st.to || st.from);
      av = st.from ? await avail(st.from, to < st.from ? st.from : to) : null;
      render();
    }
    function priceOf() {
      if (offer.kind === "listening") return { lines: [[`${offer.name} × ${st.people}`, offer.price * st.people]] };
      const n = st.to && st.to >= st.from ? between(st.from, st.to).length : 1, lines = [[`${offer.name}: ${n} day${n > 1 ? "s" : ""} × ${money(offer.price)}`, offer.price * n]];
      if (offer.rooms) for (const r of cat.rooms) if (st.rooms[r.id]) lines.push([`${r.label} × ${st.rooms[r.id]}, ${n} days × ${money(r.price)}`, r.price * st.rooms[r.id] * n]);
      return { lines, days: n };
    }
    function problems() {
      if (!av?.ok) return [];
      if (offer.kind === "listening") { const s = av.days[st.from]?.sessions || {}; return !Object.keys(s).length ? ["No listening sessions on this day."] : st.time && s[st.time] != null && s[st.time] < st.people ? [`Only ${s[st.time]} places left at ${st.time}.`] : []; }
      const days = between(st.from, st.to || st.from), out = [];
      const busy = days.filter((d) => av.days[d] && av.days[d].studio !== "free");
      if (busy.length) out.push(`Studio not free on ${busy.slice(0, 4).map(nice).join(", ")}${busy.length > 4 ? "…" : ""}.`);
      for (const r of cat.rooms) if (st.rooms[r.id] && days.some((d) => (av.days[d]?.rooms[r.id] ?? 99) < st.rooms[r.id])) out.push(`Not enough ${r.label.toLowerCase()} free on all days.`);
      if (days.length < (offer.minDays || 1)) out.push(`${offer.name}: at least ${offer.minDays} days.`);
      if (offer.maxDays && days.length > offer.maxDays) out.push(`${offer.name}: at most ${offer.maxDays} days.`);
      return out;
    }
    function render() {
      const p = priceOf(), total = p.lines.reduce((a, l) => a + l[1], 0), issues = problems();
      const sessions = offer.kind === "listening" ? Object.entries(av?.days?.[st.from]?.sessions || {}) : [];
      if (offer.kind === "listening" && sessions.length && !sessions.some(([t]) => t === st.time)) st.time = (sessions.find(([, n]) => n) || [""])[0];
      root.innerHTML = `<div class="offer-pick">${offers.map((o) => `<button type="button" class="offer${o.id === offer.id ? " on" : ""}" data-offer="${o.id}"><strong>${esc(o.name)}</strong><span>${money(o.price)} per ${esc(o.unit)}${o.approval ? " · on request" : ""}</span></button>`).join("")}</div>
        <p>${esc(offer.summary || "")}</p>
        <form class="checkout-form" novalidate>
          ${offer.kind === "listening"
            ? `<label>Day <input type="date" name="from" min="${today}" value="${st.from}"></label>
               <label>Time ${sessions.length ? `<select name="time">${sessions.map(([t, n]) => `<option value="${t}"${t === st.time ? " selected" : ""}${n ? "" : " disabled"}>${t} — ${n ? n + " places left" : "full"}</option>`).join("")}</select>` : `<span class="muted"> no sessions on this day (${(offer.weekdays || []).map((w) => ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][w]).join(", ")} at ${(offer.times || []).join(", ")})</span>`}</label>
               <label>People <input type="number" name="people" min="1" max="${offer.capacity || 10}" value="${st.people}"></label>`
            : `<label>First day <input type="date" name="from" min="${today}" value="${st.from}"></label>
               <label>Last day <input type="date" name="to" min="${st.from}" value="${st.to || st.from}"></label>
               <label>People <input type="number" name="people" min="1" max="50" value="${st.people}"></label>
               ${offer.rooms ? cat.rooms.map((r) => `<label>${esc(r.label)} (${money(r.price)} per day, ${r.count} in all) <input type="number" name="room-${r.id}" min="0" max="${r.count}" value="${st.rooms[r.id] || 0}"></label>`).join("") : ""}`}
          ${issues.length ? `<p class="book-issue">${issues.map(esc).join("<br>")}</p>` : av?.ok ? `<p class="book-ok">Free on these dates.</p>` : ""}
          <div class="book-total">${p.lines.map(([t, v]) => `<p>${esc(t)} <span>${money(v)}</span></p>`).join("")}<p><strong>Total</strong> <strong>${money(total)}</strong></p></div>
          <h2>Your details</h2>${contact()}
          <label>${offer.approval ? "About your project (plan, team, portfolio links, room needs, invitation letter?)" : "Message (optional)"} <textarea name="message" rows="${offer.approval ? 6 : 3}"></textarea></label>
          ${offer.approval ? `<p class="muted">This is a request: nothing is paid now. We confirm within a few days and send you a payment link.</p>` : total > 0 ? payChoice(cat) : ""}
          <p><button class="button" type="submit"${issues.length ? " disabled" : ""}>${offer.approval ? "Send the request" : total > 0 ? "Book and pay " + money(total) : "Book"}</button></p>
          <p class="newsletter-note" aria-live="polite"></p>
        </form>`;
    }
    root.addEventListener("click", (e) => { const b = e.target.closest("[data-offer]"); if (b) { offer = offers.find((o) => o.id === b.dataset.offer); history.replaceState(null, "", `?offer=${offer.id}&from=${st.from}`); check(); } });
    root.addEventListener("change", (e) => {
      const t = e.target, n = t.name;
      if (n === "from") { st.from = t.value; if (st.to && st.to < st.from) st.to = st.from; }
      else if (n === "to") st.to = t.value;
      else if (n === "time") st.time = t.value;
      else if (n === "people") st.people = Math.max(1, +t.value || 1);
      else if (n.startsWith("room-")) st.rooms[n.slice(5)] = Math.max(0, +t.value || 0);
      else return;
      const keep = ["name", "email", "phone", "message"].map((k) => [k, root.querySelector(`[name=${k}]`)?.value || ""]);
      const after = () => keep.forEach(([k, v]) => { const el = root.querySelector(`[name=${k}]`); if (el) el.value = v; });
      (["from", "to"].includes(n) ? check() : Promise.resolve(render())).then(after);
    });
    root.addEventListener("submit", (e) => {
      e.preventDefault();
      send(e.target, { type: "booking", offer: offer.id, from: st.from, to: st.to || st.from, time: st.time, people: st.people, rooms: st.rooms }, e.target.querySelector(".newsletter-note"));
    });
    check();
  }

  // ---------- thank-you page ----------
  async function status(root) {
    const q = new URLSearchParams(location.search), ref = q.get("ref");
    if (!ref) { root.innerHTML = "<p>No booking given.</p>"; return; }
    for (let i = 0; i < 20; i++) {
      const d = await fetch(`/api/book/status?ref=${encodeURIComponent(ref)}${q.get("order-token") ? "&order-token=" + encodeURIComponent(q.get("order-token")) : ""}`).then((r) => r.json()).catch(() => ({}));
      const b = d.booking;
      if (!b) { root.innerHTML = `<p>${esc(d.message || "Booking not found.")}</p>`; return; }
      const head = `<p><strong>${esc(b.what)}</strong> · reference <strong>${esc(b.ref)}</strong>${b.test ? " (test)" : ""}</p>`;
      if (["paid", "confirmed"].includes(b.status)) { root.innerHTML = head + `<p>Confirmed${b.total ? " and paid (" + money(b.total) + ")" : ""}. We sent the details to your email.</p>`; return; }
      if (b.status === "requested") { root.innerHTML = head + `<p>We got your request. We will write within a few days; when we confirm it, you get a payment link.</p>`; return; }
      if (b.status === "awaiting_transfer") { const t = b.transfer; root.innerHTML = head + `<p>Your place is held until <strong>${esc(t.payBy)}</strong>. Please pay by bank transfer:</p><p>${esc(t.recipient)}<br>IBAN ${esc(t.iban)}<br>BIC ${esc(t.bic)}<br>Amount ${money(t.amount)}<br>Reference <strong>${esc(t.reference)}</strong></p>`; return; }
      if (b.status === "cancelled") { root.innerHTML = head + `<p>This booking was cancelled. <a href="/calendar/">Try again</a> or write to kristaps@dda.lv.</p>`; return; }
      root.innerHTML = head + `<p>Waiting for the payment confirmation… this page updates by itself.</p>`;
      await new Promise((r) => setTimeout(r, 3000));
    }
  }

  // seat counts in the event list
  async function seatsInList() {
    const els = document.querySelectorAll("[data-seats-for]");
    if (!els.length) return;
    const t = new Date().toISOString().slice(0, 10), av = await avail(t, t);
    els.forEach((el) => { const n = av.tickets?.[el.dataset.seatsFor]; if (n != null) el.textContent = n ? `${n} places left` : "sold out"; });
  }

  const once = (sel, fn) => { const el = document.querySelector(sel); if (el && !el.dataset.ready) { el.dataset.ready = 1; fn(el); } };
  const init = () => {
    once("[data-tickets]", tickets); once("[data-calendar]", calendar); once("[data-book]", book); once("[data-book-status]", status);
    seatsInList();
  };
  init();
  document.addEventListener("dda:page", init);
})();
