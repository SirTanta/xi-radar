// Auto update: ask GitHub for a newer release that carries app.asar, download it, check it, and swap it in
// after the radar has closed (the running app holds its own app.asar, and the radar is never restarted over the game).
// Only the app code is updated: the Electron runtime and the map packs come from the full zips.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');

const REPO = 'SirTanta/xi-radar';
const RELEASES = 'https://api.github.com/repos/' + REPO + '/releases?per_page=20';
const DOWNLOADS = 'https://github.com/' + REPO + '/releases/download/';
const MAX_BYTES = 50 * 1024 * 1024;

// "v1.2.0-test4" -> [1,2,0,4]; a final release sorts after its test builds. null when it is not a version.
function parseVersion(v) {
  const m = /^v?(\d+)\.(\d+)\.(\d+)(?:-test(\d+))?$/.exec(String(v || ''));
  return m ? [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? Infinity : Number(m[4])] : null;
}
function isNewer(a, b) {
  const x = parseVersion(a), y = parseVersion(b);
  if (!x || !y) return false;
  for (let i = 0; i < 4; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}
// the newest release above `current` with an app.asar that GitHub lists a SHA-256 for
function pickUpdate(releases, current) {
  let best = null;
  for (const r of Array.isArray(releases) ? releases : []) {
    if (!r || r.draft || !isNewer(r.tag_name, best ? best.version : current)) continue;
    const a = (r.assets || []).find((x) => x && x.name === 'app.asar');
    const digest = a && /^sha256:([0-9a-f]{64})$/.exec(a.digest || '');
    if (!digest || !String(a.browser_download_url).startsWith(DOWNLOADS) || !(a.size > 0 && a.size <= MAX_BYTES)) continue;
    best = { version: String(r.tag_name).replace(/^v/, ''), url: a.browser_download_url, sha256: digest[1], size: a.size };
  }
  return best;
}
async function check(fetchFn, current) {
  const res = await fetchFn(RELEASES, { headers: { 'User-Agent': 'XI-Radar', Accept: 'application/vnd.github+json' } });
  if (!res.ok) throw new Error('GitHub answered ' + res.status);
  return pickUpdate(await res.json(), current);
}
// fsys is Electron's original-fs inside the app, so that .asar paths are treated as plain files
async function download(fetchFn, up, dir, fsys = fs) {
  const res = await fetchFn(up.url, { headers: { 'User-Agent': 'XI-Radar' } });
  if (!res.ok) throw new Error('Download failed: ' + res.status);
  const data = Buffer.from(await res.arrayBuffer());
  if (data.length !== up.size || crypto.createHash('sha256').update(data).digest('hex') !== up.sha256) throw new Error('The download does not match the release (damaged or changed). Nothing was installed.');
  fsys.mkdirSync(dir, { recursive: true });
  const staged = path.join(dir, 'update-' + up.version + '.bin');
  fsys.writeFileSync(staged, data);
  return staged;
}
// Runs after the radar has gone: wait for it to exit, keep the old file as .bak, copy the new one in.
// A file that cannot be replaced yet (still held) is tried again for half a minute.
const SWAP = `
process.noAsar = true;
const fs = require('fs'), e = process.env, t = e.XIR_TARGET, n = e.XIR_STAGED;
const alive = () => { try { process.kill(Number(e.XIR_PID), 0); return true; } catch (x) { return false; } };
let tries = 0;
(function step() {
  if (++tries > 240) return;
  if (alive()) return void setTimeout(step, 500);
  try { fs.copyFileSync(t, t + '.bak'); fs.copyFileSync(n, t); fs.unlinkSync(n); } catch (x) { setTimeout(step, 500); }
})();
`;
// The radar's own program runs the swap as plain Node, detached so it outlives the radar.
function applyAfterExit(pid, target, staged) {
  const env = Object.assign({}, process.env, { ELECTRON_RUN_AS_NODE: '1', XIR_PID: String(pid), XIR_TARGET: target, XIR_STAGED: staged });
  spawn(process.execPath, ['-e', SWAP], { env, detached: true, stdio: 'ignore', windowsHide: true }).unref();
}
module.exports = { parseVersion, isNewer, pickUpdate, check, download, SWAP, applyAfterExit };
