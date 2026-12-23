// Optional operator-set secrets. They are deliberately not declared in
// cloudflare.config.ts: a declared secret is required at deploy time, and the
// instance must run (without email) before Mailgun is set up. Set them with
// `cf workers secrets update <NAME> --worker <worker> --type secret_text --text <value>`;
// a secret set that way survives later deploys.
interface Env {
  /** Mailgun private API key (or a domain sending key). */
  MAILGUN_API_KEY?: string;
  /** Sending domain, e.g. mg.example.com. */
  MAILGUN_DOMAIN?: string;
  /** From header, e.g. "Postfalcon <postfalcon@mg.example.com>". */
  MAILGUN_FROM?: string;
  /** "eu" for Mailgun's EU region; anything else uses the US API. */
  MAILGUN_REGION?: string;
  /** Meta (Facebook Login) app id and secret: needed to connect Instagram. */
  FACEBOOK_APP_ID?: string;
  FACEBOOK_APP_SECRET?: string;
  /** Login configuration id, for a Business-type Meta app (used instead of a scope list). */
  FACEBOOK_CONFIG_ID?: string;
  /** TikTok app (Login Kit + Content Posting API) client key and secret. */
  TIKTOK_CLIENT_KEY?: string;
  TIKTOK_CLIENT_SECRET?: string;
  /** Threads app (Meta, separate from the Facebook app) id and secret. */
  THREADS_CLIENT_ID?: string;
  THREADS_CLIENT_SECRET?: string;
  /** Google OAuth client, shared by "Continue with Google" on the login page, YouTube and Google Business Profile. */
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  /** Pinterest app id and secret. */
  PINTEREST_APP_ID?: string;
  PINTEREST_APP_SECRET?: string;
  /** LinkedIn app (Share on LinkedIn + Sign In with LinkedIn using OpenID Connect). */
  LINKEDIN_CLIENT_ID?: string;
  LINKEDIN_CLIENT_SECRET?: string;
  /** X app (OAuth 2.0, confidential client) id and secret. */
  X_CLIENT_ID?: string;
  X_CLIENT_SECRET?: string;
  /** "true" fetches engagement counts from X, which bills for each read. Off by default. */
  X_METRICS?: string;
  /** Reddit "web app" id and secret. */
  REDDIT_CLIENT_ID?: string;
  REDDIT_CLIENT_SECRET?: string;
  /** Weekly D1 export: an API token limited to D1 edit on this database, plus the account and database ids. */
  CLOUDFLARE_API_TOKEN?: string;
  CLOUDFLARE_ACCOUNT_ID?: string;
  D1_DATABASE_ID?: string;
  /** Stripe secret key. Setting it turns billing, plan limits and /pricing on (README "Billing (Stripe)"). */
  STRIPE_SECRET_KEY?: string;
  /** Signing secret of the Stripe webhook endpoint, printed once by `npm run stripe:setup`. */
  STRIPE_WEBHOOK_SECRET?: string;
  /** "true" adds a required Terms tick to Checkout (needs a Terms URL in Stripe's public details). */
  STRIPE_REQUIRE_TERMS?: string;
  /** Your own legal pages; /terms and /privacy redirect to them. Needed before taking customers. */
  TERMS_URL?: string;
  PRIVACY_URL?: string;
  /** Public origin of this Worker, e.g. https://example.com. Instagram fetches media from `<origin>/uploads/...`. */
  PUBLIC_BASE_URL?: string;
}
