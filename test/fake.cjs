/* Made-up Hevy accounts with the shapes developers.hevy.com describes, and the parts of Cloudflare the server uses. */
const { DatabaseSync } = require("node:sqlite"), fs = require("fs"), path = require("path"), Plan = require("../src/plan.js");
const NAMES = {
  "Bench Press (Barbell)": "chest", "Incline Bench Press (Dumbbell)": "chest", "Chest Fly (Dumbbell)": "chest", "Overhead Press (Barbell)": "shoulders", "Lateral Raise (Dumbbell)": "shoulders", "Triceps Rope Pushdown": "triceps", "Skullcrusher (Barbell)": "triceps",
  "Pull Up": "lats", "Bent Over Row (Barbell)": "upper_back", "Lat Pulldown (Cable)": "lats", "Face Pull": "shoulders", "Bicep Curl (Barbell)": "biceps", "Hammer Curl (Dumbbell)": "biceps",
  "Squat (Barbell)": "quadriceps", "Romanian Deadlift (Barbell)": "hamstrings", "Leg Press (Machine)": "quadriceps", "Standing Calf Raise (Machine)": "calves", "Deadlift (Barbell)": "glutes", "Hanging Leg Raise": "abdominals",
  "Bench Press (Dumbbell)": "chest", "Chest Fly (Machine)": "chest", "Dumbbell Row": "upper_back", "Bicep Curl (Dumbbell)": "biceps", "Triceps Extension (Dumbbell)": "triceps", "Goblet Squat": "quadriceps", "Romanian Deadlift (Dumbbell)": "hamstrings", "Reverse Crunch": "abdominals", "Shoulder Press (Dumbbell)": "shoulders", "Leg Extension (Machine)": "quadriceps",
  "Plank": "abdominals", "Running": "cardio",
};
const idOf = t => { let h = 2166136261; for (const c of t) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h.toString(16).toUpperCase().padStart(8, "0"); };
const templates = [...Object.entries(NAMES).map(([title, g]) => ({ id: idOf(title), title, type: title === "Running" ? "distance_duration" : "weight_reps", primary_muscle_group: g, secondary_muscle_groups: [], is_custom: false })),
  ...Array.from({ length: 420 }, (_, i) => ({ id: "X" + i, title: "Other exercise " + i, type: "weight_reps", primary_muscle_group: "other", secondary_muscle_groups: [], is_custom: false }))];
const set = o => ({ index: 0, type: "normal", weight_kg: null, reps: null, rep_range: null, distance_meters: null, duration_seconds: null, custom_metric: null, rpe: null, ...o });
const ex = (title, n, reps, kg, more = {}) => ({ index: 0, title, exercise_template_id: idOf(title), superset_id: null, notes: "", sets: [...(kg > 50 ? [set({ type: "warmup", weight_kg: 20, reps: 10 })] : []), ...Array.from({ length: n }, () => set({ reps, weight_kg: kg, ...more }))] });
const R = {
  push: ["Push", [ex("Bench Press (Barbell)", 4, 6, 80), ex("Incline Bench Press (Dumbbell)", 3, null, 26, { rep_range: { start: 8, end: 12 } }), ex("Lateral Raise (Dumbbell)", 3, 15, 10), ex("Triceps Rope Pushdown", 3, 12, 25)]],
  pull: ["Pull", [ex("Pull Up", 4, 8, null), ex("Bent Over Row (Barbell)", 4, 8, 65), ex("Bicep Curl (Barbell)", 3, 10, 30)]],
  legs: ["Legs", [ex("Squat (Barbell)", 4, 6, 100), ex("Romanian Deadlift (Barbell)", 3, 8, 80), ex("Standing Calf Raise (Machine)", 3, 15, 60)]],
  upA: ["Upper A", [ex("Bench Press (Barbell)", 4, 6, 80), ex("Bent Over Row (Barbell)", 4, 8, 65), ex("Overhead Press (Barbell)", 3, 8, 45)]],
  loA: ["Lower A", [ex("Squat (Barbell)", 4, 6, 100), ex("Leg Press (Machine)", 3, 12, 140)]],
  upB: ["Upper B", [ex("Pull Up", 5, 8, null), ex("Incline Bench Press (Dumbbell)", 3, 10, 26), ex("Hammer Curl (Dumbbell)", 3, 12, 14)]],
  loB: ["Lower B", [ex("Deadlift (Barbell)", 3, 5, 120), ex("Leg Press (Machine)", 3, 12, 140)]],
  first: ["01 • Full Body (Weeks 1–2)", [ex("Bench Press (Dumbbell)", 2, 10, 4), ex("Lat Pulldown (Cable)", 2, 12, null), ex("Chest Fly (Machine)", 2, 10, null), ex("Dumbbell Row", 2, 10, 4), ex("Lateral Raise (Dumbbell)", 2, 12, 1), ex("Bicep Curl (Dumbbell)", 2, 12, 3), ex("Triceps Extension (Dumbbell)", 2, 12, 3), ex("Goblet Squat", 2, 12, 6), ex("Romanian Deadlift (Dumbbell)", 2, 10, 4), ex("Reverse Crunch", 2, 12, null)]],
  upper: ["02 • Upper Body (Weeks 3–6)", [ex("Shoulder Press (Dumbbell)", 3, 10, 6), ex("Lateral Raise (Dumbbell)", 3, 12, 3), ex("Dumbbell Row", 3, 10, 8), ex("Bicep Curl (Dumbbell)", 2, 12, 4)]],
  lower: ["03 • Lower Body (Weeks 3–6)", [ex("Goblet Squat", 3, 12, 10), ex("Romanian Deadlift (Dumbbell)", 3, 10, 8), ex("Leg Extension (Machine)", 3, 12, 20)]],
  fbA: ["Day 1", [ex("Squat (Barbell)", 3, 5, 100), ex("Bench Press (Barbell)", 3, 5, 80), ex("Bent Over Row (Barbell)", 3, 8, 65)]],
  fbB: ["Day 2", [ex("Deadlift (Barbell)", 3, 5, 120), ex("Overhead Press (Barbell)", 3, 8, 45), ex("Pull Up", 3, 8, null)]],
};
/* who: which routines in which order, on which weekdays, how often a day is skipped, and what's odd about them */
const WHO = {
  ppl: { cycle: ["push", "pull", "legs"], days: [0, 1, 2, 3, 4, 5], skip: .1, unit: "lbs" }, upperlower: { cycle: ["upA", "loA", "upB", "loB"], days: [0, 1, 3, 4], skip: .12 }, full: { cycle: ["fbA", "fbB"], days: [0, 2, 4], skip: 0 },
  loose: { cycle: ["push", "pull", "legs"], days: [0, 2, 4], skip: .1, noRoutines: true }, twoaday: { cycle: ["upA", "loA"], days: [1, 3], skip: 0, run: true }, fresh: { cycle: ["push", "pull", "legs"], days: [], skip: 0 }, empty: { cycle: [], days: [], skip: 0 },
  /* Two weeks in: one routine done five times on Thu, Fri, Sun, Thu and Fri, and two more waiting for later weeks. */
  starter: { cycle: ["first", "upper", "lower"], days: [], skip: 0, on: ["first", 5, [3, 4, 6]] },
};
class Hevy {
  constructor(who = "upperlower", now = Date.now(), tzOff = 5) {
    const w = this.who = WHO[who]; this.n = 0; this.now = now; this.off = tzOff; let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    this.routines = w.noRoutines ? [] : w.cycle.map(k => ({ id: "r-" + k, title: R[k][0], folder_id: null, updated_at: "", created_at: "", exercises: structuredClone(R[k][1]) }));
    this.workouts = []; this.events = []; const today = this.today = Math.floor((now + tzOff * 36e5) / 864e5); let c = 0;
    for (let D = today - 90; D < today; D++) if (w.days.includes(Plan.dow(D)) && rnd() >= w.skip) { this.do(w.cycle[c++ % w.cycle.length], D, true); if (w.run && c % 2) this.do("run", D, true); }
    if (w.on) { const [k, n, on] = w.on, last = []; for (let D = today - 1; last.length < n; D--) if (on.includes(Plan.dow(D))) last.unshift(D); for (const D of last) { const x = this.do(k, D, true); x.end_time = new Date(Date.parse(x.start_time) + 55 * 6e4).toISOString(); x.exercises[0].sets[1].reps = 13; } }
  }
  do(k, D, quiet, hour = 18) { // someone finishes a workout
    if (k !== "run" && !R[k]) throw new Error("no routine " + k); const [title, exercises] = k === "run" ? ["Evening run", [ex("Running", 1, null, null, { distance_meters: 5000, duration_seconds: 1700 })]] : R[k], at = new Date(D * 864e5 + (hour - this.off) * 36e5).toISOString();
    const w = { id: "w-" + ++this.n, title, routine_id: this.who.noRoutines || k === "run" ? null : "r-" + k, description: "", start_time: at, end_time: at, updated_at: at, created_at: at, exercises: structuredClone(exercises).map(e => ({ ...e, sets: e.sets.map(s => ({ ...s, reps: s.reps ?? s.rep_range?.end ?? null, rep_range: null })) })) };
    this.workouts.unshift(w); if (!quiet) this.events.unshift({ type: "updated", workout: w }); return w;
  }
  edit(w, D) { const at = new Date(D * 864e5 + 13 * 36e5).toISOString(); w.start_time = at; this.events.unshift({ type: "updated", workout: w }); }
  drop(w) { this.workouts = this.workouts.filter(x => x !== w); this.events.unshift({ type: "deleted", id: w.id, deleted_at: "" }); }
}
function d1() {
  const db = new DatabaseSync(":memory:"); db.exec(fs.readFileSync(path.join(__dirname, "../schema.sql"), "utf8"));
  const prep = (sql, args = []) => ({ bind: (...a) => prep(sql, a), first: async () => db.prepare(sql).get(...args) ?? null, all: async () => ({ results: db.prepare(sql).all(...args) }), run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...args).changes) } }) });
  return { prepare: s => prep(s), batch: async l => { for (const x of l) await x.run(); }, db };
}
/* The network: Hevy's sign-in and API for one account, and a browser with cookies in front of our server. */
class Net {
  constructor(worker, who, now) { this.worker = worker; this.hevy = new Hevy(who, now); this.jar = new Map(); this.calls = []; this.busy = 0; this.r = 0; this.live = "none"; this.revoked = false; this.env = { DB: d1(), ASSETS: { fetch: async () => new Response("page", { headers: { "content-type": "text/html" } }) }, ORIGIN: "https://carry.test", HEVY_CLIENT_ID: "id-for-tests", HEVY_CLIENT_SECRET: "made-up-for-tests", TOKEN_KEY: "made-up-for-tests-only-000000" }; globalThis.fetch = async (u, i = {}) => this.answer(new URL(u), i); }
  expire() { this.live = "gone"; }
  answer(u, i) {
    this.calls.push(`${i.method || "GET"} ${u.pathname}`); const j = (b, status = 200) => new Response(JSON.stringify(b), { status });
    if (u.href === "https://hevy.com/api/token") {
      const p = new URLSearchParams(String(i.body)); if (p.get("client_secret") !== "made-up-for-tests") return j({}, 401);
      if (p.get("grant_type") === "refresh_token" ? this.revoked || p.get("refresh_token") !== "hr-" + this.r : p.get("code") !== "good") return j({ error: "invalid_grant" }, 400);
      this.live = "h-" + ++this.r; return j({ access_token: this.live, token_type: "Bearer", refresh_token: "hr-" + this.r, expires_in: 3600, user_id: "u1", username: "sam_lifts", profile_pic: null });
    }
    if (u.host !== "api.hevyapp.com") throw new Error("Unexpected request to " + u.host); if ((i.method || "GET") !== "GET") throw new Error("The app must never write to Hevy");
    if (new Headers(i.headers).get("authorization") !== "Bearer " + this.live) return j({ error: "Unauthorized" }, 401); if (this.busy) { this.busy--; return new Response("", { status: 429 }); }
    const page = (name, list, max) => { const n = +u.searchParams.get("page"), z = +u.searchParams.get("pageSize"); if (z > max) return j({ error: "pageSize" }, 400); return j({ page: n, page_count: Math.max(1, Math.ceil(list.length / z)), [name]: list.slice((n - 1) * z, n * z) }); };
    const at = u.pathname; if (at === "/v1/user/info") return j({ data: { id: "u1", name: "Sam", url: "", weight_unit: this.hevy.who.unit || "kg" } });
    if (at === "/v1/exercise_templates") return page("exercise_templates", templates, 100); if (at === "/v1/routines") return page("routines", this.hevy.routines, 10); if (at === "/v1/workouts") return page("workouts", this.hevy.workouts, 10); if (at === "/v1/workouts/events") return page("events", this.hevy.events, 10);
    const t = templates.find(t => at === "/v1/exercise_templates/" + t.id); return t ? j(t) : j({ error: "Not found" }, 404);
  }
  async visit(p, init = {}) {
    const h = new Headers(init.headers); h.set("cookie", [...this.jar].map(([k, v]) => `${k}=${v}`).join("; ")); const r = await this.worker.fetch(new Request("https://carry.test" + p, { ...init, headers: h, redirect: "manual" }), this.env, { waitUntil() {} });
    for (const c of r.headers.getSetCookie()) { const [k, v] = c.split(";")[0].split("="); if (/Max-Age=0/.test(c)) this.jar.delete(k); else this.jar.set(k, v); } return r;
  }
  async post(name, body = {}) { const r = await this.visit("/api/" + name, { method: "POST", headers: { origin: "https://carry.test" }, body: JSON.stringify({ tz: "Asia/Tashkent", ...body }) }); return { status: r.status, body: await r.json() }; }
  async signIn(code = "good") { const r = await this.visit("/auth/hevy"), s = new URL(r.headers.get("location")).searchParams.get("state"); return this.visit(`/auth/hevy/back?code=${code}&state=${s}`); }
}
module.exports = { Hevy, Net, templates, WHO, muscles: Object.fromEntries(templates.map(t => [t.id, t.primary_muscle_group])) };
