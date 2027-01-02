// The Arch versions of the arch list (data/archs.json) as the results page
// names them: their key, and the ones checked when the URL names none.

const test = require('node:test');
const assert = require('node:assert/strict');
const { archKey, defaultArchKeys } = require('../public/js/archs');

test('An Arch version is keyed by its id and version', () => {
  assert.equal(archKey({ id: 'amspirit', version: 'lite-1.19' }), 'amspirit_lite-1.19');
});

test('Default Arch versions: those marked defaultChecked, in list order', () => {
  const archs = [
    { id: 'cpc', version: 'CPC', defaultChecked: true },
    { id: 'amspirit', version: '0.953' },
    { id: 'amspirit', version: 'lite-1.19', defaultChecked: true },
    { id: 'amspirit', version: 'lite-1.20' },
    { id: 'cpcse', version: '0.17.0', defaultChecked: true },
  ];
  assert.deepEqual(defaultArchKeys(archs), ['cpc_CPC', 'amspirit_lite-1.19', 'cpcse_0.17.0']);
});

// Which versions are checked is a choice made in the data: only what the results
// page needs is tested, so that a new version in the list does not break it.
test('The arch list checks Real Hardware and at least one emulator by default', () => {
  const checked = require('../data/archs.json').filter((a) => a.defaultChecked);
  assert.ok(checked.some((a) => !a.isEmulator), 'no Real Hardware checked');
  assert.ok(checked.some((a) => a.isEmulator), 'no emulator checked');
});
