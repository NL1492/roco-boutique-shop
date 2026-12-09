/**
 * Roco Asset Vault Client (Plan B: Cloudflare Worker + AES-256-GCM .rkbin)
 *
 * - In local dev (DEPLOY_CONFIG.workerBaseUrl === ''), loads normal local URLs transparently.
 * - In production (GitHub Pages -> Cloudflare Worker), obtains a short-lived signed session
 *   token + session-masked AES-256-GCM key in memory, fetches encrypted `.rkbin` binaries,
 *   and decrypts them directly into ArrayBuffers for Three.js GLTFLoader.parseAsync().
 */
import { DEPLOY_CONFIG } from './deploy-config.js';

const MAGIC_0 = 0x52; // 'R'
const MAGIC_1 = 0x4b; // 'K'
const MAGIC_2 = 0x33; // '3'
const MAGIC_3 = 0x44; // 'D'
const FORMAT_VER = 0x01;

let sessionState = null; // { token, expMs, cryptoKey }
let sessionPromise = null;

export function isVaultEnabled() {
  return Boolean(DEPLOY_CONFIG.workerBaseUrl && DEPLOY_CONFIG.workerBaseUrl.trim());
}

function getWorkerBase() {
  return DEPLOY_CONFIG.workerBaseUrl.trim().replace(/\/+$/, '');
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
 * `vaultPath` example: "pets/<dir>/dump.json" or "pets/<dir>/forms/<asset>/tex/foo.png"
 */
export async function resolveVaultUrl(vaultPath, localFallbackUrl) {
  if (!isVaultEnabled()) return localFallbackUrl;
  const sess = await ensureSession();
  const cleanPath = vaultPath.replace(/^\/+/, '');
  return `${getWorkerBase()}/api/asset/${cleanPath}?t=${encodeURIComponent(sess.token)}`;
}

/**
 * Load & parse a GLB model either from local URL (dev) or encrypted .rkbin via Cloudflare Worker (prod).
 *
 * @param {object} opts
 * @param {import('./lib/GLTFLoader.js').GLTFLoader} opts.loader
 * @param {string} opts.vaultPath     Path inside R2/Private repo WITHOUT leading slash, ending in `.rkbin`
 * @param {string} opts.localUrl      Local development URL (ending in `.glb`)
 * @param {(loaded:number, total:number)=>void} [opts.onProgress]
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

  const sess = await ensureSession();
  const cleanPath = vaultPath.replace(/^\/+/, '');
  const url = `${getWorkerBase()}/api/asset/${cleanPath}?t=${encodeURIComponent(sess.token)}`;
  const encBuf = await fetchWithProgress(url, onProgress);
  const plainBuf = await decryptRkbin(encBuf, sess.cryptoKey);
  return loader.parseAsync(plainBuf, '');
}

/**
 * Fetch raw ArrayBuffer of a protected GLB (for caching in spirit-3d.js before parseAsync).
 */
export async function fetchProtectedGLBBuffer({ vaultPath, localUrl }) {
  if (!isVaultEnabled()) {
    const r = await fetch(localUrl);
    if (!r.ok) throw new Error(`GLB ${r.status}`);
    return r.arrayBuffer();
  }
  const sess = await ensureSession();
  const cleanPath = vaultPath.replace(/^\/+/, '');
  const url = `${getWorkerBase()}/api/asset/${cleanPath}?t=${encodeURIComponent(sess.token)}`;
  const encBuf = await fetchWithProgress(url);
  return decryptRkbin(encBuf, sess.cryptoKey);
}
