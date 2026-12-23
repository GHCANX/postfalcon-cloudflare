import { type BillingInterval, type Capability, FREE_PLATFORMS, isPlanId, lookupKeyFor, PLANS, type PlanId } from "./billing-plans";
import { secretConfigured } from "./platform-settings";
import { StripeError, stripeRequest } from "./stripe";

/**
 * Plans, entitlement and the sync from Stripe, ported from the Docker app's
 * lib/billing.js and lib/billingSync.js. Stripe is the source of truth;
 * users.plan* is the copy every request reads.
 *
 * Without STRIPE_SECRET_KEY there is nothing to buy and everyone has everything
 * (self-hosted mode). Admins run the server, so they are never limited either:
 * adding the key can't lock the owner out.
 */

export type BillingUser = { isAdmin: boolean; plan: string; planStatus: string };

export type Subscription = {
  id: string;
  status: string;
  created?: number;
  customer?: string;
  cancel_at?: number | null;
  cancel_at_period_end?: boolean;
  current_period_end?: number;
  default_payment_method?: unknown;
  default_source?: unknown;
  items?: { data?: { current_period_end?: number; price?: { id: string; lookup_key?: string | null; metadata?: Record<string, string>; recurring?: { interval?: string } } }[] };
};

const UNLIMITED = { limits: { accounts: Infinity }, capabilities: { webhooks: true, prioritySupport: true } };
const ENTITLED = new Set(["active", "trialing", "past_due"]);
/** Would keep billing. "incomplete" is a first payment still being attempted. */
const RUNNING = new Set(["trialing", "active", "past_due", "unpaid", "incomplete"]);

export function billingConfigured(env: Env): boolean {
  return secretConfigured(env, "STRIPE_SECRET_KEY");
}

/** The instance's public address, for links Stripe sends people back to. */
export function baseUrl(env: Env, request: Request): string {
  return (env.PUBLIC_BASE_URL || new URL(request.url).origin).replace(/\/+$/, "");
}

// --- Entitlement --------------------------------------------------------------

export function hasRunningPlan(user: Pick<BillingUser, "planStatus">): boolean {
  return ENTITLED.has(user.planStatus);
}

export function isEntitled(env: Env, user: Pick<BillingUser, "isAdmin" | "planStatus">): boolean {
  return !billingConfigured(env) || user.isAdmin || hasRunningPlan(user);
}

export function isFreePlatform(platform: string): boolean {
  return FREE_PLATFORMS.includes(platform);
}

export function canUsePlatform(env: Env, user: Pick<BillingUser, "isAdmin" | "planStatus">, platform: string): boolean {
  return isFreePlatform(platform) || isEntitled(env, user);
}

export function planFor(env: Env, user: BillingUser): { limits: { accounts: number }; capabilities: Record<Capability, boolean> } {
  if (!billingConfigured(env) || user.isAdmin) return UNLIMITED;
  return PLANS[isPlanId(user.plan) ? user.plan : "standard"];
}

export type Refusal = { error: string; message: string; plan?: string; limit?: number; capability?: string };

export function notEntitled(user: Pick<BillingUser, "planStatus">): Refusal {
  return {
    error: "plan_inactive",
    message:
      user.planStatus === "incomplete"
        ? "Mastodon, Bluesky and Telegram are free. To use other platforms, start your free trial at /pricing."
        : "Your trial or subscription has ended, so only Mastodon, Bluesky and Telegram still work. Reactivate at /pricing for the rest.",
  };
}

/** Why this user may not use a plan feature, or null when they may. */
export function capabilityRefusal(env: Env, user: BillingUser, capability: Capability): Refusal | null {
  if (!isEntitled(env, user)) return notEntitled(user);
  if (planFor(env, user).capabilities[capability]) return null;
  const name = isPlanId(user.plan) ? PLANS[user.plan].name : user.plan;
  return { error: "plan_capability", message: `${capability} is not available on the ${name} plan. Upgrade at /pricing.`, plan: user.plan, capability };
}

/**
 * Why this user may not connect this account, or null when they may. An account
 * that is already connected can always reconnect (that only refreshes its token).
 */
export async function connectRefusal(env: Env, user: BillingUser & { id: number }, platform: string, externalId: string): Promise<Refusal | null> {
  if (!billingConfigured(env) || user.isAdmin) return null;
  const entitled = isEntitled(env, user);
  // A free account's cap counts only the free platforms: a lapsed subscriber's
  // paid-platform accounts neither publish nor count.
  const row = await env.DB
    .prepare(
      `SELECT count(*) AS total, count(*) FILTER (WHERE platform IN (${FREE_PLATFORMS.map(() => "?").join(",")})) AS free,
              count(*) FILTER (WHERE platform = ? AND external_account_id = ?) AS connected
         FROM social_accounts WHERE user_id = ?`,
    )
    .bind(...FREE_PLATFORMS, platform, externalId, user.id)
    .first<{ total: number; free: number; connected: number }>();
  if (row!.connected > 0) return null;
  if (!entitled && !isFreePlatform(platform)) return notEntitled(user);
  const limit = entitled ? planFor(env, user).limits.accounts : PLANS.standard.limits.accounts;
  if ((entitled ? row!.total : row!.free) < limit) return null;
  const name = !entitled ? "free" : isPlanId(user.plan) ? PLANS[user.plan].name : user.plan;
  return {
    error: "plan_limit",
    message: `The ${name} plan is limited to ${limit} ${entitled ? "connected channels" : "free channels"}. Upgrade at /pricing to add more.`,
    plan: entitled ? user.plan : "free",
    limit,
  };
}

// --- Stripe -------------------------------------------------------------------

export function stripe<T = Record<string, any>>(
  env: Env,
  method: "GET" | "POST" | "DELETE",
  path: string,
  params?: Record<string, unknown>,
  idempotencyKey?: string,
): Promise<T> {
  if (!billingConfigured(env)) throw new Error("STRIPE_SECRET_KEY is not set");
  return stripeRequest<T>(env.STRIPE_SECRET_KEY!, method, path, params, idempotencyKey);
}

/** Every subscription this customer has had. A customer who only opened Checkout has none. */
export async function subscriptionsFor(env: Env, customerId: string): Promise<Subscription[]> {
  return (await stripe<{ data: Subscription[] }>(env, "GET", "/subscriptions", { customer: customerId, status: "all", limit: 100 })).data;
}

export function hasRunningSubscription(subscriptions: Subscription[]): boolean {
  return subscriptions.some((subscription) => RUNNING.has(subscription.status));
}

/**
 * The subscription that decides the plan: the newest running one, else the
 * newest of any status. Webhooks apply this rather than the copy in the event,
 * because Stripe does not deliver events in order.
 */
export function currentSubscription(subscriptions: Subscription[]): Subscription | null {
  const newestFirst = [...subscriptions].sort((a, b) => (b.created ?? 0) - (a.created ?? 0));
  return newestFirst.find((subscription) => RUNNING.has(subscription.status)) ?? newestFirst[0] ?? null;
}

/** First-time subscribers only. A first payment that failed outright never started anything. */
export function trialEligible(subscriptions: Subscription[]): boolean {
  return subscriptions.every((subscription) => subscription.status === "incomplete_expired");
}

/** Stops all billing for a customer now. Used before their account is deleted. */
export async function cancelRunningSubscriptions(env: Env, customerId: string): Promise<void> {
  let subscriptions: Subscription[];
  try {
    subscriptions = await subscriptionsFor(env, customerId);
  } catch (error) {
    // Stripe has no such customer, so there is nothing that could be billed.
    if (error instanceof StripeError && error.code === "resource_missing") return;
    throw error;
  }
  for (const subscription of subscriptions) {
    if (RUNNING.has(subscription.status)) await stripe(env, "DELETE", `/subscriptions/${encodeURIComponent(subscription.id)}`);
  }
}

export async function priceIdForPlan(env: Env, plan: PlanId, interval: BillingInterval): Promise<string | null> {
  const { data } = await stripe<{ data: { id: string }[] }>(env, "GET", "/prices", { lookup_keys: [lookupKeyFor(plan, interval)], active: true, limit: 1 });
  return data[0]?.id ?? null;
}

// --- Sync -----------------------------------------------------------------------

type PriceOf = NonNullable<NonNullable<Subscription["items"]>["data"]>[number]["price"];

/** Our plan for a Price: from its metadata, which old Prices keep after a price change. */
export function planForPrice(price: PriceOf): PlanId | null {
  if (isPlanId(price?.metadata?.plan)) return price.metadata.plan;
  const match = /^postfalcon_([a-z]+)_(monthly|yearly)$/.exec(price?.lookup_key ?? "");
  return match && isPlanId(match[1]) ? match[1] : null;
}

function planStatus(stripeStatus: string): string {
  if (stripeStatus === "trialing" || stripeStatus === "past_due" || stripeStatus === "active") return stripeStatus;
  return stripeStatus === "incomplete" || stripeStatus === "incomplete_expired" ? "incomplete" : "canceled";
}

/** Whether Stripe has a card to charge at the end of a trial; null outside one. */
async function cardOnFile(env: Env, subscription: Subscription, customerId: string): Promise<number | null> {
  if (subscription.status !== "trialing") return null;
  if (subscription.default_payment_method || subscription.default_source) return 1;
  const customer = await stripe(env, "GET", `/customers/${encodeURIComponent(customerId)}`);
  return customer.invoice_settings?.default_payment_method || customer.default_source ? 1 : 0;
}

/** Copies a subscription onto its user. Returns whether the plan changed. */
export async function applySubscription(env: Env, userId: number, customerId: string, subscription: Subscription): Promise<boolean> {
  const item = subscription.items?.data?.[0];
  const plan = planForPrice(item?.price);
  const status = planStatus(subscription.status);
  const stripeInterval = item?.price?.recurring?.interval;
  const interval = stripeInterval === "year" ? "yearly" : stripeInterval === "month" ? "monthly" : null;
  // API versions from 2025-03-31 have the period on the item; events may be older.
  const renewsAt = subscription.current_period_end ?? item?.current_period_end ?? null;
  // Cancelled "at the end of the period" stays active until then.
  const cancelsAt = status === "canceled" ? null : (subscription.cancel_at ?? (subscription.cancel_at_period_end ? renewsAt : null));
  const card = await cardOnFile(env, subscription, customerId);

  // An unresolvable Price keeps the last known plan; plan_status drives access.
  const [, changed] = await env.DB.batch<{ id: number }>([
    env.DB.prepare("UPDATE users SET plan_card_on_file = ?, billing_checked_at = unixepoch() WHERE id = ? AND stripe_customer_id = ?").bind(card, userId, customerId),
    env.DB
      .prepare(
        `UPDATE users SET plan = COALESCE(?1, plan), plan_status = ?2, plan_renews_at = ?3, plan_cancels_at = ?4, plan_interval = COALESCE(?5, plan_interval)
          WHERE id = ?6 AND stripe_customer_id = ?7
            AND (plan IS NOT COALESCE(?1, plan) OR plan_status IS NOT ?2 OR plan_renews_at IS NOT ?3 OR plan_cancels_at IS NOT ?4
                 OR plan_interval IS NOT COALESCE(?5, plan_interval))
        RETURNING id`,
      )
      .bind(plan, status, renewsAt, cancelsAt, interval, userId, customerId),
  ]);
  if (changed!.results.length === 0) return false;
  await env.DB
    .prepare("INSERT INTO product_events (user_id, event_name, metadata_json) VALUES (?, 'plan_changed', ?)")
    .bind(userId, JSON.stringify({ plan: plan ?? "unchanged", status }))
    .run()
    .catch(() => undefined);
  return true;
}

/** Applies the customer's current subscription, read fresh from Stripe. */
export async function applyCurrent(env: Env, userId: number, customerId: string): Promise<boolean> {
  const current = currentSubscription(await subscriptionsFor(env, customerId));
  return current ? applySubscription(env, userId, customerId, current) : false;
}

/** Customers per run: each costs up to five of the Free plan's 50 subrequests. */
const RECONCILE_BATCH = 8;
const RECONCILE_EVERY_SECONDS = 20 * 60 * 60;

/**
 * The safety net for webhooks that never arrived: re-reads the subscribers
 * checked longest ago. `force` (the admin button) ignores how recent that was.
 * Admins are skipped, as is a customer without a subscription, whose access may
 * have been set by hand.
 */
export async function reconcileSubscriptions(env: Env, force = false): Promise<{ checked: number; corrected: number; failed: number }> {
  if (!billingConfigured(env)) return { checked: 0, corrected: 0, failed: 0 };
  const { results } = await env.DB
    .prepare(
      `SELECT id, stripe_customer_id FROM users
        WHERE stripe_customer_id IS NOT NULL AND is_admin = 0 AND (billing_checked_at IS NULL OR billing_checked_at < unixepoch() - ?)
        ORDER BY billing_checked_at LIMIT ?`,
    )
    .bind(force ? -1 : RECONCILE_EVERY_SECONDS, RECONCILE_BATCH)
    .all<{ id: number; stripe_customer_id: string }>();
  let corrected = 0;
  let failed = 0;
  for (const user of results) {
    try {
      if (await applyCurrent(env, user.id, user.stripe_customer_id)) corrected += 1;
    } catch (error) {
      failed += 1;
      console.error(JSON.stringify({ event: "billing_reconcile_failed", userId: user.id, error: String(error).slice(0, 300) }));
    }
  }
  if (results.length > 0) {
    // Also stamps failures and customers without a subscription, so they go to the back of the queue.
    await env.DB
      .prepare("UPDATE users SET billing_checked_at = unixepoch() WHERE id IN (SELECT value FROM json_each(?))")
      .bind(JSON.stringify(results.map((user) => user.id)))
      .run();
  }
  return { checked: results.length, corrected, failed };
}

/**
 * After a switch from test to live keys, forgets customer ids the current
 * Stripe account does not know. Only ever run on request: done automatically, a
 * briefly wrong key would unlink every paying customer.
 */
export async function forgetUnknownCustomers(env: Env): Promise<{ checked: number; forgotten: number }> {
  const { results } = await env.DB
    .prepare("SELECT id, stripe_customer_id FROM users WHERE stripe_customer_id IS NOT NULL ORDER BY billing_checked_at LIMIT 20")
    .all<{ id: number; stripe_customer_id: string }>();
  let forgotten = 0;
  for (const user of results) {
    let missing = false;
    try {
      missing = Boolean((await stripe(env, "GET", `/customers/${encodeURIComponent(user.stripe_customer_id)}`)).deleted);
    } catch (error) {
      if (!(error instanceof StripeError) || error.code !== "resource_missing") throw error;
      missing = true;
    }
    // A plan with no renewal date was given by hand, so it stays.
    await env.DB
      .prepare(
        missing
          ? `UPDATE users SET plan_status = CASE WHEN plan_renews_at IS NOT NULL AND is_admin = 0 THEN 'incomplete' ELSE plan_status END,
                    stripe_customer_id = NULL, plan_renews_at = NULL, plan_cancels_at = NULL, plan_interval = NULL, plan_card_on_file = NULL
              WHERE id = ?`
          : "UPDATE users SET billing_checked_at = unixepoch() WHERE id = ?",
      )
      .bind(user.id)
      .run();
    if (missing) forgotten += 1;
  }
  return { checked: results.length, forgotten };
}

// --- Admin numbers -----------------------------------------------------------------

/**
 * Business tiles. "Paying" and "trialing" need a renewal date set from Stripe,
 * so access given by hand and admins don't count. Revenue is an estimate from
 * list prices (a yearly plan is a twelfth; discounts are not reflected).
 */
export async function businessMetrics(database: D1Database, now = Math.floor(Date.now() / 1000)) {
  const month = new Date(now * 1000);
  const monthStart = Math.floor(Date.UTC(month.getUTCFullYear(), month.getUTCMonth(), 1) / 1000);
  const billed = "stripe_customer_id IS NOT NULL AND plan_renews_at IS NOT NULL AND is_admin = 0";
  const [counts, paying, trials, churn] = await Promise.all([
    database
      .prepare(
        `SELECT count(*) FILTER (WHERE created_at > ?1 - 7 * 86400) AS signups_7d,
                count(*) FILTER (WHERE created_at > ?1 - 30 * 86400) AS signups_30d,
                count(*) AS accounts_total,
                count(*) FILTER (WHERE ${billed} AND plan_status = 'trialing') AS trialing,
                count(*) FILTER (WHERE ${billed} AND plan_status IN ('active', 'past_due')) AS paying,
                count(*) FILTER (WHERE ${billed} AND plan_status = 'past_due') AS past_due,
                count(*) FILTER (WHERE plan_cancels_at IS NOT NULL AND plan_status <> 'canceled') AS cancelling,
                count(*) FILTER (WHERE plan_status = 'incomplete') AS never_started
           FROM users`,
      )
      .bind(now)
      .first<Record<string, number>>(),
    database
      .prepare(`SELECT plan, plan_interval, count(*) AS n FROM users WHERE ${billed} AND plan_status IN ('active', 'past_due') GROUP BY plan, plan_interval`)
      .all<{ plan: PlanId; plan_interval: string | null; n: number }>(),
    database
      .prepare(
        `WITH started AS (SELECT DISTINCT user_id FROM product_events
                           WHERE event_name = 'plan_changed' AND json_extract(metadata_json, '$.status') = 'trialing' AND created_at > ? - 90 * 86400)
         SELECT count(*) AS started, count(*) FILTER (WHERE users.plan_status <> 'trialing') AS ended,
                count(*) FILTER (WHERE users.plan_status IN ('active', 'past_due')) AS converted
           FROM started JOIN users ON users.id = started.user_id`,
      )
      .bind(now)
      .first<{ started: number; ended: number; converted: number }>(),
    database
      .prepare(
        `SELECT count(DISTINCT user_id) AS n FROM product_events
          WHERE event_name = 'plan_changed' AND json_extract(metadata_json, '$.status') = 'canceled' AND created_at >= ?`,
      )
      .bind(monthStart)
      .first<{ n: number }>(),
  ]);
  let mrr = 0;
  const planMix: Record<string, number> = {};
  for (const row of paying.results) {
    const plan = PLANS[row.plan];
    mrr += row.n * (row.plan_interval === "yearly" ? plan.priceUsdYearly / 12 : plan.priceUsd);
    planMix[plan.name] = (planMix[plan.name] ?? 0) + row.n;
  }
  return {
    ...counts!,
    mrrUsd: Math.round(mrr * 100) / 100,
    planMix,
    trials: { ...trials!, conversionRate: trials!.ended ? trials!.converted / trials!.ended : null },
    canceledThisMonth: churn?.n ?? 0,
  };
}
