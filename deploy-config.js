/**
 * Deployment configuration for Roco Boutique 3D Concept Shop.
 *
 * - Local development (127.0.0.1:8788): leave `workerBaseUrl` empty ('')
 *   to load local assets directly from server.py.
 * - GitHub Pages (Plan B): set `workerBaseUrl` to your deployed Cloudflare Worker URL,
 *   e.g. 'https://roco-vault.yourname.workers.dev' (no trailing slash).
 *   Zero keys or secrets ever go in this file!
 */
export const DEPLOY_CONFIG = {
  workerBaseUrl: 'https://roco-boutique-vault.nl1492.workers.dev',
};
