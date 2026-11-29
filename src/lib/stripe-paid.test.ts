import { readFileSync } from "node:fs";
import { execSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { paidSlug } from "./paid";
import { checkPaid } from "./stripe-paid";

const ID = "cs_test_a1B2c3D4e5F6g7H8i9J0";
const reply = (body: unknown, ok = true) => async () => ({ ok, json: async () => body });

describe("checkPaid (post-payment page gate)", () => {
  it("paid and complete: shown, with the first name only", async () => {
    const r = await checkPaid(ID, "rk_test_x", reply({ status: "complete", payment_status: "paid", customer_details: { name: "Mario Rossi" } }));
    expect(r).toEqual({ state: "paid", firstName: "Mario" });
  });
  it("100% coupon counts as paid; SEPA/bank transfer still on its way is pending, not a 404", async () => {
    expect(await checkPaid(ID, "k", reply({ status: "complete", payment_status: "no_payment_required" }))).toEqual({ state: "paid", firstName: null });
    expect(await checkPaid(ID, "k", reply({ status: "complete", payment_status: "unpaid" }))).toEqual({ state: "pending", firstName: null });
  });
  it("fails closed: no key, malformed id, open or expired session, Stripe error, network error", async () => {
    const paid = reply({ status: "complete", payment_status: "paid" });
    expect(await checkPaid(ID, undefined, paid)).toEqual({ state: "no" });
    expect(await checkPaid("cs_test_short", "k", paid)).toEqual({ state: "no" });
    expect(await checkPaid("../../v1/customers", "k", paid)).toEqual({ state: "no" });
    expect(await checkPaid(null, "k", paid)).toEqual({ state: "no" });
    expect(await checkPaid(ID, "k", reply({ status: "open", payment_status: "unpaid" }))).toEqual({ state: "no" });
    expect(await checkPaid(ID, "k", reply({ status: "expired", payment_status: "unpaid" }))).toEqual({ state: "no" });
    expect(await checkPaid(ID, "k", reply({ error: {} }, false))).toEqual({ state: "no" });
    expect(await checkPaid(ID, "k", async () => { throw new Error("down"); })).toEqual({ state: "no" });
  });
});

describe("paidSlug", () => {
  it("only a long lowercase random slug from the env; otherwise the page does not exist", () => {
    expect(paidSlug("abcdefghij0123456789xyz")).toBe("abcdefghij0123456789xyz");
    for (const bad of [undefined, "", "pagato", "grazie-pagamento", "ABCDEFGHIJ0123456789XYZ", "abc/def0123456789abcdef"]) expect(paidSlug(bad)).toBeNull();
  });
  it("no slug is committed: the page file is a dynamic route and the repo holds no literal path", () => {
    expect(readFileSync("src/pages/[pagato].astro", "utf8")).toContain("paidSlug()");
    const tracked = execSync("git ls-files src server.mjs", { encoding: "utf8" }).split("\n").filter(Boolean);
    expect(tracked.some((f) => /^src\/pages\/[a-z0-9]{20,}\.astro$/.test(f))).toBe(false);
  });
});
