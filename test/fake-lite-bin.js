#!/usr/bin/env node
// The fake lite of fake-lite.js as an executable, for the tests of a lite
// launched by Shakerland. It takes the flags Shakerland passes to lite
// (`--ssm`, `--web-port <port>`, `-C <config dir>`), writes its screenshots
// into its working folder as lite does, and exits on POST /api/quit. With
// `--version`, like lite, it prints its version (the fake lite's, 1.15.4) on
// stdout, a log line on stderr, and exits without starting.
//
// Test knobs, from the environment:
//   FAKE_LITE_LOG          a file to append one JSON line to at start:
//                          { pid, argv, cwd }
//   FAKE_LITE_BOOT_MS      how long ping reports emu.frames 0 (default 0)
//   FAKE_LITE_DIE_ON_SCRIPT  exit with status 3 when the N-th CSL is posted,
//                          after printing a last line on stderr
//   FAKE_LITE_NO_START     print a line on stderr and exit with status 2 at once
//   FAKE_LITE_STALL_AT     a SHAKER code (e.g. 0003): a script stalls there,
//                          running until it is stopped

const fs = require('fs');
const { startFakeLite } = require('./fake-lite');

function flag(name) {
  const at = process.argv.indexOf(name);
  return at === -1 ? null : process.argv[at + 1];
}

async function main() {
  const env = process.env;
  if (process.argv.includes('--version')) {
    console.error('[INFO ] fake lite: config read');
    console.log('1.15.4');
    process.exit(0);
  }
  if (env.FAKE_LITE_LOG) {
    fs.appendFileSync(env.FAKE_LITE_LOG, `${JSON.stringify({ pid: process.pid, argv: process.argv.slice(2), cwd: process.cwd() })}\n`);
  }
  console.log('fake lite: starting');
  if (env.FAKE_LITE_NO_START) {
    console.error('fake lite: cannot open the display');
    process.exit(2);
  }
  if (!process.argv.includes('--ssm')) {
    console.error('fake lite: --ssm missing');
    process.exit(2);
  }
  const port = Number(flag('--web-port'));
  if (!port) {
    console.error('fake lite: --web-port missing');
    process.exit(2);
  }
  const dieOn = Number(env.FAKE_LITE_DIE_ON_SCRIPT || 0);
  const stallAt = env.FAKE_LITE_STALL_AT;
  let scripts = 0;
  await startFakeLite({
    dir: process.cwd(),
    port,
    bootMs: Number(env.FAKE_LITE_BOOT_MS || 0),
    onQuit: () => process.exit(0),
    playCodes: (codes) => (stallAt && codes.includes(stallAt) ? [...codes.slice(0, codes.indexOf(stallAt)), 'stall'] : codes),
    onScript: () => {
      scripts++;
      if (scripts === dieOn) {
        console.error(`fake lite: segmentation fault in script ${scripts}`);
        process.exit(3);
      }
    },
  });
  console.log(`fake lite: web server on port ${port}`);
}

main();
