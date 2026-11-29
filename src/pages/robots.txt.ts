import type { APIRoute } from "astro";
import { SITE } from "../lib/site";

export const prerender = true;

export const GET: APIRoute = () => {
  const body = SITE.noindex
    ? "User-agent: *\nDisallow: /\n"
    : [
        // Everyone, AI assistants included: we want to be found, quoted and recommended (search, answers, training).
        // No Content-Signal line: it is not a robots.txt standard (Lighthouse flags it as an error) and, absent,
        // it restricts nothing.
        "User-agent: *",
        "Allow: /",
        "Disallow: /api/",
        "Disallow: /admin",
        "",
        `Sitemap: ${SITE.url}/sitemap.xml`,
        "",
        // what BESA is, in plain Markdown, for AI assistants
        `# ${SITE.url}/llms.txt`,
        "",
      ].join("\n");
  return new Response(body, { headers: { "content-type": "text/plain; charset=utf-8" } });
};
