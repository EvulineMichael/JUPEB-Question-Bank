// ===== EXAM MODE (JUPEB / IJMB) =====
// Its own file: exam-mode.js, loaded right AFTER script.js and BEFORE auth.js.
//
// Decides which exam the page shows, points the question loader at the right
// folder (data/ for JUPEB, data/ijmb/ for IJMB), puts the JUPEB | IJMB switch
// in the sidebar, and shows a locked screen for an exam the student hasn't paid for.
// Which exams a student has comes from window.userExams, set by auth.js.

// The site's name, in one place. Every element marked data-site-name shows it,
// so renaming the site later means changing only this line.
const SITE_NAME = 'JUPEB & IJMB Prep';
function applySiteName() {
  document.querySelectorAll('[data-site-name]').forEach(el => { el.textContent = SITE_NAME; });
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', applySiteName);
else applySiteName();

// IJMB subjects that have papers. When you add a subject's files under
// data/ijmb/<subject>/, add the subject here too.
const IJMB_SUBJECTS = ['chemistry', 'physics', 'maths', 'biology', 'economics', 'government', 'crs', 'irs', 'literature', 'accounting', 'businessManagement', 'geography', 'sociology'];

const ALL_SUBJECTS = ['chemistry', 'physics', 'maths', 'biology', 'economics', 'government', 'crs', 'irs', 'literature'];
const EXAM_LABELS = { jupeb: 'JUPEB', ijmb: 'IJMB' };
const EXAM_PERKS = {
  jupeb: 'Objective and essay past questions, quiz mode and weak-topic tracking.',
  ijmb: 'Essay past questions with step-by-step model answers, and quizzes you mark yourself.'
};
const EXAM_ADD_PRICE = '₦3,000';
const EXAM_BOTH_PRICE = '₦8,000';   // renewing JUPEB and IJMB together
const EXAM_NEW_PRICE = '₦5,000';   // one exam for a new student; also what a student pays once their access has ended
const EXAM_PAY = { bank: 'Moniepoint', account: '5282798033', name: 'Michael Evuline', whatsapp: '2349035801863' };
const EXAM_PREF_KEY = 'qb_current_exam';

// The exams this student has paid for (auth.js sets window.userExams).
function userExamList() {
  const list = Array.isArray(window.userExams) ? window.userExams.filter(e => e === 'jupeb' || e === 'ijmb') : [];
  return list.length ? list : ['jupeb'];
}

// The exam this page is showing: the student's last choice if they still have
// access to it, otherwise JUPEB if they have it, otherwise IJMB.
function getCurrentExam() {
  const mine = userExamList();
  const saved = localStorage.getItem(EXAM_PREF_KEY);
  if (saved && mine.includes(saved)) return saved;
  return mine.includes('jupeb') ? 'jupeb' : 'ijmb';
}
function currentExamIs(exam) { return getCurrentExam() === exam; }

// Used by script.js
function examDataRoot() { return currentExamIs('ijmb') ? 'data/ijmb' : 'data'; }
function examSubjects() { return currentExamIs('ijmb') ? IJMB_SUBJECTS.slice() : ALL_SUBJECTS.slice(); }
// Things saved per exam (Quick Access, last session, progress) get their own
// storage key in IJMB: "jupeb_pinned_subjects" becomes "ijmb_pinned_subjects".
// JUPEB keeps its existing keys, so nobody loses anything.
function examKey(key) { return currentExamIs('ijmb') ? key.replace(/^jupeb_/, 'ijmb_') : key; }

function examEsc(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Called at the start of initJUPEBApp(), before any questions load.
function applyExamMode() {
  const exam = getCurrentExam();
  window.currentExam = exam;
  document.body.classList.toggle('exam-ijmb', exam === 'ijmb');
  document.body.classList.toggle('exam-jupeb', exam === 'jupeb');

  if (exam === 'ijmb') {
    // Only IJMB subjects appear in the subject picker, past papers and Quick Access
    if (typeof courseStructure === 'object') {
      Object.keys(courseStructure).forEach(id => { if (!IJMB_SUBJECTS.includes(id)) delete courseStructure[id]; });
    }
    if (typeof currentSubject !== 'undefined' && !IJMB_SUBJECTS.includes(currentSubject)) {
      currentSubject = IJMB_SUBJECTS[0];
    }
  }

  const logoLabel = document.querySelector('#app-sidebar .sidebar-logo .sidebar-label');
  if (logoLabel) logoLabel.textContent = EXAM_LABELS[exam];
  renderExamSwitch();
}

// After the questions load, drop IJMB subjects that have no files yet
document.addEventListener('jupebDataLoaded', () => {
  if (!currentExamIs('ijmb') || typeof courseStructure !== 'object' || typeof allSubjectData !== 'object') return;
  Object.keys(courseStructure).forEach(id => {
    // keep subjects that only failed to load (offline / slow), so a retry can fill them in
    if (typeof subjectLoadFailed === 'function' && subjectLoadFailed(id)) return;
    if (!(allSubjectData[id] || []).length) delete courseStructure[id];
  });
  if (typeof renderPinnedSubjects === 'function') renderPinnedSubjects();
});

// ----- The JUPEB | IJMB switch at the top of the sidebar -----
function renderExamSwitch() {
  const brand = document.querySelector('#app-sidebar .sidebar-brand');
  if (!brand) return;
  let el = document.getElementById('exam-switch');
  if (!el) {
    el = document.createElement('div');
    el.id = 'exam-switch';
    el.className = 'exam-switch';
    el.setAttribute('role', 'group');
    el.setAttribute('aria-label', 'Choose your exam');
    brand.insertAdjacentElement('afterend', el);
    el.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-exam]');
      if (btn) switchExam(btn.dataset.exam);
    });
  }
  const current = getCurrentExam();
  const mine = userExamList();
  el.innerHTML = ['jupeb', 'ijmb'].map(x => `
    <button type="button" class="exam-switch-btn ${x === current ? 'is-active' : ''}" data-exam="${x}" aria-pressed="${x === current}">
      ${mine.includes(x) ? '' : '<span class="exam-switch-lock" aria-hidden="true">🔒</span>'}${EXAM_LABELS[x]}
    </button>`).join('');
}

function switchExam(target) {
  if (target === getCurrentExam()) return;
  if (!userExamList().includes(target)) { showExamLock(target); return; }
  localStorage.setItem(EXAM_PREF_KEY, target);
  // Start fresh on the home page so nothing from the other exam is left behind
  window.location.replace('/');
}

// ----- Locked screen for an exam the student hasn't paid for -----
function showExamLock(target) {
  const current = getCurrentExam();
  const T = EXAM_LABELS[target], C = EXAM_LABELS[current];
  let email = '';
  try { email = (firebase.auth().currentUser || {}).email || ''; } catch (e) { /* not signed in */ }
  // Had this exam before and access ran out: they buy it again like a new student
  const endedOn = (window.accessUntilDates || {})[target];
  const ended = !!endedOn && typeof todayInNigeria === 'function' && endedOn < todayInNigeria();
  const price = ended ? EXAM_NEW_PRICE : EXAM_ADD_PRICE;
  const endedText = ended ? ((typeof formatAccessDate === 'function') ? formatAccessDate(endedOn) : endedOn) : '';
  const message = ended
    ? `Hello, my ${T} access on ${SITE_NAME} ended and I want to renew. My Gmail is ${email || '(your Gmail)'}. Here is my ${price} payment receipt:`
    : `Hello, I want to add ${T} to my ${SITE_NAME} account. My Gmail is ${email || '(your Gmail)'}. Here is my ${price} payment receipt:`;
  const waLink = `https://wa.me/${EXAM_PAY.whatsapp}?text=${encodeURIComponent(message)}`;

  const overlay = examOverlay();
  overlay.innerHTML = examLockCard(target, current, T, C, ended, endedText, price, email, waLink);
  overlay.classList.add('is-open');
  document.body.style.overflow = 'hidden';
  if (typeof closeSidebar === 'function') closeSidebar();   // close the drawer on phones
}

// The pop-up used for both "locked" and "renew" (styles: exam-mode.css .exam-lock)
function examOverlay() {
  let overlay = document.getElementById('exam-lock');
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.id = 'exam-lock';
    overlay.className = 'exam-lock';
    document.body.appendChild(overlay);
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay || e.target.closest('[data-lock-close]')) hideExamLock();
      const copy = e.target.closest('[data-copy]');
      if (copy) {
        const done = () => { copy.textContent = 'Copied ✓'; setTimeout(() => (copy.textContent = 'Copy'), 1500); };
        if (navigator.clipboard) navigator.clipboard.writeText(copy.dataset.copy).then(done, () => {}); else done();
      }
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hideExamLock(); });
  }
  return overlay;
}

function examLockCard(target, current, T, C, ended, endedText, price, email, waLink) {
  return `
    <div class="exam-lock-card" role="dialog" aria-modal="true" aria-labelledby="exam-lock-title">
      <div class="exam-lock-icon" aria-hidden="true">${ended ? '⏳' : '🔒'}</div>
      <h2 id="exam-lock-title">${ended ? `Your ${T} access has ended` : `${T} is locked`}</h2>
      <p class="exam-lock-sub">${ended
        ? `It ended on ${examEsc(endedText)}. Renew ${T} for 3 months for <strong>${price}</strong>. You keep ${C} too.`
        : `Add ${T} to your account for <strong>${price}</strong>. You keep ${C} too.`}</p>
      <p class="exam-lock-perks">${examEsc(EXAM_PERKS[target])}</p>
      <ol class="exam-lock-steps">
        <li>Pay <strong>${price}</strong> to <strong>${EXAM_PAY.bank} ${EXAM_PAY.account}</strong> (${EXAM_PAY.name})
          <button type="button" class="exam-lock-copy" data-copy="${EXAM_PAY.account}">Copy</button></li>
        <li>Send the receipt on WhatsApp with your Gmail address${email ? ` (<strong>${examEsc(email)}</strong>)` : ''}.</li>
        <li>Once we've unlocked ${T}, reload the page and tap ${T} in the menu.</li>
      </ol>
      <a class="exam-lock-wa" href="${waLink}" target="_blank" rel="noopener">Send receipt on WhatsApp</a>
      <button type="button" class="exam-lock-back" data-lock-close>Back to ${C}</button>
    </div>`;
}

// ----- "Your access ends soon" banner on the dashboard -----
// Shows from 14 days before an exam's end date. Renewing early adds 3 months
// to the current end date (admin.html works that out), so nothing is lost.
// "Not now" hides it until tomorrow. Slot: #renew-banner in index.html.
const RENEW_DAYS = 14;
const RENEW_HIDE_KEY = 'qb_renew_hidden_on';

// Exams on this account ending in the next 14 days: [{ exam, until, days }]
function examsEndingSoon() {
  const until = window.accessUntilDates || {};
  if (typeof todayInNigeria !== 'function') return [];
  const today = todayInNigeria();
  const dayMs = 24 * 60 * 60 * 1000;
  return userExamList().filter(e => until[e] && until[e] >= today).map(e => ({
    exam: e, until: until[e],
    days: Math.round((Date.parse(until[e] + 'T00:00:00Z') - Date.parse(today + 'T00:00:00Z')) / dayMs)
  })).filter(x => x.days <= RENEW_DAYS);
}
function renewPrice(count) { return count > 1 ? EXAM_BOTH_PRICE : EXAM_NEW_PRICE; }
function renewWhen(days) { return days === 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`; }

function renderRenewBanner() {
  const slot = document.getElementById('renew-banner');
  if (!slot) return;
  const soon = examsEndingSoon();
  if (!soon.length || localStorage.getItem(RENEW_HIDE_KEY) === todayInNigeria()) { slot.hidden = true; slot.innerHTML = ''; return; }
  const first = soon.reduce((a, b) => (a.days <= b.days ? a : b));
  const names = soon.map(x => EXAM_LABELS[x.exam]).join(' and ');
  const date = (typeof formatAccessDate === 'function') ? formatAccessDate(first.until) : first.until;
  slot.innerHTML = `
    <div class="renew-banner-text">
      <strong>Your ${names} access ends ${renewWhen(first.days)}</strong>
      <span>Last day: ${examEsc(date)}. Renew now and your new 3 months start when this ends.</span>
    </div>
    <div class="renew-banner-actions">
      <button type="button" class="renew-banner-btn" onclick="showRenew()">Renew · ${renewPrice(soon.length)}</button>
      <button type="button" class="renew-banner-later" onclick="hideRenewBanner()">Not now</button>
    </div>`;
  slot.hidden = false;
}
function hideRenewBanner() {
  localStorage.setItem(RENEW_HIDE_KEY, todayInNigeria());
  renderRenewBanner();
}

function showRenew() {
  const soon = examsEndingSoon();
  if (!soon.length) return;
  let email = '';
  try { email = (firebase.auth().currentUser || {}).email || ''; } catch (e) { /* not signed in */ }
  const names = soon.map(x => EXAM_LABELS[x.exam]).join(' and ');
  const price = renewPrice(soon.length);
  const dates = soon.map(x => `${EXAM_LABELS[x.exam]} ends ${examEsc((typeof formatAccessDate === 'function') ? formatAccessDate(x.until) : x.until)}`).join('. ');
  const message = `Hello, I want to renew ${names} on ${SITE_NAME} for 3 months. My Gmail is ${email || '(your Gmail)'}. Here is my ${price} payment receipt:`;
  const waLink = `https://wa.me/${EXAM_PAY.whatsapp}?text=${encodeURIComponent(message)}`;
  const overlay = examOverlay();
  overlay.innerHTML = `
    <div class="exam-lock-card" role="dialog" aria-modal="true" aria-labelledby="exam-lock-title">
      <div class="exam-lock-icon" aria-hidden="true">⏳</div>
      <h2 id="exam-lock-title">Renew ${names}</h2>
      <p class="exam-lock-sub">${dates}. Renew for <strong>${price}</strong> and you get 3 more months, added on after your current end date.</p>
      <ol class="exam-lock-steps">
        <li>Pay <strong>${price}</strong> to <strong>${EXAM_PAY.bank} ${EXAM_PAY.account}</strong> (${EXAM_PAY.name})
          <button type="button" class="exam-lock-copy" data-copy="${EXAM_PAY.account}">Copy</button></li>
        <li>Send the receipt on WhatsApp with your Gmail address${email ? ` (<strong>${examEsc(email)}</strong>)` : ''}.</li>
        <li>Once we've renewed you, your new end date shows in Settings.</li>
      </ol>
      <a class="exam-lock-wa" href="${waLink}" target="_blank" rel="noopener">Send receipt on WhatsApp</a>
      <button type="button" class="exam-lock-back" data-lock-close>Not now</button>
    </div>`;
  overlay.classList.add('is-open');
  document.body.style.overflow = 'hidden';
  if (typeof closeSidebar === 'function') closeSidebar();
}

function hideExamLock() {
  const overlay = document.getElementById('exam-lock');
  if (!overlay || !overlay.classList.contains('is-open')) return;
  overlay.classList.remove('is-open');
  document.body.style.overflow = '';
}

   // ----- Offline notice -----
   // The full message shows for a few seconds, then gets out of the way:
   //  - phones: a small "Offline" tag in the top bar (the message drops in under the bar)
   //  - computers: a small icon in the bottom-right corner
   // Tap the tag or icon to read the message again. Styles: exam-mode.css.
   (function offlineNotice() {
     const ICON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 2l20 20"/><path d="M8.5 16.5a5 5 0 0 1 7 0"/><path d="M2 8.82a15 15 0 0 1 4.17-2.65"/><path d="M10.66 5c4.01-.36 8.14.9 11.34 3.76"/><path d="M16.85 11.25a10 10 0 0 1 2.22 1.68"/><path d="M5 13a10 10 0 0 1 5.24-2.76"/><path d="M12 20h.01"/></svg>';
     const OFFLINE_MSG = "You're offline. Showing the questions saved on this device.";

     const bar = document.createElement('button');
     bar.type = 'button';
     bar.className = 'offline-bar';
     bar.setAttribute('aria-live', 'polite');
     bar.innerHTML = ICON + '<span class="offline-bar-text"></span>';
     const text = bar.querySelector('.offline-bar-text');
     document.body.appendChild(bar);

     // the small tag in the phone top bar
     const tag = document.createElement('button');
     tag.type = 'button';
     tag.className = 'topbar-offline';
     tag.setAttribute('aria-label', OFFLINE_MSG);
     tag.innerHTML = ICON + '<span>Offline</span>';
     const actions = document.querySelector('#app-topbar .topbar-actions');
     if (actions) actions.insertBefore(tag, actions.firstChild);

     let timer = null;
     function expand(message, ms, thenHide) {
       text.textContent = message;
       bar.classList.add('is-on', 'is-open');
       bar.setAttribute('aria-label', message);
       clearTimeout(timer);
       timer = setTimeout(() => {
         bar.classList.remove('is-open');                 // shrink to the icon / tag
         if (thenHide) bar.classList.remove('is-on');
       }, ms);
     }
     const showAgain = () => { if (!navigator.onLine) expand(OFFLINE_MSG, 4000); };
     bar.addEventListener('click', showAgain);
     tag.addEventListener('click', showAgain);

     function setOffline(off) { document.body.classList.toggle('is-offline', off); }
     window.addEventListener('offline', () => { setOffline(true); expand(OFFLINE_MSG, 4000); });
     window.addEventListener('online', () => {
       setOffline(false);
       if (bar.classList.contains('is-on')) expand("You're back online.", 2000, true);
     });
     if (!navigator.onLine) { setOffline(true); expand(OFFLINE_MSG, 4000); }
   })();