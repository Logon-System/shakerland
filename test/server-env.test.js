// The options the server starts with, read from its environment.

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');

const { appOptionsFromEnv } = require(path.join(__dirname, '..', 'server.js'));

test('SHAKER_DSK names the SHAKER disk /run inserts', () => {
  const opts = appOptionsFromEnv({ SHAKER_DSK: '/disks/shaker27_wip.dsk' });
  assert.equal(opts.dskPath, '/disks/shaker27_wip.dsk');
});

test('without SHAKER_DSK, /run inserts the published disk', () => {
  const opts = appOptionsFromEnv({});
  assert.equal(opts.dskPath, path.join(__dirname, '..', 'public', 'Shaker_CSL', 'shaker27.dsk'));
});

test('a relative SHAKER_DSK is read from the repository root', () => {
  const opts = appOptionsFromEnv({ SHAKER_DSK: 'public/Shaker_CSL/shaker27.dsk' });
  assert.equal(opts.dskPath, path.join(__dirname, '..', 'public', 'Shaker_CSL', 'shaker27.dsk'));
});

test('with local tools on, a SHAKER disk that does not exist stops the server at startup', () => {
  assert.throws(
    () => appOptionsFromEnv({ SHAKERLAND_LOCAL_TOOLS: '1', SHAKER_DSK: '/nowhere/shaker27_wip.dsk' }),
    /SHAKER disk not found: \/nowhere\/shaker27_wip\.dsk/,
  );
});
