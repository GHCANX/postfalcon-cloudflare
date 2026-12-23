// The plan catalogue, copied from the Docker app's lib/billing.js. Plain data
// with no imports: scripts/stripe-setup.ts reads it from Node to create the
// matching Stripe products and prices, so the two can't disagree.
//
// To change a price: edit it here, deploy, then run `npm run stripe:setup`.
// New checkouts get the new price; existing subscribers keep theirs.

export type PlanId = "standard" | "team" | "pro";
export type BillingInterval = "monthly" | "yearly";
export type Capability = "webhooks" | "prioritySupport";

export type Plan = {
  name: string;
  priceUsd: number;
  priceUsdYearly: number;
  tagline: string;
  popular?: boolean;
  /** Infinity = no cap. Scheduled posts are unlimited on every plan. */
  limits: { accounts: number };
  capabilities: Record<Capability, boolean>;
  features: string[];
};

// Additive: each tier repeats the cheaper tier's rows, then adds its own.
const STANDARD_FEATURES = [
  "Unlimited scheduled posts",
  "Every supported platform, cross-posted from one composer",
  "Recurring / repeated posts",
  "Visual calendar with drag-to-reschedule",
  "REST API + MCP server for AI agents",
];
const TEAM_FEATURES = [...STANDARD_FEATURES, "Outbound webhooks (post published / failed)"];
const PRO_FEATURES = [...TEAM_FEATURES, "Priority support"];

export const PLANS: Record<PlanId, Plan> = {
  standard: {
    name: "Standard",
    priceUsd: 29,
    priceUsdYearly: 290,
    tagline: "Best for content creators",
    limits: { accounts: 5 },
    capabilities: { webhooks: false, prioritySupport: false },
    features: STANDARD_FEATURES,
  },
  team: {
    name: "Team",
    priceUsd: 39,
    priceUsdYearly: 390,
    tagline: "Best for small brands",
    popular: true,
    limits: { accounts: 10 },
    capabilities: { webhooks: true, prioritySupport: false },
    features: TEAM_FEATURES,
  },
  pro: {
    name: "Pro",
    priceUsd: 49,
    priceUsdYearly: 490,
    tagline: "Best for large businesses",
    limits: { accounts: 30 },
    capabilities: { webhooks: true, prioritySupport: true },
    features: PRO_FEATURES,
  },
};

export const PLAN_IDS = Object.keys(PLANS) as PlanId[];
export const BILLING_INTERVALS: BillingInterval[] = ["monthly", "yearly"];
export const TRIAL_DAYS = 7;

/** Free with or without a subscription, up to the Standard plan's channel count. */
export const FREE_PLATFORMS = ["mastodon", "bluesky", "telegram"];

/** Marks this app's own objects in a Stripe account (metadata.app). */
export const STRIPE_APP = "postfalcon";
export const WEBHOOK_PATH = "/api/billing/webhook";
export const STRIPE_EVENTS = [
  "checkout.session.completed",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  // Trials start without a card: the reminder 3 days before the end, and a card added in the portal.
  "customer.subscription.trial_will_end",
  "customer.updated",
];

export function isPlanId(value: unknown): value is PlanId {
  return typeof value === "string" && Object.hasOwn(PLANS, value);
}

/** Checkout finds a plan's current Stripe Price by this key, so no Price ids are configured. */
export function lookupKeyFor(plan: PlanId, interval: BillingInterval): string {
  return `postfalcon_${plan}_${interval}`;
}
