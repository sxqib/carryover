/* The connected calendar: signing in, the first setup, and keeping the screen, the server and Hevy in step. Loaded after app.js. */
{
  const $ = id => document.getElementById(id), sc = window.app, { up, away, sheet } = window.sheets, tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  const today = () => { const d = new Date(); return Plan.day(d.getFullYear(), d.getMonth(), d.getDate()); };
  let rev = 0, live = false, saved = "", last = 0, feed = null, running = null;
  const text = S => JSON.stringify(Log.shut(S)), free = () => new Promise(ok => { const f = () => sc.holding ? setTimeout(f, 120) : ok(); f(); });

  async function ask(name, body) {
    let r, j; try { r = await fetch("/api/" + name, body ? { method: "POST", body: JSON.stringify({ tz, ...body }) } : {}); j = await r.json(); } catch { throw Object.assign(new Error("You’re offline. Changes are kept."), { kind: "later" }); }
    if (!r.ok) throw Object.assign(new Error(j.error || "That didn’t work."), { kind: j.kind }); return j;
  }
  /* One bar at the bottom: the way in for visitors, or one thing to know. */
  function bar(title, line, button, act) { $("bar").hidden = !title; document.body.classList.toggle("bar", !!title); if (title) { $("b1").textContent = title; $("b2").textContent = line; $("b3").textContent = button; $("b3").onclick = act; } }
  const ask4 = () => up($("ask")), visitor = () => bar("Sample month", "", "Connect Hevy", ask4);
  function trouble(e) {
    if (e.kind === "gone") { live = false; $("mine").hidden = true; sc.load(Plan.sample()); return bar("Hevy is disconnected", e.message, "Connect", ask4); }
    bar("Not up to date", e.message, "Try again", () => { bar(); refresh(); });
  }

  /* ---------- saving: only the newest state matters, one request at a time ---------- */
  window.onplan = () => { if (live && text(sc.S) !== saved) { clearTimeout(save.t); save.t = setTimeout(save, 350); } };
  function save() { clearTimeout(save.t); return running ||= (async () => { await null; try { while (live && text(sc.S) !== saved) { await free(); const t = text(sc.S); try { rev = (await ask("save", { rev, plan: JSON.parse(t) })).rev; saved = t; } catch (e) { if (e.kind !== "old" && e.kind !== "input") throw e; take(await ask("me"), e.kind === "old"); } } } catch (e) { trouble(e); } finally { running = null; } })(); }
  /* Put the server's plan on the screen. Whatever was moved here since the last save stays moved. */
  function take(me, keep = true, words) {
    if (!me || !me.plan) return trouble({ kind: "gone", message: "Connect again to see your plan." }); const mine = keep && live && text(sc.S) !== saved ? sc.S : null; rev = me.rev; saved = text(me.plan); feed = me.feed; const now = { ...(mine ? Log.blend(me.plan, mine) : me.plan), today: today() };
    sc.sync(now, words);
  }
  async function refresh() {
    if (!live) return; last = Date.now();
    try { await save(); const had = sc.S.items.filter(i => i.hevy).length, r = await ask("sync", {}); await free(); const got = r.plan.items.filter(i => i.hevy).slice(had > 0 ? -1 : 0)[0]; bar(); take(r, true, r.added === 1 && got ? `${got.title} is in from Hevy` : r.added > 1 ? `${r.added} workouts are in from Hevy` : null); setTimeout(morning, r.added ? 1500 : 500); } catch (e) { trouble(e); }
  }
  const morning = async () => { await free(); if (live) { sc.catchUp(today()); window.onplan(); } };
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && Date.now() - last > 20000) refresh(); else if (document.visibilityState === "hidden" && live) save(); });

  function show(me, arrive) { live = true; rev = me.rev; feed = me.feed; saved = text(me.plan); $("mine").hidden = false; sc.load({ ...me.plan, today: today() }, arrive); bar(); }

  /* ---------- the first setup ---------- */
  const chip = (el, k) => { el.innerHTML = `<b class="ic k-${k} done"><i></i></b>`; };
  const KINDS = ["chest", "back", "legs", "shoulders", "arms", "core", "full", "cardio"], ago = (D, t) => t - D < 1 ? "today" : t - D < 2 ? "yesterday" : t - D < 14 ? `${t - D} days ago` : `${Math.round((t - D) / 7)} weeks ago`;
  async function setup() {
    const d = $("setup"); $("st").textContent = "Reading your workouts"; $("sw").hidden = false; $("sb").hidden = $("make").hidden = $("oops").hidden = true; if (!d.open) up(d);
    const fail = (e, again) => { $("sw").hidden = true; $("oops").textContent = e.message; $("oops").hidden = false; $("make").hidden = false; $("make").disabled = false; $("make").textContent = "Try again"; $("make").onclick = again; };
    let s; try { s = await ask("look", {}); } catch (e) { if (e.kind === "gone") { d.close(); return trouble(e); } return fail(e, setup); }
    if (!s.list.length) { $("st").textContent = "No workouts in Hevy yet"; return fail({ message: "Log one in Hevy, then come back." }, setup); }
    const list = s.list.map((o, n) => ({ ...o, key: n })); let days = { usual: s.usual, spare: s.spare };
    $("st").textContent = s.seen ? "How you train" : "Your routines";
    const paint = focus => {
      const on = list.filter(o => o.use), rest = list.filter(o => !o.use), all = [...on, ...rest]; list.splice(0, list.length, ...all);
      $("rows").replaceChildren(...all.map((o, n) => { const li = document.createElement("li"); if (!o.use) li.className = "no"; const pic = document.createElement("button"), name = document.createElement("span"), sub = document.createElement("small"), up = document.createElement("button"), use = document.createElement("button");
        pic.className = "pic"; pic.setAttribute("aria-label", `Icon for ${o.title}: ${Icons.NAME[o.k]}. Change it`); chip(pic, o.k); pic.onclick = () => { o.k = KINDS[(KINDS.indexOf(o.k) + 1) % KINDS.length]; o.mine = true; paint("p" + o.key); };
        name.textContent = o.title; if (o.last != null) { sub.textContent = ago(o.last, s.today); name.append(sub); }
        up.className = "up"; up.setAttribute("aria-label", `Move ${o.title} up`); up.innerHTML = '<svg viewBox="0 0 24 24"><path d="M12 19V5M6 11l6-6 6 6"/></svg>'; up.disabled = !o.use || !n; up.onclick = () => { list.splice(n, 1); list.splice(n - 1, 0, o); paint("u" + o.key); };
        use.className = "use"; use.setAttribute("aria-label", o.title); use.setAttribute("aria-pressed", String(o.use)); use.innerHTML = '<i><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></i>'; use.onclick = () => { o.use = !o.use; paint("c" + o.key); };
        pic.dataset.f = "p" + o.key; up.dataset.f = "u" + o.key; use.dataset.f = "c" + o.key; li.append(pic, name, up, use); return li; }));
      $("make").disabled = !on.length; if (focus) d.querySelector(`[data-f="${focus}"]`)?.focus({ preventScroll: true });
    };
    window.dayRows($("sdays"), $("sspare"), () => days, v => { days = v; }); paint(); $("sw").hidden = true; $("sb").hidden = $("make").hidden = false; $("make").textContent = "Make my month";
    $("make").onclick = async () => { const on = list.filter(o => o.use); $("make").disabled = true; $("oops").hidden = true; try { const me = await ask("start", { rot: on.map(o => o.id), icons: Object.fromEntries(on.filter(o => o.mine).map(o => [o.id, o.k])), ...days }); d.close(); last = Date.now(); show(me, true); } catch (e) { if (e.kind === "gone") { d.close(); return trouble(e); } $("oops").textContent = e.message; $("oops").hidden = false; $("make").disabled = false; } };
  }
  sheet($("setup"), () => !live); sheet($("ask"));

  /* ---------- the settings that only a connected plan has ---------- */
  const feedUi = () => { const url = feed && `${location.origin}/cal/${feed}.ics`; $("feed").hidden = $("feednote").hidden = !feed; $("cal").textContent = feed ? "Hide from phone calendar" : "Show in phone calendar"; if (url) $("sub").href = url.replace(/^https?:/, "webcal:"); };
  window.onmenu = () => { feedUi(); $("off").dataset.sure = ""; $("off").firstChild.textContent = "Disconnect and delete my data"; };
  $("cal").onclick = async () => { try { feed = (await ask("feed", { on: !feed })).feed; feedUi(); } catch (e) { $("menu").close(); trouble(e); } };
  $("copy").onclick = () => navigator.clipboard.writeText(`${location.origin}/cal/${feed}.ics`).then(() => { $("copy").textContent = "Copied"; setTimeout(() => { $("copy").textContent = "Copy address"; }, 1600); }, () => {});
  $("change").onclick = () => { away($("menu")); setup(); };
  $("off").onclick = async () => { const b = $("off"); if (!b.dataset.sure) { b.dataset.sure = "1"; b.firstChild.textContent = "Tap again to delete"; return; } try { await ask("leave", {}); live = false; $("mine").hidden = true; $("menu").close(); sc.load(Plan.sample()); visitor(); } catch (e) { $("menu").close(); trouble(e); } };
  $("gohevy").onclick = () => { location.href = "/auth/hevy"; };

  /* ---------- opening the page ---------- */
  const SAID = { declined: ["Hevy wasn’t connected", ""], expired: ["That sign-in ran out", "Start again."], later: ["Hevy didn’t answer", "Try again in a minute."], soon: ["Connecting opens soon", ""] };
  (async () => {
    const said = SAID[new URLSearchParams(location.search).get("said")]; if (said) history.replaceState(null, "", "/");
    if (!/(^|; )in=1/.test(document.cookie)) return said ? bar(...said, "Connect Hevy", ask4) : visitor();
    let me; try { me = await ask("me"); } catch (e) { return bar("Not connected right now", e.message, "Try again", () => location.reload()); }
    if (!me) { sc.load(Plan.sample()); return visitor(); } if (!me.plan) return setup(); show(me); refresh();
  })();
}
