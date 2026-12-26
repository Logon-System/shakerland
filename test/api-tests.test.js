// /api/tests serves the Test data the pages list: the public site (local
// tools off) leaves Unpublished Tests out, the local copy serves them all.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { createApp } = require(path.join(__dirname, '..', 'server.js'));

const onDisk = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'tests.json'), 'utf8'));
const MODULE_E = ['E1', 'E2', 'E3', 'E4', 'E5', 'E6', 'E7', 'E8', 'E9', 'E0', 'EU', 'EV', 'EJ'];

async function servedTests(localTools) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'shakerland-'));
  const server = createApp({ picturesDir: root, cacheRoot: root, localTools }).listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  try {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/api/tests`);
    assert.equal(res.status, 200);
    return await res.json();
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(root, { recursive: true, force: true });
  }
}

test('without local tools, /api/tests leaves out the Unpublished Tests and serves the others unchanged', async () => {
  const served = await servedTests(false);
  assert.ok(!served.some((t) => MODULE_E.includes(t.id)), 'a module E Test is served');
  assert.deepEqual(served, onDisk.filter((t) => !MODULE_E.includes(t.id)));
});

test('with local tools, /api/tests serves every Test, Unpublished Tests included', async () => {
  const served = await servedTests(true);
  assert.deepEqual(served, onDisk);
  assert.ok(MODULE_E.every((id) => served.some((t) => t.id === id)));
});
