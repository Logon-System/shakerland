// The `ssm` event as amspirit lite publishes it (src/doc/web_server_api.md,
// "`ssm` payload"): Shakerland keeps the screenshots, and ignores the pairs
// that wrote none.

const test = require('node:test');
const assert = require('node:assert/strict');
const { readSsmPayload } = require('../lib/ssm-event');

test('a pair that wrote a screenshot gives its code, CRTC type and file', () => {
  const data = JSON.stringify({
    code: '02E3', crtc: 2, ticks: 85400000,
    screenshot: '/abs/AMSPIRIT_2_02E3.png', snapshot: null,
  });
  assert.deepEqual(readSsmPayload(data), { code: '02E3', crtc: 2, file: '/abs/AMSPIRIT_2_02E3.png' });
});

test('a pair that wrote no screenshot (reserved code, snapshot only, failed write) is no screenshot', () => {
  for (const [code, snapshot] of [['0000', null], ['FFFF', '/abs/x.sna']]) {
    const data = JSON.stringify({ code, crtc: 0, ticks: 1, screenshot: null, snapshot });
    assert.equal(readSsmPayload(data), null);
  }
});
