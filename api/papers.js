// api/papers.js  —  serves question papers only to signed-in, paid students.
//
// The site calls:  GET /api/papers?exam=jupeb&subject=chemistry
//                  with the header  Authorization: Bearer <Firebase ID token>
// It answers with every paper for that subject and exam:
//   { subject, exam, papers: [ { year, paper, label, questions: [...] }, ... ] }
//
// Checks, in order: a real Firebase sign-in -> an authorized_users record ->
// that record includes this exam (records with no "exams" list count as JUPEB) ->
// access hasn't run out -> the request comes from one of the account's active
// devices (header X-Session, see api/session.js).
// The question files stay in data/ (JUPEB) and data/ijmb/ (IJMB); vercel.json
// blocks anyone from opening /data/... directly.

const fs = require('fs');
const path = require('path');

const { admin, setupError, verifyCaller } = require('./_firebase');

const ROMAN = { 1: 'I', 2: 'II', 3: 'III' };
// 2025.json | 2025-typea.json | 2016-paper1.json
const FILE_RE = /^(\d{4})(?:-(?:type([a-z])|paper([1-3])))?\.json$/i;   // type letter = the option printed on the paper (A–D, P–S...)

function examsOf(record) {
  const list = record && Array.isArray(record.exams)
    ? record.exams.filter(e => e === 'jupeb' || e === 'ijmb') : [];
  return list.length ? list : ['jupeb'];
}

// ===== ACCESS LASTS 3 MONTHS =====
// Each exam on a student's record runs for 3 months from the day it was paid for:
// access_until: { jupeb: "2027-11-20", ijmb: "2028-01-05" } (set by admin.html).
// Students who joined before this have no access_until: they all have until
// LEGACY_ACCESS_UNTIL. Keep in step with auth.js and admin.html.
const LEGACY_ACCESS_UNTIL = '2027-11-30';
function isoDate(value) {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const d = new Date(value);   // e.g. "June 14, 2026" on older records
  if (!value || isNaN(d)) return null;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function accessUntil(record, exam) {
  const set = record && record.access_until && isoDate(record.access_until[exam]);
  return set || LEGACY_ACCESS_UNTIL;
}
function todayInNigeria() {
  return new Date(Date.now() + 60 * 60 * 1000).toISOString().slice(0, 10);   // WAT is UTC+1
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  if (setupError) return res.status(500).json({ error: 'Server setup problem', detail: setupError });

  const exam = String(req.query.exam || 'jupeb');
  const subject = String(req.query.subject || '');
  // letters only, so nobody can ask for ../../anything
  if (!['jupeb', 'ijmb'].includes(exam) || !/^[a-zA-Z]{2,40}$/.test(subject)) {
    return res.status(400).json({ error: 'Bad request' });
  }

  const caller = await verifyCaller(req);
  if (!caller.email) return res.status(caller.status).json(caller.body);
  const email = caller.email;

  let record;
  try {
    const snap = await admin.firestore().collection('authorized_users').doc(email).get();
    if (!snap.exists) return res.status(403).json({ error: 'Not authorized' });
    record = snap.data();
  } catch (err) {
    console.error('authorized_users read failed:', err.code, err.message);
    return res.status(500).json({ error: 'Could not check your access. Please try again.', detail: String(err.code || 'firestore-read-failed') });
  }
  if (!examsOf(record).includes(exam)) {
    return res.status(403).json({ error: 'This exam is not unlocked on your account' });
  }
  const until = accessUntil(record, exam);
  if (until < todayInNigeria()) {
    return res.status(403).json({ error: `Your ${exam.toUpperCase()} access ended on ${until}.`, detail: 'access-ended' });
  }

  // ===== ACTIVE DEVICES =====
  // Each sign-in gets a device pass from /api/session; any active pass works
  // (sessions/{email}.passes, or sessionId on records from before passes existed).
  // An account with no pass yet (from before this check existed) is let through,
  // and gets a pass the next time the student opens the site.
  try {
    const sess = await admin.firestore().collection('sessions').doc(email).get();
    if (sess.exists) {
      const sent = String(req.headers['x-session'] || '');
      if (!sent) return res.status(409).json({ error: 'This device needs to sign in again.', detail: 'session-missing' });
      const data = sess.data();
      const active = Array.isArray(data.passes) ? data.passes.map(p => p && p.id) : [data.sessionId];
      if (!active.includes(sent)) {
        return res.status(409).json({ error: 'Your account was opened on another device.', detail: 'session-replaced' });
      }
    }
  } catch (err) {
    console.error('sessions read failed:', err.code, err.message);
    return res.status(500).json({ error: 'Could not check your access. Please try again.', detail: String(err.code || 'session-read-failed') });
  }

  const dir = path.join(process.cwd(), 'data', ...(exam === 'ijmb' ? ['ijmb'] : []), subject);
  let names = [];
  try { names = fs.readdirSync(dir); } catch (err) { names = []; }   // no folder = no papers yet

  const papers = [];
  for (const name of names) {
    const m = name.match(FILE_RE);
    if (!m) continue;
    const year = Number(m[1]);
    const paper = m[2] ? `Type ${m[2].toUpperCase()}` : m[3] ? `Paper ${ROMAN[m[3]]}` : null;
    let fileData;
    try { fileData = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8')); } catch (err) { continue; }
    // a file is either a list of questions, or { "questions": [...] }
    const questions = Array.isArray(fileData) ? fileData
      : (fileData && Array.isArray(fileData.questions)) ? fileData.questions : null;
    if (!questions) continue;
    papers.push({ year, paper, label: paper ? `${year} ${paper}` : String(year), questions });
  }
  papers.sort((a, b) => a.year - b.year || String(a.paper || '').localeCompare(String(b.paper || '')));

  return res.status(200).json({ subject, exam, papers });
};