import { type Context, Hono } from "hono";

import { type AppEnv, requireAuth } from "../lib/auth";
import {
  applyCurrent,
  baseUrl,
  billingConfigured,
  hasRunningPlan,
  hasRunningSubscription,
  planFor,
  priceIdForPlan,
  stripe,
  subscriptionsFor,
  trialEligible,
} from "../lib/billing";
import { type BillingInterval, BILLING_INTERVALS, isPlanId, PLAN_IDS, PLANS, STRIPE_APP, TRIAL_DAYS } from "../lib/billing-plans";
import { sha256Hex } from "../lib/crypto";
import { recordServerError } from "../lib/error-log";
import { sendMail } from "../lib/mailer";
import { secretConfigured } from "../lib/platform-settings";
import { verifiedStripeEvent } from "../lib/stripe";
import { iso } from "./accounts";

/** /api/billing: plan status, Stripe Checkout and the Stripe billing portal. */
export const billingRoutes = new Hono<AppEnv>();
billingRoutes.use("*", requireAuth);

const NOT_CONFIGURED = { error: "billing_unavailable", message: "Billing is not configured on this server." };

billingRoutes.get("/status", async (context) => {
  if (!billingConfigured(context.env)) return context.json({ billingConfigured: false });
  const user = context.get("user");
  const usage = await context.env.DB
    .prepare(
      `SELECT (SELECT count(*) FROM social_accounts WHERE user_id = ?1) AS accounts,
              (SELECT count(*) FROM posts WHERE user_id = ?1 AND status = 'scheduled') AS scheduledPosts`,
    )
    .bind(user.id)
    .first<{ accounts: number; scheduledPosts: number }>();
  const plan = planFor(context.env, user);
  return context.json({
    billingConfigured: true,
    plan: user.plan,
    planName: isPlanId(user.plan) ? PLANS[user.plan].name : user.plan,
    // Admins always have access, whatever their own subscription says.
    planStatus: user.isAdmin && !hasRunningPlan(user) ? "active" : user.planStatus,
    renewsAt: iso(user.planRenewsAt),
    cancelsAt: iso(user.planCancelsAt),
    cardOnFile: user.planCardOnFile,
    hasBillingAccount: user.stripeCustomerId !== null,
    capabilities: plan.capabilities,
    limits: { accounts: Number.isFinite(plan.limits.accounts) ? plan.limits.accounts : null, scheduledPosts: null },
    usage,
  });
});

async function customerIdFor(env: Env, user: AppEnv["Variables"]["user"]): Promise<string> {
  if (user.stripeCustomerId) return user.stripeCustomerId;
  // The idempotency key makes a double click get one customer, not two.
  const customer = await stripe<{ id: string }>(
    env,
    "POST",
    "/customers",
    { email: user.email, metadata: { userId: user.id } },
    `postfalcon-customer-${await sha256Hex(`${user.id}:${user.createdAt}:${user.email}`)}`,
  );
  const row = await env.DB
    .prepare("UPDATE users SET stripe_customer_id = COALESCE(stripe_customer_id, ?) WHERE id = ? RETURNING stripe_customer_id")
    .bind(customer.id, user.id)
    .first<{ stripe_customer_id: string }>();
  if (!row) throw new Error("The account no longer exists");
  return row.stripe_customer_id;
}

/** Runs a Stripe call for the browser; a failure is logged and answered as a 502. */
async function withStripe(context: Context<AppEnv>, work: () => Promise<Response>): Promise<Response> {
  try {
    return await work();
  } catch (error) {
    console.error(JSON.stringify({ event: "stripe_request_failed", path: new URL(context.req.url).pathname, error: String(error).slice(0, 300) }));
    recordServerError(context.env.DB, { message: "stripe_request_failed", err: error });
    return context.json({ error: "stripe_failed", message: "Stripe could not be reached or refused the request. Please try again." }, 502);
  }
}

billingRoutes.post("/checkout", async (context) => {
  const env = context.env;
  if (!billingConfigured(env)) return context.json(NOT_CONFIGURED, 503);
  const body = (await context.req.json().catch(() => null)) as { plan?: unknown; interval?: unknown } | null;
  const plan = body?.plan;
  const interval = (body?.interval ?? "monthly") as BillingInterval;
  if (!isPlanId(plan)) return context.json({ error: "validation_error", details: [{ path: "plan", message: `must be ${PLAN_IDS.join(", ")}` }] }, 400);
  if (!BILLING_INTERVALS.includes(interval)) return context.json({ error: "validation_error", details: [{ path: "interval", message: "must be monthly or yearly" }] }, 400);
  const user = context.get("user");

  return withStripe(context, async () => {
    const priceId = await priceIdForPlan(env, plan, interval);
    if (!priceId) return context.json({ error: "billing_unavailable", message: `No Stripe price is set up for the ${interval} ${plan} plan.` }, 503);

    // A second Checkout would start a second subscription, billed separately. And
    // having a customer is not having subscribed: an abandoned Checkout keeps the trial.
    let trial = true;
    if (user.stripeCustomerId) {
      const subscriptions = await subscriptionsFor(env, user.stripeCustomerId);
      if (hasRunningSubscription(subscriptions)) {
        return context.json({ error: "already_subscribed", message: "You already have a subscription. Use Manage billing to change your plan." }, 409);
      }
      trial = trialEligible(subscriptions);
    }

    const origin = baseUrl(env, context.req.raw);
    const session = await stripe<{ url: string }>(env, "POST", "/checkout/sessions", {
      mode: "subscription",
      customer: await customerIdFor(env, user),
      client_reference_id: user.id,
      line_items: [{ price: priceId, quantity: 1 }],
      allow_promotion_codes: true,
      // A trial starts without a card and is cancelled by Stripe if none is added.
      ...(trial
        ? {
            subscription_data: { trial_period_days: TRIAL_DAYS, trial_settings: { end_behavior: { missing_payment_method: "cancel" } } },
            payment_method_collection: "if_required",
          }
        : { payment_method_collection: "always" }),
      // Stripe refuses this unless a Terms URL is saved in the account's public details.
      ...(env.STRIPE_REQUIRE_TERMS === "true"
        ? {
            consent_collection: { terms_of_service: "required" },
            custom_text: {
              terms_of_service_acceptance: {
                message: `I agree to the [Terms of Service](${origin}/terms), including that my plan renews automatically until I cancel.`,
              },
            },
          }
        : {}),
      success_url: `${origin}/settings?checkout=success`,
      cancel_url: `${origin}/pricing?checkout=cancelled`,
    });
    return context.json({ url: session.url });
  });
});

billingRoutes.post("/portal", async (context) => {
  if (!billingConfigured(context.env)) return context.json(NOT_CONFIGURED, 503);
  const customer = context.get("user").stripeCustomerId;
  if (!customer) return context.json({ error: "no_billing_account", message: "You don't have a billing account yet." }, 400);
  return withStripe(context, async () => {
    // The configuration `npm run stripe:setup` made; without one, the account's default.
    const { data } = await stripe<{ data: { id: string; metadata?: Record<string, string> }[] }>(context.env, "GET", "/billing_portal/configurations", { active: true, limit: 100 });
    const configuration = data.find((candidate) => candidate.metadata?.app === STRIPE_APP)?.id;
    const session = await stripe<{ url: string }>(context.env, "POST", "/billing_portal/sessions", {
      customer,
      configuration,
      return_url: `${baseUrl(context.env, context.req.raw)}/settings`,
    });
    return context.json({ url: session.url });
  });
});

// --- Webhook --------------------------------------------------------------------

async function remindToAddCard(env: Env, userId: number, origin: string): Promise<void> {
  const user = await env.DB
    .prepare("SELECT email, plan_card_on_file, plan_status, plan_renews_at FROM users WHERE id = ?")
    .bind(userId)
    .first<{ email: string; plan_card_on_file: number | null; plan_status: string; plan_renews_at: number | null }>();
  if (user?.plan_status !== "trialing" || user.plan_card_on_file !== 0) return;
  const ends = user.plan_renews_at
    ? new Date(user.plan_renews_at * 1000).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" })
    : "in a few days";
  const result = await sendMail(env, {
    to: user.email,
    userId,
    category: "trial_ending",
    subject: "Your Postfalcon trial ends soon",
    text: [
      "Hi,",
      "",
      `Your Postfalcon free trial ends ${user.plan_renews_at ? `on ${ends}` : ends}. There's no card on your account yet, so when it ends, posts to Instagram, TikTok, YouTube and the other paid platforms will stop going out. Mastodon, Bluesky and Telegram keep working for free.`,
      "",
      "To keep everything posting, add a card in Settings, under Manage billing:",
      `${origin}/settings`,
      "",
      "You won't be charged until the trial ends, and you can cancel anytime before then.",
    ].join("\n"),
  });
  if (result.status === "failed") throw new Error(result.error ?? "trial reminder could not be sent");
}

/**
 * POST /api/billing/webhook. Mounted ahead of the CSRF check: Stripe proves
 * itself by signing the raw body. The event only says whose subscription to
 * look at; what gets applied is always read back from Stripe.
 */
export async function stripeWebhook(context: Context<AppEnv>): Promise<Response> {
  const env = context.env;
  if (!billingConfigured(env) || !secretConfigured(env, "STRIPE_WEBHOOK_SECRET")) return context.json(NOT_CONFIGURED, 503);
  const event = await verifiedStripeEvent(await context.req.text(), context.req.header("stripe-signature"), env.STRIPE_WEBHOOK_SECRET!);
  if (!event || typeof event.id !== "string" || typeof event.type !== "string") return context.json({ error: "invalid_signature" }, 400);

  try {
    const seen = await env.DB.prepare("SELECT 1 AS present FROM billing_events WHERE stripe_event_id = ?").bind(event.id).first();
    if (seen) return context.json({ received: true, duplicate: true });

    const object = (event.data?.object ?? {}) as Record<string, any>;
    const customerId =
      event.type === "customer.updated"
        ? object.id
        : event.type === "checkout.session.completed" || event.type.startsWith("customer.subscription.")
          ? object.customer
          : null;
    if (typeof customerId === "string") {
      // Matched on the stored customer id only. A user id from the event could
      // by now belong to someone else: D1 reuses the ids of deleted rows.
      const user = await env.DB.prepare("SELECT id FROM users WHERE stripe_customer_id = ?").bind(customerId).first<{ id: number }>();
      if (user) {
        await applyCurrent(env, user.id, customerId);
        if (event.type === "customer.subscription.trial_will_end") await remindToAddCard(env, user.id, baseUrl(env, context.req.raw));
      }
    }
    // Recorded last: a failure above leaves no record, so Stripe's retry gets another go.
    await env.DB.prepare("INSERT INTO billing_events (stripe_event_id, type) VALUES (?, ?) ON CONFLICT DO NOTHING").bind(event.id, event.type).run();
  } catch (error) {
    console.error(JSON.stringify({ event: "stripe_webhook_failed", type: event.type, error: String(error).slice(0, 300) }));
    recordServerError(env.DB, { message: `stripe_webhook_failed:${event.type}`, err: error });
    return context.json({ error: "webhook_handler_failed" }, 500);
  }
  return context.json({ received: true });
}
