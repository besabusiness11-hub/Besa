import type { APIRoute } from "astro";
import { copy, SETUP_PRICE } from "../lib/copy";
import { VALIDATION, eur } from "../lib/offer";
import { SITE } from "../lib/site";

export const prerender = true;

// /llms.txt (llmstxt.org): what BESA is, in plain Markdown, for AI assistants (ChatGPT, Claude, Perplexity)
// that read it to answer questions about us. Built from the same copy as the page, so it never drifts.
// "qui sotto" points at the page's own link field: outside the page it becomes the contact section's address
const plain = (s: string) => s.replace(/\{\/?em\}/g, "").replace(/qui sotto/g, `su ${SITE.url}/#contatto`);

export const GET: APIRoute = () => {
  if (SITE.noindex) return new Response("", { status: 404 });
  const steps = copy.howItWorks.steps
    .filter((s): s is { title: string; text: string } => typeof s?.title === "string" && typeof s?.text === "string")
    .map((s, i) => `${i + 1}. **${plain(s.title)}.** ${plain(s.text)}`);
  const leo = copy.team.members[0];
  const lines = [
    `# ${SITE.name}`,
    "",
    `> ${SITE.description}`,
    "",
    `${SITE.name} (${SITE.url}) crea landing page per piccole attività italiane che fanno inserzioni su Facebook e Instagram (Meta Ads). Ogni pagina riprende l’offerta di un annuncio e porta chi clicca a una sola azione: scrivere su WhatsApp, chiamare o chiedere un preventivo. Non cambiamo l’annuncio né il budget: cambia la pagina dove arriva chi clicca. Le inserzioni oggi restano al cliente; dopo il primo mese, se il punto debole è l’annuncio, BESA aiuta a migliorarlo partendo dai numeri.`,
    "",
    "## Come funziona",
    "",
    ...steps,
    "",
    "## Prezzo",
    "",
    VALIDATION
      ? `${eur(SETUP_PRICE)} una volta sola per creare la pagina e metterla online, solo se la bozza convince. Il primo mese non ci sono altri costi; dopo, i costi di gestione si propongono per iscritto solo se la pagina ha portato più contatti del mese prima. La spesa su Meta resta del cliente e non cambia.`
      : plain(copy.faq.items.find((f) => f.q === "Quanto costa?")?.a ?? ""),
    "",
    "## Chi c’è dietro",
    "",
    `${leo.name} (Leonardo Margiotta), ${leo.role}. ${leo.bio} Sito: ${leo.site}. LinkedIn: ${leo.linkedin}.`,
    "",
    "## Domande frequenti",
    "",
    ...copy.faq.items.flatMap((f) => [`### ${f.q}`, "", f.a, ""]),
    "## Contatti",
    "",
    `- Email: ${SITE.email}`,
    `- Sito: ${SITE.url}/`,
    `- Per una bozza: manda il link del tuo annuncio o il tuo @profilo da ${SITE.url}/#contatto`,
    "",
  ];
  return new Response(lines.join("\n"), { headers: { "content-type": "text/markdown; charset=utf-8" } });
};
