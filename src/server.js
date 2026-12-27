/* The server: signs people in with Hevy, reads their routines and workouts, and keeps their plan. It never writes to Hevy.
   Runs on Cloudflare Pages with a D1 database. The build puts plan.js and log.js in front of it. */
const API = "https://api.hevyapp.com/v1", DAY = 864e5, SESSION = "__Host-carry", STATE = "__Host-carry-state";
const SAFE = {
  "content-security-policy": "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  "referrer-policy": "no-referrer", "x-content-type-options": "nosniff", "strict-transport-security": "max-age=31536000",
};
class Halt extends Error { constructor(kind, message, status = 400) { super(message); this.kind = kind; this.status = status; } }
const busy = m => new Halt("later", m, 503), gone = () => new Halt("gone", "Everything kept here has been deleted.", 401);

/* ---------- secrets ---------- */
const enc = new TextEncoder(), b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))), bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const random = n => b64(crypto.getRandomValues(new Uint8Array(n))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const hash = async s => [...new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(s)))].map(x => x.toString(16).padStart(2, "0")).join("");
const aes = async key => { if (!key || key.length < 16) throw new Error("The key for sign-ins is missing"); return crypto.subtle.importKey("raw", await crypto.subtle.digest("SHA-256", enc.encode("carryover sign-ins|" + key)), "AES-GCM", false, ["encrypt", "decrypt"]); };
const seal = async (text, key) => { const iv = crypto.getRandomValues(new Uint8Array(12)); return `${b64(iv)}.${b64(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await aes(key), enc.encode(text)))}`; };
const unseal = async (text, key) => { const [iv, body] = text.split("."); return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes(iv) }, await aes(key), bytes(body))); };

/* Sign-ins are locked with TOKEN_KEY, or with the Hevy app's own secret when there is none. */
const lock = env => env.TOKEN_KEY || env.HEVY_CLIENT_SECRET;

/* ---------- database ---------- */
const COLS = ["name", "access", "refresh", "expires", "look", "data", "rev", "since", "feed", "seen"];
const db = (env, sql, ...a) => env.DB.prepare(sql).bind(...a);
const userBy = (env, id) => db(env, "SELECT * FROM users WHERE id = ?", id).first();
async function patch(env, u, p) { const k = Object.keys(p).filter(x => COLS.includes(x)); await db(env, `UPDATE users SET ${k.map(x => x + " = ?").join(", ")} WHERE id = ?`, ...k.map(x => p[x] ?? null), u.id).run(); Object.assign(u, p); }
const forget = (env, id) => env.DB.batch([db(env, "DELETE FROM sessions WHERE user_id = ?", id), db(env, "DELETE FROM users WHERE id = ?", id)]);
/* One conversation with Hevy per person at a time, because each refresh token works once. */
async function alone(env, id, work) {
  for (let n = 0; n < 12; n++) {
    const now = Date.now();
    if ((await db(env, "UPDATE users SET lock_until = ? WHERE id = ? AND lock_until < ?", now + 30000, id, now).run()).meta.changes === 1) {
      try { const u = await userBy(env, id); return await work(u); } finally { await db(env, "UPDATE users SET lock_until = 0 WHERE id = ?", id).run(); }
    }
    if (!(await userBy(env, id))) throw gone(); await new Promise(ok => setTimeout(ok, 400));
  }
  throw busy("Still reading from Hevy.");
}

/* ---------- Hevy ---------- */
async function tokens(env, grant) {
  let r; try { r = await fetch("https://hevy.com/api/token", { method: "POST", body: new URLSearchParams({ client_id: env.HEVY_CLIENT_ID, client_secret: env.HEVY_CLIENT_SECRET, ...grant }) }); } catch { throw busy("Hevy isn’t answering."); }
  if (r.status === 400 || r.status === 401) return null; if (!r.ok) throw busy("Hevy isn’t answering."); return r.json();
}
const kept = async (env, t) => ({ access: await seal(t.access_token, lock(env)), refresh: await seal(t.refresh_token, lock(env)), expires: Date.now() + t.expires_in * 1000 });
class Hevy {
  constructor(env, u) { this.env = env; this.u = u; }
  async token(force) {
    const { env, u } = this; if (!u.refresh) throw gone(); let access, refresh;
    try { access = await unseal(u.access, lock(env)); refresh = await unseal(u.refresh, lock(env)); } catch { await forget(env, u.id); throw gone(); } // the lock was changed, so the old sign-in is no use to anyone
    if (!force && u.expires > Date.now() + 60000) return access;
    const t = await tokens(env, { grant_type: "refresh_token", refresh_token: refresh });
    if (!t) { await forget(env, u.id); throw gone(); } // disconnected in Hevy: nothing may be kept
    await patch(env, u, await kept(env, t)); return t.access_token;
  }
  async get(path, again = true) {
    const token = await this.token(); let r; try { r = await fetch(API + path, { headers: { authorization: `Bearer ${token}` } }); } catch { throw busy("Hevy isn’t answering."); }
    if (r.status === 401 && again) { await this.token(true); return this.get(path, false); }
    if (r.status === 404) return null; if (r.status === 429) throw busy("Hevy asked for a short pause."); if (!r.ok) throw busy("Hevy isn’t answering."); return r.json();
  }
  /* Pages of a list, until the last one or until `enough` says stop. */
  async list(path, field, size, max, enough) { const out = []; for (let page = 1; page <= max; page++) { const j = await this.get(`${path}${path.includes("?") ? "&" : "?"}page=${page}&pageSize=${size}`); if (!j) break; out.push(...(j[field] || [])); if (enough?.(out) || page >= j.page_count) break; } return out; }
  routines() { return this.list("/routines", "routines", 10, 6); }
  workouts(after) { return this.list("/workouts", "workouts", 10, 9, l => l.length && Date.parse(l[l.length - 1].start_time) < after); }
  async events(since) { const l = await this.list(`/workouts/events?since=${encodeURIComponent(since)}`, "events", 10, 10); return l.reverse(); } // Hevy lists the newest first
  /* Which part of the body each exercise trains, for the exercises this person uses and no others. */
  async muscles(ids, known) {
    const want = [...new Set(ids)].filter(id => !(id in known)); if (!want.length) return known; const out = { ...known };
    if (want.length > 6) { const need = new Set(want), all = await this.list("/exercise_templates", "exercise_templates", 100, 9, l => { for (const t of l.slice(-100)) if (need.delete(t.id)) out[t.id] = t.primary_muscle_group || ""; return !need.size; }); void all; }
    else for (const id of want) out[id] = (await this.get("/exercise_templates/" + encodeURIComponent(id)))?.primary_muscle_group || "";
    for (const id of want) out[id] ??= ""; return out;
  }
}
const used = list => list.flatMap(r => (r.exercises || []).map(e => e.exercise_template_id));

/* ---------- what a person can ask for ---------- */
const zone = tz => { if (typeof tz !== "string" || tz.length > 60) return "UTC"; try { new Intl.DateTimeFormat("en", { timeZone: tz }); return tz; } catch { return "UTC"; } };
const todayIn = tz => Log.dayIn(Date.now(), tz);
const show = u => { const d = u.data ? JSON.parse(u.data) : null; return { name: u.name, rev: u.rev, tz: d?.tz ?? null, plan: d ? Log.open(d, todayIn(d.tz)) : null, feed: u.feed }; };

async function look(env, id, tz) {
  return alone(env, id, async u => {
    const h = new Hevy(env, u), began = new Date(Date.now() - 120000).toISOString(), today = todayIn(tz), me = await h.get("/user/info"), unit = /lb/i.test((me?.data ?? me)?.weight_unit ?? "") ? "lb" : "kg";
    const routines = await h.routines(), workouts = await h.workouts(Date.now() - Log.KEEP * DAY), before = u.data ? JSON.parse(u.data).muscles : {}, muscles = await h.muscles([...used(routines), ...used(workouts)], before);
    const s = Log.suggest({ routines, workouts, muscles, unit, tz, today }); await patch(env, u, { look: JSON.stringify({ ...s, began }) });
    return { list: s.list.map(o => ({ ...o, title: s.routines[o.id].title, k: s.routines[o.id].k, n: s.routines[o.id].ex.length })), usual: s.usual, spare: s.spare, seen: s.seen, today };
  });
}
const KINDS = ["chest", "back", "legs", "shoulders", "arms", "core", "full", "cardio"];
async function start(env, u, b) {
  if (!u.look) throw new Halt("input", "Let’s read your routines again first."); const s = JSON.parse(u.look), days = l => Array.isArray(l) && l.length < 8 && new Set(l).size === l.length && l.every(d => Number.isInteger(d) && d >= 0 && d < 7);
  const rot = Array.isArray(b.rot) ? b.rot.slice(0, 20) : []; if (!rot.length || !rot.every(id => typeof id === "string" && Object.hasOwn(s.routines, id))) throw new Halt("input", "Pick at least one workout.");
  if (!days(b.usual) || !b.usual.length || !days(b.spare)) throw new Halt("input", "Pick at least one day."); const icons = {}; for (const id of rot) if (KINDS.includes(b.icons?.[id])) icons[id] = b.icons[id];
  const data = Log.build(s, { rot, icons, usual: [...b.usual].sort(), spare: b.spare.filter(d => !b.usual.includes(d)) }, todayIn(s.tz)); await patch(env, u, { data: JSON.stringify(data), rev: u.rev + 1, since: s.began, look: null });
}
/* Fetch what changed in Hevy and fold it into the plan. If the person moved something meanwhile, fold it into that instead. */
async function sync(env, id, tz) {
  return alone(env, id, async u => {
    if (!u.data) return 0; const h = new Hevy(env, u), began = new Date(Date.now() - 120000).toISOString(), events = await h.events(u.since), routines = await h.routines();
    const first = JSON.parse(u.data), old = first.v < 2 ? await h.workouts(Date.now() - Log.KEEP * DAY) : null, known = first.v < 3 ? Object.fromEntries(Object.entries(first.muscles).filter(([, g]) => g)) : first.muscles, // the version before missed the last page of exercises
      muscles = await h.muscles([...used(routines), ...used(events.flatMap(e => e.workout ? [e.workout] : []))], known);
    for (let n = 0; n < 4; n++) {
      const now = n ? await userBy(env, id) : u; if (!now?.data) return 0; const d = JSON.parse(now.data), was = now.data; d.tz = tz; d.muscles = muscles;
      for (const r of routines) if (Object.hasOwn(d.routines, r.id)) d.routines[r.id] = { ...Log.brief(r, muscles, d.unit), k: d.routines[r.id].k };
      if (old) Log.enrich(d, old); const today = todayIn(tz), young = d.v < 3; d.v = 3; if (young) Log.rehabit(d, today); const added = Log.merge(d, events, today); Log.grow(d, today); const next = JSON.stringify(d); if (next === was) { await patch(env, u, { since: began, seen: Date.now() }); return added; }
      if ((await db(env, "UPDATE users SET data = ?, rev = rev + 1, since = ?, seen = ? WHERE id = ? AND rev = ?", next, began, Date.now(), id, now.rev).run()).meta.changes === 1) return added;
    }
    throw busy("That didn’t save.");
  });
}
async function save(env, u, b) {
  const d = u.data && JSON.parse(u.data); if (!d) throw new Halt("input", "There’s no plan yet."); if (b.rev !== u.rev) throw new Halt("old", "This plan changed on another screen.", 409);
  if (!Log.accept(d, b.plan, todayIn(d.tz))) throw new Halt("input", "That change didn’t fit the plan."); 
  if ((await db(env, "UPDATE users SET data = ?, rev = rev + 1, seen = ? WHERE id = ? AND rev = ?", JSON.stringify(d), Date.now(), u.id, b.rev).run()).meta.changes !== 1) throw new Halt("old", "This plan changed on another screen.", 409);
}

/* The plan as a calendar subscription. The address is the key, so it's long, random, and can be switched off. */
async function feed(env, key) {
  const u = /^[\w-]{40,60}$/.test(key) ? await db(env, "SELECT * FROM users WHERE feed = ?", key).first() : null; if (!u?.data) return new Response("Not found", { status: 404, headers: SAFE });
  const d = JSON.parse(u.data), today = todayIn(d.tz), S = Plan.catchUp(Log.open(Log.grow(d, today), today), today).state, text = s => s.replace(/[\\;,]/g, c => "\\" + c).replace(/\n/g, "\\n"), ymd = D => { const p = Plan.parts(D); return `${p.y}${String(p.m + 1).padStart(2, "0")}${String(p.d).padStart(2, "0")}`; };
  const fold = l => { let out = "", n = 0; for (const c of l) { const w = enc.encode(c).length; if (n + w > 74) { out += "\r\n "; n = 1; } out += c; n += w; } return out; }, stamp = new Date().toISOString().replace(/[-:]|\.\d+/g, "");
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Carryover//Plan//EN", "X-WR-CALNAME:Workouts", "REFRESH-INTERVAL;VALUE=DURATION:PT1H", "X-PUBLISHED-TTL:PT1H", ...S.items.filter(i => i.day > today - 30).flatMap(i => ["BEGIN:VEVENT", `UID:${i.id}@carryover`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${ymd(i.day)}`, `DTEND;VALUE=DATE:${ymd(i.day + 1)}`, `SUMMARY:${text((i.done ? "✓ " : "") + i.title)}`, `DESCRIPTION:${text(i.ex.map(e => e.slice(0, 3).filter(Boolean).join(", ")).join("\n"))}`, "TRANSP:TRANSPARENT", "END:VEVENT"]), "END:VCALENDAR"];
  return new Response(lines.map(fold).join("\r\n") + "\r\n", { headers: { "content-type": "text/calendar; charset=utf-8", "cache-control": "private, max-age=900", ...SAFE } });
}

/* ---------- the web ---------- */
const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store", ...SAFE, ...headers } });
const cookie = (r, name) => (r.headers.get("cookie") ?? "").split(/;\s*/).find(c => c.startsWith(name + "="))?.slice(name.length + 1) ?? null;
const crumb = (name, value, age, open) => `${name}=${value}; Path=/; ${open ? "" : "HttpOnly; "}Secure; SameSite=Lax; Max-Age=${age}`;
const out = () => [crumb(SESSION, "", 0), crumb("in", "", 0, true)];
function go(to, ...cookies) { const h = new Headers({ location: to, "cache-control": "no-store", ...SAFE }); for (const c of cookies) h.append("set-cookie", c); return new Response(null, { status: 302, headers: h }); }
async function who(r, env) { const t = cookie(r, SESSION); return t ? db(env, "SELECT users.* FROM sessions JOIN users ON users.id = sessions.user_id WHERE hash = ? AND expires > ?".replace("expires >", "sessions.expires >"), await hash(t), Date.now()).first() : null; }

async function auth(r, url, env) {
  const step = url.pathname.slice(6);
  if (step === "hevy") {
    if (url.origin !== env.ORIGIN) return go(env.ORIGIN + "/auth/hevy"); if (!env.HEVY_CLIENT_ID || !env.HEVY_CLIENT_SECRET ) return go("/?said=soon");
    const state = random(24); return go(`https://hevy.com/oauth/authorize?${new URLSearchParams({ client_id: env.HEVY_CLIENT_ID, redirect_uri: env.ORIGIN + "/auth/hevy/back", state })}`, crumb(STATE, state, 600));
  }
  if (step !== "hevy/back") return go("/"); const clear = crumb(STATE, "", 0); if (url.searchParams.get("error")) return go("/?said=declined", clear);
  const code = url.searchParams.get("code"), state = cookie(r, STATE); if (!code || !state || state !== url.searchParams.get("state")) return go("/?said=expired", clear); // began in another browser, or long ago
  const t = await tokens(env, { grant_type: "authorization_code", code }); if (!t) return go("/?said=expired", clear);
  const now = Date.now(), old = cookie(r, SESSION), key = random(32); await db(env, "INSERT INTO users (id) VALUES (?) ON CONFLICT (id) DO NOTHING", t.user_id).run();
  await patch(env, { id: t.user_id }, { ...(await kept(env, t)), name: String(t.username ?? "").slice(0, 60), seen: now });
  await env.DB.batch([db(env, "DELETE FROM sessions WHERE expires < ? OR hash = ?", now, old ? await hash(old) : ""), db(env, "DELETE FROM users WHERE seen < ?", now - 180 * DAY), db(env, "INSERT INTO sessions (hash, user_id, expires) VALUES (?, ?, ?)", await hash(key), t.user_id, now + 90 * DAY)]);
  return go("/", clear, crumb(SESSION, key, 90 * 86400), crumb("in", "1", 90 * 86400, true));
}
async function api(r, name, env) {
  const u = await who(r, env); if (name === "me" && r.method === "GET") { if (u) return json(show(u)); const x = json(null); for (const c of out()) x.headers.append("set-cookie", c); return x; }
  if (r.method !== "POST") return json({ error: "Not found" }, 404); if (r.headers.get("origin") !== env.ORIGIN) return json({ error: "Not allowed" }, 403); if (!u) throw new Halt("gone", "Connect Hevy first.", 401);
  const raw = await r.text(); if (raw.length > 40000) return json({ error: "Too large" }, 413); let b; try { b = JSON.parse(raw || "{}"); } catch { b = null; } if (!b || typeof b !== "object") throw new Halt("input", "That didn’t arrive whole. Try again.");
  const tz = zone(b.tz), now = async () => json(show(await userBy(env, u.id)));
  if (name === "look") return json(await look(env, u.id, tz)); if (name === "start") { await start(env, u, b); return now(); } if (name === "save") { await save(env, u, b); return json({ rev: u.rev + 1 }); }
  if (name === "sync") { const added = await sync(env, u.id, tz); return json({ added, ...show(await userBy(env, u.id)) }); }
  if (name === "feed") { const key = b.on ? u.feed || random(32) : null; await patch(env, u, { feed: key }); return json({ feed: key }); }
  if (name === "leave") { await forget(env, u.id); const x = json({}); for (const c of out()) x.headers.append("set-cookie", c); return x; }
  return json({ error: "Not found" }, 404);
}
const worker = {
  async fetch(r, env) {
    const url = new URL(r.url), path = url.pathname;
    try {
      if (path.startsWith("/auth/")) return await auth(r, url, env); if (path.startsWith("/api/")) return await api(r, path.slice(5), env); const f = /^\/cal\/([\w-]+)\.ics$/.exec(path); if (f) return await feed(env, f[1]);
      const page = await env.ASSETS.fetch(r), x = new Response(page.body, page); for (const [k, v] of Object.entries(SAFE)) x.headers.set(k, v);
      const kind = x.headers.get("content-type") || ""; if (/^text\/html/.test(kind)) { if (/\.\w+$/.test(path) && !/\.html$/.test(path)) return new Response("Not found", { status: 404, headers: { "cache-control": "no-store", ...SAFE } }); x.headers.set("cache-control", "no-cache"); } // pages are always asked for again, and a file that isn't here is never answered with a page
      else if (/^\/app\.\w{10}\.js$/.test(path)) x.headers.set("cache-control", "public, max-age=31536000, immutable"); return x;
    } catch (e) {
      if (path.startsWith("/auth/")) { if (!(e instanceof Halt)) console.error(path, e?.name); return go("/?said=later"); }
      if (e instanceof Halt) { const x = json({ error: e.message, kind: e.kind }, e.status); if (e.kind === "gone") for (const c of out()) x.headers.append("set-cookie", c); return x; }
      console.error(path, e?.message ?? "failed"); return json({ error: "That didn’t work. Nothing was changed.", kind: "later" }, 500);
    }
  },
};
if (typeof module !== "undefined") module.exports = worker;
