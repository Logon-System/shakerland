// The Test slice cutter on small worked CSLs. The real corpus is checked in
// data.test.js.

const test = require('node:test');
const assert = require('node:assert/strict');
const { cutTestSlices, renderTestSlice } = require('../lib/test-slices');

const MODULE_CSL = [
  ';',
  '; Execution du module SHAKE27B',
  'csl_version 1.0',
  'crtc_select 0',
  'reset',
  'wait 3000000',
  "disk_insert 'shaker27.dsk'",
  'key_delay 70000 70000 400000',
  `key_output 'RUN"SHAKE27B"\\(RET)'`,
  'wait 10000000',
  ';',
  '; Test 1',
  "key_output '1'",
  'wait_ssm 0x00FA',
  "key_output ' '",
  'wait_ssm 0x00fc',
  "key_output ' '",
  '; retour au menu',
  ';',
  "key_output 'Y'\t; option",
  'wait 300000',
  "key_output '1'",
  'wait_ssm 0x0111',
  "key_output ' '",
  '',
  "key_output '9'",
  'wait_ssm 0x0200',
  "key_output ' '",
  "key_output ' '",
  ';',
  "csl_load 'SHAKER-B-1'",
].join('\r\n');

const CODES = new Map([['00FA', 'B1'], ['00FC', 'B1'], ['0111', 'B1'], ['0200', 'B9']]);

test('the head runs up to the SHAKER menu and holds no Test', () => {
  const { head } = cutTestSlices(MODULE_CSL, CODES);
  assert.deepEqual(head, MODULE_CSL.split('\r\n').slice(0, 10));
});

test('one Test slice per Test, from the menu to its last code and the keys back to the menu', () => {
  const { slices } = cutTestSlices(MODULE_CSL, CODES);
  assert.deepEqual(slices.map((s) => s.test), ['B1', 'B9']);
  assert.deepEqual(slices[0].codes, ['00FA', '00FC', '0111']);
  assert.deepEqual(slices[0].lines, [
    ';', '; Test 1', "key_output '1'", 'wait_ssm 0x00FA', "key_output ' '", 'wait_ssm 0x00fc',
    "key_output ' '", '; retour au menu', ';', "key_output 'Y'\t; option", 'wait 300000',
    "key_output '1'", 'wait_ssm 0x0111', "key_output ' '",
  ]);
  assert.deepEqual(slices[1].codes, ['0200']);
  assert.deepEqual(slices[1].lines, ['', "key_output '9'", 'wait_ssm 0x0200', "key_output ' '", "key_output ' '"]);
});

test('a rendered Test slice is a standalone CSL: csl_version and key_delay of the head, then the slice', () => {
  const { head, slices } = cutTestSlices(MODULE_CSL, CODES);
  assert.equal(
    renderTestSlice(head, slices[1]),
    ['csl_version 1.0', 'key_delay 70000 70000 400000', '', "key_output '9'", 'wait_ssm 0x0200',
      "key_output ' '", "key_output ' '", ''].join('\n'),
  );
});

test('a Test met in two places gets one slice made of both parts, each from the menu back to it', () => {
  const csl = [
    `key_output 'RUN"SHAKE27B"\\(RET)'`, 'wait 10000000',
    '; 1A', "key_output 'O'", 'wait_ssm 0x01E6', "key_output ' '",
    '; other', "key_output 'S'", 'wait_ssm 0x0216', "key_output ' '",
    '; 1B', "key_output 'O'", 'wait_ssm 0x01E7', "key_output ' '",
    "csl_load 'SHAKER-B-2'",
  ].join('\n');
  const codes = new Map([['01E6', 'BO'], ['01E7', 'BO'], ['0216', 'BS']]);
  const { slices } = cutTestSlices(csl, codes);
  assert.deepEqual(slices.map((s) => [s.test, s.codes]), [['BO', ['01E6', '01E7']], ['BS', ['0216']]]);
  assert.deepEqual(slices[0].lines, [
    '; 1A', "key_output 'O'", 'wait_ssm 0x01E6', "key_output ' '",
    '; 1B', "key_output 'O'", 'wait_ssm 0x01E7', "key_output ' '",
  ]);
});

test('a code missing from the Test data stays in its slice and is reported', () => {
  const csl = [
    `key_output 'RUN"SHAKE27A"\\(RET)'`, 'wait 10000000',
    "key_output 'P'", 'wait_ssm 0x00AE', "key_output ' '", 'wait_ssm 0x039C ; spec crt 1',
    ';', "cls_load 'SHAKER-A-2'",
  ].join('\n');
  const { slices, unknownCodes } = cutTestSlices(csl, new Map([['00AE', 'AP']]));
  assert.deepEqual(unknownCodes, ['039C']);
  assert.deepEqual(slices, [{
    test: 'AP', codes: ['00AE', '039C'],
    lines: ["key_output 'P'", 'wait_ssm 0x00AE', "key_output ' '", 'wait_ssm 0x039C ; spec crt 1'],
  }]);
});
