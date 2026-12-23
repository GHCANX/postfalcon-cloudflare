// "Continue with Google" against the real migrations (node:sqlite standing in for D1) with
// Google's endpoints stubbed. Run from cloudflare/:
//   npx esbuild scripts/google-sign-in.test.ts --bundle --platform=node --format=esm \
//     --outfile=/tmp/google-sign-in.test.mjs && node /tmp/google-sign-in.test.mjs
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

import { Hono } from "hono";

import type { AppEnv } from "../src/lib/auth";
import { authRoutes } from "../src/routes/auth";

const ORIGIN = "https://falcon.example";
const app = new Hono<AppEnv>().route("/api", authRoutes);

/** Only what these routes use of D1. */
function d1(sqlite: DatabaseSync): D1Database {
  const prepare = (sql: string) => {
    const make = (values: any[]): any => ({
      bind: (...next: any[]) => make(next),
      first: async () => sqlite.prepare(sql).get(...values) ?? null,
      run: async () => sqlite.prepare(sql).run(...values),
    });
    return make([]);
  };
  return { prepare } as unknown as D1Database;
}

function setup() {
  const sqlite = new DatabaseSync(":memory:");
  for (const file of readdirSync("migrations").sort()) sqlite.exec(readFileSync(`migrations/${file}`, "utf8"));
  sqlite.exec("INSERT INTO users (email, password_hash, email_verified_at) VALUES ('owner@example.com', 'hash', 1)");
  const env = {
    DB: d1(sqlite),
    SESSION_SECRET: "s".repeat(32),
    GOOGLE_CLIENT_ID: "gid",
    GOOGLE_CLIENT_SECRET: "gsecret",
  } as unknown as Env;
  const pending: Promise<unknown>[] = [];
  const context = { waitUntil: (work: Promise<unknown>) => pending.push(work), passThroughOnException() {} } as unknown as ExecutionContext;
  const get = async (path: string, cookie = "") => {
    const response = await app.fetch(new Request(ORIGIN + path, { headers: { cookie } }), env, context);
    await Promise.all(pending);
    return response;
  };
  const start = async () => {
    const response = await get("/api/auth/google");
    return { url: new URL(response.headers.get("location")!), cookie: response.headers.getSetCookie()[0]!.split(";")[0]! };
  };
  const signIn = async () => {
    const { url, cookie } = await start();
    return get(`/api/auth/google/callback?code=good&state=${url.searchParams.get("state")}`, cookie);
  };
  return { sqlite, env, get, start, signIn };
}

let tokenRequest: URLSearchParams | null = null;
function stubGoogle(profile: Record<string, unknown>, tokenStatus = 200) {
  tokenRequest = null;
  globalThis.fetch = (async (input: string, init?: RequestInit) => {
    if (input === "https://oauth2.googleapis.com/token") {
      tokenRequest = init!.body as URLSearchParams;
      return Response.json(tokenStatus === 200 ? { access_token: "at" } : { error: "invalid_client" }, { status: tokenStatus });
    }
    assert.equal(input, "https://www.googleapis.com/oauth2/v3/userinfo");
    return Response.json(profile);
  }) as typeof fetch;
}

const sessionCookieOf = (response: Response) => response.headers.getSetCookie().find((c) => c.startsWith("__Host-postfalcon_session="));
const owner = { sub: "g-1", email: "Owner@Example.com", email_verified: true };
console.error = () => {};

const tests: Record<string, () => Promise<void>> = {
  "sends the visitor to Google with login-only scopes": async () => {
    const { url } = await setup().start();
    assert.equal(url.origin + url.pathname, "https://accounts.google.com/o/oauth2/v2/auth");
    assert.equal(url.searchParams.get("scope"), "openid email profile");
    assert.equal(url.searchParams.get("redirect_uri"), `${ORIGIN}/api/auth/google/callback`);
  },
  "links by email, starts a working session, and then matches by Google id": async () => {
    const t = setup();
    stubGoogle(owner);
    const first = await t.signIn();
    assert.equal(first.headers.get("location"), "/dashboard");
    assert.equal(tokenRequest!.get("redirect_uri"), `${ORIGIN}/api/auth/google/callback`);
    const me = await t.get("/api/auth/me", sessionCookieOf(first)!.split(";")[0]);
    assert.deepEqual(await me.json(), { id: 1, email: "owner@example.com" });
    assert.equal(t.sqlite.prepare("SELECT google_id FROM users").get()!.google_id, "g-1");
    assert.equal(t.sqlite.prepare("SELECT password_hash FROM users").get()!.password_hash, "hash");

    stubGoogle({ ...owner, email: "renamed@example.com" });
    assert.ok(sessionCookieOf(await t.signIn()));
    assert.equal(t.sqlite.prepare("SELECT count(*) AS n FROM auth_events WHERE event_type = 'login_success'").get()!.n, 2);
  },
  "never creates an account": async () => {
    const t = setup();
    stubGoogle({ sub: "g-2", email: "stranger@example.com", email_verified: true });
    const response = await t.signIn();
    assert.equal(response.headers.get("location"), "/login?error=google_no_account");
    assert.equal(sessionCookieOf(response), undefined);
    assert.equal(t.sqlite.prepare("SELECT count(*) AS n FROM users").get()!.n, 1);
  },
  "refuses the right email under a different Google id once linked": async () => {
    const t = setup();
    stubGoogle(owner);
    await t.signIn();
    stubGoogle({ ...owner, sub: "g-other" });
    assert.equal((await t.signIn()).headers.get("location"), "/login?error=google_no_account");
  },
  "refuses an unverified email, without linking": async () => {
    const t = setup();
    stubGoogle({ sub: "g-1", email: "owner@example.com" });
    assert.equal((await t.signIn()).headers.get("location"), "/login?error=google_unverified");
    assert.equal(t.sqlite.prepare("SELECT google_id FROM users").get()!.google_id, null);
  },
  "refuses a suspended account": async () => {
    const t = setup();
    t.sqlite.exec("UPDATE users SET suspended_at = 1");
    stubGoogle(owner);
    const response = await t.signIn();
    assert.equal(response.headers.get("location"), "/login?error=suspended");
    assert.equal(sessionCookieOf(response), undefined);
  },
  "refuses a missing or wrong state without contacting Google": async () => {
    const t = setup();
    stubGoogle(owner);
    const { url, cookie } = await t.start();
    const state = url.searchParams.get("state");
    for (const [path, jar] of [[`?code=x&state=${state}`, ""], ["?code=x&state=wrong", cookie], ["?code=x", cookie]] as const) {
      assert.equal((await t.get(`/api/auth/google/callback${path}`, jar)).headers.get("location"), "/login?error=google_expired");
    }
    assert.equal(tokenRequest, null);
  },
  "returns to the login page when cancelled or when Google refuses the code": async () => {
    const t = setup();
    const { url, cookie } = await t.start();
    const cancelled = await t.get(`/api/auth/google/callback?error=access_denied&state=${url.searchParams.get("state")}`, cookie);
    assert.equal(cancelled.headers.get("location"), "/login?error=google_cancelled");
    stubGoogle(owner, 401);
    assert.equal((await t.signIn()).headers.get("location"), "/login?error=google_failed");
  },
  "is off without both secrets": async () => {
    const t = setup();
    delete t.env.GOOGLE_CLIENT_SECRET;
    assert.equal((await t.get("/api/auth/google")).status, 503);
    assert.equal((await t.get("/api/auth/google/callback?code=x&state=y")).status, 503);
  },
};

for (const [name, run] of Object.entries(tests)) {
  await run();
  console.log(`ok - ${name}`);
}
