// LinkedIn's versioned Posts API (the "Share on LinkedIn" product — w_member_social scope,
// available to any registered app without the Marketing Developer Platform partner approval
// that gates Company Page / analytics APIs). Posts go to the member's personal profile.
// Media is uploaded first (Images API / Videos API, same scope), then the post references it
// by URN: one image or one video in `content.media`, 2-20 images in `content.multiImage`.
import path from 'node:path';
import sharp from 'sharp';
import { readMediaFile } from './shared.js';

const LINKEDIN_API_VERSION = '202606';
const API = 'https://api.linkedin.com/rest';
const MAX_IMAGES = 20;
// LinkedIn takes JPEG, PNG and GIF; anything else (WebP, HEIC...) is converted to JPEG first.
const NATIVE_IMAGE = /^\.(jpe?g|png|gif)$/i;

// Overridable by tests so the video-processing wait doesn't sleep.
export const timing = { videoPollMs: 3000, videoPollAttempts: 40 };

// `commentary` is LinkedIn's "little text format", where ( ) [ ] { } < > @ * _ ~ | \ are markup:
// left unescaped, LinkedIn truncates the post at the first one or rejects it outright. '#' is
// reserved too, but escaping it would turn every hashtag into plain text, so it's left alone.
export function escapeLittleText(text) {
  return String(text ?? '').replace(/[\\|{}@[\]()<>*_~]/g, (ch) => `\\${ch}`);
}

function apiHeaders(token) {
  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
    'LinkedIn-Version': LINKEDIN_API_VERSION,
    'X-Restli-Protocol-Version': '2.0.0',
  };
}

// POST/GET a LinkedIn REST endpoint; returns the parsed JSON body (null when empty).
async function api(token, method, pathAndQuery, body, what) {
  const res = await fetch(`${API}${pathAndQuery}`, {
    method,
    headers: apiHeaders(token),
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`LinkedIn ${what} failed (${res.status}): ${text}`);
  return text ? JSON.parse(text) : null;
}

async function uploadImage(post, owner, media) {
  let buffer = await readMediaFile(media);
  if (!NATIVE_IMAGE.test(path.extname(new URL(media.url, 'http://x').pathname))) {
    buffer = await sharp(buffer).rotate().jpeg({ quality: 90 }).toBuffer();
  }
  const init = await api(post.access_token, 'POST', '/images?action=initializeUpload',
    { initializeUploadRequest: { owner } }, 'image upload');
  const { uploadUrl, image } = init.value;
  const put = await fetch(uploadUrl, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${post.access_token}`, 'Content-Type': 'application/octet-stream' },
    body: buffer,
  });
  if (!put.ok) throw new Error(`LinkedIn image upload failed (${put.status}): ${await put.text()}`);
  return image;
}

async function waitForVideo(token, video) {
  for (let i = 0; i < timing.videoPollAttempts; i++) {
    const info = await api(token, 'GET', `/videos/${encodeURIComponent(video)}`, undefined, 'video status check');
    if (info?.status === 'AVAILABLE') return;
    if (info?.status === 'PROCESSING_FAILED') {
      throw new Error(`LinkedIn couldn't process the video${info.processingFailureReason ? `: ${info.processingFailureReason}` : ''}`);
    }
    await new Promise((r) => setTimeout(r, timing.videoPollMs));
  }
  // Still processing after ~2 minutes: post anyway; LinkedIn shows it once processing finishes.
}

async function uploadVideo(post, owner, media) {
  const buffer = await readMediaFile(media);
  const init = await api(post.access_token, 'POST', '/videos?action=initializeUpload', {
    initializeUploadRequest: { owner, fileSizeBytes: buffer.length, uploadCaptions: false, uploadThumbnail: false },
  }, 'video upload');
  const { video, uploadToken, uploadInstructions } = init.value;
  // Big files come back split into parts (~4 MB each); every part's ETag goes into finalize.
  const partIds = [];
  for (const part of uploadInstructions) {
    const res = await fetch(part.uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: buffer.subarray(part.firstByte, part.lastByte + 1),
    });
    if (!res.ok) throw new Error(`LinkedIn video upload failed (${res.status}): ${await res.text()}`);
    partIds.push(res.headers.get('etag'));
  }
  await api(post.access_token, 'POST', '/videos?action=finalizeUpload', {
    finalizeUploadRequest: { video, uploadToken: uploadToken || '', uploadedPartIds: partIds },
  }, 'video upload');
  await waitForVideo(post.access_token, video);
  return video;
}

// The post's `content` for its media, or undefined for a text post.
async function buildContent(post, owner) {
  const media = post.media || [];
  if (media.length === 0) return undefined;
  const videos = media.filter((m) => m.media_type === 'video');
  if (videos.length > 0) {
    if (media.length > 1) {
      throw new Error('LinkedIn posts take one video, or up to 20 images, not both: remove the extra media.');
    }
    return { media: { id: await uploadVideo(post, owner, videos[0]) } };
  }
  const images = [];
  for (const item of media.slice(0, MAX_IMAGES)) {
    const id = await uploadImage(post, owner, item);
    images.push(item.alt_text ? { id, altText: item.alt_text } : { id });
  }
  return images.length === 1 ? { media: images[0] } : { multiImage: { images } };
}

export async function publish(post) {
  const owner = `urn:li:person:${post.external_account_id}`;
  const content = await buildContent(post, owner);

  const res = await fetch(`${API}/posts`, {
    method: 'POST',
    headers: apiHeaders(post.access_token),
    body: JSON.stringify({
      author: owner,
      commentary: escapeLittleText(post.content),
      visibility: 'PUBLIC',
      distribution: {
        feedDistribution: 'MAIN_FEED',
        targetEntities: [],
        thirdPartyDistributionChannels: [],
      },
      ...(content ? { content } : {}),
      lifecycleState: 'PUBLISHED',
      isReshareDisabledByAuthor: false,
    }),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`LinkedIn post failed (${res.status}): ${body}`);
  }
  // LinkedIn's Posts API returns 201 with the new post's URN in a response header, not the body.
  return res.headers.get('x-restli-id') || res.headers.get('x-linkedin-id') || null;
}
