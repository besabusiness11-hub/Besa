// Server-side check behind the post-payment page: has this Stripe Checkout Session been paid?
// Stripe appends ?session_id={CHECKOUT_SESSION_ID} on redirect; we ask Stripe about it with a secret key
// (a restricted key with read access to Checkout Sessions is enough). Fails closed: no key, a malformed
// id, a Stripe error or a timeout all mean "no", and the page answers 404.
// "pending": the checkout is complete but the money is still on its way (SEPA debit, bank transfer).

export type PaidCheck = { state: "paid" | "pending"; firstName: string | null } | { state: "no" };

/** Checkout Session ids look like cs_live_… or cs_test_…; anything else never reaches Stripe. */
export const SESSION_RE = /^cs_(live|test)_[A-Za-z0-9]{10,250}$/;

type Fetch = (url: string, init: { headers: Record<string, string>; signal?: AbortSignal }) => Promise<{ ok: boolean; json: () => Promise<unknown> }>;

export async function checkPaid(id: string | null | undefined, key: string | undefined, f: Fetch = fetch): Promise<PaidCheck> {
  if (!key || !id || !SESSION_RE.test(id)) return { state: "no" };
  try {
    const r = await f(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(id)}`, {
      headers: { Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(6000),
    });
    if (!r.ok) return { state: "no" };
    const s = (await r.json()) as { status?: string; payment_status?: string; customer_details?: { name?: string | null } | null };
    if (s?.status !== "complete") return { state: "no" };
    const state = s.payment_status === "paid" || s.payment_status === "no_payment_required" ? "paid" : s.payment_status === "unpaid" ? "pending" : null;
    if (!state) return { state: "no" };
    const first = (s.customer_details?.name ?? "").trim().split(/\s+/)[0] ?? "";
    return { state, firstName: first ? first.slice(0, 40) : null };
  } catch {
    return { state: "no" };
  }
}
