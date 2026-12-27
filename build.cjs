/* node build.cjs sample           dist/index.html, one file with a made-up plan
   node build.cjs site <address>   site/, ready for Cloudflare Pages, with the server in _worker.js */
const fs = require("fs"), path = require("path"), at = f => path.join(__dirname, f), read = f => fs.readFileSync(at(f), "utf8"), [, , mode = "sample", origin = "", title = "Carryover"] = process.argv;
const drop = (s, k) => s.replace(new RegExp(`<!--${k}-->[\\s\\S]*?<!--/${k}-->|/\\*${k}\\*/[\\s\\S]*?/\\*/${k}\\*/`, "g"), ""), keep = (s, k) => s.replace(new RegExp(`<!--/?${k}-->|/\\*/?${k}\\*/`, "g"), ""), js = l => l.map(n => read(`src/${n}.js`).replace(/^if \(typeof module.*\n?/m, "")).join("\n");
if (mode === "sample") { fs.mkdirSync(at("dist"), { recursive: true }); fs.writeFileSync(at("dist/index.html"), keep(drop(read("src/page.html"), "SITE"), "SAMPLE").replaceAll("/*TITLE*/", title).replace("/*CODE*/", () => js(["icons", "plan", "view"]))); console.log("dist/index.html", fs.statSync(at("dist/index.html")).size); }
else {
  if (!/^https:\/\/[a-z0-9.-]+$/.test(origin)) throw new Error("Give the address, like https://example.com"); const out = f => at("site/" + f), contact = process.env.CONTACT || "";
  fs.rmSync(at("site"), { recursive: true, force: true }); fs.cpSync(at("static"), at("site"), { recursive: true }); const page = f => (contact ? keep : drop)(keep(drop(read(f), "SAMPLE"), "SITE"), "CONTACT").replaceAll("/*TITLE*/", title).replace("/*WRITE*/", contact);
  /* The script's name comes from what is in it, so a phone can never pair a new page with an old script it kept. */
  const code = js(["icons", "plan", "log", "first", "view", "site"]), app = `app.${require("crypto").createHash("sha256").update(code).digest("hex").slice(0, 10)}.js`;
  fs.writeFileSync(out("index.html"), page("src/page.html").replace("/*APP*/", "/" + app)); fs.writeFileSync(out("privacy.html"), page("src/privacy.html")); fs.writeFileSync(out(app), code);
  fs.writeFileSync(out("manifest.webmanifest"), JSON.stringify({ name: title + " for Hevy", short_name: title, start_url: "/", display: "standalone", background_color: "#F4F4F5", theme_color: "#F4F4F5", icons: [192, 512].map(n => ({ src: `/icon-${n}.png`, sizes: `${n}x${n}`, type: "image/png", purpose: "any" })) }));
  fs.writeFileSync(out("_worker.js"), js(["plan", "log", "server"]) + `\nexport default { fetch: (r, env) => worker.fetch(r, Object.create(env, { ORIGIN: { value: ${JSON.stringify(origin)} } })) };\n`);
  for (const f of fs.readdirSync(at("site"))) console.log(f, fs.statSync(out(f)).size);
}
