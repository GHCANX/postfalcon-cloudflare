import { hmacHex, timingSafeEqualStrings } from "./crypto.ts";

// A small Stripe client over fetch: the app needs about ten calls, which does
// not justify bundling the SDK. Used by the Worker and by scripts/stripe-setup.ts.

const API = "https://api.stripe.com/v1";
/** Pinned, so a change of the account's default version can't change what the code reads. */
const API_VERSION = "2025-03-31.basil";
const TIMEOUT_MS = 15_000;
const SIGNATURE_TOLERANCE_SECONDS = 300;

export class StripeError extends Error {
  readonly status: number;
  readonly code: string | null;
  constructor(status: number, code: string | null, message: string) {
    super(message);
    this.name = "StripeError";
    this.status = status;
    this.code = code;
  }
}

/** Stripe's form encoding: nested objects as a[b]=c, arrays as a[0]=c. */
export function encodeForm(params: Record<string, unknown>): URLSearchParams {
  const form = new URLSearchParams();
  const add = (key: string, value: unknown): void => {
    if (value === undefined || value === null) return;
    if (typeof value === "object") {
      for (const [child, item] of Object.entries(value)) add(`${key}[${child}]`, item);
    } else form.append(key, String(value));
  };
  for (const [key, value] of Object.entries(params)) add(key, value);
  return form;
}

export async function stripeRequest<T = Record<string, any>>(
  secretKey: string,
  method: "GET" | "POST" | "DELETE",
  path: string,
  params: Record<string, unknown> = {},
  idempotencyKey?: string,
): Promise<T> {
  const form = encodeForm(params);
  const query = method === "GET" && form.size > 0 ? `?${form}` : "";
  const response = await fetch(`${API}${path}${query}`, {
    method,
    headers: {
      Authorization: `Bearer ${secretKey}`,
      "Stripe-Version": API_VERSION,
      ...(method === "POST" ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
      ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
    },
    ...(method === "POST" ? { body: form.toString() } : {}),
    redirect: "manual",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const data = (await response.json().catch(() => ({}))) as Record<string, any>;
  if (!response.ok) {
    throw new StripeError(response.status, data.error?.code ?? null, data.error?.message ?? `Stripe answered ${response.status}`);
  }
  return data as T;
}

/**
 * Checks a webhook's Stripe-Signature header against the raw body and returns
 * the parsed event, or null when it is not a genuine, recent Stripe request.
 * Unknown header entries are ignored; during a secret roll there are several v1.
 */
export async function verifiedStripeEvent(
  body: string,
  header: string | null | undefined,
  secret: string,
  now = Math.floor(Date.now() / 1000),
): Promise<Record<string, any> | null> {
  if (!header || !secret) return null;
  let timestamp = "";
  const signatures: string[] = [];
  for (const part of header.split(",").slice(0, 20)) {
    const [key, value = ""] = part.trim().split("=", 2);
    if (key === "t") timestamp = value;
    else if (key === "v1") signatures.push(value);
  }
  if (!/^\d+$/.test(timestamp) || Math.abs(now - Number(timestamp)) > SIGNATURE_TOLERANCE_SECONDS) return null;
  const expected = await hmacHex(secret, `${timestamp}.${body}`);
  let genuine = false;
  for (const signature of signatures) if (await timingSafeEqualStrings(signature, expected)) genuine = true;
  if (!genuine) return null;
  try {
    return JSON.parse(body) as Record<string, any>;
  } catch {
    return null;
  }
}
