import { freshAccessToken } from "../lib/oauth-refresh";
import { type PlatformAdapter, type PublishMedia, type PublishPost, PublishError, failPreStep, finalCreateFetch, preStepFetch, readFetch } from "./types";

export const REDDIT_API = "https://oauth.reddit.com";
export const REDDIT_TOKEN_URL = "https://www.reddit.com/api/v1/access_token";
// Reddit throttles or blocks clients without a descriptive User-Agent.
export const REDDIT_USER_AGENT = "web:postfalcon-cloudflare:v1.0 (self-hosted post scheduler)";
export const REDDIT_MAX_TITLE = 300;
const MAX_GALLERY_IMAGES = 20;
const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/gif"]);
// How long to wait for an image post to appear on the profile. Overridable by tests.
export const timing = { lookupMs: 3000, lookupAttempts: 8 };

export function redditBasicAuth(env: Env): string {
  return `Basic ${btoa(`${env.REDDIT_CLIENT_ID ?? ""}:${env.REDDIT_CLIENT_SECRET ?? ""}`)}`;
}

/** Access tokens last a day; the refresh token (duration=permanent) doesn't expire or rotate. */
export function redditRefreshRequest(env: Env) {
  return {
    tokenUrl: REDDIT_TOKEN_URL,
    headers: { Authorization: redditBasicAuth(env), "User-Agent": REDDIT_USER_AGENT },
    form: (refreshToken: string) => ({ grant_type: "refresh_token", refresh_token: refreshToken }),
  };
}

export function redditHeaders(token: string): Record<string, string> {
  return { Authorization: `Bearer ${token}`, "User-Agent": REDDIT_USER_AGENT };
}

/** The post's title: the one chosen in the composer, else the first line of the text. */
export function redditTitle(chosen: unknown, content: string): string {
  if (typeof chosen === "string" && chosen.trim()) return chosen.trim().slice(0, REDDIT_MAX_TITLE);
  const line = content.trim().split(/\r?\n/, 1)[0]!.trim();
  return line.length > REDDIT_MAX_TITLE ? `${line.slice(0, REDDIT_MAX_TITLE - 1)}…` : line;
}

type SubmitReply = { errors?: unknown[]; data?: { id?: string; name?: string; url?: string } };

/** Reddit answers a refused submit with HTTP 200 and `json.errors`: [code, message, field]. */
function failOnErrors(reply: SubmitReply): void {
  const first = reply.errors?.[0];
  if (first === undefined) return;
  const [code, message] = Array.isArray(first) ? (first as string[]) : ["ERROR", String(first)];
  if (code === "RATELIMIT") {
    const wait = /(\d+)\s*(second|minute|hour)/i.exec(String(message));
    const unit = wait?.[2]?.toLowerCase();
    const seconds = wait ? Number(wait[1]) * (unit === "hour" ? 3600 : unit === "minute" ? 60 : 1) : 600;
    throw new PublishError("transient", `Reddit asked to slow down: ${message}`, Math.min(seconds + 30, 3600));
  }
  throw new PublishError("rejected", `Reddit refused the post (${code}): ${message}`);
}

/** The post's full name (t3_…) from a submit reply, or null when Reddit gave none. */
function submissionName(reply: SubmitReply): string | null {
  const { name, id, url } = reply.data ?? {};
  if (name?.startsWith("t3_")) return name;
  const fromUrl = /\/comments\/([a-z0-9]+)/i.exec(url ?? "")?.[1];
  if (fromUrl) return `t3_${fromUrl}`;
  return id ? (id.startsWith("t3_") ? id : `t3_${id}`) : null;
}

/** Uploads one image to Reddit's media store, as its own site and PRAW do. */
async function uploadImage(token: string, media: PublishMedia): Promise<{ url: string; assetId: string }> {
  const lease = await preStepFetch(
    `${REDDIT_API}/api/media/asset.json`,
    { method: "POST", headers: redditHeaders(token), body: new URLSearchParams({ filepath: media.path, mimetype: media.contentType }) },
    "Reddit image upload",
  );
  if (!lease.ok) await failPreStep(lease, "Reddit image upload");
  const data = (await lease.json().catch(() => ({}))) as {
    args?: { action?: string; fields?: { name: string; value: string }[] };
    asset?: { asset_id?: string };
  };
  const key = data.args?.fields?.find((field) => field.name === "key")?.value;
  if (!data.args?.action || !data.args.fields || !key || !data.asset?.asset_id) throw new PublishError("transient", "Reddit image upload returned no upload address");
  const action = data.args.action.startsWith("//") ? `https:${data.args.action}` : data.args.action;
  const form = new FormData();
  for (const field of data.args.fields) form.append(field.name, field.value);
  form.append("file", new Blob([await media.read()], { type: media.contentType }), media.path);
  const stored = await preStepFetch(action, { method: "POST", body: form }, "Reddit image upload");
  if (!stored.ok) await failPreStep(stored, "Reddit image upload");
  return { url: `${action}/${key}`, assetId: data.asset.asset_id };
}

/**
 * Reddit creates a single-image post in the background and returns no id, so it is looked up on
 * the author's profile. Null when it never shows (still processing, or the image was refused).
 */
async function findSubmitted(token: string, username: string, subreddit: string, title: string, since: number): Promise<string | null> {
  for (let attempt = 0; attempt < timing.lookupAttempts; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, timing.lookupMs));
    const response = await readFetch(`${REDDIT_API}/user/${encodeURIComponent(username)}/submitted?sort=new&limit=10&raw_json=1`, {
      headers: redditHeaders(token),
    }).catch(() => null);
    if (!response?.ok) continue;
    const listing = (await response.json().catch(() => ({}))) as {
      data?: { children?: { data?: { name?: string; title?: string; subreddit?: string; created_utc?: number } }[] };
    };
    const match = listing.data?.children?.find(
      ({ data }) => data?.title === title && data.subreddit?.toLowerCase() === subreddit.toLowerCase() && (data.created_utc ?? 0) >= since - 30,
    );
    if (match?.data?.name) return match.data.name;
  }
  return null;
}

async function submit(url: string, init: RequestInit): Promise<SubmitReply> {
  const response = await finalCreateFetch(url, init, "Reddit post");
  const body = (await response.json().catch(() => null)) as { json?: SubmitReply } | null;
  if (!body?.json) throw new PublishError("ambiguous", "Reddit accepted the request but its answer could not be read; check the subreddit");
  failOnErrors(body.json);
  return body.json;
}

export const reddit: PlatformAdapter = {
  // One post in one subreddit (platform_options.reddit). With none chosen it goes to the user's own
  // profile, which every account can post to. Text, a link, one image, or a gallery.
  async publish(post: PublishPost) {
    const username = post.metadata.username as string | undefined;
    if (!username) throw new PublishError("rejected", "This Reddit account has no username on file; reconnect it.");
    const options = post.platformOptions;
    const subreddit = String(options.subreddit || `u_${username}`);
    const title = redditTitle(options.title, post.content);
    // A body that only repeats the automatic title would show the text twice.
    const text = post.content.trim() === title ? "" : post.content;
    const media = post.media;

    if (media.some((item) => item.contentType.startsWith("video/"))) throw new PublishError("rejected", "Reddit video posts are not supported yet: attach images, or post text or a link.");
    if (media.length > 0 && options.url) throw new PublishError("rejected", "A Reddit post carries either a link or images, not both.");
    if (media.length > MAX_GALLERY_IMAGES) throw new PublishError("rejected", `Reddit galleries take up to ${MAX_GALLERY_IMAGES} images.`);
    const unsupported = media.find((item) => !IMAGE_TYPES.has(item.contentType));
    if (unsupported) throw new PublishError("rejected", `Reddit takes JPEG, PNG or GIF images; convert the ${unsupported.contentType} file and try again.`);

    const token = await freshAccessToken(post, redditRefreshRequest(post.env));
    const flair = {
      ...(options.flair_id ? { flair_id: String(options.flair_id) } : {}),
      ...(options.flair_text ? { flair_text: String(options.flair_text) } : {}),
    };

    if (media.length > 1) {
      const items = [];
      for (const item of media) {
        const { assetId } = await uploadImage(token, item);
        items.push({ media_id: assetId, caption: (item.altText ?? "").slice(0, 180), outbound_url: "" });
      }
      const reply = await submit(`${REDDIT_API}/api/submit_gallery_post.json?raw_json=1`, {
        method: "POST",
        headers: { ...redditHeaders(token), "Content-Type": "application/json" },
        body: JSON.stringify({
          api_type: "json", show_error_list: true, sr: subreddit, title, text, items,
          nsfw: Boolean(options.nsfw), spoiler: Boolean(options.spoiler), sendreplies: true, validate_on_submit: true, ...flair,
        }),
      });
      const name = submissionName(reply);
      if (!name) throw new PublishError("ambiguous", "Reddit accepted the gallery but returned no id");
      return name;
    }

    const image = media[0] ? await uploadImage(token, media[0]) : null;
    const url = image?.url ?? (options.url as string | undefined);
    const since = Math.floor(Date.now() / 1000);
    const reply = await submit(`${REDDIT_API}/api/submit?raw_json=1`, {
      method: "POST",
      headers: redditHeaders(token),
      body: new URLSearchParams({
        api_type: "json",
        kind: image ? "image" : url ? "link" : "self",
        sr: subreddit,
        title,
        ...(url ? { url } : {}),
        ...(text || !url ? { text } : {}),
        resubmit: "true",
        sendreplies: "true",
        validate_on_submit: "true",
        nsfw: String(Boolean(options.nsfw)),
        spoiler: String(Boolean(options.spoiler)),
        ...flair,
      }),
    });
    const name = submissionName(reply) ?? (image ? await findSubmitted(token, username, subreddit, title, since) : null);
    if (!name) throw new PublishError("ambiguous", `Reddit accepted the post but it hasn't appeared in ${subreddit} yet; check Reddit before retrying.`);
    return name;
  },

  async fetchMetrics(target) {
    const token = await freshAccessToken(target, redditRefreshRequest(target.env));
    const response = await readFetch(`${REDDIT_API}/api/info?id=${encodeURIComponent(target.platformPostId)}&raw_json=1`, { headers: redditHeaders(token) });
    if (!response.ok) throw new Error(`Reddit post lookup failed (${response.status})`);
    const listing = (await response.json().catch(() => ({}))) as { data?: { children?: { data?: Record<string, number | undefined> }[] } };
    const data = listing.data?.children?.[0]?.data;
    if (!data) return null;
    // Reddit reports a score (upvotes minus downvotes) and no view count.
    return { views: null, likes: data.score ?? null, comments: data.num_comments ?? null, shares: data.num_crossposts ?? null };
  },
};

export type SubredditInfo = {
  name: string;
  title: string;
  nsfw: boolean;
  /** "any", "self" (text only) or "link" (links and images only). */
  submission_type: string;
  allow_images: boolean;
  flair_required: boolean;
  flairs: { id: string; text: string }[];
};

/** What the composer needs to know about a subreddit; null when it doesn't exist or is closed to this account. */
export async function subredditInfo(token: string, name: string): Promise<SubredditInfo | null> {
  const base = `${REDDIT_API}/r/${encodeURIComponent(name)}`;
  const headers = redditHeaders(token);
  const about = await readFetch(`${base}/about?raw_json=1`, { headers });
  // A name nobody has taken redirects to the search page.
  if ([302, 403, 404].includes(about.status)) return null;
  if (!about.ok) throw new Error(`Reddit subreddit lookup failed (${about.status})`);
  const data = ((await about.json().catch(() => ({}))) as { data?: Record<string, any> }).data;
  if (typeof data?.display_name !== "string") return null;
  // Both are refused in subreddits without post flair: that just means there is none to pick.
  const optional = async (url: string) => {
    const response = await readFetch(url, { headers }).catch(() => null);
    return response?.ok ? ((await response.json().catch(() => null)) as unknown) : null;
  };
  const [flairs, rules] = await Promise.all([
    optional(`${base}/api/link_flair_v2?raw_json=1`),
    optional(`${REDDIT_API}/api/v1/${encodeURIComponent(name)}/post_requirements`),
  ]);
  return {
    name: data.display_name,
    title: typeof data.title === "string" ? data.title : data.display_name,
    nsfw: Boolean(data.over18),
    submission_type: typeof data.submission_type === "string" ? data.submission_type : "any",
    allow_images: data.allow_images !== false,
    flair_required: Boolean((rules as Record<string, unknown> | null)?.is_flair_required),
    flairs: (Array.isArray(flairs) ? (flairs as Record<string, unknown>[]) : [])
      .filter((flair) => typeof flair.id === "string" && !flair.mod_only)
      .map((flair) => ({ id: String(flair.id), text: String(flair.text ?? "") })),
  };
}
