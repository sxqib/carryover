/* The plan: which day each workout is on, and what moves when a day is missed.
   Days are whole numbers counted from 1 January 1970, so months are only labels on one long line. */
const Plan = (() => {
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  const day = (y, m, d) => Math.round(Date.UTC(y, m, d) / 864e5);
  const parts = D => { const t = new Date(D * 864e5); return { y: t.getUTCFullYear(), m: t.getUTCMonth(), d: t.getUTCDate() }; };
  const dow = D => ((D + 3) % 7 + 7) % 7;            // Monday is 0
  const week = D => Math.floor((D + 3) / 7);         // Monday to Sunday
  const monthOf = D => { const p = parts(D); return p.y * 12 + p.m; };
  const first = M => day(Math.floor(M / 12), ((M % 12) + 12) % 12, 1);
  const title = M => ({ name: MONTHS[((M % 12) + 12) % 12], year: String(Math.floor(M / 12)) });
  const say = D => `${DAYS[dow(D)]} ${parts(D).d}`;

  /* What each kind of workout tires. Real workouts bring their own list. */
  const WORKS = {
    chest: ["chest", "shoulders", "triceps"], back: ["back", "biceps"], legs: ["legs"], shoulders: ["shoulders", "triceps"],
    arms: ["biceps", "triceps"], core: ["core"], full: ["chest", "back", "legs"], cardio: [], rest: [],
  };
  const works = i => i.works || WORKS[i.k] || [];
  const shared = (a, b) => works(a).filter(m => works(b).includes(m));
  const copy = s => JSON.parse(JSON.stringify(s));
  const open = s => s.items.filter(i => !i.done);
  const next = s => open(s)[0] || null;
  const on = (s, D) => s.items.find(i => i.day === D) || null;
  const left = (s, M) => open(s).filter(i => monthOf(i.day) === M).length;

  /* Why a workout can't stand on day D, or "" when it can. `set` holds what is already placed. */
  const usedTo = (s, a, b) => !!s.ok && s.ok.includes([a.r, b.r].sort().join("|")); // pairs this person already does back to back
  function clash(s, it, D, set) {
    if (set.some(o => o.day === D)) return "taken";
    const near = set.find(o => Math.abs(o.day - D) < 2 && shared(o, it).length && !usedTo(s, o, it));
    if (near) return `${DAYS[dow(D)]} is too close to ${near.title.toLowerCase()}`;
    return "";
  }
  const full = (s, D, set) => set.filter(o => !o.x && week(o.day) === week(D)).length >= s.cap; // extras on top of the plan don't count
  /* The first good day from `from` on, keeping to the usual days. Used for new workouts, never to move one. */
  function slot(s, it, from, set) {
    for (let n = 0, D = from; n < 200; n++, D++) {
      if (n < 28 ? !s.usual.includes(dow(D)) : s.off.includes(dow(D))) continue;
      if (!s.blocked.includes(D) && !clash(s, it, D, set) && !full(s, D, set)) return D;
    }
    return from;
  }
  /* Put these workouts, in order, on the usual days after everything that is already there. */
  function lay(s, list, from) {
    const set = s.items.filter(i => !list.includes(i)); let last = Math.max(from - 1, ...set.map(i => i.day));
    for (const it of list) { it.day = last = slot(s, it, last + 1, set); delete it.pin; set.push(it); if (!s.items.includes(it)) s.items.push(it); }
    return s;
  }
  /* A new morning: whatever was planned for a day that has gone, and not done, was missed. */
  function catchUp(s, today) {
    const n = copy(s), late = open(n).filter(i => i.day < today); n.today = today; n.missed.push(...late.map(i => i.day));
    const r = replan(n); r.late = late.map(i => i.id); return r;
  }
  /* Walk the open workouts in order. Each keeps its day if it can, or takes the first later day that passes every rule. */
  function replan(s, id = -1, from = 0, chosen = false) {
    const out = copy(s), set = out.items.filter(i => i.done), moves = []; let why = "";
    let last = Math.max(0, ...set.map(i => i.day)); const pushedIn = new Set(); // weeks that took in a workout from the week before
    for (const it of open(out)) {
      const was = it.day, mine = it.id === id;
      if (mine && chosen) it.pin = from;
      let D = Math.max(was, last + 1, out.today, mine ? from : 0);
      for (let n = 0; n < 400; n++, D++) {
        const asked = D === it.pin; // a day picked by hand can be a day off
        if (!asked && (out.off.includes(dow(D)) || out.blocked.includes(D))) continue;
        /* Spare days catch a week up. Once work spills into the next week, everything falls back into the usual days. */
        if (!asked && D !== was && out.usual && !out.usual.includes(dow(D)) && (week(D) !== week(was) || pushedIn.has(week(D)))) continue;
        const c = clash(out, it, D, set);
        if (c) { if (mine && c !== "taken") why ||= c; continue; }
        if (!asked && full(out, D, set)) continue;
        break;
      }
      it.day = D; last = D; set.push(it); if (week(D) > week(was)) pushedIn.add(week(D));
      if (D !== was) moves.push({ id: it.id, was, now: D });
    }
    return { state: out, moves, why };
  }
  function miss(s, id) {
    const it = s.items.find(i => i.id === id), n = copy(s);
    n.missed.push(it.day); if (it.day !== s.today) n.blocked.push(it.day);
    return replan(n, id, it.day + 1);
  }
  /* Put a workout on another day by hand. The rest make room, and nothing passes anything else. */
  function place(s, id, D) {
    const n = copy(s), k = n.items.findIndex(i => i.id === id), it = n.items[k], prev = n.items[k - 1];
    const lo = Math.max(n.today, prev ? prev.day + 1 : 0), was = it.day;
    if (D >= was) return D === was ? { state: n, moves: [], why: "" } : replan(n, id, D, true);
    it.day = it.pin = Math.max(lo, D);
    const before = n.items.slice(0, k); let why = "";
    while (it.day < was) { const c = clash(n, it, it.day, before); if (!c) break; why ||= c === "taken" ? "" : c; it.pin = ++it.day; }
    const r = replan(n); r.moves = r.state.items.filter((i, j) => i.day !== s.items[j].day).map(i => ({ id: i.id, was: s.items.find(o => o.id === i.id).day, now: i.day }));
    r.why = why; return r;
  }
  /* A real workout ticked early counts for today. In the sample, time jumps ahead instead. */
  function finish(s, id) {
    const n = copy(s), it = n.items.find(i => i.id === id); it.done = true; delete it.pin;
    if (it.day > s.today) { if (s.live) it.day = s.today; else n.today = it.day; }
    return { state: n, moves: [], why: "" };
  }
  /* `usual` are the days with a workout each week, `spare` the ones kept for catching up. */
  function setDays(s, usual, spare) {
    const n = copy(s); n.usual = usual; n.off = [0, 1, 2, 3, 4, 5, 6].filter(d => !usual.includes(d) && !spare.includes(d)); n.cap = usual.length;
    lay(n, open(n), n.today); return { state: n, moves: n.items.filter((i, j) => i.day !== s.items[j].day).map((i) => ({ id: i.id, was: s.items.find(o => o.id === i.id).day, now: i.day })), why: "" };
  }

  /* A made-up month for looking around without an account. */
  const EX = {
    chest: [["Bench press", "4 × 6", "80 kg"], ["Incline dumbbell press", "3 × 10", "26 kg"], ["Cable fly", "3 × 12", "15 kg"], ["Triceps pushdown", "3 × 12", "25 kg"]],
    back: [["Pull-up", "4 × 8", "Body"], ["Barbell row", "4 × 8", "65 kg"], ["Lat pulldown", "3 × 10", "55 kg"], ["Hammer curl", "3 × 12", "14 kg"]],
    legs: [["Squat", "4 × 6", "100 kg"], ["Romanian deadlift", "3 × 8", "80 kg"], ["Leg press", "3 × 12", "140 kg"], ["Calf raise", "3 × 15", "60 kg"]],
    shoulders: [["Overhead press", "4 × 6", "45 kg"], ["Lateral raise", "4 × 12", "10 kg"], ["Face pull", "3 × 15", "20 kg"]],
    arms: [["Barbell curl", "4 × 10", "30 kg"], ["Skull crusher", "4 × 10", "28 kg"], ["Incline curl", "3 × 12", "10 kg"]],
    core: [["Hanging leg raise", "4 × 10", "Body"], ["Cable crunch", "3 × 15", "30 kg"], ["Plank", "3 × 60 s", "Body"]],
    full: [["Deadlift", "3 × 5", "120 kg"], ["Push press", "3 × 6", "50 kg"], ["Front squat", "3 × 8", "70 kg"]],
    cardio: [["Easy run", "5 km", "30 min"], ["Rowing", "1 km", "4 min"]],
  };
  const TITLE = { chest: "Chest", back: "Back", legs: "Legs", shoulders: "Shoulders", arms: "Arms", core: "Core", full: "Full body", cardio: "Cardio" };
  function sample() {
    const today = day(2027, 0, 14), items = [], add = (k, D) => items.push({ id: items.length, k, title: TITLE[k], day: D, done: D < today, ...(D < today ? was(k, D) : { ex: EX[k] }) });
    /* Weeks ago the weights were a little lighter, as they would have been. */
    const was = (k, D) => { const back = Math.floor((today - D) / 14) + 1, ex = EX[k].map(([n, a, b], j) => { const kg = parseFloat(b); return [n, a, kg >= 20 && (j + back) % 2 ? `${kg - 2.5 * back} kg` : b]; }); return { ex, min: 48 + D % 5 * 4, vol: ex.reduce((v, [, a, b]) => { const [x, y] = a.split(" × ").map(Number); return v + (parseFloat(b) && y ? x * y * parseFloat(b) : 0); }, 0) }; };
    const split = ["chest", "back", "legs", "shoulders"], slot = [0, 1, 3, 4], start = day(2026, 10, 30);
    for (let w = 0; w < 9; w++) for (let n = 0; n < 4; n++) {
      const D = start + w * 7 + slot[n]; if (w === 4 || (w === 3 && n > 2) || (w === 8 && n === 3)) continue; // a week off at New Year, a lighter last week
      add(split[n], D);
    }
    for (let w = 9; w < 17; w++) [["full", 0], ["cardio", 1], ["arms", 3], ["core", 4]].forEach(([k, d]) => add(k, start + w * 7 + d));
    return { today, usual: [0, 1, 3, 4], off: [5, 6], blocked: [], missed: [], cap: 4, items };
  }
  return { MONTHS, DAYS, day, parts, dow, week, monthOf, first, title, say, WORKS, works, shared, copy, open, next, on, left, replan, miss, place, finish, setDays, lay, catchUp, sample, TITLE };
})();
if (typeof module !== "undefined") module.exports = Plan;
