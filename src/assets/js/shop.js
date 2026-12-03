// DDA HQ web app — the shop: cart (kept in this browser), checkout and the order page after paying.
(() => {
  const KEY = "dda-cart";
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || "[]"); } catch (_) { return []; } };
  const save = (c) => { localStorage.setItem(KEY, JSON.stringify(c)); badge(); };
  const money = (n) => "€" + Number(n).toFixed(2);
  const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
  const EU = ["AT","BE","BG","HR","CY","CZ","DK","EE","FI","FR","DE","GR","HU","IE","IT","LV","LT","LU","MT","NL","PL","PT","RO","SK","SI","ES","SE"];
  const COUNTRIES = { LV: "Latvia", EE: "Estonia", LT: "Lithuania", FI: "Finland", SE: "Sweden", DK: "Denmark", DE: "Germany", PL: "Poland", NL: "Netherlands", BE: "Belgium", FR: "France", AT: "Austria", IT: "Italy", ES: "Spain", PT: "Portugal", IE: "Ireland", CZ: "Czechia", SK: "Slovakia", SI: "Slovenia", HR: "Croatia", HU: "Hungary", RO: "Romania", BG: "Bulgaria", GR: "Greece", CY: "Cyprus", MT: "Malta", LU: "Luxembourg", NO: "Norway", CH: "Switzerland", GB: "United Kingdom", US: "United States", CA: "Canada", JP: "Japan", AU: "Australia" };

  // the number on the cart icon in the header
  function badge() {
    const n = load().reduce((a, i) => a + i.qty, 0);
    document.querySelectorAll(".cart-count").forEach((c) => { c.textContent = n; c.hidden = !n; });
    document.querySelectorAll(".cart-icon").forEach((a) => a.setAttribute("aria-label", n ? `Cart, ${n} item${n > 1 ? "s" : ""}` : "Cart, empty"));
  }

  document.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-add-to-cart]");
    if (!btn) return;
    const box = btn.closest(".product");
    const size = box?.querySelector("select[name=size]")?.value || "";
    const cart = load();
    const same = cart.find((i) => i.sku === btn.dataset.addToCart && i.size === size);
    if (same) same.qty = Math.min(20, same.qty + 1); else cart.push({ sku: btn.dataset.addToCart, size, qty: 1 });
    save(cart);
    const note = box?.querySelector(".product-cart-note");
    if (note) note.innerHTML = `Added to the cart. <a href="/shop/checkout/">Go to the cart</a>`;
  });

  // ---------- checkout ----------
  async function checkout(root) {
    const cat = await fetch("/shop/products.json").then((r) => r.json());
    const state = { country: "LV", shipping: "", pickup: "", pickupName: "", payment: "bank", bank: "", bankCountry: "LV" };
    let banks = null, points = {};

    const zoneOk = (s, c) => s.countries.includes(c) || (s.countries.includes("EU") && EU.includes(c)) || (s.countries.includes("WORLD") && !EU.includes(c));
    function totals(cart) {
      const lines = cart.map((i) => ({ ...i, p: cat.products[i.sku] })).filter((l) => l.p);
      const items = lines.reduce((a, l) => a + l.p.price * l.qty, 0);
      const own = lines.some((l) => l.p.fulfilment !== "gelato"), pod = lines.some((l) => l.p.fulfilment === "gelato");
      const m = cat.shipping.find((s) => s.id === state.shipping && zoneOk(s, state.country));
      const shipping = (own && m ? m.price : 0) + (pod ? cat.printOnDemandShipping : 0);
      return { lines, items, own, pod, method: m, shipping, total: items + shipping };
    }

    async function loadBanks() {
      if (banks && banks.country === state.country) return;
      banks = { country: state.country, list: [], loading: true };
      try { const d = await fetch(`/api/shop/methods?country=${state.country}`).then((r) => r.json()); banks = { country: state.country, list: d.banks || [], card: d.card, ready: d.ready, bankCountry: d.country }; } catch (_) { banks = { country: state.country, list: [], ready: false }; }
      state.bankCountry = banks.bankCountry || "LV";
      render();
    }
    async function loadPoints(country) {
      if (points[country]) return;
      points[country] = "loading";
      try { const d = await fetch(`/api/shop/pickup-points?country=${country}`).then((r) => r.json()); points[country] = d.points || []; } catch (_) { points[country] = []; }
      render();
    }

    function render() {
      const cart = load();
      if (!cart.length) { root.innerHTML = `<p>Your cart is empty. <a href="/shop/">Go to the shop</a></p>`; return; }
      const t = totals(cart);
      const methods = cat.shipping.filter((s) => zoneOk(s, state.country));
      if (t.own && !methods.find((m) => m.id === state.shipping)) state.shipping = methods[0]?.id || "";
      const m = t.method;
      if (m?.pickup) loadPoints(state.country);
      const needsAddress = t.pod || (t.own && m && !m.pickup && m.price > 0);
      const pts = m?.pickup ? points[state.country] : null;
      const f = root.querySelector("form");
      const keep = f ? Object.fromEntries(new FormData(f)) : {};
      const v = (k) => esc(keep[k] || "");
      root.innerHTML = `
        <table class="cart-table">${t.lines.map((l, i) => `<tr><td><a href="${l.p.url}">${esc(l.p.title)}</a>${l.size ? ` <span class="muted">(${esc(l.size)})</span>` : ""}</td>
          <td class="cart-qty"><button type="button" data-qty="${i}" data-d="-1" aria-label="One less">−</button> ${l.qty} <button type="button" data-qty="${i}" data-d="1" aria-label="One more">+</button></td>
          <td class="n">${money(l.p.price * l.qty)}</td></tr>`).join("")}
          ${t.shipping ? `<tr><td colspan="2">Delivery${t.pod ? " (incl. print-on-demand delivery)" : ""}</td><td class="n">${money(t.shipping)}</td></tr>` : ""}
          <tr class="cart-total"><td colspan="2">Total</td><td class="n">${money(t.total)}</td></tr></table>
        <form class="checkout-form" novalidate>
          <h2>Your details</h2>
          <label>Name<input name="name" required autocomplete="name" value="${v("name")}"></label>
          <label>Email<input name="email" type="email" required autocomplete="email" value="${v("email")}"></label>
          <label>Phone (for the parcel machine message)<input name="phone" type="tel" autocomplete="tel" value="${v("phone")}"></label>
          <label>Country<select name="country">${Object.entries(COUNTRIES).map(([c, n]) => `<option value="${c}"${c === state.country ? " selected" : ""}>${n}</option>`).join("")}</select></label>
          ${t.own ? `<h2>Delivery</h2>${methods.map((s) => `<label class="radio"><input type="radio" name="shipping" value="${s.id}"${s.id === state.shipping ? " checked" : ""}> ${esc(s.label)} — ${s.price ? money(s.price) : "free"}</label>`).join("")}` : ""}
          ${m?.pickup ? `<label>Parcel machine<select name="pickup">${pts === "loading" || !pts ? "<option value=''>Loading…</option>" : pts.length ? "<option value=''>Choose…</option>" + pts.map((p) => `<option value="${p.id}"${p.id === state.pickup ? " selected" : ""}>${esc(p.address)} — ${esc(p.name)}</option>`).join("") : "<option value=''>Parcel machines are not available yet</option>"}</select></label>` : ""}
          ${t.pod ? `<p class="muted">T-shirts are printed on demand and posted to your address by our print partner.</p>` : ""}
          ${needsAddress ? `<label>Address<input name="line1" required autocomplete="address-line1" value="${v("line1")}"></label>
            <label>Address, line 2<input name="line2" autocomplete="address-line2" value="${v("line2")}"></label>
            <label>City<input name="city" required autocomplete="address-level2" value="${v("city")}"></label>
            <label>Postal code<input name="postCode" required autocomplete="postal-code" value="${v("postCode")}"></label>` : ""}
          <h2>Payment</h2>
          <label class="radio"><input type="radio" name="payment" value="bank"${state.payment === "bank" ? " checked" : ""}> Pay with your bank</label>
          ${state.payment === "bank" ? (banks && !banks.loading ? (banks.list.length ? `<div class="bank-list">${banks.list.map((b) => `<button type="button" class="bank${b.code === state.bank ? " on" : ""}" data-bank="${b.code}" title="${esc(b.name)}"><img src="${esc(b.logo)}" alt="${esc(b.name)}"></button>`).join("")}</div>` : `<p class="muted">You choose your bank on the next page.</p>`) : `<p class="muted">Loading banks…</p>`) : ""}
          <label class="radio"><input type="radio" name="payment" value="card"${state.payment === "card" ? " checked" : ""}> Card (Visa, Mastercard, Apple Pay, Google Pay)</label>
          ${cat.bankTransfer?.enabled ? `<label class="radio"><input type="radio" name="payment" value="transfer"${state.payment === "transfer" ? " checked" : ""}> Bank transfer (we send the order when the money arrives)</label>` : ""}
          <input type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true" class="hp">
          <p><button class="button" type="submit">${state.payment === "transfer" ? "Place the order" : "Pay " + money(t.total)}</button></p>
          <p class="newsletter-note checkout-note" aria-live="polite"></p>
        </form>`;
      if (state.payment === "bank") loadBanks();
    }

    root.addEventListener("click", (e) => {
      const q = e.target.closest("[data-qty]");
      if (q) {
        const cart = load(), i = Number(q.dataset.qty);
        cart[i].qty += Number(q.dataset.d);
        if (cart[i].qty < 1) cart.splice(i, 1);
        save(cart); render(); return;
      }
      const b = e.target.closest("[data-bank]");
      if (b) { state.bank = b.dataset.bank; render(); }
    });
    root.addEventListener("change", (e) => {
      const n = e.target.name;
      if (n === "country") { state.country = e.target.value; state.pickup = ""; render(); }
      if (n === "shipping") { state.shipping = e.target.value; state.pickup = ""; render(); }
      if (n === "payment") { state.payment = e.target.value; render(); }
      if (n === "pickup") { state.pickup = e.target.value; state.pickupName = e.target.selectedOptions[0]?.textContent || ""; }
    });
    root.addEventListener("submit", async (e) => {
      e.preventDefault();
      const form = e.target, note = form.querySelector(".checkout-note");
      const d = Object.fromEntries(new FormData(form));
      note.textContent = "One moment…";
      form.querySelector("button[type=submit]").disabled = true;
      try {
        const res = await fetch("/api/shop/checkout", { method: "POST", headers: { "content-type": "application/json" },
          body: JSON.stringify({ ...d, cart: load(), country: state.country, shipping: state.shipping, pickup: state.pickup, pickupName: state.pickupName,
            payment: state.payment, bank: state.bank, bankCountry: state.bankCountry, locale: document.documentElement.lang || "en" }) });
        const out = await res.json();
        if (!out.ok) { note.textContent = out.message || "Something went wrong."; form.querySelector("button[type=submit]").disabled = false; return; }
        if (out.paymentUrl) { location.href = out.paymentUrl; return; }
        if (out.transfer) {
          save([]);
          const tr = out.transfer;
          root.innerHTML = `<h2>Order ${esc(out.ref)} received</h2><p>Please pay by bank transfer:</p>
            <table class="cart-table"><tr><td>Recipient</td><td>${esc(tr.recipient)}</td></tr><tr><td>IBAN</td><td>${esc(tr.iban)}</td></tr><tr><td>BIC</td><td>${esc(tr.bic)}</td></tr>
            <tr><td>Amount</td><td>${money(tr.amount)}</td></tr><tr><td>Payment reference</td><td><strong>${esc(tr.reference)}</strong></td></tr></table><p>${esc(tr.note)}</p>`;
        }
      } catch (_) {
        note.textContent = "No connection — please try again.";
        form.querySelector("button[type=submit]").disabled = false;
      }
    });
    render();
  }

  // ---------- after paying ----------
  async function thanks(root) {
    const q = new URLSearchParams(location.search);
    const ref = q.get("ref");
    if (!ref) { root.innerHTML = "<p>No order given.</p>"; return; }
    const tok = q.get("order-token");
    try {
      const d = await fetch(`/api/shop/order?ref=${encodeURIComponent(ref)}${tok ? "&order-token=" + encodeURIComponent(tok) : ""}`).then((r) => r.json());
      if (!d.ok) throw new Error(d.message);
      const o = d.order;
      const paid = ["paid", "shipped"].includes(o.status);
      if (paid) save([]);
      root.innerHTML = `<p>${paid ? `Your payment arrived — order <strong>${esc(o.ref)}</strong> is confirmed. We will write to you when it is on its way.`
        : o.status === "cancelled" ? `The payment for order ${esc(o.ref)} was cancelled. Your cart is still here: <a href="/shop/checkout/">try again</a>.`
        : `We are still waiting for the payment confirmation for order <strong>${esc(o.ref)}</strong>. This page updates by itself.`}</p>
        ${o.test ? `<p class="shop-test-note">Test order — nothing was charged.</p>` : ""}
        <table class="cart-table">${o.lines.map((l) => `<tr><td>${l.qty} × ${esc(l.title)}</td><td class="n">${money(l.total)}</td></tr>`).join("")}
        ${o.shipping ? `<tr><td>${esc(o.shippingLabel)}</td><td class="n">${money(o.shipping)}</td></tr>` : ""}<tr class="cart-total"><td>Total</td><td class="n">${money(o.total)}</td></tr></table>`;
      if (!paid && o.status === "pending") setTimeout(() => thanks(root), 5000);
    } catch (e) {
      root.innerHTML = `<p>We could not find this order. Write to kristaps@dda.lv if you paid.</p>`;
    }
  }

  // picture galleries: one picture at a time; arrows, swipe or arrow keys change it; a tap shows it full screen
  function step(wrap, d) {
    const figs = [...wrap.querySelectorAll(".shop-gallery figure")];
    if (figs.length < 2) return;
    const i = Math.max(0, figs.findIndex((f) => f.classList.contains("on")));
    const n = (i + d + figs.length) % figs.length;
    figs[i].classList.remove("on"); figs[n].classList.add("on");
    wrap.querySelectorAll(".shop-dots span").forEach((s, k) => s.classList.toggle("on", k === n));
  }
  document.addEventListener("click", (e) => {
    const b = e.target.closest(".shop-gal-btn");
    if (b) step(b.closest(".shop-gallery-wrap"), b.classList.contains("next") ? 1 : -1);
  });
  document.addEventListener("keydown", (e) => {
    const g = e.target.closest && e.target.closest(".shop-gallery");
    if (g && (e.key === "ArrowRight" || e.key === "ArrowLeft")) step(g.closest(".shop-gallery-wrap"), e.key === "ArrowRight" ? 1 : -1);
  });
  let touch = null;
  document.addEventListener("touchstart", (e) => { const g = e.target.closest(".shop-gallery"); touch = g ? { g, x: e.touches[0].clientX } : null; }, { passive: true });
  document.addEventListener("touchend", (e) => {
    if (!touch) return;
    const dx = e.changedTouches[0].clientX - touch.x;
    if (Math.abs(dx) > 40) { step(touch.g.closest(".shop-gallery-wrap"), dx < 0 ? 1 : -1); touch.g.dataset.swiped = "1"; setTimeout(() => delete touch?.g?.dataset.swiped, 400); }
    touch = null;
  }, { passive: true });

  const init = () => {
    badge();
    const c = document.querySelector("[data-checkout]"); if (c && !c.dataset.ready) { c.dataset.ready = 1; checkout(c); }
    const t = document.querySelector("[data-order-status]"); if (t && !t.dataset.ready) { t.dataset.ready = 1; thanks(t); }
  };
  init();
  document.addEventListener("dda:page", init);
})();
