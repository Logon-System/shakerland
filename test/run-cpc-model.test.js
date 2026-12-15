// The CPC model of a Menu snapshot: lite (1.17+) refuses a CRTC type the
// current model cannot carry, so the head a Run plays selects the model before
// the CRTC type: a 6128+ for CRTC 3, a 6128 for the others.

const test = require('node:test');
const assert = require('node:assert/strict');

const { playRun } = require('./play-run');

test('a Run on CRTC 3 then CRTC 4 takes each Menu snapshot on a model that carries the CRTC type', async () => {
  const { events, shots } = await playRun({ tests: ['B1'], crtcs: [3, 4] });
  assert.deepEqual(events.at(-1), { type: 'run-ended', run: 'amspirit/dev', status: 'done' });
  assert.deepEqual([...new Set(shots.map((e) => e.crtc))], [3, 4]);
});
