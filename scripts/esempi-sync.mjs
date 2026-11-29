// Copies the three example landing pages (built by the besa-engine, see src/lib/esempi.ts) into public/.
// Manual step, outputs committed: the Docker build has no access to the engine repo.
//
//   1. node scripts/esempi-sync.mjs --prepare ../besa2.0/besa-engine
//      copies the three showcase sites to <engine>/.agent-runs/esempi/<slug>/ (gitignored, sites/showcase untouched)
//      with the demo chrome besaTop/besaBand removed and a far demo.expiresAt (nothing on the page expires itself).
//   2. In besa-engine, for each slug: BESA_LAB=1 pnpm site:build .agent-runs/esempi/<slug>
//   3. node scripts/esempi-sync.mjs ../besa2.0/besa-engine/dist/demo
//
// Each page is served at /<slug>/ (the engine hard-codes that base) and framed by the home page's popup.
// server.mjs gives these paths noindex and same-origin framing. Dropped on copy: precompressed .gz twins
// (server.mjs compresses), the 404 and grazie/ pages, the demo Umami tag (it points at demo.besaweb.com) and
// the two bits of demo chrome addressed to the prospect (brand-bar strip, «Anteprima riservata» note).
import { cp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";

/** Served slug → source showcase site in the engine (invented businesses, `000` phone numbers, no deadlines). */
const SOURCES = {
  "esempio-palestra": "v1-palestra-fucina",
  "esempio-estetica": "v1-estetica-lumina",
  "esempio-serramenti": "v1-serramenti-bertolin",
};
const SLUGS = Object.keys(SOURCES);

if (process.argv[2] === "--prepare") {
  const engine = process.argv[3];
  if (!engine) {
    console.error("usage: node scripts/esempi-sync.mjs --prepare <besa-engine>");
    process.exit(1);
  }
  for (const [slug, src] of Object.entries(SOURCES)) {
    const dst = resolve(engine, ".agent-runs/esempi", slug);
    await rm(dst, { recursive: true, force: true });
    await cp(resolve(engine, "sites/showcase", src), dst, { recursive: true });
    const site = JSON.parse(await readFile(join(dst, "site.json"), "utf8"));
    site.id = slug;
    site.demo = { ...site.demo, slug, expiresAt: "2027-06-30" };
    delete site.chrome.besaTop;
    delete site.chrome.besaBand;
    await writeFile(join(dst, "site.json"), `${JSON.stringify(site, null, 2)}\n`);
    console.log(`${src} → .agent-runs/esempi/${slug}`);
  }
  process.exit(0);
}

const from = process.argv[2];
if (!from) {
  console.error("usage: node scripts/esempi-sync.mjs <besa-engine>/dist/demo  (or --prepare <besa-engine>)");
  process.exit(1);
}
const root = resolve(import.meta.dirname, "..", "public");

async function walk(dir) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    out.push(...(e.isDirectory() ? await walk(p) : [p]));
  }
  return out;
}

/**
 * In demo mode the brand bar carries a «BESA Anteprima · Mettila online» strip (`<div class="bp-besa">`,
 * `bs-besa`, … depending on the variant) addressed to the prospect: meaningless on an example. Removes
 * that element with its balanced subtree; throws if the markup changed and nothing matched cleanly.
 */
function dropDemoStrip(html) {
  const open = /<div class="[a-z]{2}-besa"[^>]*>/g;
  let out = html;
  for (let m = open.exec(out); m; m = open.exec(out)) {
    const tag = /<(\/?)div\b[^>]*>/g;
    tag.lastIndex = m.index;
    let depth = 0;
    let end = -1;
    for (let t = tag.exec(out); t; t = tag.exec(out)) {
      depth += t[1] ? -1 : 1;
      if (depth === 0) { end = t.index + t[0].length; break; }
    }
    if (end < 0) throw new Error("unbalanced demo strip markup");
    out = out.slice(0, m.index) + out.slice(end);
    open.lastIndex = m.index;
  }
  return out;
}

for (const slug of SLUGS) {
  const src = resolve(from, slug, "site");
  await stat(join(src, "index.html")).catch(() => {
    console.error(`missing build: ${src}/index.html`);
    process.exit(1);
  });
  const dst = join(root, slug);
  await rm(dst, { recursive: true, force: true });
  await cp(src, dst, { recursive: true, filter: (p) => !p.endsWith(".gz") && !/[\\/](404\.html|grazie)$/.test(p) });
  let bytes = 0;
  for (const f of await walk(dst)) {
    if (f.endsWith(".html")) {
      const html = await readFile(f, "utf8");
      const clean = html
        .replace(/<script\b[^>]*src="\/_u\/s\.js"[^>]*><\/script>/g, "")
        .replace(/<aside class="besa-demo-note"[^>]*>[\s\S]*?<\/aside>/g, "");
      await writeFile(f, dropDemoStrip(clean));
    }
    bytes += (await stat(f)).size;
  }
  console.log(`${slug}: ${Math.round(bytes / 1024)} KB → public/${slug}/`);
}
