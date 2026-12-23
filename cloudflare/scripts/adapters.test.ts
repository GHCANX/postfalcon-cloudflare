// Stubbed-fetch checks for the platform publish adapters. Run:
//   npx esbuild scripts/adapters.test.ts --bundle --platform=node --format=esm \
//     --outfile=/tmp/adapters.test.mjs && node /tmp/adapters.test.mjs
// Adapters call the global fetch, so the stub below records every request.
import { refreshRace } from "../src/lib/oauth-refresh";
import { facebook } from "../src/platforms/facebook";
import { googleBusiness, listBusinessLocations } from "../src/platforms/google-business";
import { linkedin, timing as linkedinTiming } from "../src/platforms/linkedin";
import { pinterest } from "../src/platforms/pinterest";
import { reddit, subredditInfo, timing as redditTiming } from "../src/platforms/reddit";
import { threads } from "../src/platforms/threads";
import { tiktok } from "../src/platforms/tiktok";
import { x, timing as xTiming } from "../src/platforms/x";
import { youtube } from "../src/platforms/youtube";
import type { PublishMedia, PublishPost } from "../src/platforms/types";

const MIB = 1024 * 1024;

type Recorded = { url: string; method: string; headers: Record<string, string>; body: unknown };
let requests: Recorded[] = [];
let rangeReads: { offset: number; length: number }[] = [];
let wholeReads = 0;
// Per-test route table for the platforms added after TikTok; returns null for an unknown URL.
let handler: ((url: string, init: RequestInit) => Response | null) | null = null;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const headers: Record<string, string> = {};
  new Headers(init?.headers).forEach((value, key) => {
    headers[key] = value;
  });
  requests.push({ url, method: init?.method ?? "GET", headers, body: init?.body ?? null });

  if (url.includes("creator_info/query")) {
    return jsonResponse({ data: { privacy_level_options: ["SELF_ONLY"] }, error: { code: "ok" } });
  }
  if (url.includes("video/init/")) {
    return jsonResponse({ data: { publish_id: "pub-test-1", upload_url: "https://upload.tiktok.example/put" }, error: { code: "ok" } });
  }
  if (url === "https://upload.tiktok.example/put") {
    return new Response(null, { status: 200 });
  }
  if (url.includes("status/fetch/")) {
    return jsonResponse({ data: { status: "PUBLISH_COMPLETE" }, error: { code: "ok" } });
  }
  const extra = handler?.(url, init ?? {});
  if (extra) return extra;
  throw new Error(`unexpected fetch: ${init?.method ?? "GET"} ${url}`);
}) as typeof fetch;

function makeMedia(size: number, contentType = "video/mp4"): PublishMedia & { readCalls: number } {
  const media = {
    path: "video.mp4",
    contentType,
    altText: null,
    size,
    readCalls: 0,
    async read() {
      media.readCalls += 1;
      wholeReads += 1;
      return new ArrayBuffer(size);
    },
    async readRange(offset: number, length: number) {
      rangeReads.push({ offset, length });
      return new ArrayBuffer(length);
    },
  };
  return media;
}

function makePost(media: PublishMedia[]): PublishPost {
  return {
    postId: 1,
    idempotencyKey: "test-key",
    content: "adapter test",
    accessToken: "token",
    refreshToken: null,
    // Far future: no refresh request is made.
    tokenExpiresAt: Math.floor(Date.now() / 1000) + 3600,
    saveTokens: async () => {},
    env: {} as Env,
    externalAccountId: null,
    metadata: {},
    platformOptions: {},
    media,
  };
}

let failures = 0;
function check(name: string, condition: boolean, detail = "") {
  if (condition) console.log(`ok   ${name}`);
  else {
    failures += 1;
    console.log(`FAIL ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

function reset() {
  requests = [];
  rangeReads = [];
  wholeReads = 0;
}

// --- TikTok: 30 MiB video -> a single chunk via read() -----------------------
{
  reset();
  const size = 30 * MIB;
  const media = makeMedia(size);
  const id = await tiktok.publish(makePost([media]));
  const init = requests.find((r) => r.url.includes("video/init/"));
  const initBody = JSON.parse(String(init?.body));
  const puts = requests.filter((r) => r.url === "https://upload.tiktok.example/put");
  check("tiktok 30MiB returns publish id", id === "pub-test-1");
  check("tiktok 30MiB init chunk plan", initBody.source_info.chunk_size === size && initBody.source_info.total_chunk_count === 1,
    JSON.stringify(initBody.source_info));
  check("tiktok 30MiB one PUT via read()", puts.length === 1 && media.readCalls === 1 && rangeReads.length === 0,
    `puts=${puts.length} reads=${media.readCalls} ranges=${rangeReads.length}`);
  check("tiktok 30MiB content-range", puts[0]?.headers["content-range"] === `bytes 0-${size - 1}/${size}`, puts[0]?.headers["content-range"]);
}

// --- TikTok: 200 MiB video -> 16 MiB chunks via readRange --------------------
{
  reset();
  const size = 200 * MIB;
  const chunk = 16 * MIB;
  const media = makeMedia(size);
  const id = await tiktok.publish(makePost([media]));
  const init = requests.find((r) => r.url.includes("video/init/"));
  const initBody = JSON.parse(String(init?.body));
  const expectedCount = Math.floor(size / chunk); // 12
  const puts = requests.filter((r) => r.url === "https://upload.tiktok.example/put");
  check("tiktok 200MiB returns publish id", id === "pub-test-1");
  check("tiktok 200MiB init chunk plan",
    initBody.source_info.video_size === size &&
    initBody.source_info.chunk_size === chunk &&
    initBody.source_info.total_chunk_count === expectedCount,
    JSON.stringify(initBody.source_info));
  check("tiktok 200MiB PUT count", puts.length === expectedCount, `puts=${puts.length}`);
  check("tiktok 200MiB readRange count", rangeReads.length === expectedCount && media.readCalls === 0,
    `ranges=${rangeReads.length} wholeReads=${media.readCalls}`);

  let sequential = true;
  let lastEnd = -1;
  puts.forEach((put, index) => {
    const first = index * chunk;
    const last = index === expectedCount - 1 ? size - 1 : first + chunk - 1;
    const expectedRange = `bytes ${first}-${last}/${size}`;
    if (put.headers["content-range"] !== expectedRange) sequential = false;
    const read = rangeReads[index];
    if (!read || read.offset !== first || read.length !== last - first + 1) sequential = false;
    lastEnd = last;
  });
  check("tiktok 200MiB sequential Content-Range headers", sequential);
  check("tiktok 200MiB last chunk absorbs remainder", lastEnd === size - 1 && puts[expectedCount - 1]?.headers["content-range"]?.endsWith(`/${size}`));
  // The final chunk is larger than 16 MiB: 200 MiB - 11*16 MiB = 24 MiB.
  const lastRange = rangeReads[expectedCount - 1];
  check("tiktok 200MiB last range is the remainder", lastRange?.length === size - (expectedCount - 1) * chunk,
    `last=${lastRange?.length} expected=${size - (expectedCount - 1) * chunk}`);
}

// --- TikTok: exactly 64 MiB still goes as one chunk --------------------------
{
  reset();
  const size = 64 * MIB;
  const media = makeMedia(size);
  await tiktok.publish(makePost([media]));
  const init = requests.find((r) => r.url.includes("video/init/"));
  const initBody = JSON.parse(String(init?.body));
  const puts = requests.filter((r) => r.url === "https://upload.tiktok.example/put");
  check("tiktok 64MiB boundary is one chunk", initBody.source_info.total_chunk_count === 1 && puts.length === 1 && media.readCalls === 1);
}

// --- Facebook, Threads, LinkedIn, Pinterest, YouTube --------------------------
const NOW = () => Math.floor(Date.now() / 1000);
const body = (request: Recorded | undefined) => JSON.parse(String(request?.body ?? "{}")) as Record<string, any>;
const ENV = { PUBLIC_BASE_URL: "https://pf.example", GOOGLE_CLIENT_ID: "gid", GOOGLE_CLIENT_SECRET: "gsecret", PINTEREST_APP_ID: "pid", PINTEREST_APP_SECRET: "psecret" } as unknown as Env;
const jpeg = (path: string, size = 10): PublishMedia => ({ ...makeMedia(size, "image/jpeg"), path });
const base = (over: Partial<PublishPost>): PublishPost => ({ ...makePost([]), env: ENV, ...over });

// Facebook: text post, then photos (unpublished upload -> attached to the feed post), then metrics.
{
  reset();
  handler = (url) => (url.endsWith("/PAGE/feed") ? jsonResponse({ id: "PAGE_1" }) : url.endsWith("/PAGE/photos") ? jsonResponse({ id: "photo-1" }) : null);
  check("facebook text post id", (await facebook.publish(base({ externalAccountId: "PAGE" }))) === "PAGE_1");
  check("facebook text body", body(requests[0]).message === "adapter test" && body(requests[0]).access_token === "token");
  reset();
  await facebook.publish(base({ externalAccountId: "PAGE", media: [jpeg("a.jpg")] }));
  const upload = requests.find((r) => r.url.endsWith("/PAGE/photos"));
  const feed = requests.find((r) => r.url.endsWith("/PAGE/feed"));
  check("facebook photo uploaded unpublished", upload?.body instanceof FormData && (upload.body as FormData).get("published") === "false");
  check("facebook feed attaches photo", JSON.stringify(body(feed).attached_media) === JSON.stringify([{ media_fbid: "photo-1" }]));
  handler = () => jsonResponse({ likes: { summary: { total_count: 3 } }, comments: { summary: { total_count: 1 } } });
  reset();
  const target = { platformPostId: "PAGE_1", accessToken: "t", refreshToken: null, tokenExpiresAt: null, saveTokens: async () => {}, env: ENV, externalAccountId: "PAGE", metadata: {} };
  const metrics = await facebook.fetchMetrics!(target);
  check("facebook metrics (page post asks for shares)", metrics?.likes === 3 && metrics.comments === 1 && metrics.shares === 0 && requests[0]?.url.includes("shares"));
  reset();
  await facebook.fetchMetrics!({ ...target, platformPostId: "123" });
  check("facebook metrics (video id omits shares)", !decodeURIComponent(requests[0]!.url).includes(",shares"));
}

// Threads: container flow, token refresh near expiry, metrics shape.
{
  reset();
  handler = (url) =>
    url.includes("/threads_publish") ? jsonResponse({ id: "th-1" })
    : url.includes("/U1/threads") ? jsonResponse({ id: "c-1" })
    : url.includes("/c-1?") ? jsonResponse({ status: "FINISHED" })
    : url.includes("refresh_access_token") ? jsonResponse({ access_token: "new-token", expires_in: 5184000 })
    : null;
  const id = await threads.publish(base({ externalAccountId: "U1", tokenExpiresAt: NOW() + 30 * 86400 }));
  check("threads text post id", id === "th-1");
  check("threads no refresh with a month left", !requests.some((r) => r.url.includes("refresh_access_token")));
  check("threads TEXT container", body(requests[0]).media_type === "TEXT" && body(requests[0]).text === "adapter test");
  reset();
  let saved: [string, number | null] | null = null;
  await threads.publish(base({ externalAccountId: "U1", tokenExpiresAt: NOW() + 3 * 86400, saveTokens: async (access, _refresh, expires) => { saved = [access, expires]; } }));
  check("threads refreshes inside the 7-day margin and uses the new token", saved?.[0] === "new-token" && body(requests.find((r) => r.url.includes("/U1/threads")))!.access_token === "new-token");
  reset();
  await threads.publish(base({ externalAccountId: "U1", tokenExpiresAt: NOW() + 30 * 86400, media: [jpeg("p.jpg")] }));
  check("threads image container uses a public URL", body(requests[0]).image_url === "https://pf.example/uploads/p.jpg");
  handler = () => jsonResponse({ data: [{ name: "views", values: [{ value: 9 }] }, { name: "likes", total_value: { value: 2 } }, { name: "replies", values: [{ value: 1 }] }, { name: "reposts", values: [{ value: 0 }] }] });
  const metrics = await threads.fetchMetrics!({ platformPostId: "th-1", accessToken: "t", refreshToken: null, tokenExpiresAt: NOW() + 30 * 86400, saveTokens: async () => {}, env: ENV, externalAccountId: "U1", metadata: {} });
  check("threads metrics map both shapes", metrics?.views === 9 && metrics.likes === 2 && metrics.comments === 1 && metrics.shares === 0);
}

// LinkedIn: id from header, little-text escaping, media refused.
{
  reset();
  handler = (url) => (url === "https://api.linkedin.com/rest/posts" ? new Response(null, { status: 201, headers: { "x-restli-id": "urn:li:share:7" } }) : null);
  const id = await linkedin.publish(base({ externalAccountId: "abc", content: "Hi (you) #tag @me" }));
  check("linkedin id from x-restli-id", id === "urn:li:share:7");
  check("linkedin escapes markup but keeps hashtags", body(requests[0]).commentary === "Hi \\(you\\) #tag \\@me", JSON.stringify(body(requests[0]).commentary));
  check("linkedin author urn", body(requests[0]).author === "urn:li:person:abc");

  // Images: initializeUpload -> PUT bytes -> the post references the image URNs.
  reset();
  let imageCount = 0;
  handler = (url) => {
    if (url === "https://api.linkedin.com/rest/images?action=initializeUpload") {
      imageCount += 1;
      return jsonResponse({ value: { uploadUrl: `https://li-upload.example/img${imageCount}`, image: `urn:li:image:${imageCount}` } });
    }
    if (url.startsWith("https://li-upload.example/img")) return new Response(null, { status: 201 });
    if (url === "https://api.linkedin.com/rest/posts") return new Response(null, { status: 201, headers: { "x-restli-id": "urn:li:share:8" } });
    return null;
  };
  await linkedin.publish(base({ externalAccountId: "abc", media: [{ ...jpeg("a.jpg"), altText: "a cat" }] }));
  const single = body(requests.find((r) => r.url === "https://api.linkedin.com/rest/posts"));
  check("linkedin one image goes in content.media with alt text", single.content?.media?.id === "urn:li:image:1" && single.content.media.altText === "a cat", JSON.stringify(single.content));
  check("linkedin image owner is the member", body(requests[0]).initializeUploadRequest.owner === "urn:li:person:abc");
  reset();
  imageCount = 0;
  await linkedin.publish(base({ externalAccountId: "abc", media: [jpeg("a.jpg"), { ...jpeg("b.png"), contentType: "image/png" }] }));
  const multi = body(requests.find((r) => r.url === "https://api.linkedin.com/rest/posts"));
  check("linkedin two images go in content.multiImage", multi.content?.multiImage?.images?.map((i: { id: string }) => i.id).join() === "urn:li:image:1,urn:li:image:2", JSON.stringify(multi.content));
  reset();
  let refused = "";
  await linkedin.publish(base({ externalAccountId: "abc", media: [{ ...jpeg("a.webp"), contentType: "image/webp" }] })).catch((error: { kind?: string }) => { refused = error.kind ?? ""; });
  check("linkedin WebP is rejected before any upload", refused === "rejected" && requests.length === 0);
  refused = "";
  await linkedin.publish(base({ externalAccountId: "abc", media: [makeMedia(MIB), jpeg("a.jpg")] })).catch((error: { kind?: string }) => { refused = error.kind ?? ""; });
  check("linkedin video plus image is rejected", refused === "rejected");

  // Video: initializeUpload with parts -> PUT each range -> finalize -> status -> post.
  reset();
  linkedinTiming.videoPollMs = 0;
  const size = 6 * MIB;
  handler = (url) => {
    if (url === "https://api.linkedin.com/rest/videos?action=initializeUpload") {
      return jsonResponse({ value: { video: "urn:li:video:9", uploadToken: "tok", uploadInstructions: [
        { uploadUrl: "https://li-upload.example/v1", firstByte: 0, lastByte: 4 * MIB - 1 },
        { uploadUrl: "https://li-upload.example/v2", firstByte: 4 * MIB, lastByte: size - 1 },
      ] } });
    }
    if (url.startsWith("https://li-upload.example/v")) return new Response(null, { status: 200, headers: { etag: url.endsWith("1") ? "e1" : "e2" } });
    if (url === "https://api.linkedin.com/rest/videos?action=finalizeUpload") return new Response(null, { status: 200 });
    if (url.startsWith("https://api.linkedin.com/rest/videos/")) return jsonResponse({ status: "AVAILABLE" });
    if (url === "https://api.linkedin.com/rest/posts") return new Response(null, { status: 201, headers: { "x-restli-id": "urn:li:share:9" } });
    return null;
  };
  const video = makeMedia(size);
  check("linkedin video post id", (await linkedin.publish(base({ externalAccountId: "abc", media: [video] }))) === "urn:li:share:9");
  const finalize = body(requests.find((r) => r.url.endsWith("finalizeUpload")));
  check("linkedin video parts read by range and finalized with etags", rangeReads.map((r) => `${r.offset}+${r.length}`).join() === `0+${4 * MIB},${4 * MIB}+${2 * MIB}` && video.readCalls === 0 && finalize.finalizeUploadRequest.uploadedPartIds.join() === "e1,e2", JSON.stringify(rangeReads));
  check("linkedin video goes in content.media", body(requests.find((r) => r.url === "https://api.linkedin.com/rest/posts")).content?.media?.id === "urn:li:video:9");
}

// Pinterest: a refused board falls through to another and the account remembers it.
{
  reset();
  const pins: string[] = [];
  handler = (url, init) => {
    if (url.endsWith("/v5/pins")) {
      const board = JSON.parse(String(init.body)).board_id as string;
      pins.push(board);
      return board === "old" ? jsonResponse({ code: 400, message: "Board not found" }, 400) : jsonResponse({ id: "pin-1" });
    }
    if (url.includes("/v5/boards")) return jsonResponse({ items: [{ id: "old", name: "Old" }, { id: "good", name: "Good" }] });
    return null;
  };
  let metadata: Record<string, any> | null = null;
  const id = await pinterest.publish(base({ metadata: { board_id: "old" }, media: [jpeg("pin.jpg")], saveMetadata: async (next) => { metadata = next; } }));
  check("pinterest falls through to a working board", id === "pin-1" && pins.join() === "old,good", pins.join());
  check("pinterest remembers the board and the refusal", metadata?.board_id === "good" && JSON.stringify(metadata?.unusable_board_ids) === JSON.stringify(["old"]), JSON.stringify(metadata));
  check("pinterest pin uses the public image URL", requests.some((r) => r.url.endsWith("/v5/pins") && body(r).media_source.url === "https://pf.example/uploads/pin.jpg"));
  let kind = "";
  await pinterest.publish(base({ metadata: { board_id: "good" } })).catch((error: { kind?: string }) => { kind = error.kind ?? ""; });
  check("pinterest needs an image", kind === "rejected");
  // An expired token refreshes with Basic auth.
  reset();
  handler = (url) => (url.endsWith("/v5/oauth/token") ? jsonResponse({ access_token: "p2", refresh_token: "r2", expires_in: 3600 }) : url.endsWith("/v5/pins") ? jsonResponse({ id: "pin-2" }) : null);
  await pinterest.publish(base({ metadata: { board_id: "good" }, media: [jpeg("pin.jpg")], refreshToken: "r1", tokenExpiresAt: NOW() - 10 }));
  check("pinterest refresh uses Basic auth", requests[0]?.headers.authorization === `Basic ${btoa("pid:psecret")}`);
}

// YouTube: refresh, resumable init, 8 MiB chunks (308, 308, then 200).
{
  reset();
  const ranges: string[] = [];
  handler = (url, init) => {
    if (url === "https://oauth2.googleapis.com/token") return jsonResponse({ access_token: "g2", expires_in: 3600 });
    if (url.startsWith("https://www.googleapis.com/upload/youtube/v3/videos")) return new Response(null, { status: 200, headers: { location: "https://upload.youtube.example/session" } });
    if (url === "https://upload.youtube.example/session") {
      const range = new Headers(init.headers).get("content-range")!;
      ranges.push(range);
      const end = Number(range.split("-")[1]!.split("/")[0]);
      const total = Number(range.split("/")[1]);
      return end === total - 1 ? jsonResponse({ id: "yt-1" }) : new Response(null, { status: 308, headers: { range: `bytes=0-${end}` } });
    }
    return null;
  };
  const size = 20 * MIB;
  const media = makeMedia(size);
  let saved = "";
  const id = await youtube.publish(base({ media: [media], refreshToken: "rt", tokenExpiresAt: NOW() - 5, platformOptions: { title: "My <video>", privacy_status: "unlisted", made_for_kids: false }, saveTokens: async (access) => { saved = access; } }));
  const init = body(requests.find((r) => r.url.startsWith("https://www.googleapis.com/upload")));
  check("youtube returns video id", id === "yt-1");
  check("youtube refreshed the expired token", saved === "g2" && requests.find((r) => r.url.startsWith("https://www.googleapis.com/upload"))?.headers.authorization === "Bearer g2");
  check("youtube metadata from options", init.snippet.title === "My video" && init.status.privacyStatus === "unlisted" && init.status.selfDeclaredMadeForKids === false, JSON.stringify(init));
  check("youtube three sequential chunks via readRange", ranges.join() === [`bytes 0-${8 * MIB - 1}/${size}`, `bytes ${8 * MIB}-${16 * MIB - 1}/${size}`, `bytes ${16 * MIB}-${size - 1}/${size}`].join() && rangeReads.length === 3 && media.readCalls === 0, ranges.join());
  reset();
  await youtube.publish(base({ media: [makeMedia(1 * MIB)] }));
  check("youtube default visibility is private", body(requests.find((r) => r.url.startsWith("https://www.googleapis.com/upload"))).status.privacyStatus === "private");
  // An image beside the video becomes its thumbnail; a failed or unsupported one never fails the post.
  const thumbHandler = handler;
  let thumbStatus = 200;
  handler = (url, init) => (url.startsWith("https://www.googleapis.com/upload/youtube/v3/thumbnails/set") ? new Response(thumbStatus === 200 ? "{}" : "nope", { status: thumbStatus }) : thumbHandler!(url, init));
  reset();
  check("youtube with thumbnail still returns the video id", (await youtube.publish(base({ media: [makeMedia(1 * MIB), jpeg("thumb.jpg")] }))) === "yt-1");
  const thumb = requests.find((r) => r.url.includes("/thumbnails/set"));
  check("youtube thumbnail set for the new video", thumb?.url.includes("videoId=yt-1") === true && thumb.headers["content-type"] === "image/jpeg", thumb?.url ?? "no request");
  reset();
  thumbStatus = 403;
  check("youtube refused thumbnail doesn't fail the post", (await youtube.publish(base({ media: [makeMedia(1 * MIB), jpeg("thumb.jpg")] }))) === "yt-1");
  reset();
  await youtube.publish(base({ media: [makeMedia(1 * MIB), { ...jpeg("thumb.webp"), contentType: "image/webp" }] }));
  check("youtube WebP thumbnail is skipped", !requests.some((r) => r.url.includes("/thumbnails/set")));
  handler = thumbHandler;
  handler = () => jsonResponse({ items: [{ statistics: { viewCount: "100", likeCount: "7", commentCount: "2" } }] });
  const metrics = await youtube.fetchMetrics!({ platformPostId: "yt-1", accessToken: "t", refreshToken: null, tokenExpiresAt: NOW() + 3600, saveTokens: async () => {}, env: ENV, externalAccountId: null, metadata: {} });
  check("youtube metrics", metrics?.views === 100 && metrics.likes === 7 && metrics.comments === 2 && metrics.shares === null);
}

type Failure = { kind?: string; message?: string; retryAfterSeconds?: number };
const failure = async (run: Promise<unknown>): Promise<Failure> => run.then(() => ({}), (error: Failure) => error);

// X: text, image with alt text, chunked video with processing, refusals, refresh, metrics opt-in.
{
  const env = { ...ENV, X_CLIENT_ID: "xid", X_CLIENT_SECRET: "xsecret" } as unknown as Env;
  xTiming.secondMs = 0;
  let states = ["pending", "in_progress", "succeeded"];
  let tweetStatus = 201;
  handler = (url) => {
    if (url.endsWith("/2/tweets")) return tweetStatus === 201 ? jsonResponse({ data: { id: "tw-1" } }, 201) : jsonResponse({ detail: "no" }, tweetStatus);
    if (url.endsWith("/2/media/upload/initialize")) return jsonResponse({ data: { id: "900" } });
    if (url.endsWith("/900/append")) return jsonResponse({ data: {} });
    if (url.endsWith("/900/finalize")) return jsonResponse({ data: { id: "900", processing_info: { state: states.shift(), check_after_secs: 1 } } });
    if (url.includes("command=STATUS")) return jsonResponse({ data: { processing_info: { state: states.shift() ?? "in_progress", check_after_secs: 1 } } });
    if (url.endsWith("/2/media/upload")) return jsonResponse({ data: { id: "800" } });
    if (url.endsWith("/2/media/metadata")) return jsonResponse({}, 500);
    return null;
  };
  reset();
  check("x text post", (await x.publish(base({ env }))) === "tw-1" && requests.length === 1 && JSON.stringify(body(requests[0])) === JSON.stringify({ text: "adapter test" }));
  reset();
  await x.publish(base({ env, media: [{ ...jpeg("a.jpg"), altText: "a cat" }] }));
  const upload = requests.find((r) => r.url.endsWith("/2/media/upload"))?.body as FormData;
  check("x image upload category", upload.get("media_category") === "tweet_image");
  check("x refused alt text doesn't fail the post", body(requests.at(-1)).media.media_ids.join() === "800");
  reset();
  await x.publish(base({ env, media: [makeMedia(20 * MIB)] }));
  const appends = requests.filter((r) => r.url.endsWith("/append")).map((r) => (r.body as FormData).get("segment_index"));
  check("x video segments cover the file", appends.join() === "0,1,2" && rangeReads.reduce((sum, r) => sum + r.length, 0) === 20 * MIB && wholeReads === 0, JSON.stringify(rangeReads));
  check("x video waits for processing, then posts", states.length === 0 && body(requests.at(-1)).media.media_ids.join() === "900");
  states = ["failed"];
  check("x failed processing is rejected", (await failure(x.publish(base({ env, media: [makeMedia(MIB)] })))).kind === "rejected");
  states = [];
  handler = ((inner) => (url: string, init: RequestInit) => (url.endsWith("/900/finalize") ? jsonResponse({ data: { id: "900", processing_info: { state: "pending" } } }) : inner!(url, init)))(handler);
  reset();
  check("x slow processing is retried, not posted", (await failure(x.publish(base({ env, media: [makeMedia(MIB)] })))).kind === "transient" && !requests.some((r) => r.url.endsWith("/2/tweets")));
  reset();
  check("x five images refused without a call", (await failure(x.publish(base({ env, media: [1, 2, 3, 4, 5].map((n) => jpeg(`${n}.jpg`)) })))).kind === "rejected" && requests.length === 0);
  check("x video plus image refused", (await failure(x.publish(base({ env, media: [makeMedia(MIB), jpeg("a.jpg")] })))).kind === "rejected");
  tweetStatus = 503;
  check("x 503 on create is ambiguous", (await failure(x.publish(base({ env })))).kind === "ambiguous");
  tweetStatus = 402;
  check("x no credits is rejected", (await failure(x.publish(base({ env })))).kind === "rejected");
  tweetStatus = 201;

  // Two deliveries refreshing a single-use token: the refused one uses the token the other saved.
  refreshRace.waitMs = 0;
  const publish = handler;
  let refreshOk = true;
  handler = (url, init) => (url.endsWith("/2/oauth2/token") ? (refreshOk ? jsonResponse({ access_token: "x2", refresh_token: "r2", expires_in: 7200 }) : jsonResponse({ error: "invalid_request" }, 400)) : publish!(url, init));
  const expired = { env, refreshToken: "r1", tokenExpiresAt: NOW() - 5 };
  let rotated: string | null = null;
  reset();
  await x.publish(base({ ...expired, saveTokens: async (_access, refresh) => { rotated = refresh; } }));
  check("x refresh uses Basic auth and saves the rotated token", rotated === "r2" && requests[0]?.headers.authorization === `Basic ${btoa("xid:xsecret")}`);
  refreshOk = false;
  let reads = 0;
  reset();
  await x.publish(base({ ...expired, reloadTokens: async () => (++reads < 2 ? { accessToken: "token", refreshToken: "r1", tokenExpiresAt: NOW() - 5 } : { accessToken: "x3", refreshToken: "r3", tokenExpiresAt: NOW() + 7000 }) }));
  check("x lost refresh race uses the saved token", requests.at(-1)?.headers.authorization === "Bearer x3");
  check("x really revoked token still needs reconnecting", (await failure(x.publish(base({ ...expired, reloadTokens: async () => ({ accessToken: "token", refreshToken: "r1", tokenExpiresAt: NOW() - 5 }) })))).kind === "auth");
  check("x metrics are off unless opted in", x.metricsEnabled!(env) === false && x.metricsEnabled!({ ...env, X_METRICS: "true" } as unknown as Env) === true);
  handler = () => jsonResponse({ data: { public_metrics: { impression_count: 50, like_count: 4, reply_count: 1, retweet_count: 2, quote_count: 1 } } });
  const metrics = await x.fetchMetrics!({ platformPostId: "tw-1", accessToken: "t", refreshToken: null, tokenExpiresAt: NOW() + 3600, saveTokens: async () => {}, env, externalAccountId: null, metadata: {} });
  check("x metrics", metrics?.views === 50 && metrics.likes === 4 && metrics.comments === 1 && metrics.shares === 3);
}

// Reddit: profile default, link, flair, image (looked up), gallery, errors, metrics, subreddit info.
{
  const metadata = { username: "bob" };
  redditTiming.lookupMs = 0;
  let submitReply: unknown = { json: { errors: [], data: { name: "t3_abc", id: "abc", url: "https://www.reddit.com/r/test/comments/abc/hi/" } } };
  let lookups = 0;
  let title = "";
  handler = (url, init) => {
    if (url.startsWith("https://oauth.reddit.com/api/submit?")) {
      title = (init.body as URLSearchParams).get("title")!;
      return jsonResponse(submitReply);
    }
    if (url.includes("/api/submit_gallery_post.json")) return jsonResponse({ json: { errors: [], data: { url: "https://www.reddit.com/r/pics/comments/gal1/x/" } } });
    if (url.includes("/api/media/asset.json")) return jsonResponse({ args: { action: "//s3.example/media", fields: [{ name: "key", value: "k/1" }] }, asset: { asset_id: "as1" } });
    if (url === "https://s3.example/media") return new Response(null, { status: 201 });
    if (url.includes("/user/bob/submitted")) {
      lookups += 1;
      return jsonResponse({ data: { children: lookups < 2 ? [] : [{ data: { name: "t3_old", title, subreddit: "pics", created_utc: NOW() - 9999 } }, { data: { name: "t3_img", title, subreddit: "Pics", created_utc: NOW() } }] } });
    }
    return null;
  };
  const form = () => requests.find((r) => r.url.includes("/api/submit?"))!.body as URLSearchParams;
  reset();
  check("reddit id from submit", (await reddit.publish(base({ metadata, content: "First line\nMore text" }))) === "t3_abc");
  check("reddit defaults to the own profile and first-line title", form().get("sr") === "u_bob" && form().get("title") === "First line" && form().get("kind") === "self" && form().get("text") === "First line\nMore text");
  check("reddit sends its User-Agent", Boolean(requests[0]?.headers["user-agent"]?.includes("postfalcon")));
  reset();
  await reddit.publish(base({ metadata, platformOptions: { subreddit: "test", title: "T", url: "https://example.com/", flair_id: "f1", nsfw: true } }));
  check("reddit link post with flair", form().get("kind") === "link" && form().get("url") === "https://example.com/" && form().get("flair_id") === "f1" && form().get("nsfw") === "true" && form().get("text") === "adapter test");
  submitReply = { json: { errors: [], data: { user_submitted_page: "https://www.reddit.com/user/bob/submitted/", websocket_url: "wss://x" } } };
  reset();
  check("reddit image post id is looked up", (await reddit.publish(base({ metadata, platformOptions: { subreddit: "pics" }, media: [jpeg("a.jpg")] }))) === "t3_img" && form().get("kind") === "image" && form().get("url") === "https://s3.example/media/k/1");
  lookups = -99;
  check("reddit image that never appears goes to review", (await failure(reddit.publish(base({ metadata, media: [jpeg("a.jpg")] })))).kind === "ambiguous");
  reset();
  check("reddit gallery", (await reddit.publish(base({ metadata, platformOptions: { subreddit: "pics" }, media: [jpeg("a.jpg"), jpeg("b.jpg")] }))) === "t3_gal1" && body(requests.at(-1)).items.length === 2);
  submitReply = { json: { errors: [["SUBREDDIT_NOTALLOWED", "you aren't allowed to post there.", "sr"]] } };
  check("reddit refusal inside a 200 is rejected", (await failure(reddit.publish(base({ metadata })))).kind === "rejected");
  submitReply = { json: { errors: [["RATELIMIT", "Take a break for 4 minutes before trying again.", "ratelimit"]] } };
  const limited = await failure(reddit.publish(base({ metadata })));
  check("reddit rate limit is retried after the wait", limited.kind === "transient" && limited.retryAfterSeconds === 270, JSON.stringify(limited));
  reset();
  check("reddit video refused without a call", (await failure(reddit.publish(base({ metadata, media: [makeMedia(MIB)] })))).kind === "rejected" && requests.length === 0);
  handler = () => jsonResponse({ data: { children: [{ data: { score: 12, num_comments: 3, num_crossposts: 1 } }] } });
  const metrics = await reddit.fetchMetrics!({ platformPostId: "t3_abc", accessToken: "t", refreshToken: null, tokenExpiresAt: NOW() + 3600, saveTokens: async () => {}, env: ENV, externalAccountId: null, metadata });
  check("reddit metrics", metrics?.views === null && metrics.likes === 12 && metrics.comments === 3 && metrics.shares === 1);
  handler = (url) =>
    url.includes("/r/pics/about") ? jsonResponse({ data: { display_name: "pics", title: "Pics", submission_type: "link", over18: false } })
    : url.includes("link_flair_v2") ? jsonResponse([{ id: "f1", text: "OC" }, { id: "f2", text: "Mods", mod_only: true }])
    : url.includes("post_requirements") ? jsonResponse({ is_flair_required: true })
    : url.includes("/r/nope/about") ? new Response(null, { status: 302 })
    : null;
  const info = await subredditInfo("t", "pics");
  check("reddit subreddit info", info?.submission_type === "link" && info.flair_required && info.flairs.map((f) => f.id).join() === "f1", JSON.stringify(info));
  check("reddit unknown subreddit", (await subredditInfo("t", "nope")) === null);
}

// Google Business Profile: locations, post with photo and button, refusals.
{
  handler = (url) =>
    url.includes("/v1/accounts?") ? jsonResponse({ accounts: [{ name: "accounts/1" }, { name: "accounts/2" }] })
    : url.includes("/locations?") ? jsonResponse({ locations: [{ name: "locations/7", title: "Cafe", metadata: { canOperateLocalPost: true } }, { name: "locations/8", title: "Unverified", metadata: {} }] })
    : url.endsWith("/localPosts") ? jsonResponse({ name: "accounts/1/locations/7/localPosts/5", state: "LIVE" })
    : null;
  const { locations } = await listBusinessLocations("t", 12);
  check("business locations deduplicated and postable only", locations.length === 1 && locations[0]?.account === "accounts/1" && locations[0].title === "Cafe", JSON.stringify(locations));
  const metadata = { account: "accounts/1", location: "locations/7", language_code: "en-AU" };
  reset();
  const id = await googleBusiness.publish(base({ metadata, media: [jpeg("p.jpg", 20_000)], platformOptions: { action_type: "BOOK", url: "https://example.com/" } }));
  const sent = body(requests[0]);
  check("business post id", id === "accounts/1/locations/7/localPosts/5" && requests[0]?.url === "https://mybusiness.googleapis.com/v4/accounts/1/locations/7/localPosts");
  check("business post body", sent.topicType === "STANDARD" && sent.languageCode === "en-AU" && sent.media[0].sourceUrl === "https://pf.example/uploads/p.jpg" && sent.callToAction.actionType === "BOOK" && sent.callToAction.url === "https://example.com/", JSON.stringify(sent));
  reset();
  await googleBusiness.publish(base({ metadata, platformOptions: { action_type: "CALL" } }));
  check("business CALL button has no url", JSON.stringify(body(requests[0]).callToAction) === JSON.stringify({ actionType: "CALL" }));
  reset();
  check("business two photos refused without a call", (await failure(googleBusiness.publish(base({ metadata, media: [jpeg("a.jpg", 20_000), jpeg("b.jpg", 20_000)] })))).kind === "rejected" && requests.length === 0);
  handler = () => jsonResponse({ name: "n", state: "REJECTED" });
  check("business policy rejection", (await failure(googleBusiness.publish(base({ metadata })))).kind === "rejected");
  handler = () => jsonResponse({ error: { message: "Quota exceeded" } }, 429);
  check("business unapproved project is reported", /Quota exceeded/.test((await failure(listBusinessLocations("t", 12))).message ?? ""));
}
handler = null;

globalThis.fetch = realFetch;
console.log(failures === 0 ? "\nall checks passed" : `\n${failures} check(s) failed`);
process.exit(failures === 0 ? 0 : 1);
