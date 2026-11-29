import { copy } from "./copy";

/** FAQPage JSON-LD from the visible FAQ (already mode-aware in copy.ts), so markup equals page text exactly. */
export function faqJsonLd() {
  const mainEntity = copy.faq.items.map((it) => ({
    "@type": "Question",
    name: it.q,
    acceptedAnswer: { "@type": "Answer", text: it.a },
  }));
  return { "@context": "https://schema.org", "@type": "FAQPage", mainEntity };
}

// --- Organization / Service / WebSite (solo fatti presenti in site.ts e copy) ---
import { SETUP_PRICE } from "./copy";
import { VALIDATION } from "./offer";
import { SITE } from "./site";

const ORG_ID = `${SITE.url}/#organization`;

export function organizationJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "ProfessionalService",
    "@id": ORG_ID,
    name: SITE.name,
    url: SITE.url,
    email: SITE.email,
    description: SITE.description,
    logo: `${SITE.url}/favicon-512.png`,
    image: `${SITE.url}/og/home.png`,
    areaServed: { "@type": "Country", name: "Italia" },
    contactPoint: { "@type": "ContactPoint", contactType: "customer service", email: SITE.email, availableLanguage: "Italian" },
    knowsAbout: ["Landing page", "Meta Ads", "Inserzioni Facebook e Instagram", "Pixel di Meta", "Conversione da annuncio a messaggio WhatsApp"],
    founder: [
      {
        "@type": "Person",
        name: "Leonardo Margiotta",
        alternateName: "Leo",
        jobTitle: "CEO & co-founder",
        url: "https://leonardomargiotta.com",
        sameAs: ["https://www.linkedin.com/in/leonardo-margiotta-644126289/"],
      },
    ],
  };
}

export function serviceJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "Service",
    "@id": `${SITE.url}/#service`,
    name: "Landing page per inserzioni Meta",
    serviceType: "Landing page per inserzioni Facebook e Instagram",
    description: SITE.description,
    url: SITE.url,
    provider: { "@id": ORG_ID },
    areaServed: { "@type": "Country", name: "Italia" },
    audience: { "@type": "BusinessAudience", name: "Piccole attività che fanno inserzioni su Facebook e Instagram" },
    // validation: the one amount shown on the page (the setup); management costs only come later, if it works
    ...(VALIDATION
      ? {
          offers: {
            "@type": "Offer",
            price: String(SETUP_PRICE),
            priceCurrency: "EUR",
            description: "Creazione e messa online della landing page, una volta sola, solo se la bozza convince. Costi di gestione proposti dopo il primo mese, solo se la pagina ha portato più contatti.",
            url: `${SITE.url}/#piani`,
          },
        }
      : {}),
  };
}

export function websiteJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${SITE.url}/#website`,
    name: SITE.name,
    url: SITE.url,
    inLanguage: "it-IT",
    publisher: { "@id": ORG_ID },
  };
}
