// npm run stripe:setup: makes a Stripe account match src/lib/billing-plans.ts.
//
//   STRIPE_SECRET_KEY=sk_test_... PUBLIC_BASE_URL=https://your.domain npm run stripe:setup
//
// Safe to run any number of times, in test or live mode. It creates (or adopts):
//   1. a product per plan with a monthly and a yearly price, found by lookup key.
//      After a price change it makes the new price and moves the key to it;
//      existing subscribers stay on the old one.
//   2. a customer portal where customers switch plan, change card and cancel.
//   3. the webhook endpoint. Its signing secret is printed once, on creation.
// Nothing is stored, and the key goes only to Stripe.
import { BILLING_INTERVALS, type BillingInterval, lookupKeyFor, PLAN_IDS, type PlanId, PLANS, STRIPE_APP, STRIPE_EVENTS, WEBHOOK_PATH } from "../src/lib/billing-plans.ts";
import { stripeRequest } from "../src/lib/stripe.ts";

const key = process.env.STRIPE_SECRET_KEY ?? "";
const origin = (process.env.PUBLIC_BASE_URL ?? "").replace(/\/+$/, "");
const call = <T = Record<string, any>>(method: "GET" | "POST", path: string, params?: Record<string, unknown>) => stripeRequest<T>(key, method, path, params);

type Price = { id: string; active: boolean; currency: string; unit_amount: number; recurring?: { interval: string; interval_count: number } };
type List<T> = { data: T[] };
const STRIPE_INTERVAL = { monthly: "month", yearly: "year" };

async function ensureProduct(plan: PlanId): Promise<string> {
  const name = `Postfalcon ${PLANS[plan].name}`;
  const { data } = await call<List<{ id: string; name: string; metadata?: Record<string, string> }>>("GET", "/products", { active: true, limit: 100 });
  const existing = data.find((product) => product.metadata?.app === STRIPE_APP && product.metadata.plan === plan) ?? data.find((product) => product.name === name);
  if (existing) {
    if (existing.metadata?.app !== STRIPE_APP) await call("POST", `/products/${existing.id}`, { metadata: { app: STRIPE_APP, plan } });
    return existing.id;
  }
  console.log(`  created product ${name}`);
  return (await call<{ id: string }>("POST", "/products", { name, metadata: { app: STRIPE_APP, plan } })).id;
}

async function ensurePrice(product: string, plan: PlanId, interval: BillingInterval): Promise<string> {
  const cents = Math.round((interval === "yearly" ? PLANS[plan].priceUsdYearly : PLANS[plan].priceUsd) * 100);
  const label = `${PLANS[plan].name} ${interval} ($${(cents / 100).toFixed(2)})`;
  const fits = (price: Price) =>
    price.active && price.currency === "usd" && price.unit_amount === cents && price.recurring?.interval === STRIPE_INTERVAL[interval] && price.recurring.interval_count === 1;
  const keyed = { lookup_key: lookupKeyFor(plan, interval), transfer_lookup_key: true, metadata: { plan, interval } };

  const current = (await call<List<Price>>("GET", "/prices", { lookup_keys: [keyed.lookup_key], limit: 1 })).data[0];
  if (current && fits(current)) {
    console.log(`  ok       ${label}`);
    return current.id;
  }
  // A price made by hand at the right amount is adopted rather than duplicated.
  const reusable = (await call<List<Price>>("GET", "/prices", { product, active: true, limit: 100 })).data.find(fits);
  if (reusable) {
    await call("POST", `/prices/${reusable.id}`, keyed);
    console.log(`  adopted  ${label}`);
    return reusable.id;
  }
  const created = await call<Price>("POST", "/prices", { product, currency: "usd", unit_amount: cents, recurring: { interval: STRIPE_INTERVAL[interval] }, ...keyed });
  console.log(`  created  ${label}${current ? " (existing subscribers keep the old price)" : ""}`);
  return created.id;
}

async function ensurePortal(products: { product: string; prices: string[] }[]): Promise<void> {
  // The app's own configuration, found by metadata: the account's default one,
  // which another business on the same Stripe account may use, is left alone.
  const { data } = await call<List<{ id: string; metadata?: Record<string, string> }>>("GET", "/billing_portal/configurations", { active: true, limit: 100 });
  const existing = data.find((configuration) => configuration.metadata?.app === STRIPE_APP);
  // Trials start without a card, and the portal is where one is added.
  const features: Record<string, unknown> = {
    payment_method_update: { enabled: true },
    subscription_update: { enabled: true, default_allowed_updates: ["price"], products, ...(existing ? {} : { proration_behavior: "always_invoice" }) },
  };
  if (existing) {
    await call("POST", `/billing_portal/configurations/${existing.id}`, { features });
    console.log("  ok       plan switching offers exactly the current prices");
    return;
  }
  await call("POST", "/billing_portal/configurations", {
    metadata: { app: STRIPE_APP },
    default_return_url: `${origin}/settings`,
    features: {
      ...features,
      invoice_history: { enabled: true },
      customer_update: { enabled: true, allowed_updates: ["email", "address", "tax_id"] },
      subscription_cancel: { enabled: true, mode: "at_period_end" },
    },
  });
  console.log("  created");
}

async function ensureWebhook(): Promise<string | null> {
  const url = `${origin}${WEBHOOK_PATH}`;
  const { data } = await call<List<{ id: string; url: string; enabled_events: string[] }>>("GET", "/webhook_endpoints", { limit: 100 });
  const existing = data.find((endpoint) => endpoint.url === url);
  if (!existing) {
    console.log(`  created  ${url}`);
    return (await call<{ secret: string }>("POST", "/webhook_endpoints", { url, enabled_events: STRIPE_EVENTS })).secret;
  }
  if (!existing.enabled_events.includes("*") && STRIPE_EVENTS.some((event) => !existing.enabled_events.includes(event))) {
    await call("POST", `/webhook_endpoints/${existing.id}`, { enabled_events: [...new Set([...existing.enabled_events, ...STRIPE_EVENTS])] });
    console.log(`  updated  ${url}`);
  } else console.log(`  ok       ${url}`);
  return null;
}

async function main(): Promise<void> {
  if (!/^(sk|rk)_(test|live)_/.test(key)) throw new Error("STRIPE_SECRET_KEY is missing or is not a Stripe secret key (sk_test_... or sk_live_...).");
  if (!/^https:\/\/[^/]+$/.test(origin)) throw new Error("PUBLIC_BASE_URL must be the site's public address, like https://example.com.");
  console.log(`Stripe ${key.includes("_live_") ? "LIVE" : "TEST"} mode\n\nProducts and prices:`);
  const products: { product: string; prices: string[] }[] = [];
  for (const plan of PLAN_IDS) {
    const product = await ensureProduct(plan);
    const prices: string[] = [];
    for (const interval of BILLING_INTERVALS) prices.push(await ensurePrice(product, plan, interval));
    products.push({ product, prices });
  }
  console.log("\nCustomer portal:");
  await ensurePortal(products);
  console.log("\nWebhook:");
  const secret = await ensureWebhook();
  if (secret) console.log(`\nSet this as the Worker's STRIPE_WEBHOOK_SECRET now (it is only shown once):\n  ${secret}`);
  console.log("\nDone.");
}

main().catch((error: unknown) => {
  console.error(`\nStripe setup failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
