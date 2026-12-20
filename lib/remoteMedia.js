import http from 'node:http';
import https from 'node:https';
import dns from 'node:dns';
import net from 'node:net';
import crypto from 'node:crypto';
import { saveMedia } from './storage.js';

// Downloads an image or video from a public link and stores it like an upload. Lets callers that
// can't send a file (the MCP connector in Claude.ai/ChatGPT, simple scripts) attach media by URL:
// POST /api/v1/posts { media_urls: [...] }.
//
// The server fetches a URL the caller chose, so it must not become a way to reach the server's own
// network: only http(s), and every address the host resolves to (checked at connect time, inside
// the socket's own DNS lookup, so a rebinding DNS answer can't slip past) must be public. Redirects
// are followed by hand, each hop checked the same way. REMOTE_MEDIA_ALLOW_PRIVATE=true lifts the
// address check, for a self-hoster whose images live on their LAN (and for the test suite).

export const MAX_REMOTE_BYTES = 200 * 1024 * 1024; // same ceiling as multer uploads
const TIMEOUT_MS = 60_000;
const MAX_REDIRECTS = 3;

const EXT_BY_TYPE = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'video/mp4': '.mp4',
  'video/quicktime': '.mov',
  'video/webm': '.webm',
};
const TYPE_BY_EXT = Object.fromEntries(Object.entries(EXT_BY_TYPE).map(([t, e]) => [e, t]));
TYPE_BY_EXT['.jpeg'] = 'image/jpeg';

export class RemoteMediaError extends Error {
  constructor(message) {
    super(message);
    this.status = 400;
  }
}

function allowPrivate() {
  return process.env.REMOTE_MEDIA_ALLOW_PRIVATE === 'true';
}

export function isPublicAddress(ip) {
  const v = net.isIP(ip);
  if (v === 4) {
    const [a, b] = ip.split('.').map(Number);
    if (a === 0 || a === 10 || a === 127) return false;
    if (a === 100 && b >= 64 && b <= 127) return false; // carrier-grade NAT
    if (a === 169 && b === 254) return false; // link-local, incl. cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && b === 168) return false;
    if (a === 192 && b === 0) return false;
    if (a === 198 && (b === 18 || b === 19)) return false;
    if (a >= 224) return false; // multicast + reserved
    return true;
  }
  if (v === 6) {
    const s = ip.toLowerCase();
    if (s === '::' || s === '::1') return false;
    const mapped = s.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPublicAddress(mapped[1]);
    if (/^f[cd]/.test(s)) return false; // unique local
    if (/^fe[89ab]/.test(s)) return false; // link-local
    if (/^ff/.test(s)) return false; // multicast
    return true;
  }
  return false;
}

// dns.lookup with every answer checked; used as the socket's lookup so the address connected to is
// the address checked.
function guardedLookup(hostname, options, callback) {
  dns.lookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err);
    if (!allowPrivate() && addresses.some((a) => !isPublicAddress(a.address))) {
      return callback(new RemoteMediaError(`${hostname} is not a public address`));
    }
    if (options.all) return callback(null, addresses);
    callback(null, addresses[0].address, addresses[0].family);
  });
}

// Share links people actually paste, turned into the direct file.
export function directDownloadUrl(raw) {
  const u = new URL(raw);
  if (u.hostname === 'drive.google.com') {
    const id = u.pathname.match(/\/file\/d\/([^/]+)/)?.[1] || u.searchParams.get('id');
    if (id) return `https://drive.google.com/uc?export=download&id=${encodeURIComponent(id)}`;
  }
  if (u.hostname === 'www.dropbox.com' || u.hostname === 'dropbox.com') {
    u.searchParams.delete('dl');
    u.searchParams.set('raw', '1');
    return u.toString();
  }
  return u.toString();
}

function request(url) {
  return new Promise((resolve, reject) => {
    let u;
    try {
      u = new URL(url);
    } catch {
      return reject(new RemoteMediaError(`not a valid URL: ${url}`));
    }
    if (u.protocol !== 'https:' && u.protocol !== 'http:') {
      return reject(new RemoteMediaError(`only http and https links are allowed: ${url}`));
    }
    if (net.isIP(u.hostname.replace(/^\[|\]$/g, '')) && !allowPrivate() && !isPublicAddress(u.hostname.replace(/^\[|\]$/g, ''))) {
      return reject(new RemoteMediaError(`${u.hostname} is not a public address`));
    }
    const lib = u.protocol === 'https:' ? https : http;
    const req = lib.get(
      u,
      { lookup: guardedLookup, timeout: TIMEOUT_MS, headers: { 'User-Agent': 'Postfalcon media fetch', Accept: 'image/*,video/*' } },
      resolve
    );
    req.on('timeout', () => req.destroy(new RemoteMediaError(`timed out downloading ${url}`)));
    req.on('error', (err) =>
      reject(err instanceof RemoteMediaError ? err : new RemoteMediaError(`couldn't download ${url}: ${err.message}`))
    );
  });
}

function readBody(res, url) {
  return new Promise((resolve, reject) => {
    const declared = Number(res.headers['content-length']);
    if (declared > MAX_REMOTE_BYTES) {
      res.destroy();
      return reject(new RemoteMediaError(`${url} is larger than 200MB`));
    }
    const chunks = [];
    let size = 0;
    res.on('data', (c) => {
      size += c.length;
      if (size > MAX_REMOTE_BYTES) {
        res.destroy();
        reject(new RemoteMediaError(`${url} is larger than 200MB`));
        return;
      }
      chunks.push(c);
    });
    res.on('end', () => resolve(Buffer.concat(chunks)));
    res.on('error', (err) => reject(new RemoteMediaError(`couldn't download ${url}: ${err.message}`)));
  });
}

function mediaType(contentType, url) {
  const t = String(contentType || '').split(';')[0].trim().toLowerCase();
  if (EXT_BY_TYPE[t]) return t;
  // Some hosts (Drive, S3 buckets) send application/octet-stream: fall back to the extension.
  if (!t || t === 'application/octet-stream' || t === 'binary/octet-stream') {
    const ext = (new URL(url).pathname.match(/\.[a-z0-9]+$/i)?.[0] || '').toLowerCase();
    if (TYPE_BY_EXT[ext]) return TYPE_BY_EXT[ext];
  }
  return null;
}

// -> { filename, mimetype } of the stored file. Throws RemoteMediaError (status 400) with a message
// fit to show the caller.
export async function fetchRemoteMedia(rawUrl) {
  let url = directDownloadUrl(rawUrl);
  for (let hop = 0; ; hop++) {
    const res = await request(url);
    if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
      res.resume();
      if (hop >= MAX_REDIRECTS) throw new RemoteMediaError(`too many redirects for ${rawUrl}`);
      url = new URL(res.headers.location, url).toString();
      continue;
    }
    if (res.statusCode !== 200) {
      res.resume();
      throw new RemoteMediaError(`${rawUrl} answered ${res.statusCode}, check the link is public`);
    }
    const type = mediaType(res.headers['content-type'], url);
    if (!type) {
      res.resume();
      throw new RemoteMediaError(
        `${rawUrl} isn't an image or video (got ${res.headers['content-type'] || 'no type'}). Use a direct link to the file, not a web page`
      );
    }
    const buffer = await readBody(res, rawUrl);
    if (buffer.length === 0) throw new RemoteMediaError(`${rawUrl} is empty`);
    const filename = `${crypto.randomUUID()}${EXT_BY_TYPE[type]}`;
    await saveMedia(filename, buffer, type);
    return { filename, mimetype: type };
  }
}
