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
