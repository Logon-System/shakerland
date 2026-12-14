// Menu snapshot cache: one .sna per module × CRTC type, valid only for the
// lite identity and the SHAKER disk it was taken with. A local, unversioned
// folder (data/menu-snapshots/ beside the compare cache); deleting it only
// makes the next Runs take their Menu snapshots again.

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const sha256 = (data) => crypto.createHash('sha256').update(data).digest('hex');

// The lite build a Menu snapshot belongs to. A target may carry its own
// `identity` (a launched lite: the hash of its binary); an attached lite is
// known by what /api/ping reports.
function liteIdentity(target, ping) {
  if (target && target.identity) return target.identity;
  return `${ping.frontend} ${ping.version} core ${ping.core}`;
}

const diskHash = (bytes) => sha256(bytes);

function createMenuSnapshotCache(dir) {
  const file = ({ module, crtc, liteIdentity: identity, diskHash: disk }) =>
    path.join(dir, `${module}_CRTC${crtc}_${sha256(`${identity}\n${disk}`).slice(0, 16)}.sna`);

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

    // Written aside then renamed: a Run that fails mid-write leaves no
    // truncated snapshot behind.
    write(key, bytes) {
      fs.mkdirSync(dir, { recursive: true });
      const target = file(key);
      const tmp = `${target}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, bytes);
      fs.renameSync(tmp, target);
    },
  };
}

module.exports = { createMenuSnapshotCache, liteIdentity, diskHash };
