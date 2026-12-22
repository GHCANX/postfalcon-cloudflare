import { type PlatformAdapter, type PublishMedia, type PublishPost, PublishError, failPreStep, finalCreateFetch, preStepFetch } from "./types";

// The versioned Posts API with "Share on LinkedIn" (w_member_social), open to any registered app.
// Posts go to the member's personal profile. Media is uploaded first (Images API / Videos API,
// same scope), then the post references it by URN: one image or one video in `content.media`,
// 2-20 images in `content.multiImage`. Uploads come before the final create, so a failed upload
// is safe to retry (at worst LinkedIn keeps an unused asset).
const LINKEDIN_API_VERSION = "202606";
const API = "https://api.linkedin.com/rest";
const MAX_IMAGES = 20;
// LinkedIn takes JPEG, PNG and GIF. The Docker app converts anything else to JPEG with sharp,
// which Workers can't run, so other image types are refused with a clear message instead.
const NATIVE_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/gif"]);
// How long to wait for LinkedIn to finish processing a video before posting anyway (LinkedIn
// shows the video once processing ends). Overridable by tests.
export const timing = { videoPollMs: 3000, videoPollAttempts: 20 };

/**
 * `commentary` is LinkedIn's "little text format", where ( ) [ ] { } < > @ * _ ~ | \ are markup:
 * left unescaped, LinkedIn truncates the post at the first one or rejects it. '#' is reserved too,
 * but escaping it would turn every hashtag into plain text, so it is left alone.
 */
export function escapeLittleText(text: string): string {
  return text.replace(/[\\|{}@[\]()<>*_~]/g, (character) => `\\${character}`);
}

function apiHeaders(token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
    "LinkedIn-Version": LINKEDIN_API_VERSION,
    "X-Restli-Protocol-Version": "2.0.0",
  };
}

/** A pre-create LinkedIn REST call; returns the parsed JSON body (null when empty). */
async function api(token: string, method: string, pathAndQuery: string, body: unknown, what: string): Promise<any> {
  const response = await preStepFetch(
    `${API}${pathAndQuery}`,
    { method, headers: apiHeaders(token), body: body === undefined ? undefined : JSON.stringify(body) },
    `LinkedIn ${what}`,
  );
  if (!response.ok) await failPreStep(response, `LinkedIn ${what}`);
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}

async function uploadImage(post: PublishPost, owner: string, media: PublishMedia): Promise<string> {
  const init = await api(post.accessToken, "POST", "/images?action=initializeUpload", { initializeUploadRequest: { owner } }, "image upload");
  const { uploadUrl, image } = (init?.value ?? {}) as { uploadUrl?: string; image?: string };
  if (!uploadUrl || !image) throw new PublishError("transient", "LinkedIn image upload returned no upload URL");
  const put = await preStepFetch(
    uploadUrl,
    { method: "PUT", headers: { Authorization: `Bearer ${post.accessToken}`, "Content-Type": "application/octet-stream" }, body: await media.read() },
    "LinkedIn image upload",
  );
  if (!put.ok) await failPreStep(put, "LinkedIn image upload");
  return image;
}

async function waitForVideo(token: string, video: string): Promise<void> {
  for (let attempt = 0; attempt < timing.videoPollAttempts; attempt += 1) {
    const info = await api(token, "GET", `/videos/${encodeURIComponent(video)}`, undefined, "video status check");
    if (info?.status === "AVAILABLE") return;
    if (info?.status === "PROCESSING_FAILED") {
      throw new PublishError("rejected", `LinkedIn couldn't process the video${info.processingFailureReason ? `: ${info.processingFailureReason}` : ""}`);
    }
    await new Promise((resolve) => setTimeout(resolve, timing.videoPollMs));
  }
}

async function uploadVideo(post: PublishPost, owner: string, media: PublishMedia): Promise<string> {
  const init = await api(post.accessToken, "POST", "/videos?action=initializeUpload", {
    initializeUploadRequest: { owner, fileSizeBytes: media.size, uploadCaptions: false, uploadThumbnail: false },
  }, "video upload");
  const { video, uploadToken, uploadInstructions } = (init?.value ?? {}) as {
    video?: string;
    uploadToken?: string;
    uploadInstructions?: { uploadUrl: string; firstByte: number; lastByte: number }[];
  };
  if (!video || !uploadInstructions?.length) throw new PublishError("transient", "LinkedIn video upload returned no upload instructions");
  // Big files come back split into parts (~4 MB each), read from R2 one range at a time; every
  // part's ETag goes into finalize.
  const partIds: string[] = [];
  for (const part of uploadInstructions) {
    const length = part.lastByte - part.firstByte + 1;
    const chunk = uploadInstructions.length === 1 && length === media.size ? await media.read() : await media.readRange(part.firstByte, length);
    const response = await preStepFetch(part.uploadUrl, { method: "PUT", headers: { "Content-Type": "application/octet-stream" }, body: chunk }, "LinkedIn video upload");
    if (!response.ok) await failPreStep(response, "LinkedIn video upload");
    partIds.push(response.headers.get("etag") ?? "");
  }
  await api(post.accessToken, "POST", "/videos?action=finalizeUpload", {
    finalizeUploadRequest: { video, uploadToken: uploadToken || "", uploadedPartIds: partIds },
  }, "video upload");
  await waitForVideo(post.accessToken, video);
  return video;
}

/** The post's `content` for its media, or undefined for a text post. */
async function buildContent(post: PublishPost, owner: string): Promise<Record<string, unknown> | undefined> {
  const media = post.media;
  if (media.length === 0) return undefined;
  const videos = media.filter((item) => item.contentType.startsWith("video/"));
  if (videos.length > 0) {
    if (media.length > 1) throw new PublishError("rejected", "LinkedIn posts take one video, or up to 20 images, not both: remove the extra media.");
    return { media: { id: await uploadVideo(post, owner, videos[0]!) } };
  }
  const items = media.slice(0, MAX_IMAGES);
  const unsupported = items.find((item) => !NATIVE_IMAGE_TYPES.has(item.contentType));
  if (unsupported) throw new PublishError("rejected", `LinkedIn takes JPEG, PNG or GIF images; convert the ${unsupported.contentType} file and try again.`);
  const images: { id: string; altText?: string }[] = [];
  for (const item of items) {
    const id = await uploadImage(post, owner, item);
    images.push(item.altText ? { id, altText: item.altText } : { id });
  }
  return images.length === 1 ? { media: images[0] } : { multiImage: { images } };
}

export const linkedin: PlatformAdapter = {
  async publish(post) {
    if (!post.externalAccountId) throw new PublishError("rejected", "LinkedIn account is missing its id");
    const owner = `urn:li:person:${post.externalAccountId}`;
    const content = await buildContent(post, owner);
    const response = await finalCreateFetch(
      `${API}/posts`,
      {
        method: "POST",
        headers: apiHeaders(post.accessToken),
        body: JSON.stringify({
          author: owner,
          commentary: escapeLittleText(post.content),
          visibility: "PUBLIC",
          distribution: { feedDistribution: "MAIN_FEED", targetEntities: [], thirdPartyDistributionChannels: [] },
          ...(content ? { content } : {}),
          lifecycleState: "PUBLISHED",
          isReshareDisabledByAuthor: false,
        }),
      },
      "LinkedIn post",
    );
    // The new post's URN comes back in a header, not the body.
    const id = response.headers.get("x-restli-id") ?? response.headers.get("x-linkedin-id");
    if (!id) throw new PublishError("ambiguous", "LinkedIn accepted the post but returned no id");
    return id;
  },
};
