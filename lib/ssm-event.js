// The `ssm` event lite publishes on GET /api/events for each SSM screenshot it
// saves. Its payload is fixed by the amspirit-lite ticket; this module is the
// only place that knows its shape (the fake lite of the tests writes it too).
//
// Payload: {"code":"0001","crtc":0,"file":"/abs/path/AMSPIRIT_0_0001.png"}

const SSM_EVENT = 'ssm';

// What lite sends, from the screenshot it saved.
function ssmPayload({ code, crtc, file }) {
  return JSON.stringify({ code, crtc, file });
}

// The screenshot an `ssm` event reports: { code (4 upper-case hex digits), crtc, file }.
function readSsmPayload(data) {
  const p = JSON.parse(data);
  return {
    code: String(p.code).toUpperCase().padStart(4, '0'),
    crtc: p.crtc,
    file: p.file,
  };
}

module.exports = { SSM_EVENT, ssmPayload, readSsmPayload };
