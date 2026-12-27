const { test } = require("node:test"), a = require("node:assert"), Plan = require("../src/plan.js"), Log = require("../src/log.js"), { Hevy, WHO, muscles } = require("./fake.cjs");
const NOW = Date.UTC(2027, 0, 14, 6), tz = "Asia/Tashkent";
const look = (who, now = NOW) => { const h = new Hevy(who, now), s = Log.suggest({ routines: h.routines, workouts: h.workouts, muscles, unit: "kg", tz, today: h.today }); return { h, s }; };
const make = (who, now) => { const { h, s } = look(who, now); const rot = s.list.filter(o => o.use).map(o => o.id); return { h, s, data: Log.build(s, { rot, usual: s.usual, spare: s.spare }, h.today) }; };
const names = (d, n = 6) => d.plan.items.filter(i => !i.done).slice(0, n).map(i => Log.view(i, d).title + " " + Plan.DAYS[Plan.dow(i.day)].slice(0, 3));
function rules(d, today, loose) { // everything a plan must always be
  const o = Log.open(d, today).items, days = o.map(i => i.day), up = o.filter(i => !i.done); a.equal(new Set(o.map(i => i.id)).size, o.length, "ids"); a.equal(new Set(days).size, days.length, "one a day");
  for (let k = 1; k < up.length; k++) a.ok(up[k].day > up[k - 1].day, "order"); if (!loose) for (const i of up) a.ok(!d.plan.off.includes(Plan.dow(i.day)), "days off");
  for (let k = 1; k < up.length; k++) if (up[k].day - up[k - 1].day === 1 && Plan.shared(up[k], up[k - 1]).length) a.ok(d.plan.ok.includes([up[k].r, up[k - 1].r].sort().join("|")), "rest");
}
test("reads each kind of lifter from what they logged", () => {
  let { s } = look("upperlower"); a.deepEqual(s.usual, [0, 1, 3, 4]); a.equal(s.list.length, 4); a.ok(s.list.every(o => o.use));
  s = look("ppl").s; a.deepEqual(s.usual.length >= 5, true); a.deepEqual([...s.list.map(o => o.id)].sort(), ["r-legs", "r-pull", "r-push"]);
  s = look("full").s; a.deepEqual(s.usual, [0, 2, 4]); a.deepEqual(s.list.map(o => s.routines[o.id].k), ["full", "full"]);
  s = look("loose").s; a.deepEqual(s.list.map(o => o.id).sort(), ["t:legs", "t:pull", "t:push"]); a.deepEqual(s.usual, [0, 2, 4]);
  s = look("fresh").s; a.deepEqual(s.usual, [0, 2, 4]); a.equal(s.list.filter(o => o.use).length, 3); a.equal(s.seen, 0);
  s = look("twoaday").s; a.deepEqual(s.list.filter(o => o.use).map(o => o.id).sort(), ["r-loA", "r-upA"]); a.deepEqual(s.usual, [1, 3]);
  s = look("empty").s; a.equal(s.list.length, 0);
});
test("goes on where the last workout left off", () => { for (const who of ["upperlower", "ppl", "full", "loose", "twoaday"]) { const { h, data } = make(who), prev = h.workouts.find(w => w.title !== "Evening run").title, c = WHO[who].cycle, up = data.plan.items.find(i => !i.done), T = data.rot.map(id => data.routines[id].title); a.equal(T[(T.lastIndexOf(prev) + 1) % T.length], Log.view(up, data).title, who); rules(data, h.today); a.ok(Math.max(...data.plan.items.map(i => i.day)) >= h.today + 65); } });
test("finds a cycle that uses a routine twice", () => { const seq = "ABACABACABACABA".split(""), l = {}, n = {}; seq.forEach((r, i) => { l[r] = i; n[r] = (n[r] || 0) + 1; }); a.deepEqual(Log.rotation(seq, l, n, 15), ["C", "A", "B", "A"]); });
test("writes sets the way a lifter does", () => { const { s } = look("ppl"); a.deepEqual(s.routines["r-push"].ex, [["Bench Press (Barbell)", "4 × 6", "80 kg"], ["Incline Bench Press (Dumbbell)", "3 × 8-12", "26 kg"], ["Lateral Raise (Dumbbell)", "3 × 15", "10 kg"], ["Triceps Rope Pushdown", "3 × 12", "25 kg"]]); a.deepEqual(Log.line({ title: "Run", sets: [{ type: "normal", distance_meters: 5000, duration_seconds: 1700 }] }, "lb"), ["Run", "3.1 mi", "28 min"]); a.equal(Log.line({ title: "B", sets: [{ type: "normal", weight_kg: 100, reps: 5 }] }, "lb")[2], "220.5 lb"); });
test("picks the icon from the name, or from the sets", () => { const k = (t, e = []) => Log.kind(t, e, muscles), h = new Hevy("full", NOW); for (const [t, w] of [["Push", "chest"], ["Pull day", "back"], ["Leg Day", "legs"], ["Full Body A", "full"], ["Chest & Triceps", "chest"], ["Back and Biceps", "back"], ["Arms", "arms"], ["Abs", "core"], ["Easy run", "cardio"]]) a.equal(k(t), w, t); a.equal(k("Day 1", h.routines[0].exercises), "full"); const u = new Hevy("upperlower", NOW); a.equal(k("Upper A", u.routines[0].exercises), "chest"); a.equal(k("Upper B", u.routines[2].exercises), "back"); });
test("a logged workout takes its place, an extra one doesn't use the plan up, a deleted one comes back", () => {
  const { h, data: d } = make("upperlower"), t = h.today, first = d.plan.items.find(i => !i.done), n = d.plan.items.filter(i => !i.done).length, key = first.r.slice(2);
  const w = h.do(key, t); Log.merge(d, h.events, t); a.equal(d.plan.items.filter(i => !i.done).length, n - 1); a.equal(Log.view(d.plan.items.find(i => i.day === t && i.done), d).title, d.routines[first.r].title); rules(d, t);
  Log.merge(d, h.events, t); a.equal(d.plan.items.filter(i => !i.done).length, n - 1, "the same news twice changes nothing");
  h.events = []; h.do("run", t); Log.merge(d, h.events, t); const both = d.plan.items.filter(i => i.day === t); a.equal(both.length, 1); a.match(Log.view(both[0], d).title, / and Evening run$/); a.notEqual(Log.view(both[0], d).k, "cardio");
  h.events = []; h.drop(w); Log.merge(d, h.events, t); a.equal(d.plan.items.filter(i => !i.done).length, n); a.equal(d.plan.items.find(i => !i.done).r, first.r);
});
test("a workout done out of turn leaves the skipped one next", () => { const { h, data: d } = make("upperlower"), t = h.today, [x, y] = d.plan.items.filter(i => !i.done); h.do(y.r.slice(2), t); Log.merge(d, h.events, t); a.equal(d.plan.items.find(i => !i.done).id, x.id); a.ok(d.plan.items.some(i => i.done && i.id === y.id)); });
test("a workout near midnight lands on the day it was where the person is", () => { const { h, data: d } = make("upperlower"), t = h.today; h.do("run", t, false, 1); Log.merge(d, h.events, t); a.ok(d.plan.items.some(i => i.day === t && i.done)); a.equal(Log.dayIn("2027-01-13T20:00:00Z", tz), Plan.day(2027, 0, 14)); a.equal(Log.dayIn("2027-01-13T20:00:00Z", "America/New_York"), Plan.day(2027, 0, 13)); a.equal(Log.dayIn("2027-01-13T20:00:00Z", "Not/AZone"), Plan.day(2027, 0, 13)); });
test("days gone by count as missed, and the plan catches up", () => { const { h, data: d } = make("upperlower"), t = h.today + 1, S = Log.open(d, t), r = Plan.catchUp(S, t); a.equal(r.late.length, 1); a.ok(Plan.open(r.state).every(i => i.day >= t)); a.deepEqual(r.state.missed, [h.today]); a.ok(Log.accept(d, Log.shut(r.state), t)); rules(d, t); });
test("takes back what a person changed, and refuses anything else", () => {
  const { h, data: d } = make("upperlower"), t = h.today, S = Log.open(d, t), good = Log.shut(S), was = JSON.stringify(d); const bad = f => { const b = structuredClone(good); f(b); a.equal(Log.accept(d, b, t), false); a.equal(JSON.stringify(d), was); };
  bad(b => b.items.pop()); bad(b => b.items[0][0] = 9999); bad(b => b.items[0][1] = 1e9); bad(b => b.items[0][1] = "<b>"); bad(b => b.usual = []); bad(b => b.usual = [9]); bad(b => b.off = b.usual); bad(b => b.missed = Array(500).fill(t)); bad(b => b.items = null); a.equal(Log.accept(d, null, t), false);
  a.ok(Log.accept(d, good, t)); const it = Plan.next(S), r = Plan.miss(S, it.id); a.ok(Log.accept(d, Log.shut(r.state), t)); a.equal(Log.open(d, t).items.find(i => i.id === it.id).day, r.state.items.find(i => i.id === it.id).day);
});
test("400 made-up seasons of logging, missing, dragging and time off keep every rule", () => {
  let seed = 11; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, any = l => l[Math.floor(rnd() * l.length)];
  for (let n = 0; n < 400; n++) {
    const who = any(["upperlower", "ppl", "full", "loose", "twoaday", "fresh"]), { h, data: d } = make(who); let t = h.today, pinned = false; const mine = [];
    for (let k = 0; k < 12; k++) {
      t += Math.floor(rnd() * 3); h.events = []; const o = rnd();
      if (o < .5 && WHO[who].cycle.length) mine.push(h.do(rnd() < .8 ? (Plan.next(Log.open(d, t))?.r || "").replace(/^r-|^t:/, "") || any(WHO[who].cycle) : rnd() < .5 ? "run" : any(WHO[who].cycle), t)); if (o > .9 && mine.length) h.drop(mine.pop()); else if (o > .85 && mine.length) h.edit(any(mine), t - 1);
      Log.merge(d, h.events.slice().reverse(), t); Log.grow(d, t); let r = Plan.catchUp(Log.open(d, t), t);
      if (rnd() < .3) { const q = Plan.catchUp(Plan.miss(r.state, Plan.next(r.state).id).state, t); r = q; } if (rnd() < .3) { const i = any(Plan.open(r.state).slice(0, 8)); r = Plan.place(r.state, i.id, i.day + Math.floor(rnd() * 7) - 3); pinned = true; } if (rnd() < .1) r = Plan.setDays(r.state, any([[0, 2, 4], [0, 1, 3, 4], [1, 3, 5]]), any([[], [6]]));
      a.ok(Log.accept(d, Log.shut(r.state), t), "accepted"); rules(d, t, pinned); a.ok(JSON.stringify(d).length < 60000, "small");
    }
  }
});
test("takes the weekdays from what was logged, however little that is", () => {
  const T = Plan.day(2026, 11, 26), on = l => l.map(d => Plan.day(2026, 11, d)), u = (l, t = T) => Log.habit(l, t)?.usual ?? null;
  a.deepEqual(u(on([17, 18, 20, 24, 25])), [3, 4, 6]); a.deepEqual(look("starter", Date.UTC(2026, 11, 26, 6)).s.usual, [3, 4, 6]); // two weeks in, the second still going
  a.deepEqual(u(on([22, 24, 26])), [1, 3, 5]); a.equal(u(on([24, 25])), null); a.equal(u([]), null); // one week is enough, two days aren't
  const w = [0, 1, 2, 3, 4].flatMap(k => [30, 32, 34].map(d => Plan.day(2026, 10, 0) + d - 28 + 7 * k)).filter(D => D < T); a.equal(u(w).length, 3); a.equal(u([...w, T]).length, 3); // a week that has just begun takes nothing away
  a.deepEqual(u([...on([1, 3, 5]).map(D => D - 21), ...on([21, 23, 25])]), [0, 2, 4]); // after a break, the new days count
});
test("a plan nobody changed moves to the days that are really trained, and one that was changed stays", () => {
  const T = Plan.day(2026, 11, 26), plan = usual => { const { s, h } = look("starter", Date.UTC(2026, 11, 26, 6)); a.equal(h.today, T); const d = Log.build(s, { rot: ["r-upper", "r-lower"], usual, spare: [5] }, T); d.v = 2; return d; }, up = d => d.plan.items.filter(i => !i.done);
  let d = plan([0, 2, 4]), n = up(d).length; a.ok(Log.rehabit(d, T)); a.deepEqual(d.plan.usual, [3, 4, 6]); a.equal(up(d).length, n); a.ok(up(d).every(i => [3, 4, 6].includes(Plan.dow(i.day)))); rules(d, T); a.equal(Log.rehabit(d, T), false);
  d = plan([0, 2, 4]); const S = Log.open(d, T), one = Plan.next(S); a.ok(Log.accept(d, Log.shut(Plan.place(S, one.id, T + 3).state), T)); const pin = up(d)[0]; a.equal(pin.pin, T + 3); a.ok(Log.rehabit(d, T)); a.equal(up(d).find(i => i.id === one.id).day, T + 3); a.ok(up(d).slice(1).every(i => [3, 4, 6].includes(Plan.dow(i.day)))); rules(d, T, true);
  d = plan([0, 2, 6]); const was = JSON.stringify(d); a.equal(Log.rehabit(d, T), false); a.equal(JSON.stringify(d), was); a.deepEqual(Log.open(d, T).seen, [3, 4, 6]);
});
