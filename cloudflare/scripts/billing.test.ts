// Billing against the real routes, a real SQLite database with every migration
// applied, and a stand-in for Stripe's API. Run: npm run test:billing
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { Hono } from "hono";

import { type AppEnv, csrfProtection } from "../src/lib/auth";
import { connectRefusal, forgetUnknownCustomers, reconcileSubscriptions } from "../src/lib/billing";
import { lookupKeyFor, PLANS } from "../src/lib/billing-plans";
import type { ClaimedPost } from "../src/lib/delivery";
import { publishClaimedPost } from "../src/lib/publish";
import { encodeForm, verifiedStripeEvent } from "../src/lib/stripe";
import { accountRoutes } from "../src/routes/accounts";
import { adminRoutes } from "../src/routes/admin";
import { authRoutes } from "../src/routes/auth";
import { billingRoutes, stripeWebhook } from "../src/routes/billing";
import { oauthRoutes } from "../src/routes/oauth";
import { pageRoutes } from "../src/routes/pages";
import { postRoutes } from "../src/routes/posts";
import { webhookRoutes } from "../src/routes/webhooks";

// --- D1 on node:sqlite -------------------------------------------------------------

const sqlite = new DatabaseSync(":memory:");
for (const file of readdirSync("migrations").sort()) sqlite.exec(readFileSync(`migrations/${file}`, "utf8"));
sqlite.exec("PRAGMA foreign_keys = ON");

class Statement {
  constructor(private sql: string, private params: any[] = []) {}
  bind(...params: unknown[]) {
    return new Statement(this.sql, params);
  }
  rows() {
    return sqlite.prepare(this.sql).all(...this.params) as any[];
  }
  async all() {
    return { results: this.rows() };
  }
  async first() {
    return this.rows()[0] ?? null;
  }
  async run() {
    return { results: this.rows() };
  }
}
const DB = {
  prepare: (sql: string) => new Statement(sql),
  async batch(statements: Statement[]) {
    sqlite.exec("BEGIN");
    try {
      const results = statements.map((statement) => ({ results: statement.rows() }));
      sqlite.exec("COMMIT");
      return results;
    } catch (error) {
      sqlite.exec("ROLLBACK");
      throw error;
    }
  },
};
const one = (sql: string, ...params: any[]) => sqlite.prepare(sql).get(...params) as any;

// --- Stripe ------------------------------------------------------------------------

const DAY = 86400;
const now = Math.floor(Date.now() / 1000);
let stripeDown = false;
let customers: Record<string, any> = {};
let subscriptions: any[] = [];
let calls: { method: string; path: string; params: Record<string, string> }[] = [];
const mails: Record<string, string>[] = [];

const price = (plan: string, interval: string) => ({
  id: `price_${plan}_${interval}`,
  lookup_key: lookupKeyFor(plan as "pro", interval as "monthly"),
  metadata: { plan, interval },
  recurring: { interval: interval === "yearly" ? "year" : "month" },
});
function subscription(customer: string, status: string, plan = "team", extra: Record<string, unknown> = {}) {
  return { id: `sub_${subscriptions.length + 1}`, customer, status, created: now + subscriptions.length, items: { data: [{ price: price(plan, "monthly"), current_period_end: now + 5 * DAY }] }, ...extra };
}

globalThis.fetch = (async (input: string | URL, init: RequestInit = {}) => {
  const url = new URL(String(input));
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  if (url.hostname === "api.mailgun.net") {
    mails.push(Object.fromEntries(new URLSearchParams(String(init.body))));
    return json({ id: "mail" });
  }
  assert.equal(url.hostname, "api.stripe.com", `unexpected request to ${url}`);
  if (stripeDown) return json({ error: { message: "down" } }, 500);
  assert.equal(new Headers(init.headers).get("authorization"), "Bearer sk_test_123");
  const method = init.method ?? "GET";
  const path = url.pathname.replace("/v1", "");
  const params = Object.fromEntries(method === "GET" ? url.searchParams : new URLSearchParams(String(init.body ?? "")));
  calls.push({ method, path, params });
  const missing = json({ error: { code: "resource_missing", message: "No such customer" } }, 404);
  if (path === "/prices") {
    const [, plan, interval] = params["lookup_keys[0]"]!.split("_");
    return json({ data: [price(plan!, interval!)] });
  }
  if (method === "POST" && path === "/customers") {
    const id = `cus_${Object.keys(customers).length + 1}`;
    customers[id] = { id, email: params.email };
    return json(customers[id]);
  }
  if (path.startsWith("/customers/")) return customers[path.slice(11)] ? json(customers[path.slice(11)]) : missing;
  if (method === "GET" && path === "/subscriptions") {
    return customers[params.customer!] ? json({ data: subscriptions.filter((s) => s.customer === params.customer) }) : missing;
  }
  if (method === "DELETE" && path.startsWith("/subscriptions/")) {
    subscriptions.find((s) => s.id === path.slice(15)).status = "canceled";
    return json({});
  }
  if (path === "/checkout/sessions") return json({ url: "https://checkout.stripe.com/c/1" });
  if (path === "/billing_portal/configurations") return json({ data: [{ id: "bpc_other" }, { id: "bpc_ours", metadata: { app: "postfalcon" } }] });
  if (path === "/billing_portal/sessions") return json({ url: "https://billing.stripe.com/p/1" });
  throw new Error(`unexpected Stripe call ${method} ${path}`);
}) as typeof fetch;

// --- App ---------------------------------------------------------------------------

const app = new Hono<AppEnv>();
app.post("/api/billing/webhook", stripeWebhook);
app.use("/api/*", csrfProtection);
app.route("/api", authRoutes);
app.route("/api", oauthRoutes);
app.route("/api/billing", billingRoutes);
app.route("/api/v1/posts", postRoutes);
app.route("/api/v1/webhooks", webhookRoutes);
app.route("/api/admin", adminRoutes);
app.route("/api/social-accounts", accountRoutes);
app.route("/", pageRoutes);

const secrets = { STRIPE_SECRET_KEY: "sk_test_123", STRIPE_WEBHOOK_SECRET: "whsec_1" };
const env = {
  DB,
  SESSION_SECRET: "s".repeat(40),
  SETUP_TOKEN: "t".repeat(40),
  PUBLIC_BASE_URL: "https://app.example",
  MAILGUN_API_KEY: "k",
  MAILGUN_DOMAIN: "d",
  MAILGUN_FROM: "Postfalcon <a@d>",
  R2_BUDGET: { maxMediaBytes: 1, maxTotalBytes: 1, maxClassAOperationsPerMonth: 1, maxClassBOperationsPerMonth: 1, maxObjectBytes: 1 },
  ...secrets,
} as unknown as Env;

let pending: Promise<unknown>[] = [];
let address = 0;
async function request(path: string, { token, body, cookie, method, headers = {} }: { token?: string; body?: unknown; cookie?: string; method?: string; headers?: Record<string, string> } = {}) {
  const response = await app.fetch(
    new Request(`https://app.example${path}`, {
      method: method ?? (body === undefined ? "GET" : "POST"),
      headers: {
        // A fresh address each time: the sign-in rate limit is not under test.
        "cf-connecting-ip": `10.0.0.${++address}`,
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(cookie ? { cookie } : {}),
        ...(body === undefined ? {} : { "content-type": "application/json" }),
        ...headers,
      },
      body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
    }),
    env,
    { waitUntil: (promise: Promise<unknown>) => void pending.push(promise), passThroughOnException() {}, props: {} } as unknown as ExecutionContext,
  );
  await Promise.all(pending);
  pending = [];
  return response;
}

async function csrf(): Promise<Record<string, string>> {
  const response = await request("/api/csrf-token");
  const { csrfToken } = (await response.json()) as { csrfToken: string };
  return { "x-csrf-token": csrfToken, cookie: response.headers.get("set-cookie")!.split(";")[0]! };
}
/** Signs in and returns an API token plus the session cookie. */
async function signIn(email: string) {
  const headers = await csrf();
  const login = await request("/api/auth/login", { body: { email, password: "password1" }, headers });
  assert.equal(login.status, 200);
  const session = login.headers.getSetCookie().map((cookie) => cookie.split(";")[0]).join("; ");
  const created = await request("/api/auth/api-token", { method: "POST", headers: { ...headers, cookie: `${headers.cookie}; ${session}` } });
  assert.equal(created.status, 201);
  return { token: ((await created.json()) as { token: string }).token, cookie: session };
}
async function sendEvent(type: string, object: unknown, { id = `evt_${Math.random()}`, secret = "whsec_1", at = now } = {}) {
  const body = JSON.stringify({ id, type, data: { object } });
  const signature = createHmac("sha256", secret).update(`${at}.${body}`).digest("hex");
  return request("/api/billing/webhook", { body, headers: { "stripe-signature": `t=${at},v1=${"0".repeat(64)},v1=${signature},v0=x,destination=we_1` } });
}
const user = (email: string) => one("SELECT * FROM users WHERE email = ?", email);
function addAccount(userId: number, platform: string, externalId: string): number {
  return one("INSERT INTO social_accounts (user_id, platform, display_name, external_account_id, access_token) VALUES (?, ?, 'x', ?, 't') RETURNING id", userId, platform, externalId).id;
}
const billingUser = (email: string) => {
  const row = user(email);
  return { id: row.id, isAdmin: row.is_admin === 1, plan: row.plan, planStatus: row.plan_status };
};

let passed = 0;
async function test(name: string, run: () => Promise<void>) {
  await run();
  passed += 1;
  console.log(`ok - ${name}`);
}

const ada = "ada@example.com";
let owner: { token: string; cookie: string };
let customer: { token: string; cookie: string };

await test("Stripe form encoding and signatures", async () => {
  assert.equal(decodeURIComponent(encodeForm({ a: { b: [{ c: 1 }, { c: true }] }, skip: undefined }).toString()), "a[b][0][c]=1&a[b][1][c]=true");
  const good = createHmac("sha256", "k").update(`${now}.{"id":"e"}`).digest("hex");
  assert.deepEqual(await verifiedStripeEvent('{"id":"e"}', `t=${now},v1=${good}`, "k"), { id: "e" });
  assert.equal(await verifiedStripeEvent('{"id":"f"}', `t=${now},v1=${good}`, "k"), null);
  assert.equal(await verifiedStripeEvent('{"id":"e"}', `t=${now},v1=${good}`, "other"), null);
  assert.equal(await verifiedStripeEvent('{"id":"e"}', `t=${now},v1=${good}`, "k", now + 301), null);
  assert.equal(await verifiedStripeEvent('{"id":"e"}', `t=${now}`, "k"), null);
  assert.equal(await verifiedStripeEvent('{"id":"e"}', undefined, "k"), null);
});

await test("sign-ups stay closed until billing is on and an admin opens them", async () => {
  const signUp = async (email: string) => request("/api/users", { body: { email, password: "password1" }, headers: await csrf() });
  assert.equal((await signUp("first@example.com")).status, 403, "the first account needs the setup token");
  const setup = await request("/api/setup", { body: { setup_token: env.SETUP_TOKEN, email: "owner@example.com", password: "password1" }, headers: await csrf() });
  assert.equal(setup.status, 201);
  owner = await signIn("owner@example.com");
  assert.equal((await signUp(ada)).status, 403);
  assert.equal((await request("/api/admin/settings", { token: owner.token, body: { signup_mode: "open" } })).status, 200);
  (env as any).STRIPE_SECRET_KEY = "";
  assert.equal((await signUp(ada)).status, 403, "open, but nothing is sold");
  assert.match(await (await request("/signup")).text(), /^$/);
  (env as any).STRIPE_SECRET_KEY = secrets.STRIPE_SECRET_KEY;
  assert.equal((await signUp(ada)).status, 201);
  assert.equal((await signUp(ada)).status, 409);
  assert.equal(user(ada).plan_status, "incomplete");
  assert.equal(user(ada).is_admin, 0);
  assert.equal(mails.at(-1)!.to, ada);
  customer = await signIn(ada);
  assert.equal((await request("/api/admin/billing", { token: customer.token })).status, 404);
});

await test("pages: pricing, sign-up, locked platforms, legal links", async () => {
  const pricing = await (await request("/pricing")).text();
  for (const plan of Object.values(PLANS)) assert.ok(pricing.includes(`$${plan.priceUsd}<`) && pricing.includes(`$${plan.priceUsdYearly}<`));
  assert.match(pricing, /href="https:\/\/app\.example\/pricing"/);
  assert.doesNotMatch(pricing, /undefined/);
  assert.match(await (await request("/signup?plan=team-yearly")).text(), /7 days free on Team/);
  assert.match(await (await request("/dashboard", { cookie: customer.cookie })).text(), /You're on the free plan/);
  assert.doesNotMatch(await (await request("/dashboard", { cookie: owner.cookie })).text(), /trial-banner/);
  assert.equal((await request("/terms")).status, 404, "another company's terms are never shown");
  (env as any).TERMS_URL = "https://legal.example/terms";
  assert.equal((await request("/terms")).headers.get("location"), "https://legal.example/terms");
});

await test("without a plan only the free platforms work", async () => {
  const id = user(ada).id;
  const mastodon = addAccount(id, "mastodon", "m1");
  const threads = addAccount(id, "threads", "t1");
  const post = (accounts: number[]) => request("/api/v1/posts", { token: customer.token, body: { content: "hi", social_account_ids: accounts, scheduled_for: new Date(Date.now() + 3600e3).toISOString() } });
  assert.equal((await post([mastodon])).status, 201);
  const refused = await post([mastodon, threads]);
  assert.equal(refused.status, 402);
  assert.equal(((await refused.json()) as any).error, "plan_inactive");
  assert.equal((await request("/api/v1/webhooks", { token: customer.token, body: { url: "https://hook.example/x" } })).status, 402);
  assert.equal((await request("/api/threads/connect", { cookie: customer.cookie })).headers.get("location"), "/accounts?error=plan_limit");
  assert.equal(await connectRefusal(env, billingUser(ada), "threads", "t1"), null, "reconnecting is always allowed");
  assert.equal((await connectRefusal(env, billingUser(ada), "threads", "t2"))?.error, "plan_inactive");
  for (let n = 2; n <= 5; n += 1) assert.equal(await connectRefusal(env, billingUser(ada), "bluesky", `b${n}`), null), addAccount(id, "bluesky", `b${n}`);
  assert.equal((await connectRefusal(env, billingUser(ada), "bluesky", "b6"))?.error, "plan_limit");
  assert.equal(await connectRefusal(env, billingUser("owner@example.com"), "threads", "o1"), null);

  // A post queued before the plan lapsed must not go out, and a draft can't be queued.
  const queued = one("INSERT INTO posts (user_id, social_account_id, content, status, scheduled_for) VALUES (?, ?, 'x', 'posting', ?) RETURNING id", id, threads, now).id;
  const outcome = await publishClaimedPost(env, { postId: queued } as ClaimedPost);
  assert.ok(outcome.kind === "failed" && /trial or subscription has ended/.test(outcome.message));
  const draft = one("INSERT INTO posts (user_id, social_account_id, content) VALUES (?, ?, 'x') RETURNING id", id, threads).id;
  const patch = (body: unknown) => request(`/api/v1/posts/${draft}`, { token: customer.token, method: "PATCH", body });
  assert.equal((await patch({ publish_now: true })).status, 402);
  assert.equal((await patch({ status: "canceled" })).status, 200);
});

await test("checkout: trial without a card, one customer, right price", async () => {
  assert.equal((await request("/api/billing/checkout", { body: { plan: "team" } })).status, 403, "needs a CSRF token");
  assert.equal((await request("/api/billing/checkout", { token: customer.token, body: { plan: "gold" } })).status, 400);
  const response = await request("/api/billing/checkout", { token: customer.token, body: { plan: "team", interval: "yearly" } });
  assert.deepEqual(await response.json(), { url: "https://checkout.stripe.com/c/1" });
  const { params } = calls.at(-1)!;
  assert.equal(params["line_items[0][price]"], "price_team_yearly");
  assert.equal(params["subscription_data[trial_period_days]"], "7");
  assert.equal(params["subscription_data[trial_settings][end_behavior][missing_payment_method]"], "cancel");
  assert.equal(params.success_url, "https://app.example/settings?checkout=success");
  assert.equal(user(ada).stripe_customer_id, "cus_1");
  // Abandoned: no second customer, and the trial is still there.
  await request("/api/billing/checkout", { token: customer.token, body: { plan: "pro" } });
  assert.equal(Object.keys(customers).length, 1);
  assert.equal(calls.at(-1)!.params["subscription_data[trial_period_days]"], "7");
});

await test("webhook: refuses forgeries, applies Stripe's current state once", async () => {
  subscriptions.push(subscription("cus_1", "trialing"));
  const event = ["checkout.session.completed", { customer: "cus_1", client_reference_id: "1" }] as const;
  assert.equal((await sendEvent(...event, { secret: "whsec_wrong" })).status, 400);
  assert.equal((await sendEvent(...event, { at: now - 3600 })).status, 400);
  assert.equal(user(ada).plan_status, "incomplete");
  assert.equal((await sendEvent(...event, { id: "evt_1" })).status, 200);
  assert.deepEqual([user(ada).plan, user(ada).plan_status, user(ada).plan_interval, user(ada).plan_card_on_file], ["team", "trialing", "monthly", 0]);
  assert.equal(user("owner@example.com").plan, "pro", "the id in the event is not trusted");
  assert.equal(((await (await sendEvent(...event, { id: "evt_1" })).json()) as any).duplicate, true);
  // An old event arriving late cannot undo the current state.
  await sendEvent("customer.subscription.deleted", { ...subscriptions[0], status: "canceled" });
  assert.equal(user(ada).plan_status, "trialing");
  assert.equal((await sendEvent("customer.updated", { id: "cus_unknown" })).status, 200);
});

await test("the trial: reminder, banner, then a card", async () => {
  await sendEvent("customer.subscription.trial_will_end", { customer: "cus_1" });
  assert.equal(mails.at(-1)!.subject, "Your Postfalcon trial ends soon");
  assert.match(await (await request("/dashboard", { cookie: customer.cookie })).text(), /Your free trial ends in 5 days\. Add a card/);
  customers.cus_1.invoice_settings = { default_payment_method: "pm_1" };
  await sendEvent("customer.updated", { id: "cus_1" });
  assert.equal(user(ada).plan_card_on_file, 1);
  assert.doesNotMatch(await (await request("/dashboard", { cookie: customer.cookie })).text(), /Add a card/);
  const before = mails.length;
  await sendEvent("customer.subscription.trial_will_end", { customer: "cus_1" });
  assert.equal(mails.length, before);
});

await test("a running plan: capabilities, limits, status, portal, no second subscription", async () => {
  const status = (await (await request("/api/billing/status", { token: customer.token })).json()) as any;
  assert.deepEqual([status.planName, status.planStatus, status.limits.accounts, status.usage.accounts, status.cardOnFile], ["Team", "trialing", 10, 6, true]);
  assert.equal((await request("/api/v1/webhooks", { token: customer.token, body: { url: "https://hook.example/x" } })).status, 201);
  for (let n = 7; n <= 10; n += 1) assert.equal(await connectRefusal(env, billingUser(ada), "threads", `t${n}`), null), addAccount(user(ada).id, "threads", `t${n}`);
  assert.equal((await connectRefusal(env, billingUser(ada), "threads", "t11"))?.error, "plan_limit");
  assert.equal((await request("/api/billing/checkout", { token: customer.token, body: { plan: "pro" } })).status, 409);
  assert.deepEqual(await (await request("/api/billing/portal", { method: "POST", token: customer.token })).json(), { url: "https://billing.stripe.com/p/1" });
  assert.equal(calls.at(-1)!.params.configuration, "bpc_ours");
  assert.equal((await request("/api/billing/portal", { method: "POST", token: owner.token })).status, 400);
  const ownerStatus = (await (await request("/api/billing/status", { token: owner.token })).json()) as any;
  assert.deepEqual([ownerStatus.planStatus, ownerStatus.limits.accounts], ["active", null]);
});

await test("reconciliation picks up what the webhooks missed", async () => {
  subscriptions[0].status = "active";
  subscriptions[0].cancel_at_period_end = true;
  assert.deepEqual(await reconcileSubscriptions(env), { checked: 0, corrected: 0, failed: 0 }, "checked moments ago");
  sqlite.exec(`UPDATE users SET billing_checked_at = ${now - 2 * DAY} WHERE stripe_customer_id IS NOT NULL`);
  assert.deepEqual(await reconcileSubscriptions(env), { checked: 1, corrected: 1, failed: 0 });
  assert.equal(user(ada).plan_status, "active");
  assert.equal(user(ada).plan_cancels_at, now + 5 * DAY);
  assert.deepEqual(await (await request("/api/admin/billing/reconcile", { method: "POST", token: owner.token })).json(), { checked: 1, corrected: 0, failed: 0 });
  stripeDown = true;
  assert.deepEqual(await reconcileSubscriptions(env, true), { checked: 1, corrected: 0, failed: 1 });
  assert.equal((await sendEvent("customer.updated", { id: "cus_1" }, { id: "evt_retry" })).status, 500, "so Stripe retries");
  assert.equal((await request("/api/billing/portal", { method: "POST", token: customer.token })).status, 502);
  stripeDown = false;
  assert.equal(((await (await sendEvent("customer.updated", { id: "cus_1" }, { id: "evt_retry" })).json()) as any).duplicate, undefined);
  assert.equal(user(ada).plan_status, "active");
});

await test("admin overview and billing list", async () => {
  const overview = (await (await request("/api/admin/overview", { token: owner.token })).json()) as any;
  assert.equal(overview.business.paying, 1);
  assert.equal(overview.business.mrrUsd, 39);
  assert.equal(overview.business.trials.converted, 1);
  assert.ok(overview.problems.some((problem: string) => /test mode/.test(problem)));
  assert.ok(overview.problems.some((problem: string) => /PRIVACY_URL/.test(problem)));
  const list = (await (await request("/api/admin/billing?status=active&email=ada", { token: owner.token })).json()) as any;
  assert.equal(list.total, 1);
  assert.equal(list.rows[0].stripe_customer_id, "cus_1");
});

await test("a returning customer pays up front", async () => {
  subscriptions[0].status = "canceled";
  await sendEvent("customer.subscription.deleted", subscriptions[0]);
  assert.equal(user(ada).plan_status, "canceled");
  assert.match(await (await request("/dashboard", { cookie: customer.cookie })).text(), /has ended/);
  assert.equal((await request("/api/billing/checkout", { token: customer.token, body: { plan: "pro" } })).status, 200);
  assert.equal(calls.at(-1)!.params["subscription_data[trial_period_days]"], undefined);
  assert.equal(calls.at(-1)!.params.payment_method_collection, "always");
});

await test("switching Stripe modes forgets only unknown customers", async () => {
  sqlite.exec("INSERT INTO users (email, plan_status, plan_renews_at, stripe_customer_id) VALUES ('old@example.com', 'active', 1, 'cus_testmode')");
  assert.deepEqual(await forgetUnknownCustomers(env), { checked: 2, forgotten: 1 });
  assert.deepEqual([user("old@example.com").stripe_customer_id, user("old@example.com").plan_status], [null, "incomplete"]);
  assert.equal(user(ada).stripe_customer_id, "cus_1");
});

await test("deleting an account cancels billing first and keeps files for the sweep", async () => {
  subscriptions.push(subscription("cus_1", "active", "pro"));
  const id = user(ada).id;
  sqlite.prepare("INSERT INTO media_files (user_id, r2_key, content_type, byte_size) VALUES (?, 'media/a', 'image/png', 5)").run(id);
  const remove = (password: string, token = customer.token) => request("/api/auth/delete-account", { token, body: { password } });
  assert.equal((await remove("wrong-password")).status, 401);
  stripeDown = true;
  assert.equal((await remove("password1")).status, 503);
  assert.ok(user(ada));
  stripeDown = false;
  assert.equal((await remove("password1")).status, 204);
  assert.equal(user(ada), undefined);
  assert.equal(subscriptions[1].status, "canceled");
  assert.equal(one("SELECT count(*) AS n FROM posts WHERE user_id = ?", id).n, 0);
  assert.equal(one("SELECT created_at FROM media_files WHERE r2_key = 'media/a'").created_at, 0);
  assert.equal((await remove("password1", owner.token)).status, 403);
});

await test("no Stripe key: self-hosted, nothing limited", async () => {
  (env as any).STRIPE_SECRET_KEY = undefined;
  assert.deepEqual(await (await request("/api/billing/status", { token: owner.token })).json(), { billingConfigured: false });
  assert.equal((await request("/pricing")).headers.get("location"), "/login");
  assert.equal(await connectRefusal(env, billingUser("old@example.com"), "threads", "z"), null);
  assert.equal((await sendEvent("customer.updated", { id: "cus_1" })).status, 503);
});

console.log(`\n${passed} checks passed`);
