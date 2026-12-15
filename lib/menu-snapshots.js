// Menu snapshot cache: one .sna per module × CRTC type, valid only for the
// lite identity, the SHAKER disk and the head script it was taken with (a
// head Shakerland plays differently, or a changed module CSL, takes it again). A local, unversioned
// folder (cache/menu-snapshots/ by default); deleting it only
// makes the next Runs take their Menu snapshots again.

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { writeFileAtomic } = require('./atomic-write');

const sha256 = (data) => crypto.createHash('sha256').update(data).digest('hex');

const diskHash = (bytes) => sha256(bytes);

function createMenuSnapshotCache(dir) {
  const file = ({ module, crtc, liteIdentity: identity, diskHash: disk, head }) =>
    path.join(dir, `${module}_CRTC${crtc}_${sha256(`${identity}\n${disk}\n${sha256(head)}`).slice(0, 16)}.sna`);

  return {
    // The cached snapshot's bytes, or null.
    read(key) {
      try {
        return fs.readFileSync(file(key));
      } catch (e) {
        if (e.code === 'ENOENT') return null;
        throw e;
      }
    },

    // A Run that fails mid-write leaves no truncated snapshot behind.
    write(key, bytes) {
      fs.mkdirSync(dir, { recursive: true });
      writeFileAtomic(file(key), bytes);
    },
  };
}

module.exports = { createMenuSnapshotCache, diskHash };
