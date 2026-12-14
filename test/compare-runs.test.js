// Run choices offered by /compare: any two runs can be compared, whatever
// their Arch (PictureBank shots share their names).

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');

const { runAOptions, runBGroups } = require(path.join(__dirname, '..', 'public', 'js', 'compare-runs.js'));

const RUNS = ['amspirit/0.953', 'amspirit/lite', 'cpcec/20220806', 'winape/2.0b3'];

test('Run A offers every run, including Archs with a single version', () => {
  assert.deepEqual(runAOptions(RUNS), ['amspirit/0.953', 'amspirit/lite', 'cpcec/20220806', 'winape/2.0b3']);
});

test('Run A offers nothing when there is only one run to compare', () => {
  assert.deepEqual(runAOptions(['winape/2.0b3']), []);
});

test('Run B offers every other run, grouped by Arch, Run A\'s Arch first', () => {
  assert.deepEqual(runBGroups(RUNS, 'winape/2.0b3'), [
    { arch: 'amspirit', runs: ['amspirit/0.953', 'amspirit/lite'] },
    { arch: 'cpcec', runs: ['cpcec/20220806'] },
  ]);
  assert.deepEqual(runBGroups(RUNS, 'amspirit/lite'), [
    { arch: 'amspirit', runs: ['amspirit/0.953'] },
    { arch: 'cpcec', runs: ['cpcec/20220806'] },
    { arch: 'winape', runs: ['winape/2.0b3'] },
  ]);
  assert.deepEqual(runBGroups([...RUNS, 'winape/2.1'], 'winape/2.0b3'), [
    { arch: 'winape', runs: ['winape/2.1'] },
    { arch: 'amspirit', runs: ['amspirit/0.953', 'amspirit/lite'] },
    { arch: 'cpcec', runs: ['cpcec/20220806'] },
  ]);
});

test('Run B groups a flat run name under itself', () => {
  assert.deepEqual(runBGroups(['adhoc', 'cpcec/20220806'], 'cpcec/20220806'), [
    { arch: 'adhoc', runs: ['adhoc'] },
  ]);
});
