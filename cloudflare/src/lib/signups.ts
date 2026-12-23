import { billingConfigured } from "./billing";
import { readInstanceSettings } from "./instance-settings";

/**
 * Who may create an account after the owner. Closed unless an admin turned
 * sign-ups on AND Stripe is set up: without billing every account would have
 * unlimited free use of the owner's server. Every way of creating an account
 * must go through signupGate().
 */
export type SignupGate = { ok: true } | { ok: false; error: string; message: string };

export function signupsSwitchedOn(stored: Record<string, unknown>): boolean {
  return stored.signup_mode === "open";
}

export async function signupGate(env: Env): Promise<SignupGate> {
  if (billingConfigured(env) && signupsSwitchedOn(await readInstanceSettings(env.DB))) return { ok: true };
  return { ok: false, error: "signups_closed", message: "Sign-ups are closed on this server." };
}
