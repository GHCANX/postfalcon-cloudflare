import { freshAccessToken } from "../lib/oauth-refresh";
import { type PlatformAdapter, type PublishMedia, type PublishPost, PublishError, failPreStep, finalCreateFetch, preStepFetch, readFetch } from "./types";

// X via the v2 API with OAuth 2.0 user tokens. X bills every call to the developer app's prepaid
// credits (a post costs more when its text holds a link), so nothing here makes a call it doesn't need.
export const X_API = "https://api.x.com";
const MIB = 1024 * 1024;
const MAX_IMAGES = 4;
const MAX_IMAGE_BYTES = 5 * MIB;
const MAX_GIF_BYTES = 15 * MIB;
const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
// X takes up to 8 MB per multipart segment; read from R2 one range at a time.
const SEGMENT_BYTES = 8_000_000;
// Processing must finish well inside the 5-minute delivery lease. Overridable by tests.
export const timing = { secondMs: 1000, pollBudgetSeconds: 100, maxPolls: 6 };

/** X authenticates a confidential client on its token endpoint with HTTP Basic auth. */
export function xBasicAuth(env: Env): string {
  return `Basic ${btoa(`${env.X_CLIENT_ID ?? ""}:${env.X_CLIENT_SECRET ?? ""}`)}`;
}

/** Access tokens last 2 hours; the refresh token is single-use and rotates on every refresh. */
export function xRefreshRequest(env: Env) {
  return {
    tokenUrl: `${X_API}/2/oauth2/token`,
    headers: { Authorization: xBasicAuth(env) },
    form: (refreshToken: string) => ({ grant_type: "refresh_token", refresh_token: refreshToken, client_id: env.X_CLIENT_ID ?? "" }),
  };
}

async function uploadJson(response: Response, what: string): Promise<Record<string, any>> {
  if (!response.ok) await failPreStep(response, what);
  const body = (await response.json().catch(() => ({}))) as { data?: Record<string, any> };
  return body.data ?? {};
}

function mediaId(data: Record<string, any>, what: string): string {
  if (typeof data.id !== "string") throw new PublishError("transient", `${what} returned no media id`);
  return data.id;
}

async function uploadImage(token: string, media: PublishMedia): Promise<string> {
  const form = new FormData();
  form.append("media", new Blob([await media.read()], { type: media.contentType }), media.path);
  form.append("media_category", "tweet_image");
  const response = await preStepFetch(`${X_API}/2/media/upload`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: form }, "X image upload");
  return mediaId(await uploadJson(response, "X image upload"), "X image upload");
}

/** Video and GIF: initialize, append segments, finalize, then wait for X to process the file. */
async function uploadChunked(token: string, media: PublishMedia, category: "tweet_video" | "tweet_gif"): Promise<string> {
  const headers = { Authorization: `Bearer ${token}` };
  const init = await preStepFetch(
    `${X_API}/2/media/upload/initialize`,
    {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ media_type: media.contentType, total_bytes: media.size, media_category: category }),
    },
    "X media upload start",
  );
  const id = mediaId(await uploadJson(init, "X media upload start"), "X media upload start");

  for (let index = 0; index * SEGMENT_BYTES < media.size; index += 1) {
    const offset = index * SEGMENT_BYTES;
    const form = new FormData();
    form.append("segment_index", String(index));
    form.append("media", new Blob([await media.readRange(offset, Math.min(SEGMENT_BYTES, media.size - offset))]), "segment");
    const what = `X media upload (part ${index + 1})`;
    const response = await preStepFetch(`${X_API}/2/media/upload/${id}/append`, { method: "POST", headers, body: form }, what);
    if (!response.ok) await failPreStep(response, what);
  }

  const finalize = await preStepFetch(`${X_API}/2/media/upload/${id}/finalize`, { method: "POST", headers }, "X media upload finish");
  let processing = (await uploadJson(finalize, "X media upload finish")).processing_info as Record<string, any> | undefined;
  let waited = 0;
  for (let poll = 0; processing && processing.state !== "succeeded"; poll += 1) {
    if (processing.state === "failed") {
      throw new PublishError("rejected", `X couldn't process the media: ${processing.error?.message ?? processing.error?.name ?? "unknown reason"}`);
    }
    if (poll >= timing.maxPolls || waited >= timing.pollBudgetSeconds) {
      throw new PublishError("transient", "X was still processing the media after waiting; nothing was posted.");
    }
    // Wait at least as long as X asks, and longer each time.
    const seconds = Math.min(Math.max(Number(processing.check_after_secs) || 0, 5 * (poll + 1)), 40);
    waited += seconds;
    await new Promise((resolve) => setTimeout(resolve, seconds * timing.secondMs));
    const status = await preStepFetch(`${X_API}/2/media/upload?command=STATUS&media_id=${id}`, { headers }, "X media status check");
    processing = (await uploadJson(status, "X media status check")).processing_info as Record<string, any> | undefined;
  }
  return id;
}

/** Alt text is an extra: a refusal is logged and the post still goes out. */
async function setAltText(token: string, id: string, altText: string): Promise<void> {
  const response = await readFetch(`${X_API}/2/media/metadata`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ id, metadata: { alt_text: { text: altText.slice(0, 1000) } } }),
  }).catch(() => null);
  if (!response?.ok) console.warn(`x alt text not set for media ${id} (${response?.status ?? "no response"})`);
}

/** Everything that can be refused without a (billed) call to X. */
function checkMedia(media: PublishMedia[]): void {
  const moving = media.filter((item) => item.contentType.startsWith("video/") || item.contentType === "image/gif");
  if (moving.length > 0) {
    if (media.length > 1) throw new PublishError("rejected", "X takes one video, one GIF, or up to 4 images per post: remove the extra media.");
    if (moving[0]!.contentType === "image/gif" && moving[0]!.size > MAX_GIF_BYTES) throw new PublishError("rejected", "X GIFs must be 15 MB or smaller.");
    return;
  }
  if (media.length > MAX_IMAGES) throw new PublishError("rejected", `X allows up to ${MAX_IMAGES} images per post.`);
  for (const item of media) {
    if (!IMAGE_TYPES.has(item.contentType)) throw new PublishError("rejected", `X doesn't take ${item.contentType} files.`);
    if (item.size > MAX_IMAGE_BYTES) throw new PublishError("rejected", "X images must be 5 MB or smaller.");
  }
}

async function uploadMedia(token: string, post: PublishPost): Promise<string[]> {
  const ids: string[] = [];
  for (const item of post.media) {
    const isVideo = item.contentType.startsWith("video/");
    const isGif = item.contentType === "image/gif";
    const id = isVideo || isGif ? await uploadChunked(token, item, isVideo ? "tweet_video" : "tweet_gif") : await uploadImage(token, item);
    if (item.altText && !isVideo) await setAltText(token, id, item.altText);
    ids.push(id);
  }
  return ids;
}

export const x: PlatformAdapter = {
  async publish(post) {
    checkMedia(post.media);
    const token = await freshAccessToken(post, xRefreshRequest(post.env));
    const mediaIds = await uploadMedia(token, post);
    const response = await finalCreateFetch(
      `${X_API}/2/tweets`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ text: post.content, ...(mediaIds.length ? { media: { media_ids: mediaIds } } : {}) }),
      },
      "X post",
    );
    const data = (await response.json().catch(() => ({}))) as { data?: { id?: string } };
    if (!data.data?.id) throw new PublishError("ambiguous", "X accepted the post but returned no id");
    return data.data.id;
  },

  // Reading counts is billed per post per day, for 30 days, which adds up to more than the post
  // itself cost. Off unless the operator opts in.
  metricsEnabled: (env) => env.X_METRICS === "true",

  async fetchMetrics(target) {
    const token = await freshAccessToken(target, xRefreshRequest(target.env));
    const response = await readFetch(`${X_API}/2/tweets/${encodeURIComponent(target.platformPostId)}?tweet.fields=public_metrics`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) throw new Error(`X post lookup failed (${response.status})`);
    const metrics = ((await response.json().catch(() => ({}))) as { data?: { public_metrics?: Record<string, number> } }).data?.public_metrics;
    if (!metrics) return null;
    return {
      views: metrics.impression_count ?? null,
      likes: metrics.like_count ?? null,
      comments: metrics.reply_count ?? null,
      // Reposts and quotes both count as shares.
      shares: metrics.retweet_count === undefined ? null : metrics.retweet_count + (metrics.quote_count ?? 0),
    };
  },
};
