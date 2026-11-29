// Production entry. The @astrojs/node static handler serves prerendered files
// BEFORE Astro middleware runs, so security headers are applied here at the
// HTTP layer for every response (static + dynamic). Keep in sync with src/middleware.ts.
// SSR routes (/api/*, /admin) get their final CSP from the middleware, which overwrites this one;
// the admin panel's wider CSP lives only there.
import http from "node:http";
import zlib from "node:zlib";

// Data-only switchboard, loaded with Node's type stripping (the Dockerfile copies it next to this file).
import { FEATURES } from "./src/lib/features.ts";

const UMAMI = "https://umami.besaweb.com";
// Turnstile origins only while the dynamic form is on (FEATURES.leadForm).
const TURNSTILE = FEATURES.leadForm.enabled ? " https://challenges.cloudflare.com" : "";
const HEADERS = {
  "Content-Security-Policy": [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline' ${UMAMI}${TURNSTILE}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self' data:",
    `connect-src 'self' ${UMAMI}${TURNSTILE}`,
    // 'self': the home page frames the example landings (/esempio-*/) in its popup.
    `frame-src 'self'${TURNSTILE}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; "),
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), interest-cohort=()",
  "X-Frame-Options": "DENY",
  // No includeSubDomains/preload: other besaweb.com subdomains are not ours to pin to HTTPS here.
  "Strict-Transport-Security": "max-age=31536000",
};

// Compressible text types. The adapter does not compress; Cloudflare does in
// front, but Coolify/direct access would otherwise ship raw bytes.
const COMPRESSIBLE = /^(text\/|application\/(json|javascript|xml|manifest\+json|ld\+json)|image\/svg\+xml)/i;

function applyCache(req, res) {
  if (req.method !== "GET" && req.method !== "HEAD") return;
  const url = (req.url ?? "").split("?")[0];
  const writeHead = res.writeHead.bind(res);
  // The static handler sets its own Cache-Control at writeHead time, so
  // override right before headers are flushed.
  res.writeHead = (status, ...rest) => {
    // A response that already says no-store (the post-payment page, per client) keeps it: never cached.
    const own = rest.find((r) => r && typeof r === "object" && !Array.isArray(r));
    const declared = String(res.getHeader("Cache-Control") ?? (own && (own["cache-control"] ?? own["Cache-Control"])) ?? "");
    if (/no-store/i.test(declared)) return writeHead(status, ...rest);
    if (status === 200 || status === 304) {
      if (url.startsWith("/_astro/") || /^\/esempio-[a-z-]+\/_astro\//.test(url)) {
        // Hashed build output: cache forever.
        res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      } else if (/^\/(admin|keystatic)(\/|$)/.test(url)) {
        // Admin panel: never cached (its CSP and noindex come from src/middleware.ts).
        res.setHeader("Cache-Control", "no-store");
      } else if (!url.startsWith("/api/") && /^(text\/html)/i.test(String(res.getHeader("Content-Type") ?? ""))) {
        res.setHeader("Cache-Control", "public, max-age=300, must-revalidate");
      } else if (/\.(png|svg|webp|avif|jpg|ico|woff2)$/.test(url)) {
        res.setHeader("Cache-Control", "public, max-age=86400");
      }
    }
    return writeHead(status, ...rest);
  };
}

function compress(req, res) {
  if (req.method === "HEAD") return;
  const accept = String(req.headers["accept-encoding"] ?? "");
  const enc = /\bbr\b/.test(accept) ? "br" : /\bgzip\b/.test(accept) ? "gzip" : null;
  if (!enc) return;
  const write = res.write.bind(res);
  const end = res.end.bind(res);
  let stream = null;
  let decided = false;
  const decide = () => {
    decided = true;
    const type = String(res.getHeader("Content-Type") ?? "");
    if (res.statusCode === 206 || res.statusCode === 204 || res.statusCode === 304 || res.getHeader("Content-Encoding") || !COMPRESSIBLE.test(type)) return;
    stream = enc === "br" ? zlib.createBrotliCompress({ params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } }) : zlib.createGzip({ level: 6 });
    res.setHeader("Content-Encoding", enc);
    res.removeHeader("Content-Length");
    res.removeHeader("Accept-Ranges");
    const etag = res.getHeader("ETag");
    if (etag) res.setHeader("ETag", String(etag).replace(/"$/, `-${enc}"`));
    stream.on("data", (c) => write(c));
    stream.on("end", () => end());
  };
  res.setHeader("Vary", "Accept-Encoding");
  // SSR responses (e.g. POST /api/lead) pass all headers to writeHead(status, headers), which commits
  // them: deciding later would call setHeader after the fact and kill the response. So fold the
  // headers in and decide here, before anything is committed.
  const writeHead = res.writeHead.bind(res);
  res.writeHead = (status, ...rest) => {
    const hi = rest.findIndex((x) => x && typeof x === "object" && !Array.isArray(x));
    if (hi >= 0) {
      for (const [k, v] of Object.entries(rest[hi])) if (v !== undefined) res.setHeader(k, v);
      rest.splice(hi, 1);
    }
    res.statusCode = status;
    if (!decided) decide();
    return writeHead(status, ...rest);
  };
  res.write = (chunk, ...a) => {
    if (!decided) decide();
    if (!stream) return write(chunk, ...a);
    stream.write(chunk, ...a);
    return true; // never signal backpressure: 'drain' would be emitted by the zlib stream, not res
  };
  res.end = (chunk, ...a) => {
    if (!decided) decide();
    if (!stream) return end(chunk, ...a);
    if (typeof chunk === "function") { chunk = undefined; }
    if (chunk != null && typeof chunk !== "function") stream.end(chunk);
    else stream.end();
    return res;
  };
}

// Staging: PUBLIC_NOINDEX=true adds X-Robots-Tag everywhere. Transactional/utility URLs are
// always noindex (never in the sitemap), also at header level.
const NOINDEX_ALL = ["true", "1"].includes(String(process.env.PUBLIC_NOINDEX ?? ""));
const NOINDEX_PATH = /^\/(api\/|admin(\/|$)|keystatic(\/|$)|grazie(\.html)?$|404(\.html)?$|healthz$)/;
// Legal pages: out of the index (and of the sitemap) but their links are followed. Never Disallow
// them in robots.txt, or Google cannot crawl them and never sees the noindex.
const NOINDEX_FOLLOW_PATH = /^\/(privacy-policy|cookie-policy)(\.html)?$/;
// Example landings built by the besa-engine (scripts/esempi-sync.mjs): out of the index, and framable
// by this site only (the home page shows them in a popup). Everything else stays frame-ancestors 'none'.
const ESEMPIO_PATH = /^\/esempio-[a-z-]+(\/|$)/;

// Permanent redirects. Old URLs of the previous site (Vite/wouter SPA, same domain) point to the home,
// so their links and ranking pass to the new site instead of ending in a 404. Plus the `.html` twins
// of every page (build.format "file" makes /x and /x.html both answer 200): one URL per page.
const LEGACY = new Map([
  ["/esempi", "/"],
  ["/opzioni", "/"],
  ["/categories", "/"],
  ["/palestre", "/"],
]);
function redirectTarget(url) {
  const q = url.indexOf("?");
  const path = q >= 0 ? url.slice(0, q) : url;
  const query = q >= 0 ? url.slice(q) : "";
  const p = path.length > 1 ? path.replace(/\/+$/, "") : path;
  const legacy = LEGACY.get(p.toLowerCase());
  if (legacy) return legacy; // old query strings (UTM etc.) are not carried over
  if (p === "/index.html") return `/${query}`;
  if (/^\/(?!404\.html$)[a-z0-9-]+\.html$/i.test(p)) return `${p.slice(0, -5)}${query}`;
  return null;
}

const origCreateServer = http.createServer;
http.createServer = (...args) => {
  const i = args.findIndex((a) => typeof a === "function");
  if (i >= 0) {
    const listener = args[i];
    args[i] = (req, res) => {
      for (const [k, v] of Object.entries(HEADERS)) res.setHeader(k, v);
      if (req.method === "GET" || req.method === "HEAD") {
        const to = redirectTarget(req.url ?? "/");
        if (to) {
          res.writeHead(301, { Location: to, "Cache-Control": "public, max-age=86400" });
          return res.end();
        }
      }
      const path = (req.url ?? "").split("?")[0];
      if (ESEMPIO_PATH.test(path)) {
        res.setHeader("Content-Security-Policy", HEADERS["Content-Security-Policy"].replace("frame-ancestors 'none'", "frame-ancestors 'self'"));
        res.setHeader("X-Frame-Options", "SAMEORIGIN");
      }
      if (NOINDEX_ALL || NOINDEX_PATH.test(path) || ESEMPIO_PATH.test(path)) res.setHeader("X-Robots-Tag", "noindex, nofollow");
      else if (NOINDEX_FOLLOW_PATH.test(path)) res.setHeader("X-Robots-Tag", "noindex, follow");
      applyCache(req, res);
      compress(req, res);
      return listener(req, res);
    };
  }
  return origCreateServer.apply(http, args);
};

await import(process.env.DIST_ENTRY ?? "./dist/server/entry.mjs");
