// The `ssm` event lite publishes on GET /api/events for each completed SSM
// pair (amspirit-lite, src/doc/web_server_api.md, "`ssm` payload"). This
// module is the only place that knows its shape (the fake lite of the tests
// writes it too).
//
// Payload: {"code":"02E3","crtc":2,"ticks":85400000,
//           "screenshot":"/abs/AMSPIRIT_2_02E3.png","snapshot":null}
// `screenshot` is null when the pair wrote no image (reserved codes,
// snapshot-only pairs, failed write).

const SSM_EVENT = 'ssm';

// What lite sends, from the files a pair wrote.
function ssmPayload({ code, crtc, ticks = 0, screenshot = null, snapshot = null }) {
  return JSON.stringify({ code, crtc, ticks, screenshot, snapshot });
}

// The screenshot an `ssm` event reports, { code (4 upper-case hex digits),
// crtc, file }, or null when the pair wrote no screenshot.
function readSsmPayload(data) {
  const p = JSON.parse(data);
  if (typeof p.screenshot !== 'string' || !p.screenshot) return null;
  return {
    code: String(p.code).toUpperCase().padStart(4, '0'),
    crtc: p.crtc,
    file: p.screenshot,
  };
}

module.exports = { SSM_EVENT, ssmPayload, readSsmPayload };
