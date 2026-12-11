// api/session.js  —  up to MAX_DEVICES devices per account at once.
//
// The site calls:  POST /api/session   with  Authorization: Bearer <Firebase ID token>
// when a student signs in on a device. The server makes a new random device pass,
// adds it to sessions/{email}, and sends it back:  { sessionId }
// /api/papers only answers requests that carry one of the active passes (header
// X-Session). When a new pass would make more than MAX_DEVICES, the oldest pass
// is dropped and that device is signed out. If one Gmail is shared around, each
// new sign-in throws someone else out.
//
// The limit is kept quiet on purpose: it is never shown to students.
//
// sessions/{email}:
//   { passes: [{ id, device, since }] (newest last), sessionId (newest pass, for
//     app versions from before passes existed), switches, recent: [last 20 sign-in
//     times, ms] }
// Older records hold one pass as { sessionId, device, since }; they become the
// first entry of passes at the next sign-in.
// Students can read their own (to notice they've been switched out) but nobody
// can write it except this server (see firestore.rules).

const crypto = require('crypto');
const MAX_DEVICES = 2;

// The active passes on a sessions record, old single-pass records included
function passesOf(data) {
  if (!data) return [];
  if (Array.isArray(data.passes)) return data.passes.filter(p => p && p.id);
  return data.sessionId ? [{ id: data.sessionId, device: data.device || 'Device', since: data.since || null }] : [];
}
const { admin, setupError, verifyCaller } = require('./_firebase');

// A short, readable name for the device, e.g. "Android phone (Chrome)"
function deviceName(ua) {
  ua = String(ua || '');
  const kind = /iPhone/i.test(ua) ? 'iPhone'
    : /iPad/i.test(ua) ? 'iPad'
    : /Android/i.test(ua) ? (/Mobile/i.test(ua) ? 'Android phone' : 'Android tablet')
    : /Windows/i.test(ua) ? 'Windows computer'
    : /Macintosh|Mac OS/i.test(ua) ? 'Mac'
    : /Linux/i.test(ua) ? 'Linux computer' : 'Device';
  const browser = /Edg\//.test(ua) ? 'Edge'
    : /OPR\/|Opera/.test(ua) ? 'Opera'
    : /SamsungBrowser/.test(ua) ? 'Samsung Internet'
    : /Firefox|FxiOS/.test(ua) ? 'Firefox'
    : /Chrome|CriOS/.test(ua) ? 'Chrome'
    : /Safari/.test(ua) ? 'Safari' : '';
  return browser ? `${kind} (${browser})` : kind;
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  if (setupError) return res.status(500).json({ error: 'Server setup problem', detail: setupError });
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST' });

  const caller = await verifyCaller(req);
  if (!caller.email) return res.status(caller.status).json(caller.body);
  const email = caller.email;

  const db = admin.firestore();
  try {
    // Only paid students get a device pass
    const user = await db.collection('authorized_users').doc(email).get();
    if (!user.exists) return res.status(403).json({ error: 'Not authorized' });

    const sessionId = crypto.randomBytes(24).toString('hex');
    const now = Date.now();
    const ref = db.collection('sessions').doc(email);
    await db.runTransaction(async (tx) => {
      const old = await tx.get(ref);
      const prev = old.exists ? old.data() : {};
      const recent = (Array.isArray(prev.recent) ? prev.recent : []).concat(now).slice(-20);
      // serverTimestamp() isn't allowed inside a list, so the pass gets the time now
      const pass = { id: sessionId, device: deviceName(req.headers['user-agent']), since: admin.firestore.Timestamp.now() };
      const passes = passesOf(old.exists ? prev : null).concat(pass).slice(-MAX_DEVICES);
      tx.set(ref, {
        passes,
        sessionId,
        switches: (prev.switches || 0) + (old.exists ? 1 : 0),
        recent
      });
    });
    return res.status(200).json({ sessionId });
  } catch (err) {
    console.error('session claim failed:', err.code, err.message);
    return res.status(500).json({ error: 'Could not sign this device in. Please try again.', detail: String(err.code || 'session-failed') });
  }
};
