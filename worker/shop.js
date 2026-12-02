// The dda.lv shop: checkout, payment through Montonio, orders kept privately in R2 (folder "orders/"),
// and print-on-demand T-shirts through Gelato.
//
// Settings (Cloudflare → Workers → dda-web → Settings → Variables and Secrets):
//   MONTONIO_ACCESS_KEY, MONTONIO_SECRET_KEY  (secrets, from partner.montonio.com — sandbox keys for testing)
//   MONTONIO_ENV = "sandbox" or "live"        (in wrangler.jsonc)
//   GELATO_API_KEY                            (secret, from dashboard.gelato.com → Developer → API keys)
//   GELATO_MODE = "draft" or "order"          (in wrangler.jsonc; "draft" orders are never printed)
//
//   GET  /api/shop/methods?country=LV        payment methods and banks (from Montonio)
//   GET  /api/shop/pickup-points?country=LV  Omniva parcel machines (from Montonio Shipping)
//   POST /api/shop/checkout                  create the order; returns the Montonio payment address
//   POST /api/shop/montonio                  Montonio's notification that an order was paid
//   GET  /api/shop/order?ref=&order-token=   order status for the thank-you page
//   GET  /api/admin/orders, POST /api/admin/orders  (admin: list, change status)
//   POST /api/admin/gelato                   (admin: Gelato test — catalog, quote, draft order)
import { sign, verify } from "./jwt.js";
import { isAdmin, sendEmail } from "./newsletter.js";

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const clean = (v, n = 200) => String(v ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n);
const round = (n) => Math.round(n * 100) / 100;
const EU = ["AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR", "HU", "IE", "IT", "LV", "LT", "LU", "MT", "NL", "PL", "PT", "RO", "SK", "SI", "ES", "SE"];

const stargate = (env) => (env.MONTONIO_ENV === "live" ? "https://stargate.montonio.com/api" : "https://sandbox-stargate.montonio.com/api");
const shippingApi = (env) => (env.MONTONIO_ENV === "live" ? "https://shipping.montonio.com/api/v2" : "https://sandbox-shipping.montonio.com/api/v2");
const montonioReady = (env) => !!(env.MONTONIO_ACCESS_KEY && env.MONTONIO_SECRET_KEY);
const bearer = async (env) => "Bearer " + (await sign({ accessKey: env.MONTONIO_ACCESS_KEY }, env.MONTONIO_SECRET_KEY, 60));

async function catalog(env, origin) {
  const res = await env.ASSETS.fetch(new Request(origin + "/shop/products.json"));
  return res.json();
}

async function cached(key, ttl, make) {
  const cache = caches.default, req = new Request("https://cache.dda.lv/" + key);
  const hit = await cache.match(req);
  if (hit) return hit.json();
  const data = await make();
  await cache.put(req, new Response(JSON.stringify(data), { headers: { "cache-control": `public, max-age=${ttl}` } }));
  return data;
}

// ---------- orders in R2 ----------
const orderKey = (ref) => `orders/${ref}.json`;
const getOrder = async (env, ref) => { const o = await env.RECORDS.get(orderKey(ref)); return o ? o.json() : null; };
const putOrder = (env, order) => env.RECORDS.put(orderKey(order.ref), JSON.stringify(order), { httpMetadata: { contentType: "application/json" } });

// prices and shipping worked out on the server from the published product list
function priceOrder(cat, cart, country, shippingId) {
  const lines = [];
  for (const item of (Array.isArray(cart) ? cart : []).slice(0, 30)) {
    const p = cat.products[item.sku];
    const qty = Math.max(1, Math.min(20, parseInt(item.qty, 10) || 1));
    if (!p) throw new Error(`A product in your cart is no longer in the shop (${item.sku}).`);
    let size = "";
    if (p.sizes.length) {
      size = String(item.size || "");
      if (!p.sizes.includes(size)) throw new Error(`Please choose a size for ${p.title}.`);
    }
    if (p.fulfilment !== "gelato" && p.stock < qty) throw new Error(`Only ${p.stock} of ${p.title} left.`);
    lines.push({ sku: item.sku, title: p.title + (size ? ` (${size})` : ""), size, qty, price: p.price, total: round(p.price * qty), fulfilment: p.fulfilment });
  }
  if (!lines.length) throw new Error("Your cart is empty.");
  const own = lines.some((l) => l.fulfilment !== "gelato"), pod = lines.some((l) => l.fulfilment === "gelato");
  let shipping = 0, shippingLabel = "";
  if (own) {
    const zone = (s) => s.countries.includes(country) || (s.countries.includes("EU") && EU.includes(country)) || (s.countries.includes("WORLD") && !EU.includes(country));
    const method = cat.shipping.find((s) => s.id === shippingId && zone(s));
    if (!method) throw new Error("Please choose a delivery method for your country.");
    shipping += method.price; shippingLabel = method.label;
  }
  if (pod) { shipping += cat.printOnDemandShipping; shippingLabel = (shippingLabel ? shippingLabel + " + " : "") + "print-on-demand delivery"; }
  const items = round(lines.reduce((a, l) => a + l.total, 0));
  return { lines, items, shipping: round(shipping), total: round(items + shipping), shippingLabel, hasOwn: own, hasPod: pod };
}

// ---------- Gelato ----------
async function gelato(env, method, url, body) {
  if (!env.GELATO_API_KEY) throw new Error("Gelato is not connected yet (no GELATO_API_KEY).");
  const res = await fetch(url, { method, headers: { "X-API-KEY": env.GELATO_API_KEY, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let data; try { data = JSON.parse(text); } catch { data = { raw: text.slice(0, 2000) }; }
  if (!res.ok) throw Object.assign(new Error(`Gelato answered ${res.status}: ${(data.message || data.raw || "").toString().slice(0, 300)}`), { data });
  return data;
}

async function sendToGelato(env, origin, order, cat) {
  const pod = order.lines.filter((l) => l.fulfilment === "gelato");
  if (!pod.length) return null;
  const a = order.address;
  const [firstName, ...rest] = order.customer.name.split(" ");
  const body = {
    orderType: env.GELATO_MODE === "order" ? "order" : "draft",
    orderReferenceId: order.ref,
    customerReferenceId: order.customer.email,
    currency: "EUR",
    items: pod.map((l, i) => {
      const p = cat.products[l.sku];
      return { itemReferenceId: `${order.ref}-${i + 1}`, productUid: p.gelatoProductUid.replace("{size}", (l.size || "M").toLowerCase()), files: [{ type: "default", url: new URL(p.printFile, origin).href }], quantity: l.qty };
    }),
    shippingAddress: { firstName: firstName || order.customer.name, lastName: rest.join(" ") || "-", addressLine1: a.line1, addressLine2: a.line2 || undefined, city: a.city, postCode: a.postCode, country: a.country, email: order.customer.email, phone: order.customer.phone || undefined },
  };
  return gelato(env, "POST", "https://order.gelatoapis.com/v4/orders", body);
}

// ---------- after payment ----------
async function markPaid(env, origin, order, info) {
  if (order.status === "paid" || order.status === "shipped") return order;
  order.status = "paid";
  order.paidAt = new Date().toISOString();
  order.payment = { ...order.payment, ...info };
  try {
    const cat = await catalog(env, origin);
    const g = await sendToGelato(env, origin, order, cat);
    if (g) order.gelato = { id: g.id, orderType: g.orderType, status: g.fulfillmentStatus || "created" };
  } catch (e) {
    order.gelato = { error: e.message };
  }
  await putOrder(env, order);
  const list = order.lines.map((l) => `${l.qty} × ${l.title} — €${l.total.toFixed(2)}`).join("\n");
  const text = `Thank you for your order ${order.ref}!\n\n${list}\nDelivery: ${order.shippingLabel} — €${order.shipping.toFixed(2)}\nTotal: €${order.total.toFixed(2)}\n\nWe will write when it is on its way.\nDirty Deal Audio · kristaps@dda.lv`;
  await sendEmail(env, { to: order.customer.email, subject: `Your Dirty Deal Audio order ${order.ref}`, text, html: `<pre style="font:14px/1.6 monospace">${text.replace(/</g, "&lt;")}</pre>` }).catch(() => {});
  await sendEmail(env, { to: "kristaps@dda.lv", subject: `New shop order ${order.ref} (€${order.total.toFixed(2)})`, text: text + `\n\n${JSON.stringify(order, null, 1)}`, html: `<pre>${JSON.stringify(order, null, 1).replace(/</g, "&lt;")}</pre>` }).catch(() => {});
  return order;
}

export async function shop(request, env, url, ctx) {
  const path = url.pathname, origin = url.origin;
  try {
    if (path === "/api/shop/methods") {
      const country = clean(url.searchParams.get("country"), 2).toUpperCase() || "LV";
      if (!montonioReady(env)) return json({ ok: true, ready: false, banks: [], card: false });
      const data = await cached(`montonio-methods-${env.MONTONIO_ENV}`, 3600, async () => {
        const r = await fetch(stargate(env) + "/stores/payment-methods", { headers: { authorization: await bearer(env) } });
        return r.json();
      });
      const pm = data.paymentMethods || {};
      const setup = pm.paymentInitiation?.setup || {};
      const banks = (setup[country] || setup.LV || { paymentMethods: [] }).paymentMethods
        .map((b) => ({ code: b.code, name: b.name, logo: b.logoUrl })).slice(0, 20);
      return json({ ok: true, ready: true, banks, country: setup[country] ? country : "LV", card: !!pm.cardPayments });
    }

    if (path === "/api/shop/pickup-points") {
      const country = clean(url.searchParams.get("country"), 2).toUpperCase();
      if (!["LV", "EE", "LT"].includes(country)) return json({ ok: true, points: [] });
      if (!montonioReady(env)) return json({ ok: true, points: [], ready: false });
      const data = await cached(`omniva-${env.MONTONIO_ENV}-${country}`, 6 * 3600, async () => {
        const r = await fetch(`${shippingApi(env)}/shipping-methods/pickup-points?carrierCode=omniva&countryCode=${country}&type=parcelMachine`, { headers: { authorization: await bearer(env), accept: "application/json" } });
        return r.json();
      });
      const points = (data.pickupPoints || []).map((p) => ({ id: p.id, name: p.name, address: [p.streetAddress, p.locality].filter(Boolean).join(", ") }))
        .sort((a, b) => a.address.localeCompare(b.address));
      return json({ ok: true, points });
    }

    if (path === "/api/shop/checkout" && request.method === "POST") {
      const d = await request.json().catch(() => ({}));
      if (d.website) return json({ ok: false, message: "Not sent." }, 400);
      const cat = await catalog(env, origin);
      const country = clean(d.country, 2).toUpperCase();
      const priced = priceOrder(cat, d.cart, country, clean(d.shipping, 40));
      const customer = { name: clean(d.name, 120), email: clean(d.email, 254), phone: clean(d.phone, 40) };
      if (!customer.name || !/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(customer.email)) return json({ ok: false, message: "Please write your name and a valid email address." }, 400);
      const address = { line1: clean(d.line1, 160), line2: clean(d.line2, 160), city: clean(d.city, 80), postCode: clean(d.postCode, 20), country };
      const pickup = d.pickup ? { id: clean(d.pickup, 64), name: clean(d.pickupName, 200) } : null;
      const shipMethod = cat.shipping.find((s) => s.id === d.shipping);
      const needsAddress = priced.hasPod || (priced.hasOwn && shipMethod && !shipMethod.pickup && shipMethod.price > 0);
      if (needsAddress && (!address.line1 || !address.city || !address.postCode)) return json({ ok: false, message: "Please fill in the delivery address." }, 400);
      if (priced.hasOwn && shipMethod?.pickup && !pickup?.id) return json({ ok: false, message: "Please choose a parcel machine." }, 400);

      const ref = "DDA-" + new Date().toISOString().slice(2, 10).replace(/-/g, "") + "-" + crypto.randomUUID().slice(0, 6).toUpperCase();
      const method = ["bank", "card", "transfer"].includes(d.payment) ? d.payment : "bank";
      const order = { ref, created: new Date().toISOString(), status: "pending", test: cat.testMode, customer, address, pickup, ...priced, payment: { method } };

      if (method === "transfer") {
        if (!cat.bankTransfer?.enabled) return json({ ok: false, message: "Bank transfer is not available." }, 400);
        order.status = "awaiting_transfer";
        await putOrder(env, order);
        return json({ ok: true, ref, transfer: { ...cat.bankTransfer, amount: order.total, reference: ref } });
      }
      if (!montonioReady(env)) return json({ ok: false, message: "Online payment is not switched on yet. Please choose bank transfer, or write to kristaps@dda.lv." }, 503);

      const [firstName, ...rest] = customer.name.split(" ");
      const person = { firstName: firstName || customer.name, lastName: rest.join(" ") || "-", email: customer.email, phoneNumber: customer.phone || undefined,
        addressLine1: address.line1 || pickup?.name || undefined, locality: address.city || undefined, postalCode: address.postCode || undefined, country };
      const payload = {
        accessKey: env.MONTONIO_ACCESS_KEY,
        merchantReference: ref,
        returnUrl: `${origin}/shop/thanks/?ref=${ref}`,
        notificationUrl: `${origin}/api/shop/montonio`,
        currency: "EUR",
        grandTotal: order.total,
        locale: ["lv", "et", "lt", "en", "fi", "de", "ru", "pl"].includes(d.locale) ? d.locale : "en",
        billingAddress: person,
        shippingAddress: person,
        lineItems: [...order.lines.map((l) => ({ name: l.title, quantity: l.qty, finalPrice: l.price })), ...(order.shipping ? [{ name: "Delivery: " + order.shippingLabel, quantity: 1, finalPrice: order.shipping }] : [])],
        payment: method === "card"
          ? { method: "cardPayments", amount: order.total, currency: "EUR" }
          : { method: "paymentInitiation", amount: order.total, currency: "EUR",
              methodOptions: { paymentDescription: `Dirty Deal Audio ${ref}`, preferredCountry: ["LV", "EE", "LT", "FI", "PL"].includes(clean(d.bankCountry, 2)) ? clean(d.bankCountry, 2) : "LV", ...(d.bank ? { preferredProvider: clean(d.bank, 20) } : {}) } },
      };
      const token = await sign(payload, env.MONTONIO_SECRET_KEY, 10);
      const r = await fetch(stargate(env) + "/orders", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ data: token }) });
      const res = await r.json().catch(() => ({}));
      if (!r.ok || !res.paymentUrl) {
        order.status = "failed"; order.error = res.message || `Montonio ${r.status}`;
        await putOrder(env, order);
        return json({ ok: false, message: "The payment could not be started: " + (Array.isArray(res.message) ? res.message.join(", ") : res.message || r.status) }, 502);
      }
      order.payment.montonioUuid = res.uuid;
      await putOrder(env, order);
      return json({ ok: true, ref, paymentUrl: res.paymentUrl });
    }

    if (path === "/api/shop/montonio" && request.method === "POST") {
      const body = await request.json().catch(() => ({}));
      const t = await verify(body.orderToken, env.MONTONIO_SECRET_KEY || "");
      if (!t || t.accessKey !== env.MONTONIO_ACCESS_KEY) return json({ ok: false }, 400);
      const order = await getOrder(env, t.merchantReference);
      if (!order) return json({ ok: true });
      if (t.paymentStatus === "PAID" && (!order.payment.montonioUuid || order.payment.montonioUuid === t.uuid)) {
        ctx.waitUntil(markPaid(env, origin, order, { status: "PAID", bank: t.paymentProviderName || "", montonioUuid: t.uuid }));
      } else if (["ABANDONED", "VOIDED"].includes(t.paymentStatus) && order.status === "pending") {
        order.status = "cancelled"; await putOrder(env, order);
      }
      return json({ ok: true });
    }

    if (path === "/api/shop/order") {
      const ref = clean(url.searchParams.get("ref"), 40);
      let order = await getOrder(env, ref);
      if (!order) return json({ ok: false, message: "Order not found." }, 404);
      // coming back from Montonio: the order token in the address confirms the payment at once
      const tok = url.searchParams.get("order-token");
      if (tok && montonioReady(env)) {
        const t = await verify(tok, env.MONTONIO_SECRET_KEY);
        if (t && t.accessKey === env.MONTONIO_ACCESS_KEY && t.merchantReference === ref && t.paymentStatus === "PAID") order = await markPaid(env, origin, order, { status: "PAID", bank: t.paymentProviderName || "", montonioUuid: t.uuid });
      }
      return json({ ok: true, order: { ref: order.ref, status: order.status, total: order.total, lines: order.lines.map(({ title, qty, total }) => ({ title, qty, total })), shipping: order.shipping, shippingLabel: order.shippingLabel, test: order.test } });
    }

    // ---------- admin ----------
    if (path === "/api/admin/orders" || path === "/api/admin/gelato") {
      if (!(await isAdmin(request))) return json({ ok: false, message: "Sign in to the admin panel first (GitHub token)." }, 401);
    }
    if (path === "/api/admin/orders" && request.method === "GET") {
      const orders = [];
      let cursor;
      do {
        const page = await env.RECORDS.list({ prefix: "orders/", cursor });
        orders.push(...(await Promise.all(page.objects.map((o) => env.RECORDS.get(o.key).then((r) => r && r.json())))).filter(Boolean));
        cursor = page.truncated ? page.cursor : undefined;
      } while (cursor);
      orders.sort((a, b) => b.created.localeCompare(a.created));
      return json({ ok: true, orders, montonio: montonioReady(env) ? env.MONTONIO_ENV || "sandbox" : "not connected", gelato: env.GELATO_API_KEY ? env.GELATO_MODE || "draft" : "not connected" });
    }
    if (path === "/api/admin/orders" && request.method === "POST") {
      const d = await request.json().catch(() => ({}));
      const order = await getOrder(env, clean(d.ref, 40));
      if (!order) return json({ ok: false, message: "Order not found." }, 404);
      if (d.status === "paid") await markPaid(env, origin, order, { status: "PAID", manual: true });
      else if (["shipped", "cancelled", "pending", "awaiting_transfer"].includes(d.status)) { order.status = d.status; if (d.tracking) order.tracking = clean(d.tracking, 120); await putOrder(env, order); }
      return json({ ok: true });
    }
    if (path === "/api/admin/gelato" && request.method === "POST") {
      // Gelato test: 1) list catalogs, 2) search T-shirt products, 3) price quote to an address, 4) a draft order (never printed)
      const d = await request.json().catch(() => ({}));
      if (d.action === "catalogs") return json({ ok: true, data: await gelato(env, "GET", "https://product.gelatoapis.com/v3/catalogs") });
      if (d.action === "search") return json({ ok: true, data: await gelato(env, "POST", `https://product.gelatoapis.com/v3/catalogs/${encodeURIComponent(d.catalog || "t-shirts")}/products:search`, { limit: 50, offset: 0, attributeFilters: d.filters || {} }) });
      const recipient = { firstName: "Test", lastName: "Customer", addressLine1: "Brīvības iela 1", city: "Rīga", postCode: "LV-1050", country: d.country || "LV", email: "kristaps@dda.lv" };
      const product = { itemReferenceId: "test-1", productUid: clean(d.productUid, 300), files: [{ type: "default", url: origin + "/assets/media/shop/print-dda-logo.png" }], quantity: 1 };
      if (d.action === "quote") return json({ ok: true, data: await gelato(env, "POST", "https://order.gelatoapis.com/v4/orders:quote", { orderReferenceId: "dda-test-quote", customerReferenceId: "dda", currency: "EUR", recipient, products: [product] }) });
      if (d.action === "draft") return json({ ok: true, data: await gelato(env, "POST", "https://order.gelatoapis.com/v4/orders", { orderType: "draft", orderReferenceId: "dda-test-" + Date.now(), customerReferenceId: "dda", currency: "EUR", items: [product], shippingAddress: recipient }) });
      return json({ ok: false, message: "Unknown action" }, 400);
    }
  } catch (e) {
    return json({ ok: false, message: e.message, details: e.data }, 400);
  }
  return json({ ok: false, message: "Not found" }, 404);
}
