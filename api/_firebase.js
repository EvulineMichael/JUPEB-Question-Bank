// api/_firebase.js  —  Firebase setup shared by the API files.
// (Files starting with "_" are not web addresses on Vercel; this is only a helper.)
//
// If anything is wrong with the setup, setupError says what in plain words, so the
// API can tell the caller instead of crashing (the key itself is never shown).

let admin = null;
let setupError = null;
try {
  admin = require('firebase-admin');
} catch (err) {
  setupError = 'firebase-admin is not installed. Check package.json is in the project root and was pushed.';
}
if (!setupError && !admin.apps.length) {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw) {
    setupError = 'FIREBASE_SERVICE_ACCOUNT is not set for this deployment. Add it in Environment Variables, then redeploy.';
  } else {
    let creds = null;
    try {
      creds = JSON.parse(raw);
    } catch (err) {
      setupError = 'FIREBASE_SERVICE_ACCOUNT is not valid JSON. Paste the whole key file, from the first { to the last }.';
    }
    if (creds) {
      try {
        admin.initializeApp({ credential: admin.credential.cert(creds) });
      } catch (err) {
        setupError = 'The service account key was rejected: ' + err.message;
      }
    }
  }
}

// Checks "Authorization: Bearer <Firebase ID token>". Returns { email } or
// { status, body } describing why the caller is turned away.
async function verifyCaller(req) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) return { status: 401, body: { error: 'Please sign in' } };
  try {
    const decoded = await admin.auth().verifyIdToken(token);
    // Only trust emails the sign-in provider has confirmed (Google always does).
    if (decoded.email_verified !== true) return { status: 403, body: { error: 'Please sign in with Google' } };
    if (!decoded.email) return { status: 401, body: { error: 'Please sign in' } };
    return { email: decoded.email };
  } catch (err) {
    // err.code says which check failed, e.g. "auth/id-token-expired". Nothing secret is in it.
    console.error('verifyIdToken failed:', err.code, err.message);
    return { status: 401, body: { error: 'Sign-in expired. Please reload the page.', detail: err.code || 'token-check-failed' } };
  }
}

module.exports = { admin, setupError, verifyCaller };
