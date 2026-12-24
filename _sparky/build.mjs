// Builds purohitvansh.com/sparky from the Claude Design canvas.
//
//   design/Main.dc.html      the page        (board "Website")
//   design/Standby.dc.html   the live clock  (board "Standby, website wala, live")
//   design/beach.webp        the desktop picture
//
// To take in a new version of the design, replace those files and run: npm install, then npm run build.
// The markup, styles and logic are the design's own. The only changes are the ones listed under PATCHES:
// each must match the design exactly, so a changed design stops the build instead of losing one of them.
//
// This folder starts with an underscore, so GitHub Pages does not publish it. What it writes to ../sparky is
// the page: index.html (already drawn, for search engines and a quick first view), sparky.css, sparky.js.
import { build } from "esbuild";
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, "..", "sparky");
const TMP = join(HERE, "node_modules", ".sparky-build");
const LIST = "https://sparky-waitlist.purohitvansh-chat-worker.workers.dev";   // the waitlist Worker

/* ---------- PATCHES: what the real page needs and the design could only show ---------- */

const PICTURE = [`src="/_blob/0bedd3035e05b1ec8f9fb7583c66bf05"`, `src="beach.webp"`];
const TROUBLE = (style) => `<sc-if value="{{ failed }}"><p class="fine" style="margin: 14px 0 0; font-size: 17px; ${style}; text-wrap: balance">{{ trouble }}</p></sc-if>`;
const PATCHES = {
  Main: [
    PICTURE,
    [`alt="" width="1080" height="1920" decoding="async"`, `alt="" width="1080" height="1920" loading="lazy" decoding="async"`],
    // the visit counter, said where the page speaks of the email it asks for
    [`To be taken off the list, write to <a href="mailto:work.vanshpurohit@gmail.com" style="color: var(--ink)">work.vanshpurohit@gmail.com</a>.</p>`,
     `To be taken off the list, write to <a href="mailto:work.vanshpurohit@gmail.com" style="color: var(--ink)">work.vanshpurohit@gmail.com</a>. This site counts visits by source, city and device, without cookies or names.</p>`],
    // ids that stay the same between the drawn page and the live one
    [`uid = 'sp' + Math.random().toString(36).slice(2, 7);`, `uid = 'sp';`],
    // the waitlist: the address is saved, and there is a word for when it could not be
    [`    clearTimeout(this.t3);
    this.t3 = setTimeout(() => this.speak('joined'), 900); /* the real page saves the address here */`,
     `    const full = (got) => got === 'full';
    Promise.all([joinList(email), new Promise((r) => { this.t3 = setTimeout(r, 700); })]).then(([got]) => this.speak(full(got) ? 'failed' : got, { email, full: full(got) }));`],
    [`  joined: (n) => 'You are on the list, ' + n + '. Do not clap.'`,
     `  joined: (n) => 'You are on the list, ' + n + '. Do not clap.',
  failed: (n) => 'That did not save, ' + n + '. My fault this time. Once more.'`],
    [`wrong: s.phase === 'bad', ok: s.phase !== 'bad',`,
     `wrong: s.phase === 'bad', failed: s.phase === 'failed', ok: s.phase !== 'bad' && s.phase !== 'failed', trouble: s.full ? 'Too many tries from this connection. Please try again later, or write to work.vanshpurohit@gmail.com.' : 'It did not save just now. Please try again, or write to work.vanshpurohit@gmail.com.',`],
    [`color: #ffb9be; text-wrap: balance">Please check the address. It should look like name@gmail.com.</p></sc-if>`,
     `color: #ffb9be; text-wrap: balance">Please check the address. It should look like name@gmail.com.</p></sc-if>${TROUBLE("font-weight: 600; color: #ffb9be")}`],
    [`font-weight: 700; text-wrap: balance">Please check the address. It should look like name@gmail.com.</p></sc-if>`,
     `font-weight: 700; text-wrap: balance">Please check the address. It should look like name@gmail.com.</p></sc-if>${TROUBLE("font-weight: 700")}`],
  ],
  Standby: [
    PICTURE,
    [`body{margin:0;background:#04070c}\n`, ``],   // the page has its own background
  ],
};

/* ---------- the design file: its head styles, its markup, its logic ---------- */

function open(name) {
  let src = readFileSync(join(HERE, "design", `${name}.dc.html`), "utf8").replace(/\r\n/g, "\n");
  for (const [find, put] of PATCHES[name]) {
    const n = src.split(find).length - 1;
    if (n !== 1) throw new Error(`${name}: a patch matches ${n} times instead of once, so the design has changed there:\n${find.slice(0, 160)}`);
    src = src.replace(find, () => put);
  }
  const part = (re, what) => { const m = re.exec(src); if (!m) throw new Error(`${name}: no ${what}`); return m[1]; };
  return {
    css: part(/<helmet>[\s\S]*?<style>([\s\S]*?)<\/style>[\s\S]*?<\/helmet>/, "styles"),
    tree: parse(part(/<\/helmet>([\s\S]*?)<\/x-dc>/, "markup")),
    logic: part(/<script type="text\/x-dc"[^>]*>([\s\S]*?)<\/script>/, "logic"),
  };
}

const VOID = new Set(["br", "hr", "img", "input", "link", "meta"]);
const unescape = (s) => s.replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, e) => ({ amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", nbsp: "\u00a0" })[e]);

function parse(html) {
  const root = { children: [] }, stack = [root];
  const token = /<!--[\s\S]*?-->|<\/([a-zA-Z][\w-]*)\s*>|<([a-zA-Z][\w-]*)((?:\s+[^\s=>/]+(?:="[^"]*")?)*)\s*>|([^<]+)/gy;
  while (token.lastIndex < html.length) {
    const at = token.lastIndex, m = token.exec(html);
    if (!m) throw new Error(`cannot read the design at: ${html.slice(at, at + 120)}`);
    const top = stack[stack.length - 1];
    if (m[1]) {
      if (top.tag !== m[1]) throw new Error(`</${m[1]}> closes <${top.tag}> near: ${html.slice(at - 80, at + 40)}`);
      stack.pop();
    } else if (m[2]) {
      const node = { tag: m[2], attrs: [...m[3].matchAll(/([^\s=>/]+)(?:="([^"]*)")?/g)].map((a) => [a[1], unescape(a[2] ?? "")]), children: [] };
      top.children.push(node);
      if (!VOID.has(m[2])) stack.push(node);
    } else if (m[4] && !/^\s*\n\s*$/.test(m[4])) top.children.push({ text: unescape(m[4]) });   // line breaks between blocks draw nothing
  }
  if (stack.length !== 1) throw new Error(`<${stack[stack.length - 1].tag}> is never closed`);
  return root.children;
}

/* ---------- markup to code: h() calls, with the parts that never change made once ---------- */

const HOLE = /\{\{\s*([\w$.]+)\s*\}\}/g;

function compile(tree) {
  const still = [];
  const path = (p, scope) => {
    if (/^(true|false|null|-?\d+(\.\d+)?)$/.test(p)) return p;
    const [first, ...rest] = p.split(".");
    return [scope.includes(first) ? first : `$v.${first}`, ...rest].join("?.");
  };
  const value = (raw, scope) => {
    const whole = /^\{\{\s*([\w$.]+)\s*\}\}$/.exec(raw);
    if (whole) return path(whole[1], scope);
    const parts = []; let at = 0;
    for (const m of raw.matchAll(HOLE)) { if (m.index > at) parts.push(JSON.stringify(raw.slice(at, m.index))); parts.push(`$t(${path(m[1], scope)})`); at = m.index + m[0].length; }
    if (at < raw.length || !parts.length) parts.push(JSON.stringify(raw.slice(at)));
    return parts[0][0] === "$" ? `"" + ${parts.join(" + ")}` : parts.join(" + ");
  };
  const fixed = (n) => (n.text !== undefined ? !n.text.includes("{{") : !/^(sc-|dc-)/.test(n.tag) && n.attrs.every(([, x]) => !x.includes("{{")) && n.children.every(fixed));
  const attr = (n, name) => (n.attrs.find(([k]) => k === name) || [])[1];
  const kids = (list, scope, inStill) => list.map((c) => make(c, scope, inStill)).join(", ");
  const element = (n, scope, inStill) => {
    const props = n.attrs.filter(([k]) => !k.startsWith("hint-")).map(([k, x]) => {
      if (n.tag === "input" && k === "onChange") k = "onInput";          // the design's onChange is every keystroke
      return `${JSON.stringify(k)}: ${k === "spellcheck" ? x === "true" : value(x, scope)}`;
    });
    return `h(${JSON.stringify(n.tag)}, ${props.length ? `{ ${props.join(", ")} }` : "null"}${n.children.length ? ", " + kids(n.children, scope, inStill) : ""})`;
  };
  const make = (n, scope, inStill) => {
    if (n.text !== undefined) return value(n.text, scope);
    if (n.tag === "sc-if") return `${value(attr(n, "value"), scope)} ? h(Fragment, null, ${kids(n.children, scope)}) : null`;
    if (n.tag === "sc-for") { const as = attr(n, "as"); return `(${value(attr(n, "list"), scope)} || []).map((${as}, $index) => h(Fragment, { key: $index }, ${kids(n.children, [...scope, as, "$index"])}))`; }
    if (n.tag === "dc-import") return `h(${attr(n, "name")}, null)`;
    if (/^(sc-|dc-)/.test(n.tag)) throw new Error(`the converter does not know <${n.tag}>`);
    if (inStill || !fixed(n)) return element(n, scope, inStill);
    return `$still[${still.push(element(n, [], true)) - 1}]`;
  };
  const body = kids(tree, []);
  return { still, body };
}

function component(name, imports) {
  const { css, tree, logic } = open(name), { still, body } = compile(tree);
  writeFileSync(join(TMP, `${name}.js`), `import { h, Fragment } from "preact";
import { DCLogic, joinList, $t } from "./parts.js";
${imports}
${logic}
const $still = [${still.join(",\n")}];
Component.prototype.render = function () { const $v = this.renderVals(); return h(Fragment, null, ${body}); };
export default Component;
`);
  return css;
}

/* ---------- build ---------- */

rmSync(TMP, { recursive: true, force: true });
mkdirSync(TMP, { recursive: true });
writeFileSync(join(TMP, "parts.js"), `import { Component } from "preact";
export class DCLogic extends Component {}
export const $t = (x) => (x == null ? "" : x);
// Sends one address to the waitlist. "joined", "bad" (not an address), "full" (too many tries) or "failed".
export async function joinList(email) {
  const ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(), 20000);
  try {
    const r = await fetch(${JSON.stringify(LIST)}, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email }), signal: ctrl.signal });
    const d = await r.json().catch(() => ({}));
    return r.ok && d.ok ? "joined" : r.status === 400 ? "bad" : r.status === 429 ? "full" : "failed";
  } catch (e) { return "failed"; } finally { clearTimeout(timer); }
}
`);
const css = [component("Main", `import Standby from "./Standby.js";`), component("Standby", "")];
writeFileSync(join(TMP, "server.js"), `import { h } from "preact";
import { renderToString } from "preact-render-to-string";
import Main from "./Main.js";
export default () => renderToString(h(Main, null));
`);
writeFileSync(join(TMP, "client.js"), `import { h, render } from "preact";
import Main from "./Main.js";
const app = document.getElementById("app"), typed = (app.querySelector("input") || {}).value;   // typed before this script came
app.className = "";
render(h(Main, { ref: (page) => { if (page && typed) page.setState({ email: typed }); } }), app);
`);

const shared = { bundle: true, minify: true, legalComments: "none", logLevel: "warning", absWorkingDir: HERE };
await build({ ...shared, minify: false, entryPoints: [join(TMP, "server.js")], outfile: join(TMP, "server.mjs"), format: "esm", platform: "node" });
const drawn = (await import(pathToFileURL(join(TMP, "server.mjs")).href + `?${Date.now()}`)).default();
const js = (await build({ ...shared, entryPoints: [join(TMP, "client.js")], write: false, format: "iife", target: ["chrome109", "safari16", "firefox110"] })).outputFiles[0].text;

// Until the script takes over, the name is kept back: it is about to be written. If the script never comes, it shows by itself.
// And one size below the design's smallest: the bar fits on a 280px screen.
const EXTRA = `
@container sp (max-width:300px){.sp .bar1{gap:8px!important}.sp .bar1>div{gap:8px!important}.sp .bar1 .nm{font-size:11px!important;letter-spacing:0!important}}
/* before the script */
.pre .mark{visibility:hidden;animation:sp-show 0s 4s forwards}
@keyframes sp-show{to{visibility:visible}}
@media (prefers-reduced-motion:reduce){.pre .mark{visibility:visible;animation:none}}
`;
const style = (await build({ ...shared, stdin: { contents: css.join("\n") + EXTRA, loader: "css" }, bundle: false, write: false, target: ["chrome109", "safari16", "firefox110"] })).outputFiles[0].text;

const tag = (s) => createHash("sha256").update(s).digest("hex").slice(0, 10);
const NOSCRIPT = `<noscript><p class="fine" style="margin: 14px 0 0; font-size: 17px; color: var(--soft)">The waitlist needs JavaScript. You can write to work.vanshpurohit@gmail.com instead.</p></noscript>`;
const place = "nothing else.</p>";
if (drawn.split(place).length !== 2) throw new Error("no place for the no-JavaScript note");

mkdirSync(OUT, { recursive: true });
rmSync(join(OUT, "assets"), { recursive: true, force: true });   // the old page's bundle
writeFileSync(join(OUT, "sparky.css"), style);
writeFileSync(join(OUT, "sparky.js"), js);
copyFileSync(join(HERE, "design", "beach.webp"), join(OUT, "beach.webp"));
writeFileSync(join(OUT, "index.html"), `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<!-- Built from the design by _sparky/build.mjs in this repository: change the design or that file, not this one. -->
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src ${LIST}; base-uri 'none'; form-action 'none'">
<meta name="referrer" content="strict-origin-when-cross-origin">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Sparky, early access</title>
<meta name="description" content="Sparky is a voice that runs your whole computer. Works on Windows and Mac. Join the waitlist for early access.">
<link rel="canonical" href="https://purohitvansh.com/sparky/">
<meta property="og:title" content="Sparky, early access">
<meta property="og:description" content="A voice that runs your whole computer. Join the waitlist.">
<meta property="og:url" content="https://purohitvansh.com/sparky/">
<meta property="og:type" content="website">
<meta name="theme-color" content="#0a2338">
<link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Crect width='100' height='100' rx='22.6' fill='%23ee6a3c'/%3E%3Cpath d='M56.7 17.8 L52.4 44.7 L69.3 44.8 L43 82 L47.7 55.3 L30.6 55.2 Z' fill='%23fff' stroke='%23fff' stroke-width='6' stroke-linejoin='round' transform='translate(4 4) scale(.92)'/%3E%3C/svg%3E">
<link rel="dns-prefetch" href="${LIST}">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter+Tight:wght@400..800&family=Inter:opsz,wght@14..32,300..700&family=JetBrains+Mono:wght@400..700&family=Unbounded:wght@500..800&display=swap">
<link rel="stylesheet" href="sparky.css?v=${tag(style)}">
<noscript><style>.pre .mark{visibility:visible;animation:none}</style></noscript>
</head>
<body>
<div id="app" class="pre">${drawn.replace(place, () => place + NOSCRIPT)}</div>
<script src="sparky.js?v=${tag(js)}" defer></script>
<script src="../visits.js?v=${tag(readFileSync(join(HERE, "..", "visits.js"), "utf8").replace(/\r\n/g, "\n")).slice(0, 8)}" defer></script>
</body>
</html>
`);
rmSync(TMP, { recursive: true, force: true });
const kb = (f) => `${f} ${(readFileSync(join(OUT, f)).length / 1024).toFixed(0)} KB`;
console.log(`built: ${["index.html", "sparky.css", "sparky.js", "beach.webp"].map(kb).join(", ")}`);
