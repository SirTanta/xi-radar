// Smoke test of the PACKED app: builds dist/app.asar, drops it into a throwaway Electron runtime, runs --app-version and --smoke.
//   XIR_RUNTIME=<folder with an Electron exe and resources/>  node scripts/smoke.js
// The runtime is overwritten (resources/app.asar), so never point it at the installed app in C:\FFXI Forever.
const fs = require('fs'), path = require('path'), os = require('os');
const { spawnSync } = require('child_process');
const asar = require('@electron/asar');

const root = path.join(__dirname, '..');
const runtime = process.env.XIR_RUNTIME || path.join(root, 'node_modules', 'electron', 'dist');
if (/ffxi forever/i.test(path.resolve(runtime))) { console.error('refusing to use the installed app as the test runtime'); process.exit(2); }
const exe = ['XI AP Radar.exe', 'XI Radar.exe', 'electron.exe', 'electron'].map((n) => path.join(runtime, n)).find((p) => fs.existsSync(p));
if (!exe) { console.error('no Electron runtime found in ' + runtime + ' (set XIR_RUNTIME)'); process.exit(2); }

(async () => {
  fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
  const out = path.join(root, 'dist', 'app.asar');
  await asar.createPackage(path.join(root, 'src'), out);
  console.log('packed', out, fs.statSync(out).size, 'bytes');
  fs.mkdirSync(path.join(runtime, 'resources'), { recursive: true });
  fs.copyFileSync(out, path.join(runtime, 'resources', 'app.asar'));

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'xi-smoke-'));
  const v = spawnSync(exe, ['--app-version', '--out=' + path.join(tmp, 'version.txt')], { timeout: 30000 });
  const ver = fs.existsSync(path.join(tmp, 'version.txt')) ? fs.readFileSync(path.join(tmp, 'version.txt'), 'utf8') : '(no output)';
  console.log('version:', ver, 'exit', v.status);
  if (v.status !== 0 || !/^XI AP Radar \d+\.\d+\.\d+/.test(ver)) process.exit(1);

  const res = path.join(tmp, 'smoke.json');
  const r = spawnSync(exe, ['--smoke=' + res, '--data-dir=' + path.join(tmp, 'data')], { timeout: 60000 });
  const body = fs.existsSync(res) ? fs.readFileSync(res, 'utf8') : '(no result file)';
  console.log('smoke exit', r.status, body);
  process.exit(r.status === 0 && /"ok": true/.test(body) ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
