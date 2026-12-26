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

test('The arch list checks Real Hardware, Amspirit lite 1.19.1 and CPC-SE by default', () => {
  assert.deepEqual(defaultArchKeys(require('../data/archs.json')),
    ['cpc_CPC', 'amspirit_lite-1.19.1', 'cpcse_0.17.0']);
});
