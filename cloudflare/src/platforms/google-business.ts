import { freshAccessToken } from "../lib/oauth-refresh";
import { type PlatformAdapter, PublishError, finalCreateFetch, readFetch } from "./types";
import { googleRefreshRequest } from "./youtube";

// Local posts ("updates") on a verified Business Profile location. Google closes these APIs to a
// Cloud project (0 requests a minute) until it approves the project's access request.
const ACCOUNTS_API = "https://mybusinessaccountmanagement.googleapis.com/v1";
const LOCATIONS_API = "https://mybusinessbusinessinformation.googleapis.com/v1";
const POSTS_API = "https://mybusiness.googleapis.com/v4";
const MIN_PHOTO_BYTES = 10_240;

export const BUSINESS_ACTIONS = ["BOOK", "ORDER", "SHOP", "LEARN_MORE", "SIGN_UP", "CALL"] as const;

export type BusinessLocation = { account: string; location: string; title: string; languageCode: string };

/** Google refused the lookup itself: usually a project whose Business Profile API access isn't approved. */
export class BusinessAccessError extends Error {}

async function getPage(token: string, url: URL): Promise<Record<string, any>> {
  const response = await readFetch(url.toString(), { headers: { Authorization: `Bearer ${token}` } });
  const data = (await response.json().catch(() => ({}))) as Record<string, any>;
  if (response.ok) return data;
  const message = `Business Profile lookup failed (${response.status}): ${String(data.error?.message ?? "unknown").slice(0, 300)}`;
  throw response.status === 403 || response.status === 429 ? new BusinessAccessError(message) : new Error(message);
}

/** Up to `limit` locations the user manages, across their accounts and location groups. */
export async function listBusinessLocations(token: string, limit: number): Promise<{ locations: BusinessLocation[]; more: boolean }> {
  const accounts = await getPage(token, new URL(`${ACCOUNTS_API}/accounts?pageSize=20`));
  // The same location can be reachable through a personal account and a group.
  const found = new Map<string, BusinessLocation>();
  for (const account of (accounts.accounts ?? []) as { name: string }[]) {
    let pageToken = "";
    do {
      const url = new URL(`${LOCATIONS_API}/${account.name}/locations`);
      url.searchParams.set("readMask", "name,title,languageCode,metadata");
      url.searchParams.set("pageSize", "100");
      if (pageToken) url.searchParams.set("pageToken", pageToken);
      const page = await getPage(token, url);
      for (const item of (page.locations ?? []) as { name: string; title?: string; languageCode?: string; metadata?: { canOperateLocalPost?: boolean } }[]) {
        // Absent unless true: unverified locations and some business types can't have posts.
        if (!item.metadata?.canOperateLocalPost || found.has(item.name)) continue;
        if (found.size >= limit) return { locations: [...found.values()], more: true };
        found.set(item.name, { account: account.name, location: item.name, title: item.title || "Business location", languageCode: item.languageCode || "en-US" });
      }
      pageToken = typeof page.nextPageToken === "string" ? page.nextPageToken : "";
    } while (pageToken);
  }
  return { locations: [...found.values()], more: false };
}

export const googleBusiness: PlatformAdapter = {
  // A standard update: text, one photo (fetched by Google from this server) and an optional button.
  async publish(post) {
    const { account, location, language_code: languageCode } = post.metadata;
    if (!account || !location) throw new PublishError("rejected", "This Google Business Profile has no location on file; reconnect it.");
    const options = post.platformOptions;

    if (post.media.some((item) => item.contentType.startsWith("video/"))) throw new PublishError("rejected", "Google Business Profile posts take a photo, not a video.");
    if (post.media.length > 1) throw new PublishError("rejected", "Google Business Profile posts take one photo: remove the extra images.");
    const photo = post.media[0];
    const origin = post.env.PUBLIC_BASE_URL?.replace(/\/+$/, "");
    if (photo) {
      if (photo.contentType !== "image/jpeg" && photo.contentType !== "image/png") {
        throw new PublishError("rejected", `Google Business Profile takes JPEG or PNG photos; convert the ${photo.contentType} file and try again.`);
      }
      if (photo.size < MIN_PHOTO_BYTES) throw new PublishError("rejected", "Google Business Profile photos must be at least 10 KB.");
      if (!origin) throw new PublishError("rejected", "PUBLIC_BASE_URL is not set, so Google cannot fetch the photo from this server.");
    }

    const token = await freshAccessToken(post, googleRefreshRequest(post.env));
    const response = await finalCreateFetch(
      `${POSTS_API}/${account}/${location}/localPosts`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          languageCode: languageCode || "en-US",
          summary: post.content,
          topicType: "STANDARD",
          ...(options.action_type ? { callToAction: { actionType: options.action_type, ...(options.action_type !== "CALL" ? { url: options.url } : {}) } } : {}),
          ...(photo ? { media: [{ mediaFormat: "PHOTO", sourceUrl: `${origin}/uploads/${photo.path}` }] } : {}),
        }),
      },
      "Google Business Profile post",
    );
    const data = (await response.json().catch(() => ({}))) as { name?: string; state?: string };
    if (data.state === "REJECTED") throw new PublishError("rejected", "Google rejected the post for breaking its Business Profile content policy.");
    if (!data.name) throw new PublishError("ambiguous", "Google accepted the post but returned no id");
    return data.name;
  },
};
