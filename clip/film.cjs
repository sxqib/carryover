/* The clip: the live screen redrawn at its own sizes and timings, worked by a pretend finger. 1080 x 1920, dark, 60 frames a second.
   node clip/film.cjs          every frame, then clip.mp4
   node clip/film.cjs 1.2 3    only those seconds, as sheet.png */
const C = require("@napi-rs/canvas"), fs = require("fs"), { execFileSync } = require("child_process"), dir = __dirname + "/"; global.Path2D = C.Path2D;
for (const w of [400, 500, 600, 700]) C.GlobalFonts.registerFromPath(`${dir}g${w}.ttf`, `G${w}`);
const Icons = require("../src/icons.js"), Plan = require("../src/plan.js");
const OW = 1080, OH = 1920, Z = 2.48, W = 393, PX = (OW - W * Z) / 2, PY = 416, END = 13.4, FPS = 60;
const mix = (a, b, k) => a + (b - a) * k, clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), part = (t, a, b) => clamp((t - a) / (b - a)), io = k => k * k * (3 - 2 * k);
/* The same curves the page hands to the browser. */
const bez = (x1, y1, x2, y2) => x => { if (x <= 0) return 0; if (x >= 1) return 1; let a = 0, b = 1, u = x; const f = (p, q, u) => 3 * u * (1 - u) * (1 - u) * p + 3 * u * u * (1 - u) * q + u * u * u; for (let i = 0; i < 24; i++) { u = (a + b) / 2; if (f(x1, x2, u) < x) a = u; else b = u; } return f(y1, y2, u); };
const OUT = bez(.22, .9, .24, 1), GLIDE = bez(.3, .7, .15, 1), SOFT = bez(.2, .9, .3, 1), EO = bez(0, 0, .58, 1);
const K = { ground: "#0E0F11", card: "#1B1C20", ink: "#F3F4F5", soft: "#A0A4AC", faint: "#4A4D55", rest: "#C6C9CF", plan: "#E1E3E6", pill: "#2A2C31", line: "rgba(255,255,255,.09)" };
const rgb = h => [1, 3, 5].map(n => parseInt(h.slice(n, n + 2), 16)), blend = (a, b, k) => `rgb(${rgb(a).map((v, n) => Math.round(v * k + rgb(b)[n] * (1 - k)))})`;

/* ---------- what happens, and when ---------- */
const S0 = Plan.sample(), T0 = S0.today, J = d => T0 - 14 + d, M = Plan.monthOf(T0), top = Plan.week(Plan.first(M));
const miss = Plan.miss(S0, Plan.next(S0).id).state, t1 = 2.15, moved = Plan.place(miss, Plan.on(miss, J(18)).id, J(16)).state, t2 = 6.1, did = Plan.finish(moved, Plan.next(moved).id).state, t3 = 9.0;
const drag = { id: Plan.on(miss, J(18)).id, a: 5.0, b: t2 };
const plans = [[0, S0], [t1, miss], [t2, moved], [t3, did]], planAt = t => plans.filter(p => p[0] <= t).pop()[1];
const says = [[0, "workouts left"], [t1, "1 moved to February"], [t1 + 3.2, "workouts left"], [t2, "Moved to Saturday 16"], [t3, "workouts left"]];
const picks = [[0, J(14)], [drag.a, J(18)], [t2, J(16)], [t3 - .85, J(15)]], pickAt = t => picks.filter(p => p[0] <= t).pop()[1];
const heads = [[0, "Missed leg day?"], [t1 + .15, "The rest of the month\nmakes room"], [4.75, "Or drag a workout\nto a better day"], [7.75, "Finished workouts\nfill in from Hevy"], [10.6, null]];
/* Where every workout is: a slide of 300 ms, each one setting off 18 ms after the one before. */
const runs = new Map(S0.items.map(i => [i.id, []]));
{ let n = 0; for (const i of miss.items) { const was = S0.items.find(o => o.id === i.id).day; if (was !== i.day) { const near = Plan.monthOf(was) === M || Plan.monthOf(i.day) === M; runs.get(i.id).push({ t: t1 + (near ? Math.min(180, n++ * 18) / 1000 : 0), from: was, to: i.day }); } } }
for (const i of moved.items) if (i.id !== drag.id && i.day !== miss.items.find(o => o.id === i.id).day) throw Error("the drag moves more than one workout"); // the film shows only one
runs.get(drag.id).push({ t: t2, from: J(16), to: J(16) });
const base = new Map(S0.items.map(i => [i.id, i.day]));
const placeOf = (id, t) => { let p = base.get(id); for (const r of runs.get(id)) if (t >= r.t) p = mix(r.from, r.to, GLIDE((t - r.t) / .3)); return p; };

/* ---------- the finger ---------- */
const cw = (W - 56) / 7, rh = cw + 6, X = D => 28 + (Plan.dow(D) + .5) * cw, Y = D => 180 + (Plan.week(D) - top + .5) * rh;
const ms = [265.8, 515], d18 = [X(J(18)), Y(J(18)) + 6], d16 = [X(J(16)) + 1, Y(J(16)) + 3], d15 = [X(J(15)), Y(J(15)) + 6];
const keys = [[1.15, 330, 640, 0], [1.85, ...ms, 0], [2.02, ...ms, 1], [t1, ...ms, 0], [2.6, 300, 600, 0], [4.35, 180, 560, 0], [4.8, ...d18, 0], [4.88, ...d18, 1], [5.12, d18[0] + 3, d18[1] - 2, 1], [5.72, ...d16, 1], [t2, ...d16, 0], [7.3, 330, 470, 0], [7.95, ...d15, 0], [8.08, ...d15, 1], [t3 - .85, ...d15, 0], [9.2, 300, 620, 0]];
const fing = t => { let i = 0; while (i < keys.length - 1 && keys[i + 1][0] <= t) i++; const a = keys[i], b = keys[Math.min(i + 1, keys.length - 1)], k = a === b ? 1 : io(part(t, a[0], b[0])); return [mix(a[1], b[1], k), mix(a[2], b[2], k), a[3]]; };
const seen = t => Math.max(part(t, 1.15, 1.4) * (1 - part(t, 2.45, 2.7)), part(t, 4.3, 4.55) * (1 - part(t, 6.35, 6.6)), part(t, 7.4, 7.65) * (1 - part(t, 8.35, 8.6)));

/* ---------- drawing ---------- */
const cv = C.createCanvas(OW, OH), c = cv.getContext("2d");
const text = (s, x, y, z, w, col, al = "left", ls = 0) => { c.font = `${z}px G${w}`; c.letterSpacing = ls + "px"; c.fillStyle = col; c.textAlign = al; c.fillText(s, x, y); const m = c.measureText(s).width; c.letterSpacing = "0px"; return m; };
const box = (x, y, w, h, r) => { c.beginPath(); c.roundRect(x, y, w, h, r); }, fade = (a, f) => { if (a <= .003) return; c.save(); c.globalAlpha *= Math.min(1, a); f(); c.restore(); };
const grad = (y, h, a, b) => { const g = c.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, a); g.addColorStop(1, b); return g; };
const fig = (k, x, y, z, col) => { c.save(); c.translate(x - z / 2, y - z / 2); c.scale(z / 32, z / 32); Icons.glyph(c, k, col); c.restore(); };
const stroke = (d, x, y, z, w, col, circles = []) => { c.save(); c.translate(x - z / 2, y - z / 2); c.scale(z / 24, z / 24); c.lineCap = c.lineJoin = "round"; c.lineWidth = w; c.strokeStyle = col; c.stroke(new C.Path2D(d)); for (const [a, b, r] of circles) { c.beginPath(); c.arc(a, b, r, 0, 7); c.stroke(); } c.restore(); };
/* A tile, or the round-cornered icon in the card. full: 0 planned, 1 done. */
function tile(k, x, y, w, h, r, full, zf, fy) {
  const [a, b] = Icons.INK[k]; box(x - w / 2, y - h / 2, w, h, r); c.fillStyle = grad(y - h / 2, h, blend(a, K.card, .3), blend(b, K.card, .26)); c.fill();
  if (full < 1) fade(1, () => fig(k, x, fy, zf, a)); fade(full, () => { box(x - w / 2, y - h / 2, w, h, r); c.fillStyle = grad(y - h / 2, h, a, b); c.fill(); fig(k, x, fy, zf, "#fff"); });
}
const dayTile = (k, x, y, full, s = 1) => { const h = rh - 4; c.save(); c.translate(x, y); c.scale(s, s); tile(k, 0, 0, cw - 4, h, 13, full, h * .52, -h / 2 + h * .45 + (h - h * .52) * 0 + h * .26 - 0); c.restore(); };
const sheet = (x, y, w, h, r) => { c.save(); c.shadowColor = "rgba(0,0,0,.5)"; c.shadowBlur = 40 * Z; c.shadowOffsetY = 16 * Z; box(x, y, w, h, r); c.fillStyle = K.card; c.fill(); c.restore(); c.strokeStyle = K.line; c.lineWidth = .5; box(x - .25, y - .25, w + .5, h + .5, r); c.stroke(); };
const disc = (x, y, s = 1) => { c.beginPath(); c.arc(x, y, 22 * s, 0, 7); c.fillStyle = K.card; c.fill(); c.strokeStyle = K.line; c.lineWidth = .5; c.stroke(); };
const press = (t, at) => mix(1, .93, SOFT(part(t, at - .13, at - .06)) * (1 - SOFT(part(t, at, at + .22)))), popAt = (t, at) => { const k = part(t, at, at + .28); return k <= 0 || k >= 1 ? 1 : k < .35 ? mix(1, 1.14, EO(k / .35)) : mix(1.14, 1, EO((k - .35) / .65)); };

function head(t) {
  const marks = plans.map(([at, s]) => [at, String(Plan.left(s, M))]).filter((m, i, a) => !i || a[i - 1][1] !== m[1]), i = marks.filter(m => m[0] <= t).length - 1, [at, v] = marks[i], k = i ? (t - at) / .3 : 1, x = 20 + 20.13;
  c.save(); c.beginPath(); c.rect(16, 14, 48, 80); c.clip(); const d = OUT(clamp(k));
  if (k < 1) fade(1 - d, () => text(marks[i - 1][1], x, 78 + 72 * d, 66, 600, K.ink, "center")); fade(k < 1 ? d : 1, () => text(v, x, 78 - 72 * (1 - d), 66, 600, K.ink, "center")); c.restore();
  const n = says.filter(m => m[0] <= t).length - 1, [ct, w] = says[n], a = n && t - ct < .27; if (a) fade(1 - EO(part(t, ct, ct + .12)), () => text(says[n - 1][1], 68.3, 70 - 6 * EO(part(t, ct, ct + .12)), 16, 400, K.soft)); const q = n ? OUT(part(t, ct + .05, ct + .27)) : 1; fade(q, () => text(w, 68.3, 70 + 6 * (1 - q), 16, 400, K.soft));
  if (t >= t1) { disc(303, 54); stroke("M8.5 4.5L4.5 8.5l4 4M5 8.5h9a5.5 5.5 0 0 1 0 11H9", 303, 54, 21, 1.8, K.ink); }
  disc(355, 54); stroke("M4 7.5h8M18 7.5h2M4 16.5h2M12 16.5h8", 355, 54, 21, 1.8, K.ink, [[15, 7.5, 2.8], [9, 16.5, 2.8]]);
}
function month(t) {
  const s = planAt(t), today = s.today, pick = pickAt(t), pt = picks.filter(p => p[0] <= t).pop()[0], old = picks.filter(p => p[0] < pt).pop()?.[1];
  sheet(16, 96, W - 32, 56 + 28 + 5 * rh + 14, 28);
  const m = text("January", 36, 132.6, 20, 600, K.ink, "left", -.2); text("2027", 36 + m + 5, 132.6, 20, 400, K.soft, "left", -.2);
  stroke("M14.5 5.5L8 12l6.5 6.5", 302.6, 126, 20, 2.1, K.soft); stroke("M9.5 5.5L16 12l-6.5 6.5", 347, 126, 20, 2.1, K.soft);
  ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].forEach((d, i) => { const now = i === Plan.dow(today); text(d, 28 + (i + .5) * cw, 165.2, 13, now ? 600 : 400, now ? K.ink : K.soft, "center"); });
  /* tiles, each cut at the ends of its row */
  for (let r = 0; r < 5; r++) {
    c.save(); c.beginPath(); c.rect(28, 180 + r * rh - 8, W - 56, rh + 16); c.clip(); const d0 = (top + r) * 7 - 3;
    for (const i of [...S0.items].reverse()) {
      const p = placeOf(i.id, t); if (p < d0 - 1 || p > d0 + 7) continue; if (i.id === drag.id && t >= drag.a + .12 && t < t2 + .23) continue;
      const mv = runs.get(i.id).filter(q => q.t <= t).pop(), now = s.items.find(o => o.id === i.id); let a = 1; if (mv) { const k = GLIDE((t - mv.t) / .3); if (Plan.monthOf(mv.to) !== M) a = 1 - k; else if (Plan.monthOf(mv.from) !== M) a = k; } else if (Plan.monthOf(p) !== M) a = 0; if (a <= .01) continue;
      const doneAt = i.id === Plan.next(moved).id ? t3 : -1, full = now.done ? (doneAt < 0 ? 1 : EO(part(t, doneAt, doneAt + .2))) : 0;
      const sc = i.id === Plan.next(S0).id ? popAt(t, t1) : i.id === drag.id ? popAt(t, t2 + .23) : 1;
      fade(a, () => dayTile(i.k, 28 + (p - d0 + .5) * cw, 180 + (r + .5) * rh, full, sc));
    }
    c.restore();
  }
  for (let D = top * 7 - 3; D < top * 7 + 32; D++) {
    const x = X(D), y0 = 180 + (Plan.week(D) - top) * rh, out = Plan.monthOf(D) !== M, i = !out && s.items.find(o => o.day === D), now = D === today, ring = D === pick ? (old == null ? 1 : part(t, pt, pt + .2)) : D === old ? 1 - part(t, pt, pt + .2) : 0;
    fade(ring, () => { box(x - cw / 2 + 2.75, y0 + 2.75, cw - 5.5, rh - 5.5, 12.25); c.strokeStyle = K.ink; c.lineWidth = 1.5; c.stroke(); box(x - cw / 2 + 4.25, y0 + 4.25, cw - 8.5, rh - 8.5, 10.75); c.strokeStyle = K.card; c.stroke(); });
    if (!i && !out && s.missed.includes(D) && D !== pick) { box(x - cw / 2 + 2.75, y0 + 2.75, cw - 5.5, rh - 5.5, 12.25); c.setLineDash([4.4, 3.6]); c.strokeStyle = K.faint; c.lineWidth = 1.5; c.stroke(); c.setLineDash([]); }
    const dn = i && i.done, col = out ? K.faint : dn ? "#fff" : now ? K.ink : i ? K.plan : D < today ? K.soft : K.rest; c.save(); if (dn) { c.shadowColor = "rgba(0,0,0,.22)"; c.shadowBlur = 1.5 * Z; c.shadowOffsetY = Z; }
    text(String(Plan.parts(D).d), x, y0 + rh * .11 + 12.6, 13, now ? 700 : dn ? 600 : 500, col, "center"); c.restore();
    if (now && !i) { c.beginPath(); c.arc(x, y0 + rh * .11 + 18, 2, 0, 7); c.fillStyle = K.ink; c.fill(); }
  }
}
const when = (D, today) => `${{ 0: "Today", 1: "Tomorrow" }[D - today] || Plan.DAYS[Plan.dow(D)]}, ${Plan.parts(D).d} Jan`;
/* The card under the month, as it stands for a plan and a day. */
function body(s, D, t) {
  const i = Plan.on(s, D), x0 = 32, y0 = 492.7, nx = Plan.next(s);
  if (i) tile(i.k, x0 + 22, y0 + 22, 44, 44, 13, 1, 37, y0 + 22); else { box(x0, y0, 44, 44, 13); c.fillStyle = grad(y0, 44, "#48494E", "#3B3D41"); c.fill(); fig("rest", x0 + 22, y0 + 22, 37, "#B4B9C0"); }
  text(i ? i.title : "Missed", 88, y0 + 19.6, 17, 600, K.ink, "left", -.17); text(when(D, s.today), 88, y0 + 37.4, 13, 400, K.soft);
  const pill = (w, r, l, sc = 1) => { c.save(); c.translate(r - w / 2, 515); c.scale(sc, sc); box(-w / 2, -20, w, 40, 20); c.fillStyle = K.pill; c.fill(); text(l, 0, 5.6, 16, 500, K.ink, "center"); c.restore(); }, tick = col => stroke("M4.8 12.96L10.08 18.24L19.68 6.72", 338.8, 514.8, 20, 3.12, col);
  if (!i) { pill(71.6, 360.8, "Add"); text("Upcoming", 32, 572.2, 16, 600, K.ink, "left", -.16); Plan.open(s).slice(0, 3).forEach((o, n) => { const y = 592 + n * 56; tile(o.k, 50, y + 18, 36, 36, 11, 0, 30.2, y + 18); text(o.title, 80, y + 14, 16, 500, K.ink); text(when(o.day, s.today), 80, y + 33.4, 13, 400, K.soft); }); return; }
  if (i.done) { c.beginPath(); c.arc(338.8, 514.8, 22, 0, 7); c.fillStyle = grad(492.8, 44, ...Icons.INK[i.k]); c.fill(); tick("#fff"); }
  else if (i.id === nx.id) { const sc = 1; c.save(); c.translate(338.8, 514.8); c.scale(sc, sc); c.translate(-338.8, -514.8); c.beginPath(); c.arc(338.8, 514.8, 22, 0, 7); c.fillStyle = K.ink; c.fill(); tick(K.card); c.restore(); pill(D <= s.today ? 86 : 72, 308.8, D <= s.today ? "Missed" : "Skip", press(t, t1)); } else pill(72, 360.8, "Skip");
  const last = !i.done && s.items.filter(o => o.done && o.day < D && o.title === i.title).pop(); let y = 545;
  i.ex.forEach((e, n) => { const w = last && last.ex.find(o => o[0] === e[0]), note = w && (w[1] !== e[1] || w[2] !== e[2]) ? `Last ${w[1]}, ${w[2]}` : ""; if (n) { c.fillStyle = K.line; c.fillRect(32, y, W - 64, 1); y += 1; } y += 9; text(e[0], 32, y + 17.6, 16, 400, K.ink); text(e[1], 280.8, y + 17.6, 16, 400, K.soft, "right"); text(e[2], 360.8, y + 17.6, 16, 500, K.ink, "right"); y += 24; if (note) { text(note, 32, y + 13.2, 13, 400, K.soft); y += 18.2; } y += 9; });
}
const cards = [[0, S0, J(14)], [t1, miss, J(14)], [drag.a, miss, J(18)], [t2, moved, J(16)], [t3 - .85, moved, J(15)], [t3, did, J(15)]];
const tall = [286, 284, 212, 212, 286, 286];
function day(t) {
  const n = cards.filter(q => q[0] <= t).length - 1, [at, s, D] = cards[n], same = n && Plan.on(cards[n - 1][1], cards[n - 1][2])?.id === Plan.on(s, D)?.id && Plan.on(s, D); sheet(16, 476.7, W - 32, tall[n], 26);
  if (n && !same && t - at < .23) { fade(1 - EO(part(t, at, at + .1)), () => body(cards[n - 1][1], cards[n - 1][2], t)); fade(OUT(part(t, at + .03, at + .23)), () => body(s, D, t)); } else body(s, D, t);
}
function hand(t) {
  const [x, y, d] = fing(t);
  if (t >= drag.a + .12 && t < t2 + .23) { // the lifted tile, 14 px above the finger and a little larger, then its landing
    const up = SOFT(part(t, drag.a + .12, drag.a + .3)), l = OUT(part(t, t2, t2 + .23)), k = up * (1 - l), gx = x - 0, gy = y - 6, px = mix(gx, X(J(16)), l), py = mix(gy, Y(J(16)), l), vx = fing(t + .02)[0] - fing(t - .02)[0], tilt = clamp(vx * .9, -10, 10) * k;
    c.save(); c.translate(px, py - 14 * k); c.scale(1 + .12 * k, 1 + .12 * k); c.rotate(tilt * Math.PI / 180); c.save(); c.shadowColor = `rgba(0,0,0,${.6 * k})`; c.shadowBlur = 24 * Z; c.shadowOffsetY = 12 * Z; box(-cw / 2 + 2, -rh / 2 + 2, cw - 4, rh - 4, 13); c.fillStyle = K.card; c.fill(); c.restore();
    dayTile("shoulders", 0, 0, 0); const col = Math.floor((px - 28) / cw), row = Math.floor((py - 180) / rh); text(String(Plan.parts((top + row) * 7 - 3 + col).d), 0, -rh / 2 + rh * .11 + 12.6, 13, 500, K.ink, "center"); c.restore();
  }
  hand.p = (hand.p ?? 1) + ((d ? .8 : 1) - (hand.p ?? 1)) * .3;
  fade(seen(t), () => { c.translate(x, y); c.scale(hand.p, hand.p); c.shadowColor = "rgba(0,0,0,.45)"; c.shadowBlur = 10 * Z; c.shadowOffsetY = 3 * Z; c.beginPath(); c.arc(0, 0, 16, 0, 7); c.fillStyle = "rgba(255,255,255,.34)"; c.fill(); c.shadowColor = "transparent"; c.strokeStyle = "rgba(255,255,255,.85)"; c.lineWidth = 1.4; c.stroke(); });
}
/* The words above. One idea at a time, and the old line has gone before the new one comes. */
function words(t) {
  const n = heads.filter(h => h[0] <= t).length - 1, [at, s] = heads[n], was = n && heads[n - 1][1], o = n ? EO(part(t, at - .0, at + .16)) : 1, i = n ? OUT(part(t, at + .14, at + .5)) : 1;
  const put = (s, dy) => { const l = s.split("\n"); l.forEach((q, j) => text(q, OW / 2, 250 + dy + (j - (l.length - 1) / 2) * 92 + 26, 78, 600, K.ink, "center", -1.6)); };
  if (was && o < 1) fade(1 - o, () => put(was, -14 * o));
  if (s) fade(i, () => put(s, 22 * (1 - i))); else fade(i, () => { text("Carryover", OW / 2, 236 + 22 * (1 - i), 118, 600, K.ink, "center", -3.4); text("carryover.sxqib.com", OW / 2, 326 + 22 * (1 - i), 50, 500, K.soft, "center", -.6); });
}
function frame(t) {
  c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = K.ground; c.fillRect(0, 0, OW, OH); words(t);
  c.save(); c.translate(PX, PY); c.scale(Z, Z); head(t); month(t); day(t); hand(t); c.restore();
  const g = c.createLinearGradient(0, OH - 150, 0, OH); g.addColorStop(0, "rgba(14,15,17,0)"); g.addColorStop(1, K.ground); c.fillStyle = g; c.fillRect(0, OH - 150, OW, 150);
}
const only = process.argv.slice(2).map(Number); fs.rmSync("fr", { recursive: true, force: true }); fs.mkdirSync("fr"); let n = 0;
if (only.length) { only.forEach(t => { hand.p = fing(t)[2] ? .8 : 1; frame(t); fs.writeFileSync(`fr/${String(n++).padStart(4, "0")}.png`, cv.toBuffer("image/png")); }); execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-i", "fr/%04d.png", "-vf", `scale=432:-1,tile=${Math.min(4, n)}x${Math.ceil(n / 4)}:padding=8`, "-frames:v", "1", "sheet.png"]); }
else { for (let f = 0; f < END * FPS; f++) { frame(f / FPS); fs.writeFileSync(`fr/${String(f).padStart(4, "0")}.jpg`, cv.toBuffer("image/jpeg", 97)); } execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-framerate", "60", "-i", "fr/%04d.jpg", "-c:v", "libx264", "-preset", "slow", "-crf", "16", "-pix_fmt", "yuv420p", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-vf", "scale=out_color_matrix=bt709:out_range=tv", "-movflags", "+faststart", "clip.mp4"]); }
