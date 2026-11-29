// The page Stripe sends a client to after the deposit. Unlisted on purpose: its path is a random slug kept
// in the PAID_SLUG env var (Coolify), never in this public repo, the sitemap, robots.txt (listing it there
// would publish it) or a link. noindex everywhere, rendered on request, shown only for a Checkout Session
// Stripe confirms. Stripe Payment Link > After payment > Redirect:
//   https://besaweb.com/<PAID_SLUG>?session_id={CHECKOUT_SESSION_ID}
// No PAID_SLUG (or a weak one): the page does not exist.
export const paidSlug = (v: string | undefined = process.env.PAID_SLUG): string | null => {
  const s = (v ?? "").trim();
  return /^[a-z0-9]{20,64}$/.test(s) ? s : null;
};
