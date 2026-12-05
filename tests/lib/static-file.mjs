/**
 * The file a QA harness's static server sends for a request path.
 *
 * Every harness in tests/ serves a built app from 127.0.0.1 with a tiny HTTP
 * server, and every one of them used to do `join(DIST, req.url)`: a raw
 * `GET /../../anything` (curl --path-as-is, or any local process) read files
 * outside the build. This keeps the response inside `root` and otherwise
 * behaves as before: a file that exists is served, and anything else (a
 * client-side route, a missing asset) gets `index.html`.
 *
 * Contained, not merely normalised: `..`, absolute and drive-letter paths, NUL
 * bytes and undecodable escapes fall back to index.html, and the real path is
 * checked again after symlinks and junctions are resolved.
 */
import { realpathSync, statSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';

/**
 * @param {string} root directory being served
 * @param {string} requestPath `req.url` (a query string is ignored)
 * @returns {string} an existing file inside `root`, or `root/index.html`
 */
export function staticFile(root, requestPath) {
  const base = realpathSync(resolve(root));
  const index = join(base, 'index.html');

  let path;
  try {
    path = decodeURIComponent(String(requestPath ?? '/').split('?')[0]);
  } catch {
    return index;
  }
  if (path.includes('\0') || /^[a-zA-Z]:/.test(path.replace(/^[/\\]+/, ''))) return index;

  const candidate = resolve(base, '.' + sep + path.replace(/^[/\\]+/, ''));
  if (!candidate.startsWith(base + sep) || extname(candidate) === '') return index;

  let real;
  try {
    real = realpathSync(candidate);
  } catch {
    return index;
  }
  if (!real.startsWith(base + sep) || !statSync(real).isFile()) return index;
  return real;
}
