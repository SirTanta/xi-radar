const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const fs = require('fs'), os = require('os'), path = require('path');
const u = require('../src/update.js');

const asset = (v, extra) => Object.assign({ name: 'app.asar', size: 3, digest: 'sha256:' + 'a'.repeat(64), browser_download_url: 'https://github.com/SirTanta/xi-radar/releases/download/v' + v + '/app.asar' }, extra);
const rel = (v, extra) => ({ tag_name: 'v' + v, assets: [asset(v, extra)] });

test('versions compare, with a final release above its test builds', () => {
  assert.ok(u.isNewer('v1.2.0-test10', '1.2.0-test4'));
  assert.ok(u.isNewer('1.2.0', '1.2.0-test10'));
  assert.ok(!u.isNewer('1.2.0-test4', '1.2.0-test4'));
  assert.ok(!u.isNewer('junk', '1.0.0'));
});

test('picks the newest release that has a checkable app.asar from this repo', () => {
  const list = [rel('1.2.0-test5'), rel('1.2.0-test6'), rel('1.2.0-test7', { digest: null }), rel('1.2.0-test8', { browser_download_url: 'https://example.com/app.asar' }), { tag_name: 'v1.2.0-test9', assets: [] }];
  assert.strictEqual(u.pickUpdate(list, '1.2.0-test4').version, '1.2.0-test6');
  assert.strictEqual(u.pickUpdate(list, '1.2.0-test6'), null);
});

test('a download is kept only when size and SHA-256 match', async () => {
  const body = Buffer.from('new');
  const fetchFn = async () => ({ ok: true, arrayBuffer: async () => body });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xir-up-'));
  const good = { version: '9.0.0', url: 'x', size: 3, sha256: crypto.createHash('sha256').update(body).digest('hex') };
  assert.strictEqual(fs.readFileSync(await u.download(fetchFn, good, dir), 'utf8'), 'new');
  await assert.rejects(u.download(fetchFn, Object.assign({}, good, { sha256: 'b'.repeat(64) }), dir), /does not match/);
});

test('the swap helper waits, then replaces the file and keeps a backup', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "xir swap o'k "));
  const target = path.join(dir, 'app.asar'), staged = path.join(dir, 'update.bin');
  fs.writeFileSync(target, 'old'); fs.writeFileSync(staged, 'new');
  const r = require('child_process').spawnSync(process.execPath, ['-e', u.SWAP], { env: Object.assign({}, process.env, { XIR_PID: '999999999', XIR_TARGET: target, XIR_STAGED: staged }), timeout: 20000 });
  assert.strictEqual(r.status, 0);
  assert.deepStrictEqual([fs.readFileSync(target, 'utf8'), fs.readFileSync(target + '.bak', 'utf8'), fs.existsSync(staged)], ['new', 'old', false]);
});
