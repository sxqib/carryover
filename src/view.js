/* The screen. Every icon, date and digit is an ordinary element. Whatever moves, moves by transform and opacity alone and is handed to the
   browser as one finished animation, so the graphics chip plays it and the script has nothing to do while it runs. Months roll by the
   browser's own scrolling, and the rows near the edges turn away like a drum. A finger is followed straight from its event. */
{
  const $ = id => document.getElementById(id), root = document.documentElement, wrap = $("wrap"), roll = $("roll");
  const calm = matchMedia("(prefers-reduced-motion: reduce)"), night = matchMedia("(prefers-color-scheme: dark)");
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), esc = s => String(s).replace(/[&<>"']/g, m => `&#${m.charCodeAt(0)};`);
  /* Curves stay between 0 and 1: older Safaris give anything springier back to the script thread. */
  const OUT = "cubic-bezier(.22,.9,.24,1)", GLIDE = "cubic-bezier(.3,.7,.15,1)", T = { slide: 300, step: 18, wave: 180, land: 230, digit: 300, sheet: 380 };
  const BACK = 6, AHEAD = 6, COUNT = BACK + AHEAD + 1; // months kept on either side of today

  let bent = [], S = window.START || Plan.sample(), past = [], live = false, month = Plan.monthOf(S.today), M0 = month - BACK, pages = [], note = 0, said = "", pick = S.today, held = null;
  const topOf = M => Plan.week(Plan.first(M)), rowsOf = M => Math.max(5, Plan.week(Plan.first(M + 1) - 1) - topOf(M) + 1), itemOf = id => S.items.find(i => i.id === id);
  const still = () => document.hidden || !live, date = D => `${Plan.say(D)} ${Plan.MONTHS[Plan.parts(D).m]}`, near = D => ({ 0: "Today", 1: "Tomorrow", [-1]: "Yesterday" })[D - S.today];

  /* One animation. People who ask for less motion get the fades and none of the travel. `then` always runs. */
  function play(el, frames, o, then) {
    if (still() || !el.animate || (calm.matches && !frames.some(f => "opacity" in f))) { then?.(); return null; }
    if (calm.matches) frames = frames.filter(f => "opacity" in f).map(({ opacity, offset }) => offset == null ? { opacity } : { opacity, offset });
    const a = el.animate(frames, { easing: OUT, fill: "backwards", ...o }); if (then) a.onfinish = then; return a;
  }
  const part = a => a && a.playState !== "finished" && a.playState !== "idle" ? a.effect.getComputedTiming().progress ?? 0 : 1;
  const pop = el => play(el, [{ transform: "scale(1)" }, { transform: "scale(1.14)", offset: .35 }, { transform: "scale(1)" }], { duration: 280, easing: "ease-out" });

  /* ---------- the icons, as pictures: drawn once by the browser and shared by every copy ---------- */
  {
    const draw = (k, col) => Icons.SET[k].map(p => p.f ? `<path d="${p.f}" fill="${col}"/>` : p.s ? `<path d="${p.s}" fill="none" stroke="${col}" stroke-width="${p.w}" stroke-linecap="round" stroke-linejoin="round"/>` : p.ring ? `<circle cx="${p.ring[0]}" cy="${p.ring[1]}" r="${p.ring[2]}" fill="none" stroke="${col}" stroke-width="${p.w}"/>` : `<circle cx="${p.dot[0]}" cy="${p.dot[1]}" r="${p.dot[2]}" fill="${col}"/>`).join("");
    const rgb = h => [1, 3, 5].map(n => parseInt(h.slice(n, n + 2), 16)), hex = c => "#" + c.map(v => Math.round(v).toString(16).padStart(2, "0")).join(""), mix = (a, b, k) => hex(rgb(a).map((v, n) => v * k + rgb(b)[n] * (1 - k)));
    const fig = (k, col) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="96" height="96">${draw(k, col)}</svg>`)}")`; let css = "";
    /* A soft light from the top: faint while a workout is planned, full once it is done. */
    const light = (a, b) => `linear-gradient(${a},${b})`;
    for (const k of Icons.KINDS) { const [a, b] = Icons.INK[k]; css += `.k-${k}{--tint:${light(mix(a, "#ffffff", .2), mix(b, "#ffffff", .14))};--fig:${fig(k, b)};--deep:${light(a, b)};--lit:${fig(k, "#ffffff")}}.night .k-${k}{--tint:${light(mix(a, "#1B1C20", .3), mix(b, "#1B1C20", .26))};--fig:${fig(k, a)}}`; }
    const st = document.createElement("style"); st.textContent = css; document.head.append(st);
  }
  const pic = (k, cls = "") => `<b class="ic k-${k} ${cls}"><i></i></b>`, icon = i => { const e = document.createElement("span"); e.className = "sp"; e.innerHTML = pic(i.k); return e; };

  const CHECK = '<svg viewBox="0 0 10 10"><path d="M2 5.4L4.2 7.6L8.2 2.8"/></svg>';

  /* ---------- the drum of months ---------- */
  const pageOf = M => pages[M - M0], close = p => Math.abs(p.M - month) < 2;
  function build() {
    pages = Array.from({ length: COUNT }, (_, n) => { const M = M0 + n, el = document.createElement("section"); el.className = "paper off"; el.style.setProperty("--n", rowsOf(M)); return { M, el, top: topOf(M), n: rowsOf(M), cells: new Map(), lanes: [], rows: [], icons: new Map() }; });
    roll.replaceChildren(...pages.map(p => p.el)); bent = []; ready();
  }
  /* A month's rows, made when it is about to be seen. A row is the dates and, under them, a lane for the tiles, so a moving tile repaints no date. */
  function fill(pg) {
    pg.ready = true; const q = Plan.title(pg.M), rows = [...Array(pg.n).keys()].map(r => pg.top + r), days = [0, 1, 2, 3, 4, 5, 6];
    pg.el.setAttribute("aria-label", `${q.name} ${q.year}`);
    pg.el.innerHTML = rows.map(r => `<div class="week">${days.map(c => { const D = r * 7 + c - 3, n = Plan.parts(D).d; return Plan.monthOf(D) === pg.M ? `<button class="day" data-d="${D}"><em>${n}</em></button>` : `<span class="day out" aria-hidden="true"><em>${n}</em></span>`; }).join("")}<div class="ln"></div></div>`).join("");
    pg.rows = [...pg.el.children]; pg.lanes = [...pg.el.querySelectorAll(".ln")]; pg.el.querySelectorAll("[data-d]").forEach(b => pg.cells.set(+b.dataset.d, b)); paint(pg);
  }
  /* Only the month on screen and the ones on either side exist for the browser. The rest are empty boxes that keep the length. */
  function ready() { for (const p of pages) { const on = close(p), was = p.on; p.on = on; if (on && !p.ready) fill(p); else if (on && !was) paint(p); if (on === !was) p.el.classList.toggle("off", !on); const cur = p.M === month; p.el.toggleAttribute("inert", !cur); p.el.setAttribute("aria-hidden", String(!cur)); } $("prev").disabled = month === M0; $("next").disabled = month === M0 + COUNT - 1; }

  /* ---------- icons ---------- */
  const at = r => r.a ? r.from + (r.p - r.from) * part(r.a) : r.p, col = c => `${c * 100 / 7}%`; // where it is right now, in days
  function clear(r) { r.a?.cancel(); r.a = null; r.extra?.forEach(e => e.remove()); r.extra = null; }
  function settle(pg, r) { clear(r); if (Plan.monthOf(r.p) !== pg.M) { r.el.remove(); pg.icons.delete(r.id); return; } const lane = pg.lanes[Plan.week(r.p) - pg.top]; r.el.style.left = col(Plan.dow(r.p)); if (r.el.parentNode !== lane) lane.append(r.el); }
  /* Slide along the week. Past Sunday an icon leaves at the edge and comes in on Monday a row down, so each row it touches gets a copy
     and all of them run the same animation. One that comes from or goes to another month fades at the border. */
  function slide(pg, r, to, delay) {
    const from = at(r), out = Plan.monthOf(to) !== pg.M, fresh = Plan.monthOf(Math.round(from)) !== pg.M;
    if (calm.matches && !still()) { const old = r.el.parentNode && r.el.cloneNode(true); if (old) { r.el.parentNode.append(old); play(old, [{ opacity: 1 }, { opacity: 0 }], { duration: 140, fill: "both" }, () => old.remove()); } clear(r); r.p = to; settle(pg, r); play(r.b, [{ opacity: 0 }, { opacity: 1 }], { duration: 220, delay: 60 }); return; }
    clear(r); r.p = to; const a = Math.min(from, to) - .5, b = Math.max(from, to) + .5, mine = Plan.week(to) - pg.top, extra = []; let lead = null; const o = { duration: T.slide, delay, easing: GLIDE, fill: "both" };
    pg.lanes.forEach((lane, n) => {
      const d0 = (pg.top + n) * 7 - 3; if (d0 - .5 > b || d0 + 6.5 < a) return; const own = n === mine, base = own ? to : clamp(Math.round(from), d0, d0 + 6), el = own ? r.el : r.el.cloneNode(true);
      el.style.left = col(base - d0); if (el.parentNode !== lane) lane.append(el); if (!own) extra.push(el); const f = x => `translate3d(${Math.round((x - base) * 1e4) / 100}%,0,0)`;
      const an = play(el, [{ transform: f(from), ...(fresh || out ? { opacity: fresh ? 0 : 1 } : {}) }, { transform: f(to), ...(fresh || out ? { opacity: out ? 0 : 1 } : {}) }], o); lead ||= an;
    });
    if (mine < 0 || mine >= pg.n) r.el.remove(); r.extra = extra; r.from = from; r.a = lead; if (lead) lead.onfinish = () => { if (r.a === lead) { r.a = null; settle(pg, r); } }; else settle(pg, r);
  }
  /* Bring one month in line with the plan. In a push the icons set off one after another, in the order of their days. */
  function paint(pg, o = {}) {
    if (!pg.ready) return; const move = o.move && pg.M === month, has = new Set(); let n = 0; const wait = () => o.wave ? Math.min(T.wave, n++ * T.step) : 0;
    for (const i of S.items) {
      const inside = Plan.monthOf(i.day) === pg.M; let r = pg.icons.get(i.id); if (!r && !inside) continue; has.add(i.id);
      if (!r) { r = { id: i.id, el: icon(i), p: i.day, k: i.k }; r.b = r.el.firstChild; pg.icons.set(i.id, r); if (move && o.was?.has(i.id) && o.was.get(i.id) !== i.day) { r.p = o.was.get(i.id); slide(pg, r, i.day, wait()); } else settle(pg, r); }
      else if (r.p !== i.day) { if (move && i.id !== held) slide(pg, r, i.day, wait()); else { r.p = i.day; settle(pg, r); } }
      if (r.k !== i.k) { r.b.className = "ic k-" + i.k; r.k = i.k; r.done = null; } if (r.done !== !!i.done) { r.done = !!i.done; r.b.classList.toggle("done", r.done); }
      r.el.style.visibility = i.id === held ? "hidden" : "";
    }
    for (const [id, r] of pg.icons) if (!has.has(id) && !r.a) { clear(r); r.el.remove(); pg.icons.delete(id); }
    label(pg);
  }
  /* What each day says and how it looks. Only what changed is written. */
  function label(pg) {
    const by = new Map(S.items.map(i => [i.day, i]));
    for (const [D, b] of pg.cells) {
      const i = by.get(D), miss = !i && S.missed.includes(D), key = [i ? i.title + i.k + !!i.done : "", D - S.today, D === pick, miss].join(); if (b.key === key) continue; b.key = key; const c = b.classList;
      c.toggle("open", !!i && !i.done); c.toggle("full", !!i?.done); c.toggle("today", D === S.today); c.toggle("gone", D < S.today); c.toggle("sel", D === pick); c.toggle("miss", miss);
      b.setAttribute("aria-pressed", String(D === pick)); b.setAttribute("aria-label", `${date(D)}, ${i ? i.title + (i.done ? ", done" : ", planned") : miss ? "missed" : "free"}${D === S.today ? ", today" : ""}`);
    }
  }
  const labels = () => { for (const p of pages) if (p.on) label(p); };
  /* Show a new plan everywhere. Only the month on screen moves; the others are simply right when they come into view. */
  function show(next, o = {}) { const was = new Map(S.items.map(i => [i.id, i.day])); S = next; title(); paint(pageOf(month), { ...o, was, move: true }); const rest = () => { for (const p of pages) if (p.on && p.M !== month) paint(p); }; clearTimeout(show.t); if (still()) rest(); else show.t = setTimeout(rest, 520); count(); if (!g) refresh(); }

  /* ---------- the number and the line beside it ---------- */
  const num = { v: "", slots: [] };
  function figure() { const n = Plan.left(S, month); if (n || month >= Plan.monthOf(S.today)) return [n, `${n === 1 ? "workout" : "workouts"} left`]; const d = S.items.filter(i => i.done && Plan.monthOf(i.day) === month).length; return [d, `${d === 1 ? "workout" : "workouts"} done`]; }
  function count() { wrap.classList.toggle("blank", !S.items.length);
    const v = String(figure()[0]); if (v === num.v) return; const down = +v < +num.v ? -1 : 1, first = !num.v, box = $("num"), was = num.v.length; num.v = v; const n = Math.max(v.length, num.slots.length);
    for (let k = 0; k < n; k++) {
      let s = num.slots[k]; const c = v[k]; if (c == null) { s.el.remove(); continue; } if (s && s.c === c) continue; if (!s) { s = num.slots[k] = { el: document.createElement("span") }; box.append(s.el); }
      const old = s.el.lastElementChild, e = document.createElement("b"); e.textContent = s.c = c; [...s.el.children].forEach(x => { if (x !== old) x.remove(); }); s.el.append(e); if (first) { old?.remove(); continue; } const o = { duration: T.digit, delay: k * 30 };
      if (old) play(old, [{ transform: "none", opacity: 1 }, { transform: `translate3d(0,${-down * 90}%,0)`, opacity: 0 }], { ...o, fill: "both" }, () => old.remove()); play(e, [{ transform: `translate3d(0,${down * 90}%,0)`, opacity: 0 }, { transform: "none", opacity: 1 }], o);
    }
    num.slots.length = v.length; if (!first && was !== v.length) play($("cap"), [{ transform: `translate3d(${(was - v.length) * 40}px,0,0)` }, { transform: "none" }], { duration: T.digit }); voice();
  }
  /* The old words leave as the new ones arrive. */
  function caption(s) {
    if (s === said) return; said = s; const box = $("cap"), was = box.lastElementChild, el = document.createElement("span"); el.textContent = s; [...box.children].forEach(e => { if (e !== was) e.remove(); }); box.append(el); voice(); if (!was) return;
    play(was, [{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translate3d(0,-6px,0)" }], { duration: 120, easing: "ease-out", fill: "both" }, () => was.remove()); play(el, [{ opacity: 0, transform: "translate3d(0,6px,0)" }, { opacity: 1, transform: "none" }], { duration: 220, delay: 50 });
  }
  function voice() { clearTimeout(voice.t); voice.t = setTimeout(() => { const s = `${num.v} ${figure()[1]} in ${Plan.title(month).name}${said === figure()[1] ? "" : ". " + said}`; if ($("live").textContent !== s) $("live").textContent = s; }, 30); }
  function tell(s) { clearTimeout(note); caption(s[0].toUpperCase() + s.slice(1)); note = setTimeout(quiet, 3200); }
  function quiet() { clearTimeout(note); note = 0; caption(figure()[1]); }

  /* Swap what a box says: the old words leave over the new ones. */
  function swap(box, html, dx, dy, ms) {
    const was = box.lastElementChild, el = document.createElement("div"); el.innerHTML = html; [...box.children].forEach(e => { if (e !== was) e.remove(); }); box.append(el); if (!was) return el; was.classList.add("old"); was.setAttribute("aria-hidden", "true"); was.setAttribute("inert", "");
    play(was, [{ opacity: 1, transform: "none" }, { opacity: 0, transform: `translate3d(${-dx}px,${-dy}px,0)` }], { duration: ms * .5, easing: "ease-out", fill: "both" }, () => was.remove()); play(el, [{ opacity: 0, transform: `translate3d(${dx}px,${dy}px,0)` }, { opacity: 1, transform: "none" }], { duration: ms, delay: ms * .15 }); return el;
  }
  function title(dir = 1) { [...document.querySelector(".dows").children].forEach((e, d) => e.classList.toggle("now", month === Plan.monthOf(S.today) && d === Plan.dow(S.today))); const q = Plan.title(month), s = q.name + q.year, box = $("mon"); if (box.s === s) return; box.s = s; swap(box, `${q.name} <span>${q.year}</span>`, 0, 10 * dir, 200); }

  /* ---------- sheets: they grow from the bottom, follow a finger down, and go when let go ---------- */
  const wide = () => innerWidth >= 820, down = d => wide() ? "translate3d(0,24px,0) scale(.97)" : "translate3d(0,102%,0)";
  function up(d) {
    if (d.open && !d.leaving) return; d.leaving?.(); d.style.transform = ""; d.showModal(); d.scrollTop = 0; veil(d, 0, 1, T.sheet);
    play(d, [{ transform: down(d), opacity: wide() || calm.matches ? 0 : 1 }, { transform: "none", opacity: 1 }], { duration: calm.matches ? 180 : T.sheet });
  }
  function veil(d, a, b, ms) { d.veil?.cancel(); d.veil = null; if (still() || !d.animate) return; try { d.veil = d.animate([{ opacity: a }, { opacity: b }], { duration: ms, fill: "both", pseudoElement: "::backdrop" }); } catch {} }
  function away(d) {
    if (!d.open || d.leaving) return; let a = null; const end = () => { if (d.leaving !== end) return; d.leaving = null; if (d.open) d.close(); d.style.transform = ""; a?.cancel(); d.veil?.cancel(); d.veil = null; }; d.leaving = end; veil(d, 1, 0, 200);
    a = play(d, [{ transform: d.style.transform || "none", opacity: 1 }, { transform: down(d), opacity: calm.matches || wide() ? 0 : 1 }], { duration: 220, fill: "both", easing: "cubic-bezier(.4,.1,.6,1)" }, end);
  }
  function sheet(d, stays) {
    d.addEventListener("cancel", e => { e.preventDefault(); if (!stays?.()) away(d); }); d.addEventListener("click", e => { const b = d.getBoundingClientRect(), off = e.target === d && (e.clientY < b.top || e.clientY > b.bottom || e.clientX < b.left || e.clientX > b.right); if ((off && !stays?.()) || e.target.closest?.("[data-close]")) away(d); });
    let t = null; d.addEventListener("touchstart", e => { t = e.touches.length === 1 && !stays?.() && !wide() ? { x: e.touches[0].clientX, y: e.touches[0].clientY, at: e.timeStamp, v: 0 } : null; }, { passive: true });
    d.addEventListener("touchmove", e => {
      if (!t) return; const x = e.touches[0].clientX - t.x, y = e.touches[0].clientY - t.y; if (!t.on) { if (Math.abs(y) < 5 && Math.abs(x) < 5) return; if (y <= 0 || Math.abs(x) > y || d.scrollTop > 0) { t = null; return; } t.on = true; t.y += y; t.last = 0; return e.preventDefault(); }
      e.preventDefault(); const dt = Math.max(1, e.timeStamp - t.at); t.v = t.v * .5 + (y - t.last) / dt * .5; t.last = y; t.at = e.timeStamp; d.style.transform = `translate3d(0,${Math.max(0, y)}px,0)`;
    }, { passive: false });
    const end = () => { if (!t?.on) { t = null; return; } const { last, v } = t; t = null; if (v > .45 || last > d.offsetHeight * .35) return away(d); const from = d.style.transform; d.style.transform = ""; play(d, [{ transform: from }, { transform: "none" }], { duration: 260 }); }; d.addEventListener("touchend", end); d.addEventListener("touchcancel", end);
  }
  window.sheets = { up, away, sheet };

  /* ---------- the day card ---------- */
  const box = $("day"); let card = null, adding = null;
  const kilos = e => parseFloat(e?.[2]) || 0, unitOf = s => /[a-z]+$/.exec(s)?.[0] || "", same = (a, b) => a[1] === b[1] && a[2] === b[2];
  /* The same workout, the last time it was done before this day. */
  const before = i => S.items.filter(o => o.done && o.day < i.day && o.id !== i.id && (i.r ? o.r === i.r : o.title === i.title)).sort((a, b) => b.day - a.day)[0];
  /* Heavier than every other time in the weeks that are kept. It needs two earlier times to mean anything. */
  const best = (i, e) => { const kg = kilos(e), was = S.items.filter(o => o.done && o.day < i.day).flatMap(o => o.ex || []).filter(o => o[0] === e[0]).map(kilos); return kg > 0 && was.length > 1 && was.every(w => w < kg); };
  function content() {
    const when = D => { const p = Plan.parts(D); return `${near(D) || Plan.DAYS[Plan.dow(D)]}, ${p.d} ${Plan.MONTHS[p.m].slice(0, 3)}`; }, D = pick, i = Plan.on(S, D), sub = when(D), nx = Plan.next(S), last = i && !i.done && before(i), list = (ex, notes) => `<ul class="ex${ex.some(e => e[2]) ? "" : " bare"}">${ex.map(e => { const [, name, gear] = /^(.*\S)\s*\(([^()]+)\)$/.exec(e[0]) || [0, e[0]], { mark = "", note } = notes(e), l = [gear, note].filter(Boolean); return `<li><span>${esc(name)}${mark}${l.length ? `<small>${l.map(s => `<i>${esc(s)}</i>`).join("")}</small>` : ""}</span><span>${esc(e[1])}</span><b>${esc(e[2])}</b></li>`; }).join("")}</ul>`; let body = "", acts = "", name = i ? i.title : S.missed.includes(D) ? "Missed" : "Rest day";
    if (!i) {
      const seen = new Set(), put = D < S.today ? [] : Plan.open(S).filter(o => { const k = o.r || o.title; return !seen.has(k) && seen.add(k); }).slice(0, 6);
      if (put.length && adding === D) body = `<div class="picks">${put.map(o => `<button class="row tap" data-put="${o.id}">${pic(o.k, "done")}<strong>${esc(o.title)}</strong><svg viewBox="0 0 24 24"><path d="M12 6v12M6 12h12"/></svg></button>`).join("")}</div>`; else {
        if (put.length) acts = '<button class="pill tap" data-act="add">Add</button>'; const soon = Plan.open(S).slice(0, 3);
        if (soon.length) body = `<h3>Upcoming</h3><div class="soon">${soon.map(o => `<button class="row tap" data-go="${o.day}">${pic(o.k)}<span>${esc(o.title)}<small>${when(o.day)}</small></span></button>`).join("")}</div>`;
      }
    } else if (i.done) {
      const facts = [i.min && [i.min >= 60 ? `${Math.floor(i.min / 60)} h ${i.min % 60 ? i.min % 60 + " min" : ""}`.trim() : `${i.min} min`, "time"], i.vol && [`${Math.round(i.vol).toLocaleString("en")} ${unitOf((i.ex || []).map(e => e[2]).find(w => parseFloat(w)) || "")}`.trim(), "lifted"]].filter(Boolean);
      body = `${facts.length ? `<dl>${facts.map(([v, k]) => `<div><dd>${v}</dd><dt>${k}</dt></div>`).join("")}</dl>` : ""}${list(i.ex || [], e => ({ mark: best(i, e) ? "<mark>10-week best</mark>" : "", note: e[3] }))}`; acts = `<b class="did k-${i.k}">${CHECK}</b>`;
    } else {
      body = list(i.ex || [], e => { const w = last && last.ex?.find(o => o[0] === e[0]); return { note: w && !same(w, e) ? `Last ${[w[1], w[2]].filter(Boolean).join(", ")}` : "" }; });
      acts = `<button class="pill tap" data-act="miss">${i.id === nx.id && D <= S.today ? "Missed" : "Skip"}</button>${i.id === nx.id ? `<button class="did tap" data-act="done" aria-label="Mark done">${CHECK}</button>` : ""}`;
    }
    return { id: i?.id, k: i?.k, html: `<header>${pic(i ? i.k : "rest", i ? "big done" : "big")}<div><h2>${esc(name)}</h2><p>${sub}</p></div>${acts}</header>${body}` };
  }
  function refresh() {
    const c = content(); if (card?.html === c.html) return; const same = card && card.id != null && card.id === c.id; card = c;
    if (same) { const el = box.lastElementChild; el.innerHTML = c.html; } else { hold(); swap(box, c.html, 0, 0, 200); }
  }
  /* A shorter card must not pull the page out from under the finger. */
  const hold = () => { wrap.style.minHeight = scrollY > 0 ? Math.ceil(scrollY + innerHeight) + "px" : ""; };
  function choose(D) { if (D === pick) return; pick = D; adding = null; labels(); refresh(); }
  box.addEventListener("click", e => {
    const b = e.target.closest("button"), i = b && Plan.on(S, pick); if (!b) return; if (b.dataset.put) return put(+b.dataset.put, pick); if (b.dataset.go) { const D = +b.dataset.go; choose(D); return go(Plan.monthOf(D)); }
    ({ add: () => { adding = pick; refresh(); box.querySelector("[data-put]")?.focus({ preventScroll: true }); }, done: () => done(i?.id), miss: () => miss(i?.id) })[b.dataset.act]?.();
  });

  /* ---------- acting on the plan ---------- */
  const changed = () => { $("undo").hidden = !past.length; setTimeout(() => window.onplan?.(S), 0); };
  function commit(r, words, o = {}) { past.push(S); if (past.length > 60) past.shift(); adding = null; show(r.state, o); if (words) tell(words); else quiet(); changed(); }
  const fits = (r, was) => { const n = r.moves.length, out = was - Plan.left(r.state, month); return out > 0 ? `${out} moved to ${Plan.title(month + 1).name}` : n > 1 ? "everything still fits" : `moved to ${Plan.say(r.moves[0].now)}`; };
  const bump = id => { const r = pageOf(month)?.icons.get(id); if (r) pop(r.b); };
  function miss(id = (Plan.on(S, pick) || Plan.next(S))?.id) { const i = itemOf(id); if (!i || i.done) return; const was = Plan.left(S, month), r = Plan.miss(S, id); commit(r, fits(r, was), { wave: true }); bump(id); }
  function done(id = Plan.next(S)?.id) {
    const i = itemOf(id); if (!i || i.done) return; if (Plan.next(S).id !== id) return tell(`${Plan.next(S).title} comes first`);
    if (S.live && i.day > S.today && S.items.some(o => o.done && o.day === S.today)) return tell("today already has a workout"); commit(Plan.finish(S, id), null); bump(id); choose(itemOf(id).day);
  }
  function undo() { const p = past.pop(); if (!p) return; show(p); quiet(); changed(); }
  function setDays(usual, spare) { const r = Plan.setDays(S, usual, spare), n = r.moves.filter(m => Plan.monthOf(m.was) === month || Plan.monthOf(m.now) === month).length; commit(r, n ? `${n} moved` : null); }
  function put(id, D) { const was = Plan.left(S, month), r = Plan.place(S, id, D); if (!r.moves.length) return r.why ? tell(r.why) : undefined; commit(r, r.why || fits(r, was)); bump(id); }
  /* News from outside: the plan as it is now, with everything gliding to its place. There is nothing of the person's to undo in it. */
  function sync(s, words) { const had = new Set(S.items.map(i => i.id)); past = []; $("undo").hidden = true; show(s); arrive(s.items.filter(i => !had.has(i.id))); if (words) tell(words); else if (!note) quiet(); }
  /* A new morning: the days that went by without a workout push the plan on. */
  function catchUp(today) {
    const r = Plan.catchUp(S, today), n = r.late.length, one = n === 1 && itemOf(r.late[0]); if (pick === S.today) pick = today; if (!r.moves.length) { S = r.state; labels(); refresh(); return false; }
    commit(r, one ? `${one.title} moved to ${Plan.say(r.moves.find(m => m.id === one.id).now)}` : n ? `${n} missed and moved on` : null, { wave: true }); return true;
  }
  /* Icons arrive one after another, in the order of their days. */
  function arrive(items) { let n = 0; const pg = pageOf(month); for (const i of items) { const r = pg?.icons.get(i.id); if (r) play(r.b, [{ transform: "scale(0)", opacity: 0 }, { transform: "scale(1.08)", opacity: 1, offset: .7 }, { transform: "scale(1)", opacity: 1 }], { duration: 240, delay: 40 + Math.min(240, n++ * 14), easing: "ease-out" }); } }
  function load(s, fresh) { past = []; S = s; month = Plan.monthOf(s.today); pick = s.today; adding = card = null; M0 = month - BACK; aimed = null; $("num").replaceChildren(); num.v = ""; num.slots = []; box.replaceChildren(); $("mon").replaceChildren(); $("mon").s = ""; build(); jump(); title(); count(); refresh(); quiet(); if (fresh) arrive(s.items.filter(i => Plan.monthOf(i.day) === month)); $("undo").hidden = true; }
  /* Move the workout on day `from` to day `to`, for the keyboard. */
  function nudge(from, to) { const i = Plan.on(S, from); if (!i || i.done) return; put(i.id, to); return itemOf(i.id).day; }

  /* ---------- turning the month: the browser scrolls, this only follows ---------- */
  let aimed = null, rolling = 0, touching = false; const jump = () => { roll.scrollTop = (month - M0) * roll.clientHeight; drum(); };
  /* While the months roll only the name above them follows. The number, the ring and the card wait for the month to settle and then change once,
     so a slow finger that crosses the middle a few times moves nothing below the calendar. */
  function enter(M) { M = clamp(M, M0, M0 + COUNT - 1); if (M === month) return false; const dir = M > month ? 1 : -1; month = M; ready(); title(dir); return true; }
  function arrived() {
    clearTimeout(rolling); rolling = 0; aimed = null; count(); if (!note) quiet(); if (Plan.monthOf(pick) === month) return;
    const has = S.items.filter(i => Plan.monthOf(i.day) === month); choose(Plan.monthOf(S.today) === month ? S.today : (has.find(i => !i.done) || has[has.length - 1])?.day ?? Plan.first(month));
  }
  const settling = () => { clearTimeout(rolling); rolling = setTimeout(() => { if (!touching) arrived(); }, 140); };
  function go(M) { if (!enter(M)) return; aimed = month; const top = (month - M0) * roll.clientHeight; if (still() || calm.matches || !roll.scrollTo) { roll.scrollTop = top; play(pageOf(month).el, [{ opacity: 0 }, { opacity: 1 }], { duration: 200 }); arrived(); } else roll.scrollTo({ top, behavior: "smooth" }); }
  /* The turn of the drum. Where a row stands decides how far it leans, and nothing leans when a month has settled, so this needs no clock:
     the browser moves the months and this only bends the few rows near the edges. */
  function drum() {
    const H = roll.clientHeight, top = roll.scrollTop, v = top / H, off = Math.abs(v - Math.round(v)), s = calm.matches || !H ? 0 : Math.min(1, off / .12), now = [];
    if (s) for (const pg of [pages[Math.floor(v)], pages[Math.floor(v) + 1]]) if (pg?.on) { const h = H / pg.n, y0 = pages.indexOf(pg) * H - top; pg.rows.forEach((el, n) => { const y = y0 + n * h; if (y > -h * 1.6 && y < H + h * .6) now.push({ el, y, h, c: y + h / 2 - H / 2 }); }); }
    const bend = (rows, up) => { let shift = 0; for (const r of rows) { const e = clamp((Math.abs(r.c) / (H / 2) - .4) / .75, 0, 1), a = s * e * e * 74; if (a > .4) { r.t = `translate3d(0,${(up * shift).toFixed(1)}px,0) perspective(460px) rotateX(${(up * a).toFixed(1)}deg)`; r.o = up > 0 ? "50% 100%" : "50% 0"; shift += r.h * (1 - Math.cos(a * Math.PI / 180)); } else if (shift) r.t = `translate3d(0,${(up * shift).toFixed(1)}px,0)`; } };
    bend(now.filter(r => r.c <= 0).sort((a, b) => b.c - a.c), 1); bend(now.filter(r => r.c > 0).sort((a, b) => a.c - b.c), -1);
    const set = new Set(now.map(r => r.el)); for (const el of bent) if (!set.has(el)) { el.style.transform = ""; el.style.willChange = ""; }
    for (const r of now) { const w = r.el.style; if (w.willChange !== "transform") w.willChange = "transform"; if (r.o) w.transformOrigin = r.o; w.transform = r.t || "none"; } bent = [...set];
    if (drum.s !== s) { drum.s = s; $("e1").style.opacity = $("e2").style.opacity = s.toFixed(2); }
  }
  roll.addEventListener("scroll", () => {
    if (!roll.clientHeight) return; drum(); const v = roll.scrollTop / roll.clientHeight + M0; settling();
    if (aimed != null) { if (Math.abs(v - aimed) < .005) arrived(); return; } enter(Math.round(v));
  }, { passive: true });
  for (const n of ["touchstart", "touchend", "touchcancel"]) roll.addEventListener(n, e => { touching = e.touches.length > 0; if (!touching) settling(); }, { passive: true });
  const free = () => { aimed = null; }; roll.addEventListener("wheel", free, { passive: true }); roll.addEventListener("touchmove", free, { passive: true });

  /* ---------- fingers: hold an icon, or drag it with a mouse, and it comes along ---------- */
  const hand = $("hand"), grip = $("grip"); let g = null, landing = null, skip = false; const HOLD = 190;
  const drop = () => { if (landing) { const l = landing; landing = null; l.a?.cancel(); l.end(); } };
  const PAD = 12; // the space beside a month's days
  const spot = D => { const pg = pageOf(month), b = roll.getBoundingClientRect(), o = wrap.getBoundingClientRect(), w = (b.width - 2 * PAD) / 7, h = b.height / pg.n, n = clamp(Plan.week(D) - pg.top, 0, pg.n - 1); return { x: b.left - o.left + PAD + (Plan.dow(D) + .5) * w, y: b.top - o.top + (n + .5) * h, w, h }; };
  addEventListener("pointerdown", e => { const b = e.target.closest?.("button"); if (b && !b.disabled) { b.classList.add("down"); addEventListener.b = b; } }); for (const n of ["pointerup", "pointercancel"]) addEventListener(n, () => { addEventListener.b?.classList.remove("down"); addEventListener.b = null; });
  roll.addEventListener("pointerdown", e => {
    skip = false; if (e.button || g) return; const b = e.target.closest(".day.open"); if (!b) return; const D = +b.dataset.d, i = Plan.on(S, D), pg = pageOf(month), r = i && pg.icons.get(i.id); if (!r) return; if (r.a) settle(pg, r);
    drop(); const o = wrap.getBoundingClientRect(), s = spot(D); g = { id: i.id, pid: e.pointerId, D, r, ox: o.left, oy: o.top, x: e.clientX, y: e.clientY, gx: e.clientX - o.left - s.x, gy: e.clientY - o.top - s.y, tilt: 0 };
    if (e.pointerType === "mouse") { try { b.setPointerCapture(e.pointerId); } catch {} } else { const mine = g; g.touch = true; g.t = setTimeout(() => { if (g === mine) { try { b.setPointerCapture(e.pointerId); } catch {} take(); } }, HOLD); }
  });
  /* Until the hold is over the finger belongs to the browser, so the page and the months scroll as anywhere else. */
  roll.addEventListener("touchmove", e => { if (g?.on && e.cancelable) e.preventDefault(); }, { passive: false }); const let_go = () => { clearTimeout(g.t); g = null; };
  function take() {
    g.on = true; g.base = S; held = g.id; g.r.el.style.visibility = "hidden"; const i = itemOf(g.id), b = roll.getBoundingClientRect(), n = pageOf(month).n; g.box = { x: b.left + PAD, y: b.top, w: b.width - 2 * PAD, h: b.height }; choose(g.D); hand.style.setProperty("--n", n); hand.style.setProperty("--w", g.box.w / 7 + "px");
    grip.className = "ic k-" + i.k; grip.innerHTML = `<i></i><em>${Plan.parts(g.D).d}</em>`; hand.hidden = false; wrap.classList.add("held"); follow(g.x, g.y); void grip.offsetWidth; grip.classList.add("up"); navigator.vibrate?.(8);
  }
  const follow = (x, y) => { hand.style.transform = `translate3d(${x - g.ox - g.gx}px,${y - g.oy - g.gy}px,0)`; };
  function under(x, y) { const pg = pageOf(month), n = Math.floor(clamp((y - g.gy - g.box.y) / g.box.h, 0, .999) * pg.n), c = Math.floor(clamp((x - g.gx - g.box.x) / g.box.w, 0, .999) * 7); return clamp((pg.top + n) * 7 + c - 3, Plan.first(month), Plan.first(month + 1) - 1); }
  roll.addEventListener("pointermove", e => {
    if (!g || e.pointerId !== g.pid) return; const x = e.clientX, y = e.clientY; if (!g.on) { if (Math.hypot(x - g.x, y - g.y) < (g.touch ? 9 : 5)) return; if (g.touch) return let_go(); take(); }
    follow(x, y); const tilt = Math.round(clamp((x - (g.lx ?? x)) * 1.1, -10, 10) / 2.5) * 2.5; g.lx = x; if (tilt !== g.tilt) { g.tilt = tilt; grip.style.setProperty("--tilt", tilt + "deg"); }
    const D = under(x, y); if (D !== g.D) { g.D = D; g.res = Plan.place(g.base, g.id, D); show(g.res.state); const to = itemOf(g.id).day; grip.lastChild.textContent = Plan.parts(to).d; if (pick !== to) { pick = to; labels(); } }
  });
  function release(e, cancel) {
    if (!g || e.pointerId !== g.pid) return; const q = g; if (!q.on) return let_go(); clearTimeout(q.t); g = null; skip = !cancel; setTimeout(() => { skip = false; }, 80); const r = q.res, ok = !cancel && r && r.moves.length;
    if (!ok) show(q.base); else { past.push(q.base); if (past.length > 60) past.shift(); } pick = itemOf(q.id).day; labels(); refresh();
    const s = spot(itemOf(q.id).day), from = hand.style.transform, goal = `translate3d(${s.x}px,${s.y}px,0)`, end = () => { held = null; hand.hidden = true; for (const p of pages) if (p.on) paint(p); }; wrap.classList.remove("held"); grip.classList.remove("up"); grip.style.setProperty("--tilt", "0deg");
    hand.style.transform = goal; const l = landing = { end }; l.a = play(hand, [{ transform: from }, { transform: goal }], { duration: T.land }, () => { if (landing === l) { landing = null; end(); } }); if (landing !== l) return finish(); finish();
    function finish() { if (ok) { tell(r.why || fits(r, Plan.left(q.base, month))); changed(); } else if (r?.why) tell(r.why); }
  }
  roll.addEventListener("pointerup", e => release(e, false)); roll.addEventListener("pointercancel", e => release(e, true)); roll.addEventListener("dragstart", e => e.preventDefault()); document.addEventListener("contextmenu", e => { if (g) e.preventDefault(); });
  roll.addEventListener("click", e => { if (skip) { skip = false; return; } const b = e.target.closest("button.day"); if (!b) return; choose(+b.dataset.d); if (b.classList.contains("open")) hint(e); });
  /* Said once, the first time a planned day is picked. */
  function hint(e) { try { if (localStorage.hint) return; localStorage.hint = 1; } catch { return; } tell(e.pointerType === "mouse" ? "Drag an icon to move it" : "Hold an icon to move it"); }
  roll.addEventListener("keydown", e => {
    const b = e.target.closest("button.day"), s = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key]; if (!b || !s) return; e.preventDefault(); let D = +b.dataset.d; D = e.shiftKey ? nudge(D, D + s) ?? D : D + s; if (Plan.monthOf(D) !== month) go(Plan.monthOf(D)); choose(D); pageOf(month)?.cells.get(D)?.focus({ preventScroll: true });
  });
  const act = n => ({ prev: () => go(month - 1), next: () => go(month + 1), undo, done: () => done((Plan.on(S, pick) || Plan.next(S))?.id), miss: () => miss(), menu: openMenu })[n]?.();
  for (const [id, n] of [["prev", "prev"], ["next", "next"], ["undo", "undo"], ["menubtn", "menu"]]) $(id).addEventListener("click", () => act(n));

  /* ---------- settings ---------- */
  const week = [0, 1, 2, 3, 4, 5, 6], dlg = $("menu"); sheet(dlg);
  /* Two rows of days: the usual ones, and the ones kept free for catching up. A day is in one row or in neither. */
  window.dayRows = (a, b, get, set) => {
    const btn = (d, on, off) => `<button type="button" data-d="${d}" ${off ? "disabled" : ""} aria-pressed="${on}" aria-label="${Plan.DAYS[d]}">${Plan.DAYS[d].slice(0, 3)}</button>`, draw = () => { const { usual, spare } = get(); a.innerHTML = week.map(d => btn(d, usual.includes(d))).join(""); b.innerHTML = week.map(d => btn(d, spare.includes(d), usual.includes(d))).join(""); };
    const flip = (l, d) => l.includes(d) ? l.filter(x => x !== d) : [...l, d].sort(), on = (el, f) => { el.onclick = e => { const d = e.target.dataset.d; if (d == null) return; const n = f(get(), +d); if (!n.usual.length) return; set(n); draw(); el.querySelector(`[data-d="${d}"]`)?.focus({ preventScroll: true }); }; };
    on(a, (v, d) => ({ usual: flip(v.usual, d), spare: v.spare.filter(x => x !== d) })); on(b, (v, d) => ({ usual: v.usual, spare: flip(v.spare, d) })); draw();
  };
  function openMenu() {
    const rows = () => window.dayRows($("days"), $("spare"), () => ({ usual: S.usual, spare: week.filter(d => !S.usual.includes(d) && !S.off.includes(d)) }), v => { setDays(v.usual, v.spare); offer(); });
    /* The weekdays the last workouts were really on, one tap away when the plan uses others. */
    const offer = () => { const w = S.seen, b = $("seen"); if (!b) return; b.hidden = !w || w.join() === S.usual.join(); if (!b.hidden) { b.textContent = `Use ${w.map(d => Plan.DAYS[d].slice(0, 3)).join(", ")}, like lately`; b.onclick = () => { setDays(w, week.filter(d => !w.includes(d) && !S.usual.includes(d) && !S.off.includes(d))); rows(); offer(); }; } };
    rows(); offer(); window.onmenu?.(); up(dlg);
  }

  /* ---------- starting ---------- */
  const dark = () => { const t = root.dataset.theme; root.classList.toggle("night", t === "dark" || (t !== "light" && night.matches)); };
  window.app = { act, go, choose, miss, done, undo, put, setDays, load, sync, catchUp, nudge, spot, pageOf, get S() { return S; }, get month() { return month; }, get pick() { return pick; }, get canUndo() { return past.length > 0; }, get said() { return said; }, get holding() { return !!g?.on; }, count: () => num.v };
  const hot = window.claude?.hot, back = d => { if (d?.S) { load(d.S); enter(d.M); jump(); arrived(); } }; hot?.snapshot?.(() => ({ S, M: month }));
  dark(); night.addEventListener?.("change", dark); new MutationObserver(dark).observe(root, { attributes: true, attributeFilter: ["data-theme"] }); window.ResizeObserver && new ResizeObserver(() => { if (Math.abs(roll.scrollTop - (month - M0) * roll.clientHeight) > 1 && !rolling) jump(); }).observe(roll);
  build(); jump(); title(); count(); refresh(); quiet(); document.body.classList.add("on"); if (hot?.ready) hot.ready(back); else if (hot?.data) back(hot.data); requestAnimationFrame(() => { jump(); live = true; });
}
