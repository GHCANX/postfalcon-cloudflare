import { Hono } from "hono";
import type { Context } from "hono";

import { ownerExists } from "./auth";
import { type AppEnv, type AuthUser, sessionUser } from "../lib/auth";
import { baseUrl, billingConfigured, canUsePlatform, hasRunningPlan, isEntitled } from "../lib/billing";
import { isPlanId, PLANS } from "../lib/billing-plans";
import { googleSignInConfigured } from "../lib/google-sign-in";
import { signupGate } from "../lib/signups";
import { mailConfigured } from "../lib/mailer";
import { adminSetupStatus, onboardingStatus } from "../lib/onboarding";
import { platformStates } from "../lib/platform-settings";
import { readInstanceSettings, resolveSettings } from "../lib/instance-settings";
import { renderView } from "../lib/views";
import { ASSET_VERSION } from "../views/generated";

/**
 * Browser pages, rendered from the Docker app's own EJS views (precompiled by
 * scripts/build-ui.mjs). There is no public website, so `/` is just the way
 * in. /pricing and customer sign-up exist only once Stripe is set up.
 */
export const pageRoutes = new Hono<AppEnv>();

// instance_settings is read once per page request (like the Docker app's
// res.locals) so Admin → Settings site name shows up everywhere.
pageRoutes.use("*", async (context, next) => {
  context.set(
    "instanceSettings",
    resolveSettings(await readInstanceSettings(context.env.DB).catch(() => ({}))),
  );
  await next();
});

/**
 * What the trial banner should say: null when there is nothing to do, else no
 * plan yet, a plan that ended, or a trial that will end for want of a card.
 */
function planLocals(env: Env, user: AuthUser | null) {
  if (!user) return { planBanner: null, trialDaysLeft: null };
  if (!isEntitled(env, user)) return { planBanner: user.planStatus === "incomplete" ? "start" : "lapsed", trialDaysLeft: null };
  const needsCard = billingConfigured(env) && !user.isAdmin && user.planStatus === "trialing" && user.planCardOnFile === false && user.planCancelsAt === null;
  if (!needsCard) return { planBanner: null, trialDaysLeft: null };
  const secondsLeft = user.planRenewsAt === null ? null : user.planRenewsAt - Date.now() / 1000;
  return { planBanner: "add_card", trialDaysLeft: secondsLeft === null ? null : Math.max(0, Math.round(secondsLeft / 86400)) };
}

function baseLocals(context: Context<AppEnv>, user: AuthUser | null): Record<string, unknown> {
  return {
    assetVersion: ASSET_VERSION,
    siteName: context.get("instanceSettings")?.siteName ?? "Postfalcon",
    logoUrl: null,
    publicSite: false,
    blogEnabled: false,
    billingEnabled: billingConfigured(context.env),
    baseUrl: baseUrl(context.env, context.req.raw),
    googleSignIn: googleSignInConfigured(context.env),
    emailEnabled: mailConfigured(context.env),
    isAdmin: user?.isAdmin ?? false,
    loggedIn: user !== null,
    operatorName: null,
    operatorAbn: null,
    umamiWebsiteId: null,
    storageProvider: "r2",
    ...planLocals(context.env, user),
    ...(user ? { email: user.email, emailVerified: user.emailVerifiedAt !== null } : {}),
  };
}

function html(context: Context<AppEnv>, name: string, locals: Record<string, unknown>, status: 200 | 404 = 200) {
  context.header("Cache-Control", "no-store");
  // Lets the Worker's own browser scripts show the billing parts of shared pages.
  const page = renderView(name, locals);
  return context.html(locals.billingEnabled ? page.replace("<html ", "<html data-billing-enabled ") : page, status);
}

export function notFoundPage(context: Context<AppEnv>) {
  return html(context, "404", baseLocals(context, null), 404);
}

/** A page for signed-out visitors; the signed-in owner is sent to the app. */
function guestPage(name: string, extra: (context: Context<AppEnv>) => Record<string, unknown> = () => ({})) {
  return async (context: Context<AppEnv>) => {
    if (await sessionUser(context)) return context.redirect("/dashboard");
    return html(context, name, { ...baseLocals(context, null), ...extra(context) });
  };
}

// The root always goes to the login page; a signed-in visitor is bounced on to
// the dashboard by the login route itself.
pageRoutes.get("/", (context) => context.redirect("/login"));
pageRoutes.get("/login", guestPage("login"));
pageRoutes.get("/forgot-password", guestPage("forgot-password"));
pageRoutes.get("/reset-password", guestPage("reset-password", (context) => ({ token: context.req.query("token") ?? "" })));

/** First-run owner setup: only reachable while the instance has no account. */
async function setupPage(context: Context<AppEnv>) {
  if (await ownerExists(context.env.DB)) return context.redirect("/login");
  // Creating the owner takes the setup token, so Google can't stand in for this form.
  const page = renderView("signup", { ...baseLocals(context, null), billingEnabled: false, googleSignIn: false, signupBlocked: null, invite: "", pickedPlan: null, livePlatforms: [] });
  context.header("Cache-Control", "no-store");
  // The same form, posted by overrides/public/setup.js along with the setup token.
  return context.html(page.replace("/signup.js?", "/setup.js?"));
}
pageRoutes.get("/setup", setupPage);

/** Customer sign-up. ?plan=<plan>[-yearly], picked on /pricing, leads on to Checkout. */
pageRoutes.get("/signup", async (context) => {
  if (!(await ownerExists(context.env.DB))) return context.redirect("/setup");
  if (await sessionUser(context)) return context.redirect("/dashboard");
  if (!billingConfigured(context.env)) return context.redirect("/login");
  const [gate, states] = await Promise.all([signupGate(context.env), platformStates(context.env, context.env.DB)]);
  const plan = (context.req.query("plan") ?? "").replace(/-yearly$/, "");
  return html(context, "signup", {
    ...baseLocals(context, null),
    signupBlocked: gate.ok ? null : gate.message,
    invite: "",
    pickedPlan: isPlanId(plan) ? PLANS[plan] : null,
    livePlatforms: states.filter((platform) => platform.offered).map(({ id, label, color }) => ({ id, label, color })),
  });
});

pageRoutes.get("/pricing", async (context) => {
  const user = await sessionUser(context);
  if (!billingConfigured(context.env)) return context.redirect(user ? "/dashboard" : "/login");
  // A Stripe customer alone is not a subscriber: an abandoned Checkout leaves one.
  const subscribed = user !== null && user.stripeCustomerId !== null && hasRunningPlan(user) && user.planRenewsAt !== null;
  return html(context, "pricing", { ...baseLocals(context, user), plans: PLANS, subscribed, currentPlan: subscribed ? user.plan : null });
});

// The original's terms and privacy texts name postfalcon.co's operator and
// country, so they are never served here: the operator links their own.
function legalPage(name: "TERMS_URL" | "PRIVACY_URL") {
  return (context: Context<AppEnv>) => {
    const url = context.env[name];
    return url && /^https:\/\//.test(url) ? context.redirect(url) : notFoundPage(context);
  };
}
pageRoutes.get("/terms", legalPage("TERMS_URL"));
pageRoutes.get("/privacy", legalPage("PRIVACY_URL"));

/** A page for the signed-in owner; anyone else is sent to /login. */
function appPage(name: string, extra: (context: Context<AppEnv>, user: AuthUser) => Promise<Record<string, unknown>> | Record<string, unknown> = () => ({})) {
  return async (context: Context<AppEnv>) => {
    const user = await sessionUser(context);
    if (!user) return context.redirect("/login");
    return html(context, name, { ...baseLocals(context, user), ...(await extra(context, user)) });
  };
}

pageRoutes.get(
  "/dashboard",
  appPage("dashboard", async (context, user) => ({
    onboarding: await onboardingStatus(context.env.DB, user.id),
    adminSetup: await adminSetupStatus(context.env, user.id, user.isAdmin),
  })),
);
/** A page for the signed-in owner who is also an admin; everyone else is redirected. */
function adminPage(name: string, extra: (context: Context<AppEnv>, user: AuthUser) => Promise<Record<string, unknown>> | Record<string, unknown> = () => ({})) {
  return async (context: Context<AppEnv>) => {
    const user = await sessionUser(context);
    if (!user) return context.redirect("/login");
    if (!user.isAdmin) return context.redirect("/dashboard");
    return html(context, name, { ...baseLocals(context, user), ...(await extra(context, user)) });
  };
}

pageRoutes.get("/admin", (context) => context.redirect("/admin/overview"));
pageRoutes.get("/admin/overview", adminPage("admin-overview"));
pageRoutes.get("/admin/platforms", adminPage("admin-platforms"));
pageRoutes.get("/admin/activity", adminPage("admin-activity"));
pageRoutes.get("/admin/settings", adminPage("admin-settings"));
pageRoutes.get("/analytics", appPage("analytics"));

pageRoutes.get(
  "/accounts",
  appPage("accounts", async (context, user) => {
    // Offered = switched on in Admin → Platforms AND its secrets are set.
    // Hand-built connect blocks cover mastodon/instagram/telegram/bluesky;
    // the `platforms` list only needs the OAuth entries rendered generically
    // (today: TikTok). Instagram stays out of it — the view links it to the
    // Facebook flow itself.
    const states = await platformStates(context.env, context.env.DB);
    const offered = states.filter((p) => p.offered);
    return {
      platforms: offered
        .filter((p) => p.connect === "oauth" && p.connectPath && p.id !== "instagram")
        .map((p) => ({ id: p.id, label: p.label, color: p.color, status: p.status, connect: p.connect, connectPath: p.connectPath, hint: p.setup?.steps ?? null })),
      enabledIds: offered.map((p) => p.id),
      // Shown together as "with a paid plan" instead of as connect buttons.
      lockedIds: offered.filter((p) => !canUsePlatform(context.env, user, p.id)).map((p) => p.id),
    };
  }),
);
pageRoutes.get(
  "/settings",
  appPage("settings", (_context, user) => ({
    createdAt: new Date(user.createdAt * 1000).toISOString(),
    hasPassword: user.hasPassword,
    hasGoogle: user.hasGoogle,
  })),
);

pageRoutes.get("/robots.txt", (context) => context.text("User-agent: *\nDisallow: /\n"));
