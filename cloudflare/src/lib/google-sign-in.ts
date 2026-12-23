import { isPlanId } from "./billing-plans";
import { firstCookieValue } from "./sessions";

/**
 * "Continue with Google" on the login page. It shares the Google OAuth client
 * with the YouTube connect flow (one client, two redirect URIs) but asks only
 * for the profile, once, and stores no Google token.
 *
 * The visitor is signed out here, so the pending state can't live in
 * oauth_states (its rows belong to a user). A short-lived cookie ties the
 * callback to the browser that started it instead.
 */
const AUTHORIZE_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const USERINFO_URL = "https://www.googleapis.com/oauth2/v3/userinfo";
const STATE_COOKIE_NAME = "__Host-postfalcon_google_state";
const STATE_TTL_SECONDS = 10 * 60;
const TIMEOUT_MS = 10_000;

export function googleSignInConfigured(env: Env): boolean {
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
}

function redirectUri(origin: string): string {
  return `${origin}/api/auth/google/callback`;
}

export function googleAuthorizeUrl(env: Env, origin: string, state: string): string {
  const url = new URL(AUTHORIZE_URL);
  url.searchParams.set("client_id", env.GOOGLE_CLIENT_ID!);
  url.searchParams.set("redirect_uri", redirectUri(origin));
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "openid email profile");
  // Always offer the account list: with one Google account signed in, Google
  // would otherwise pick it silently, even right after it was refused here.
  url.searchParams.set("prompt", "select_account");
  url.searchParams.set("state", state);
  return url.toString();
}

/** `plan` is "<plan>" or "<plan>-yearly" as picked on /pricing; anything else is dropped. */
export function googleStateCookie(state: string, plan?: string): string {
  const value = plan && isPlanId(plan.replace(/-yearly$/, "")) ? `${state}.${plan}` : state;
  return `${STATE_COOKIE_NAME}=${value}; Path=/; Max-Age=${STATE_TTL_SECONDS}; HttpOnly; Secure; SameSite=Lax`;
}

export function expiredGoogleStateCookie(): string {
  return `${STATE_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;
}

export function presentedGoogleState(request: Request): { state: string; plan: string | null } | null {
  const [state, plan] = (firstCookieValue(request, STATE_COOKIE_NAME) ?? "").split(".");
  if (!state) return null;
  return { state, plan: plan && isPlanId(plan.replace(/-yearly$/, "")) ? plan : null };
}

export type GoogleProfile = { id: string; email: string; emailVerified: boolean };

/** Trades the code for the person's profile; null (and a log line) when Google doesn't provide one. */
export async function exchangeGoogleCode(env: Env, origin: string, code: string): Promise<GoogleProfile | null> {
  try {
    const tokenResponse = await fetch(TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: env.GOOGLE_CLIENT_ID!,
        client_secret: env.GOOGLE_CLIENT_SECRET!,
        redirect_uri: redirectUri(origin),
        grant_type: "authorization_code",
        code,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const token = (await tokenResponse.json().catch(() => ({}))) as Record<string, unknown>;
    if (!tokenResponse.ok || typeof token.access_token !== "string") {
      // `error` is Google's short code (invalid_client, invalid_grant, …), never a token.
      throw new Error(`token exchange refused: ${tokenResponse.status} ${String(token.error ?? "")}`);
    }

    const profileResponse = await fetch(USERINFO_URL, {
      headers: { Authorization: `Bearer ${token.access_token}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const profile = (await profileResponse.json().catch(() => ({}))) as Record<string, unknown>;
    if (!profileResponse.ok || typeof profile.sub !== "string" || !profile.sub || typeof profile.email !== "string" || !profile.email) {
      throw new Error(`no usable profile: ${profileResponse.status}`);
    }
    return { id: profile.sub, email: profile.email.toLowerCase(), emailVerified: profile.email_verified === true };
  } catch (error) {
    console.error(JSON.stringify({ event: "google_sign_in_failed", error: String(error) }));
    return null;
  }
}

export type GoogleUser = { id: number; email: string; suspended_at: number | null };

/**
 * The account this Google profile belongs to: by Google id, else by email, in
 * which case the Google id is linked to it for next time. An account already
 * linked to a different Google id is not matched by email, because an address
 * can be handed to another person while the id can't. Nor is one whose email was
 * never verified: whoever signed up with it may not own the address, and would
 * keep their password to an account its real owner then uses. Null when there is none.
 */
export async function findOrLinkGoogleUser(database: D1Database, profile: GoogleProfile): Promise<GoogleUser | null> {
  const linked = await database
    .prepare("SELECT id, email, suspended_at FROM users WHERE google_id = ?")
    .bind(profile.id)
    .first<GoogleUser>();
  if (linked) return linked;
  return database
    .prepare("UPDATE users SET google_id = ? WHERE email = ? AND google_id IS NULL AND email_verified_at IS NOT NULL RETURNING id, email, suspended_at")
    .bind(profile.id, profile.email)
    .first<GoogleUser>();
}

/** A new password-less customer account. The caller has checked signupGate(). Null if one appeared meanwhile. */
export async function createGoogleUser(database: D1Database, profile: GoogleProfile): Promise<GoogleUser | null> {
  return database
    .prepare(
      `INSERT INTO users (email, google_id, email_verified_at) VALUES (?, ?, unixepoch())
       ON CONFLICT DO NOTHING RETURNING id, email, suspended_at`,
    )
    .bind(profile.email, profile.id)
    .first<GoogleUser>();
}
