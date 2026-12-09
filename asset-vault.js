/**
 * Roco Asset Vault Client (Plan B: Cloudflare Worker + AES-256-GCM .rkbin + Persistent Ciphertext Cache)
 *
 * - In local dev (DEPLOY_CONFIG.workerBaseUrl === ''), loads normal local URLs transparently.
 * - In production (GitHub Pages -> Cloudflare Worker), obtains a short-lived signed session
 *   token + session-masked AES-256-GCM key in memory, fetches encrypted `.rkbin` binaries
 *   (with persistent CacheStorage caching of CIPHERTEXT ONLY, never plaintext .glb!),
 *   and decrypts them directly into ArrayBuffers for Three.js GLTFLoader.parseAsync().
 */
import { DEPLOY_CONFIG } from './deploy-config.js?v=2';

const MAGIC_0 = 0x52; // 'R'
const MAGIC_1 = 0x4b; // 'K'
const MAGIC_2 = 0x33; // '3'
const MAGIC_3 = 0x44; // 'D'
const FORMAT_VER = 0x01;
const CACHE_NAME = 'roco-vault-enc-v1';

let sessionState = null; // { token, expMs, cryptoKey }
let sessionPromise = null;
let cacheHandlePromise = null;

export function isVaultEnabled() {
  return Boolean(DEPLOY_CONFIG.workerBaseUrl && DEPLOY_CONFIG.workerBaseUrl.trim());
}

function getWorkerBase() {
  return DEPLOY_CONFIG.workerBaseUrl.trim().replace(/\/+$/, '');
}

function getVaultCache() {
  if (typeof caches === 'undefined') return Promise.resolve(null);
  if (!cacheHandlePromise) {
    cacheHandlePromise = caches.open(CACHE_NAME).catch(() => null);
  }
  return cacheHandlePromise;
}

function cacheKeyFor(cleanPath) {
  return `https://roco-vault-cache.local/${cleanPath}`;
}

async function readCachedBuffer(cleanPath) {
  try {
    const cache = await getVaultCache();
    if (!cache) return null;
    const hit = await cache.match(cacheKeyFor(cleanPath));
    if (!hit) return null;
    return await hit.arrayBuffer();
  } catch {
    return null;
  }
}

async function writeCachedBuffer(cleanPath, arrayBuffer, contentType = 'application/octet-stream') {
  try {
    const cache = await getVaultCache();
    if (!cache) return;
    await cache.put(
      cacheKeyFor(cleanPath),
      new Response(arrayBuffer.slice(0), {
        status: 200,
        headers: { 'Content-Type': contentType },
      })
    );
  } catch {
    // Ignore quota or private-mode errors
  }
}

function base64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function ensureSession() {
  const now = Date.now();
  if (sessionState && sessionState.expMs - now > 60_000) {
    return sessionState;
  }
  if (sessionPromise) return sessionPromise;

  sessionPromise = (async () => {
    const res = await fetch(`${getWorkerBase()}/api/session`, {
      method: 'GET',
      mode: 'cors',
      credentials: 'omit',
    });
    if (!res.ok) {
      throw new Error(`Vault session failed (${res.status})`);
    }
    const data = await res.json();
    // Unmask 32-byte AES-256 key in memory using SHA-256(token)
    const tokBytes = new TextEncoder().encode(data.token);
    const maskHash = new Uint8Array(await crypto.subtle.digest('SHA-256', tokBytes));
    const maskedKey = base64ToBytes(data.k);
    if (maskedKey.length !== 32) throw new Error('Invalid vault key length');
    const rawKey = new Uint8Array(32);
    for (let i = 0; i < 32; i++) rawKey[i] = maskedKey[i] ^ maskHash[i];

    const cryptoKey = await crypto.subtle.importKey(
      'raw',
      rawKey,
      { name: 'AES-GCM' },
      false,
      ['decrypt']
    );
    rawKey.fill(0); // wipe raw key bytes immediately

    sessionState = {
      token: data.token,
      expMs: Number(data.expMs) || (Date.now() + 12 * 60_000),
      cryptoKey,
    };
    return sessionState;
  })();

  try {
    return await sessionPromise;
  } finally {
    sessionPromise = null;
  }
}

async function decryptRkbin(arrayBuffer, cryptoKey) {
  const bytes = new Uint8Array(arrayBuffer);
  if (
    bytes.length < 33 ||
    bytes[0] !== MAGIC_0 ||
    bytes[1] !== MAGIC_1 ||
    bytes[2] !== MAGIC_2 ||
    bytes[3] !== MAGIC_3 ||
    bytes[4] !== FORMAT_VER
  ) {
    throw new Error('Invalid .rkbin container');
  }
  const iv = bytes.subarray(5, 17);
  const cipherAndTag = bytes.subarray(17);
  return crypto.subtle.decrypt({ name: 'AES-GCM', iv }, cryptoKey, cipherAndTag);
}

async function fetchWithProgress(url, onProgress) {
  const res = await fetch(url, { mode: 'cors', credentials: 'omit' });
  if (!res.ok) throw new Error(`Vault fetch ${res.status}: ${url}`);
  const total = Number(res.headers.get('content-length') || 0);
  if (!onProgress || !res.body || !total) {
    const buf = await res.arrayBuffer();
    if (onProgress) onProgress(buf.byteLength, buf.byteLength);
    return buf;
  }
  const reader = res.body.getReader();
  const chunks = [];
  let loaded = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.byteLength;
    onProgress(loaded, total);
  }
  const merged = new Uint8Array(loaded);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.byteLength;
  }
  return merged.buffer;
}

/**
 * Resolve a non-GLB asset URL (JSON / PNG texture) for either local dev or Worker vault.
 */
export async function resolveVaultUrl(vaultPath, localFallbackUrl) {
  if (!isVaultEnabled()) return localFallbackUrl;
  const sess = await ensureSession();
  const cleanPath = vaultPath.replace(/^\/+/, '');
  return `${getWorkerBase()}/api/asset/${cleanPath}?t=${encodeURIComponent(sess.token)}`;
}

/**
 * Fetch & parse a JSON asset (e.g. pet dump.json) with persistent CacheStorage support in prod.
 */
export async function fetchProtectedJson({ vaultPath, localUrl }) {
  if (!isVaultEnabled()) {
    const r = await fetch(localUrl);
    if (!r.ok) throw new Error(`JSON ${r.status}`);
    return r.json();
  }
  const sess = await ensureSession();
  const cleanPath = vaultPath.replace(/^\/+/, '');
  const cachedBuf = await readCachedBuffer(cleanPath);
  if (cachedBuf) {
    try {
      return JSON.parse(new TextDecoder().decode(cachedBuf));
    } catch {
      // Corrupt cache entry -> fall through to network
    }
  }
  const url = `${getWorkerBase()}/api/asset/${cleanPath}?t=${encodeURIComponent(sess.token)}`;
  const buf = await fetchWithProgress(url);
  writeCachedBuffer(cleanPath, buf, 'application/json; charset=utf-8');
  return JSON.parse(new TextDecoder().decode(buf));
}

async function fetchAndDecryptRkbin(vaultPath, onProgress) {
  const sess = await ensureSession();
  const cleanPath = vaultPath.replace(/^\/+/, '');

  // 1. Try persistent ciphertext cache (0 network latency on repeat visits!)
  const cachedEnc = await readCachedBuffer(cleanPath);
  if (cachedEnc) {
    try {
      if (onProgress) onProgress(cachedEnc.byteLength, cachedEnc.byteLength);
      return await decryptRkbin(cachedEnc, sess.cryptoKey);
    } catch {
      // Key rotated or stale entry -> re-fetch from Worker
    }
  }

  // 2. Fetch encrypted .rkbin from Cloudflare Worker -> cache ciphertext -> decrypt in memory
  const url = `${getWorkerBase()}/api/asset/${cleanPath}?t=${encodeURIComponent(sess.token)}`;
  const encBuf = await fetchWithProgress(url, onProgress);
  writeCachedBuffer(cleanPath, encBuf, 'application/octet-stream');
  return decryptRkbin(encBuf, sess.cryptoKey);
}

/**
 * Load & parse a GLB model either from local URL (dev) or encrypted .rkbin via Cloudflare Worker (prod).
 */
export async function loadProtectedGLB({ loader, vaultPath, localUrl, onProgress }) {
  if (!isVaultEnabled()) {
    return new Promise((resolve, reject) => {
      loader.load(
        localUrl,
        resolve,
        ev => {
          if (onProgress && ev && ev.total > 0) onProgress(ev.loaded, ev.total);
        },
        reject
      );
    });
  }

  const plainBuf = await fetchAndDecryptRkbin(vaultPath, onProgress);
  return loader.parseAsync(plainBuf, '');
}

/**
 * Fetch raw decrypted ArrayBuffer of a protected GLB (for caching in spirit-3d.js before parseAsync).
 */
export async function fetchProtectedGLBBuffer({ vaultPath, localUrl }) {
  if (!isVaultEnabled()) {
    const r = await fetch(localUrl);
    if (!r.ok) throw new Error(`GLB ${r.status}`);
    return r.arrayBuffer();
  }
  return fetchAndDecryptRkbin(vaultPath);
}
