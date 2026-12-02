// JSON Web Tokens signed with HMAC SHA-256 (HS256), as Montonio's APIs use them.
const enc = new TextEncoder();
const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const b64urlJson = (obj) => b64url(enc.encode(JSON.stringify(obj)));
const fromB64url = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
const key = (secret) => crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);

export async function sign(payload, secret, minutes = 10) {
  const now = Math.floor(Date.now() / 1000);
  const body = { ...payload, iat: now, exp: now + minutes * 60 };
  const data = b64urlJson({ alg: "HS256", typ: "JWT" }) + "." + b64urlJson(body);
  const sig = await crypto.subtle.sign("HMAC", await key(secret), enc.encode(data));
  return data + "." + b64url(sig);
}

// Returns the payload when the signature is right and the token has not expired; otherwise null.
export async function verify(token, secret) {
  const parts = String(token || "").split(".");
  if (parts.length !== 3) return null;
  const ok = await crypto.subtle.verify("HMAC", await key(secret), fromB64url(parts[2]), enc.encode(parts[0] + "." + parts[1]));
  if (!ok) return null;
  const payload = JSON.parse(new TextDecoder().decode(fromB64url(parts[1])));
  if (payload.exp && payload.exp < Math.floor(Date.now() / 1000) - 60) return null;
  return payload;
}
