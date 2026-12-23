// The X, Reddit and Google Business Profile connect flows against the real D1 schema (node:sqlite)
// with the platforms stubbed. Needs Node 22.13+. Run from cloudflare/:
//   npx esbuild scripts/connect.test.ts --bundle --platform=node --format=esm \
//     --outfile=/tmp/connect.test.mjs && node /tmp/connect.test.mjs
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

import { PLANS } from "../src/lib/billing-plans";
import { oauthRoutes } from "../src/routes/oauth";

const sqlite = new DatabaseSync(":memory:");
for (const file of readdirSync("migrations").sort()) sqlite.exec(readFileSync(`migrations/${file}`, "utf8"));
const statement = (sql: string, values: unknown[] = []): any => ({
  bind: (...next: unknown[]) => statement(sql, next),
  first: async () => sqlite.prepare(sql).get(...(values as any[])) ?? null,
  all: async () => ({ results: sqlite.prepare(sql).all(...(values as any[])) }),
  run: async () => sqlite.prepare(sql).run(...(values as any[])),
});
const DB = { prepare: (sql: string) => statement(sql) };
const env: Record<string, unknown> = { DB, X_CLIENT_ID: "xid", X_CLIENT_SECRET: "xs", REDDIT_CLIENT_ID: "rid", REDDIT_CLIENT_SECRET: "rs", GOOGLE_CLIENT_ID: "gid", GOOGLE_CLIENT_SECRET: "gs" };
sqlite.exec("INSERT INTO users (id, email) VALUES (1, 'a@example.com')");
sqlite.prepare("INSERT INTO api_tokens (user_id, token_hash) VALUES (1, ?)").run(createHash("sha256").update("pf_test").digest("hex"));

let respond: (url: string, init: RequestInit) => unknown = () => null;
globalThis.fetch = (async (input: string, init: RequestInit = {}) => {
  const reply = respond(String(input), init);
  if (reply instanceof Response) return reply;
  if (!reply) throw new Error(`unexpected fetch ${String(input)}`);
  return Response.json(reply);
}) as typeof fetch;

const get = (path: string) =>
  oauthRoutes.request(`https://pf.example${path}`, { headers: { Authorization: "Bearer pf_test" } }, env, { waitUntil: () => {}, passThroughOnException: () => {}, props: {} } as any);
const accounts = (platform: string) => sqlite.prepare("SELECT * FROM social_accounts WHERE platform = ? ORDER BY id").all(platform) as Record<string, any>[];
let failures = 0;
function check(name: string, condition: boolean, detail: unknown = "") {
  console.log(`${condition ? "ok  " : "FAIL"} ${name}${condition ? "" : ` ${JSON.stringify(detail)}`}`);
  if (!condition) failures += 1;
}
async function start(platform: string): Promise<URL> {
  const response = await get(`/${platform}/connect`);
  return new URL(response.headers.get("location") ?? `https://none/?status=${response.status}`);
}
const location = async (response: Response) => response.headers.get("location") ?? `${response.status} ${await response.text()}`;

// X
let url = await start("x");
check("x authorize url", url.host === "x.com" && url.searchParams.get("redirect_uri") === "https://pf.example/api/x/callback" && url.searchParams.get("code_challenge_method") === "S256" && url.searchParams.get("scope")!.includes("offline.access"), url.href);
let verifier = "";
respond = (target, init) => {
  if (target.endsWith("/2/oauth2/token")) {
    verifier = (init.body as URLSearchParams).get("code_verifier")!;
    return { access_token: "xa", refresh_token: "xr", expires_in: 7200 };
  }
  return target.includes("/2/users/me") ? { data: { id: "42", username: "bob", profile_image_url: "https://img.example/a.jpg" } } : null;
};
const callback = `/x/callback?code=c&state=${url.searchParams.get("state")}`;
check("x connects", (await location(await get(callback))) === "/accounts");
const [xAccount] = accounts("x");
check("x account saved", xAccount?.display_name === "@bob" && xAccount.external_account_id === "42" && xAccount.refresh_token === "xr" && xAccount.token_expires_at > Date.now() / 1000, xAccount);
check("x verifier matches the challenge", createHash("sha256").update(verifier).digest("base64url") === url.searchParams.get("code_challenge"));
check("x state works once", (await get(callback)).status === 400);
url = await start("x");
check("x declined consent returns to accounts", (await location(await get(`/x/callback?error=access_denied&state=${url.searchParams.get("state")}`))) === "/accounts" && accounts("x").length === 1);

// Reddit
url = await start("reddit");
check("reddit asks for a permanent grant", url.host === "www.reddit.com" && url.searchParams.get("duration") === "permanent" && url.searchParams.get("scope")!.includes("submit"), url.href);
respond = (target) => (target.includes("access_token") ? { access_token: "ra", refresh_token: "rr", expires_in: 86400 } : target.includes("/api/v1/me") ? { id: "r1", name: "bob", icon_img: "" } : null);
check("reddit connects", (await location(await get(`/reddit/callback?code=c&state=${url.searchParams.get("state")}`))) === "/accounts");
const [redditAccount] = accounts("reddit");
check("reddit username kept for posting", redditAccount?.display_name === "u/bob" && JSON.parse(redditAccount.metadata_json).username === "bob", redditAccount);
respond = (target) => (target.includes("/about") ? { data: { display_name: "pics", title: "Pics" } } : new Response(null, { status: 403 }));
const info = (await (await get(`/reddit/accounts/${redditAccount!.id}/subreddits/pics`)).json()) as Record<string, any>;
check("reddit subreddit lookup without flair access", info.name === "pics" && info.flairs.length === 0 && info.submission_type === "any", info);
check("reddit lookup on another platform's account is 404", (await get(`/reddit/accounts/${xAccount!.id}/subreddits/pics`)).status === 404);

// Google Business Profile
check("google business is off by default", (await get("/google-business/connect")).status === 404);
sqlite.exec("INSERT INTO platform_settings (platform, enabled) VALUES ('google_business', 1)");
const many = Array.from({ length: 14 }, (_, n) => ({ name: `locations/${n}`, title: `Shop ${n}`, metadata: { canOperateLocalPost: true } }));
let locations: unknown[] = many.slice(0, 2);
respond = (target) =>
  target.includes("oauth2.googleapis.com") ? { access_token: "ga", refresh_token: "gr", expires_in: 3600 }
  : target.includes("/v1/accounts?") ? { accounts: [{ name: "accounts/9" }] }
  : target.includes("/locations?") ? { locations }
  : null;
const connectBusiness = async () => {
  const authorize = await start("google-business");
  return location(await get(`/google-business/callback?code=c&state=${authorize.searchParams.get("state")}`));
};
check("google business connects each location", (await connectBusiness()) === "/accounts" && accounts("google_business").length === 2);
check("google business keeps the location path", accounts("google_business")[0]?.metadata_json === JSON.stringify({ account: "accounts/9", location: "locations/0", language_code: "en-US" }), accounts("google_business")[0]);
check("google business reconnect doesn't duplicate", (await connectBusiness()) === "/accounts" && accounts("google_business").length === 2);
locations = many;
check("google business says when it stopped at 10", (await connectBusiness()) === "/accounts?error=google_business_more_locations" && accounts("google_business").length === 10);
locations = [];
check("google business with no postable location", (await connectBusiness()) === "/accounts?error=google_business_no_locations");
respond = (target) => (target.includes("oauth2.googleapis.com") ? { access_token: "ga" } : Response.json({ error: { message: "Quota exceeded" } }, { status: 429 }));
check("google business unapproved project", (await connectBusiness()) === "/accounts?error=google_business_access");

// With billing on, new connections follow the plan (Standard is trialing here); reconnects always work.
env.STRIPE_SECRET_KEY = "sk_test_x";
sqlite.exec("DELETE FROM social_accounts WHERE platform = 'google_business'; UPDATE users SET plan = 'standard', plan_status = 'incomplete', is_admin = 0");
check("no plan: paid platforms stop before the sign-in", (await location(await get("/x/connect"))) === "/accounts?error=plan_limit" && (await location(await get("/google-business/connect"))) === "/accounts?error=plan_limit");
sqlite.exec("UPDATE users SET plan_status = 'trialing'");
const limit = PLANS.standard.limits.accounts;
respond = (target) =>
  target.includes("oauth2.googleapis.com") ? { access_token: "ga2", refresh_token: "gr2", expires_in: 3600 }
  : target.includes("/v1/accounts?") ? { accounts: [{ name: "accounts/9" }] }
  : { locations: many.slice(0, 10) };
const total = () => (sqlite.prepare("SELECT count(*) AS n FROM social_accounts").get() as { n: number }).n;
check("plan limit stops extra business locations", (await connectBusiness()) === "/accounts?error=plan_limit" && total() === limit, total());

console.log(failures === 0 ? "\nall checks passed" : `\n${failures} check(s) failed`);
process.exit(failures === 0 ? 0 : 1);
