/* Turns a Hevy account into a plan, and keeps the plan in step with what was really logged. No network and no clock in here.

   data = { v, unit, tz, rot: [routine id], next, routines: { id: {title, k, works, ex} }, muscles: { template id: group },
            plan: { usual, off, cap, blocked, missed, ok, items } }
   A planned item is { id, r, day, done, pin? }. A logged one is { id, day, done, parts: [{ w, r, title, k, works, ex, slot? }], x? },
   where `slot` remembers the planned workout it took the place of, so a workout deleted in Hevy can be planned again. */
const Log = (() => {
  const P = typeof Plan !== "undefined" ? Plan : require("./plan.js");
  const KEEP = 70, AHEAD = 70; // days of history kept, days planned ahead
  const GROUP = { abdominals: "core", shoulders: "shoulders", biceps: "biceps", triceps: "triceps", forearms: "forearms", quadriceps: "legs", hamstrings: "legs", calves: "legs", glutes: "legs", abductors: "legs", adductors: "legs", lats: "back", upper_back: "back", lower_back: "back", traps: "back", chest: "chest", cardio: "cardio", full_body: "full" };
  const WORDS = [["full", /\b(full|total|whole)[ -]?body\b|\bfbw?\b/i], ["chest", /\b(push|chest|bench|pecs?)\b/i], ["back", /\b(pull|back|lats?|rows?)\b/i], ["legs", /\b(legs?|lower|squats?|quads?|glutes?|hams?|hamstrings?|calves)\b/i],
    ["shoulders", /\b(shoulders?|delts?|ohp)\b/i], ["arms", /\b(arms?|biceps?|triceps?)\b/i], ["core", /\b(core|abs?|abdominals?)\b/i], ["cardio", /\b(cardio|run|running|bike|cycling|swim|hiit|conditioning)\b/i]];
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined;
  const real = e => (e.sets || []).filter(s => s.type !== "warmup");

  /* How much of a workout goes to each part of the body, by sets. */
  function parts(exercises, muscles) {
    const n = {}; let all = 0;
    for (const e of exercises || []) { const g = own(GROUP, own(muscles, e.exercise_template_id) || ""), c = real(e).length; if (g && c) { n[g] = (n[g] || 0) + c; all += c; } }
    return { n, all };
  }
  /* The name decides if it's plain, because "Push" says more than a set count does. Otherwise the sets decide. */
  function kind(title, exercises, muscles) {
    const hits = WORDS.filter(([, re]) => re.test(title || "")); if (hits.length === 1) return hits[0][0];
    if (hits.length === 2 && hits[1][0] === "arms") return hits[0][0]; // "Chest and triceps" is a chest day
    const { n, all } = parts(exercises, muscles); if (!all) return hits[0]?.[0] || "full";
    const s = { chest: n.chest || 0, back: n.back || 0, legs: n.legs || 0, shoulders: n.shoulders || 0, arms: (n.biceps || 0) + (n.triceps || 0) + (n.forearms || 0), core: n.core || 0, cardio: n.cardio || 0 };
    if (n.full && n.full >= all / 2) return "full";
    const upper = s.chest + s.back + s.shoulders; if (s.legs >= all * .2 && upper >= all * .3 && s.legs < all * .7) return "full";
    return Object.keys(s).reduce((a, b) => s[b] > s[a] ? b : a);
  }
  /* What needs a rest day after it: anything with three or more hard sets. Abs, forearms and cardio recover fast enough to be left out. */
  function works(exercises, muscles) {
    const { n } = parts(exercises, muscles), out = ["chest", "back", "legs", "shoulders", "biceps", "triceps"].filter(g => n[g] >= 3);
    return n.full >= 3 ? [...new Set([...out, "chest", "back", "legs"])] : out;
  }

  const tidy = v => String(Math.round(v * 10) / 10);
  const span = (list) => { const a = Math.min(...list), b = Math.max(...list); return a === b ? tidy(a) : `${tidy(a)}-${tidy(b)}`; };
  function load(kg, unit) { const v = unit === "lb" ? kg * 2.2046226 : kg; return `${tidy(unit === "lb" ? Math.round(v * 2) / 2 : v)} ${unit}`; }
  const clock = s => s >= 90 ? `${Math.round(s / 60)} min` : `${s} s`;
  /* One line for one exercise: its name, "4 × 6", "80 kg". */
  function line(e, unit) {
    const sets = real(e), n = sets.length || (e.sets || []).length, got = f => sets.map(f).filter(v => v != null && v > 0);
    const reps = sets.flatMap(s => s.rep_range && (s.rep_range.start || s.rep_range.end) ? [s.rep_range.start, s.rep_range.end].filter(Boolean) : s.reps ? [s.reps] : []);
    const secs = got(s => s.duration_seconds), far = got(s => s.distance_meters), kg = got(s => s.weight_kg);
    const mid = far.length ? `${tidy(far.reduce((a, b) => a + b, 0) / (unit === "lb" ? 1609.344 : 1000))} ${unit === "lb" ? "mi" : "km"}` : reps.length ? `${n} × ${span(reps)}` : secs.length ? (n > 1 ? `${n} × ` : "") + clock(Math.max(...secs)) : n ? `${n} ${n === 1 ? "set" : "sets"}` : "";
    const end = kg.length ? load(Math.max(...kg), unit) : far.length && secs.length ? clock(secs.reduce((a, b) => a + b, 0)) : "";
    return [String(e.title || "Exercise").slice(0, 80), mid, end];
  }
  /* A finished workout: the same line, and every set on its own when they weren't all alike. */
  function did(e, unit) {
    const l = line(e, unit), sets = real(e), all = sets.map(s => s.reps ? (s.weight_kg > 0 ? `${s.reps} × ${load(s.weight_kg, unit).split(" ")[0]}` : String(s.reps)) : ""); return all.length > 1 && all.length < 13 && all.every(Boolean) && new Set(all).size > 1 ? [...l, all.join(", ")] : l;
  }
  /* How long it took, and everything lifted: reps times weight. */
  function sums(w, unit) {
    const min = Math.round((Date.parse(w.end_time) - Date.parse(w.start_time)) / 60000), kg = (w.exercises || []).flatMap(real).reduce((a, s) => a + (s.reps || 0) * (s.weight_kg || 0), 0);
    return { ...(min > 0 && min < 600 ? { min } : {}), ...(kg > 0 ? { vol: Math.round(unit === "lb" ? kg * 2.2046226 : kg) } : {}) };
  }
  const lines = (list, unit) => (list || []).slice(0, 14).map(e => line(e, unit));
  const brief = (r, muscles, unit) => ({ title: String(r.title || "Workout").trim().slice(0, 60) || "Workout", k: kind(r.title, r.exercises, muscles), works: works(r.exercises, muscles), ex: lines(r.exercises, unit) });

  const makers = new Map();
  /* The calendar day a moment falls on where the person is. */
  function dayIn(when, tz) {
    let f = makers.get(tz); if (!f) { try { f = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }); } catch { f = new Intl.DateTimeFormat("en-CA", { timeZone: "UTC", year: "numeric", month: "2-digit", day: "2-digit" }); } makers.set(tz, f); }
    const [y, m, d] = f.format(new Date(when)).split("-").map(Number); return P.day(y, m - 1, d);
  }
  const same = s => String(s || "").trim().toLowerCase();
  /* Which routine a workout came from: Hevy says so, or the names match. */
  const routineOf = (w, routines) => w.routine_id && own(routines, w.routine_id) ? w.routine_id : Object.keys(routines).find(id => same(routines[id].title) === same(w.title)) || null;

  /* The weekdays someone trains on, from the days they logged: [as many as in a normal week, the ones that come up most], or null when three
     days haven't been logged yet. A break of two weeks starts a new habit, so what came before it no longer counts once there is enough after it.
     The week that is still going can add a day to a normal week but never take one away. */
  function habit(days, today) {
    let l = [...new Set(days)].filter(D => D <= today && P.week(today) - P.week(D) < 8).sort((a, b) => a - b); for (let i = l.length - 3; i > 0; i--) if (l[i] - l[i - 1] > 14) { l = l.slice(i); break; }
    if (l.length < 3) return null; const score = Array(7).fill(0), weeks = {}; for (const D of l) { const back = P.week(today) - P.week(D); score[P.dow(D)] += 1 + (7 - back) * .12; weeks[back] = (weeks[back] || 0) + 1; }
    const now = weeks[0] || 0, over = Object.keys(weeks).filter(b => b > 0).map(b => weeks[b]).sort((a, b) => a - b), cap = over.length > 2 ? over[Math.floor(over.length / 2)] : Math.max(now, ...over);
    const order = [0, 1, 2, 3, 4, 5, 6].filter(d => score[d]).sort((a, b) => score[b] - score[a] || a - b), usual = order.slice(0, cap).sort((a, b) => a - b); return { usual, other: order.slice(cap).sort((a, b) => a - b) };
  }
  const START = { 0: [0, 2, 4], 1: [0, 2, 4], 2: [0, 3], 3: [0, 2, 4], 4: [0, 1, 3, 4], 5: [0, 1, 2, 3, 4] }; // days for so many workouts, when nothing is known yet
  const freeDay = usual => [2, 4, 5, 3, 1, 0, 6].filter(d => !usual.includes(d)).slice(0, 1);
  /* What the first version suggested. A saved plan that still has these days was never changed by hand. */
  function oldDays(days, today) {
    const score = Array(7).fill(0), byWeek = {}; for (const D of days) { const back = P.week(today) - P.week(D); if (back < 1 || back > 7) continue; score[P.dow(D)] += 1 + (7 - back) * .12; (byWeek[back] ||= new Set()).add(D); }
    const sizes = Object.values(byWeek).map(s => s.size).sort((a, b) => a - b); return sizes.length < 2 ? null : [0, 1, 2, 3, 4, 5, 6].sort((a, b) => score[b] - score[a] || a - b).slice(0, sizes[Math.floor(sizes.length / 2)]).filter(d => score[d] > 0).sort((a, b) => a - b);
  }

  /* ---------- the first look: what this person already does ---------- */
  function suggest({ routines, workouts, muscles, unit, tz, today }) {
    const table = {}; for (const r of routines) table[r.id] = brief(r, muscles, unit);
    const logs = workouts.map(w => ({ w, D: dayIn(w.start_time, tz) })).filter(o => o.D <= today && o.D > today - KEEP).sort((a, b) => a.D - b.D || (a.w.start_time < b.w.start_time ? -1 : 1));
    /* Someone who logs without routines still has workouts with names. Two of the same name make one. */
    const loose = {}; for (const { w } of logs) if (!routineOf(w, table)) (loose[same(w.title)] ||= []).push(w);
    for (const [t, list] of Object.entries(loose)) if (t && list.length > 1) table["t:" + t.slice(0, 60)] = brief(list[list.length - 1], muscles, unit);
    const seq = logs.map(o => ({ ...o, r: routineOf(o.w, table) })), solo = o => table[o.r].k !== "cardio" || !seq.some(x => x !== o && x.D === o.D && x.r && table[x.r].k !== "cardio");
    const known = seq.filter(o => o.r && o.D > today - 57 && solo(o)); // a run after lifting isn't a workout day of its own
    const last = {}, n = {}; for (const o of known) { last[o.r] = o.D; n[o.r] = (n[o.r] || 0) + 1; }
    const rot = rotation(known.map(o => o.r), last, n, today);
    const list = (rot.length ? rot : routines.slice(0, 6).map(r => r.id)).map(id => ({ id, use: true }));
    for (const id of Object.keys(table)) if (!list.some(o => o.id === id)) list.push({ id, use: false });
    const many = rot.length || routines.length, h = habit(logs.map(o => o.D), today), usual = h ? h.usual : START[many] || [0, 1, 2, 3, 4, 5], spare = h?.other.length ? h.other : freeDay(usual);
    /* Pairs that share a muscle and still get done on back-to-back days, at least twice, are this person's choice. */
    const pairs = {}; for (let i = 1; i < seq.length; i++) { const a = seq[i - 1], b = seq[i]; if (a.r && b.r && b.D - a.D === 1) { const k = [a.r, b.r].sort().join("|"); pairs[k] = (pairs[k] || 0) + 1; } }
    const past = logs.map(({ w, D }) => ({ D, part: partOf(w, table, muscles, unit) }));
    return { unit, tz, routines: table, list: list.map(o => ({ ...o, last: last[o.id] ?? null })), usual, spare, ok: Object.keys(pairs).filter(k => pairs[k] > 1), muscles, past, seen: logs.length };
  }
  /* A repeating cycle if there is one (push, pull, legs, push...), else each routine once, the longest-waiting first. */
  function rotation(seq, last, n, today) {
    for (let p = 1; p <= Math.min(10, Math.floor(seq.length / 2)); p++) {
      const tail = seq.slice(-Math.max(2 * p, Math.min(seq.length, 3 * p))); let hit = 0;
      for (let i = p; i < tail.length; i++) if (tail[i] === tail[i - p]) hit++;
      if (hit === tail.length - p && tail.length >= 4 && new Set(tail).size === new Set(seq.slice(-Math.max(8, 3 * p))).size) return seq.slice(-p);
    }
    const ids = Object.keys(last), live = ids.filter(id => n[id] > 1 || last[id] > today - 15); return (live.length ? live : ids).sort((a, b) => last[a] - last[b]).slice(0, 10);
  }
  const partOf = (w, routines, muscles, unit) => { const r = routineOf(w, routines), b = brief(w, muscles, unit); return { w: w.id, r, title: b.title, k: r ? routines[r].k : b.k, works: b.works, ex: (w.exercises || []).slice(0, 14).map(e => did(e, unit)), ...sums(w, unit) }; };

  /* ---------- the plan ---------- */
  function build(s, { rot, icons = {}, usual, spare }, today) {
    const routines = {}; for (const id of new Set(rot)) routines[id] = { ...s.routines[id], ...(own(icons, id) ? { k: icons[id] } : {}) };
    const data = { v: 3, unit: s.unit, tz: s.tz, rot, next: 0, routines, muscles: s.muscles, plan: { usual, off: [0, 1, 2, 3, 4, 5, 6].filter(d => !usual.includes(d) && !spare.includes(d)), cap: usual.length, blocked: [], missed: [], ok: s.ok, items: [] } };
    for (const { D, part } of s.past) { const p = { ...part }; if (p.r && !own(routines, p.r)) p.r = null; else if (p.r) p.k = routines[p.r].k; log(data, p, D, true); }
    for (const i of data.plan.items) if (i.parts.some(p => p.r)) delete i.x;
    return grow(data, today);
  }
  const nextId = items => items.reduce((m, i) => Math.max(m, i.id, ...(i.parts || []).map(p => p.slot ? p.slot.id : 0)), -1) + 1;
  const rank = items => { const d = items.filter(i => i.done).sort((a, b) => a.day - b.day); return [...d, ...items.filter(i => !i.done)]; };
  /* Keep ten weeks planned ahead, and drop what is more than ten weeks old. */
  function grow(data, today) {
    const p = data.plan, floor = today - KEEP; p.items = p.items.filter(i => !i.done || i.day > floor); p.missed = p.missed.filter(d => d > floor); p.blocked = p.blocked.filter(d => d >= today);
    if (!data.rot.length || !p.usual.length) return data;
    const see = { ...p, today, items: p.items.map(i => view(i, data)) }; let id = nextId(p.items);
    for (let n = 0; n < 90; n++) {
      const from = Math.max(today, ...see.items.map(i => i.day + 1)); if (from > today + AHEAD) break;
      const r = data.rot[data.next % data.rot.length], raw = { id: id++, r, day: 0, done: false }, it = view(raw, data); data.next = (data.next + 1) % data.rot.length;
      P.lay(see, [it], today); raw.day = it.day; p.items.push(raw);
    }
    return data;
  }

  /* Put one logged workout on its day. It takes the place of the plan's next workout of the same routine. */
  function log(data, part, D, past) {
    const items = data.plan.items;
    if (!part.slot && part.r && !past) {
      const hand = items.findIndex(i => i.done && !i.parts && i.r === part.r && Math.abs(i.day - D) < 2), at = hand >= 0 ? hand : items.findIndex(i => !i.done && i.r === part.r);
      if (at >= 0) { const [i] = items.splice(at, 1); part.slot = { id: i.id, r: i.r }; }
    }
    const there = items.find(i => i.done && i.day === D);
    if (there && !there.parts) { const v = view(there, data); there.parts = [{ w: "hand:" + there.id, r: there.r, title: v.title, k: v.k, works: v.works, ex: v.ex, slot: { id: there.id, r: there.r } }]; }
    if (there) { if (!there.parts.some(p => p.w === part.w)) there.parts.push(part); if (part.slot) delete there.x; }
    else items.push({ id: part.slot && !items.some(i => i.id === part.slot.id) ? part.slot.id : nextId(items), day: D, done: true, parts: [part], ...(part.slot ? {} : { x: 1 }) });
    data.plan.items = rank(items);
  }
  /* Take a workout out again. Returns what it stood in for. */
  function lift(data, id) {
    const i = data.plan.items.find(o => o.parts && o.parts.some(p => p.w === id)); if (!i) return null;
    const p = i.parts.find(o => o.w === id); i.parts = i.parts.filter(o => o !== p);
    if (!i.parts.length) data.plan.items = data.plan.items.filter(o => o !== i); else if (!i.parts.some(o => o.slot || o.r)) i.x = 1;
    return { D: i.day, slot: p.slot };
  }
  /* Everything Hevy says has changed, oldest first. Workouts that are already in the plan just get refreshed. */
  function merge(data, events, today) {
    let added = 0;
    for (const e of events) {
      if (e.type === "deleted") { const was = lift(data, e.id); if (was?.slot) reopen(data, was, today); continue; }
      const D = dayIn(e.workout.start_time, data.tz), was = lift(data, e.workout.id); if (D <= today - KEEP || D > today + 1) { if (was?.slot) reopen(data, was, today); continue; }
      const part = partOf(e.workout, data.routines, data.muscles, data.unit); if (was?.slot) part.slot = was.slot; if (!was) added++;
      log(data, part, D, !!was && !was.slot);
    }
    return added;
  }
  /* Plans whose days nobody chose get the days this person really trains on. Whatever was moved by hand stays where it was put. */
  function rehabit(data, today) {
    const p = data.plan, days = p.items.filter(i => i.parts && i.parts.some(x => x.k !== "cardio")).map(i => i.day), h = habit(days, today); if (!h || h.usual.join() === p.usual.join()) return false;
    const own = p.usual.join(), made = [oldDays(days, today), ...Object.values(START), [0, 1, 2, 3, 4, 5]]; if (!made.some(u => u && u.join() === own)) return false;
    const spare = h.other.length ? h.other : freeDay(h.usual); Object.assign(p, { usual: h.usual, off: [0, 1, 2, 3, 4, 5, 6].filter(d => !h.usual.includes(d) && !spare.includes(d)), cap: h.usual.length });
    const see = { ...p, today, items: p.items.filter(i => i.done).map(i => view(i, data)) }, open = p.items.filter(i => !i.done).map(i => view(i, data)), pins = open.filter(i => i.pin); let run = [];
    const settle = until => { const was = run.map(i => i.day), n = see.items.length; P.lay(see, run, today); if (until && run.length && run[run.length - 1].day >= until.day) { see.items.length = n; run.forEach((i, k) => { i.day = was[k]; see.items.push(i); }); } run = []; };
    for (const i of open) { if (!pins.includes(i)) run.push(i); else { settle(i); see.items.push(i); } } settle();
    const at = new Map(P.replan({ ...see, missed: p.missed, blocked: p.blocked }).state.items.map(i => [i.id, i.day])); for (const i of p.items) if (!i.done) i.day = at.get(i.id); return true;
  }
  /* Plans saved before finished workouts had their details: add those, and touch nothing else. */
  function enrich(data, workouts) { const by = new Map(workouts.map(w => [w.id, w])); for (const i of data.plan.items) for (const p of i.parts || []) { const w = by.get(p.w); if (w) Object.assign(p, { ex: (w.exercises || []).slice(0, 14).map(e => did(e, data.unit)), ...sums(w, data.unit) }); } }
  function reopen(data, was, today) { const items = data.plan.items, k = items.findIndex(i => !i.done), it = { id: items.some(i => i.id === was.slot.id) ? nextId(items) : was.slot.id, r: was.slot.r, day: Math.max(today, was.D), done: false }; items.splice(k < 0 ? items.length : k, 0, it); }

  /* ---------- between the server and the screen ---------- */
  /* What the calendar draws for one stored item. */
  function view(i, data) {
    if (!i.parts) { const r = own(data.routines, i.r) || { title: "Workout", k: "full", works: [], ex: [] }; return { ...i, title: r.title, k: r.k, works: r.works, ex: r.ex }; }
    const main = i.parts.find(p => p.k !== "cardio") || i.parts[0], names = [...new Set(i.parts.map(p => p.title))];
    return { id: i.id, day: i.day, done: true, hevy: true, ...(i.x ? { x: 1 } : {}), r: main.r, k: main.k, title: names.join(" and "), works: [...new Set(i.parts.flatMap(p => p.works))], ex: i.parts.flatMap(p => p.ex), ...["min", "vol"].reduce((o, k) => { const n = i.parts.reduce((a, p) => a + (p[k] || 0), 0); return n ? { ...o, [k]: n } : o; }, {}) };
  }
  const open = (data, today) => ({ live: true, today, seen: habit(data.plan.items.filter(i => i.parts && i.parts.some(p => p.k !== "cardio")).map(i => i.day), today)?.usual || null, ...P.copy(data.plan), items: data.plan.items.map(i => view(i, data)) });
  /* The part of the screen's state a person can change, and nothing else. */
  const shut = S => ({ usual: S.usual, off: S.off, blocked: S.blocked, missed: S.missed, items: S.items.filter(i => !i.hevy).map(i => [i.id, i.day, i.done ? 1 : 0, i.pin ?? 0]) });
  /* News arrived while the person was moving things: keep their days, take the news, and let the rules sort out any clash. */
  function blend(fresh, mine) {
    const n = P.copy(fresh), had = new Map(mine.items.filter(i => !i.hevy).map(i => [i.id, i])); Object.assign(n, { usual: mine.usual, off: mine.off, cap: mine.usual.length, blocked: mine.blocked, missed: mine.missed });
    for (const i of n.items) { const m = !i.hevy && had.get(i.id); if (m) { i.day = m.day; i.done = m.done; if (m.pin) i.pin = m.pin; else delete i.pin; } }
    n.items = rank(n.items); return P.replan(n).state;
  }
  /* Take that back into the stored plan. Anything that doesn't fit is refused whole. */
  function accept(data, b, today) {
    const days = (l, max) => Array.isArray(l) && l.length <= max && l.every(d => Number.isInteger(d) && d > today - 400 && d < today + 800), dows = l => Array.isArray(l) && l.length <= 7 && new Set(l).size === l.length && l.every(d => Number.isInteger(d) && d >= 0 && d < 7);
    if (!b || !dows(b.usual) || !b.usual.length || !dows(b.off) || b.usual.some(d => b.off.includes(d)) || !days(b.blocked, 400) || !days(b.missed, 400) || !Array.isArray(b.items) || b.items.length > 400) return false;
    const p = data.plan, mine = new Map(p.items.filter(i => !i.parts).map(i => [i.id, i])); if (b.items.length !== mine.size) return false;
    const next = []; for (const q of b.items) { if (!Array.isArray(q) || q.length !== 4 || !mine.has(q[0]) || !days([q[1]], 1) || (q[3] && !days([q[3]], 1))) return false; const i = mine.get(q[0]); mine.delete(q[0]); next.push({ id: i.id, r: i.r, day: q[1], done: q[2] === 1, ...(q[3] ? { pin: q[3] } : {}) }); }
    Object.assign(p, { usual: b.usual, off: b.off, cap: b.usual.length, blocked: b.blocked, missed: b.missed, items: rank([...p.items.filter(i => i.parts), ...next]) }); return true;
  }
  return { GROUP, kind, works, line, brief, dayIn, routineOf, rotation, suggest, build, grow, merge, enrich, rehabit, habit, view, open, shut, blend, accept, AHEAD, KEEP };
})();
if (typeof module !== "undefined") module.exports = Log;
