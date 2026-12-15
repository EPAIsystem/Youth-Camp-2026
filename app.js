import { auth, db } from './firebase.js';
import { onAuthStateChanged, signInWithEmailAndPassword, signOut } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { doc, getDoc } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { $, state, startData, esc } from './common.js';
import { renderScan } from './server.js';
import * as A from './admin.js';

const ADMIN_TABS = [['scan', 'Scan'], ['campers', 'Campers'], ['import', 'Import'], ['tags', 'Tags'], ['reports', 'Reports'], ['staff', 'Staff'], ['settings', 'Settings']];
const SERVER_TABS = [['scan', 'Scan']];
const VIEWS = {
  scan: renderScan, campers: A.renderCampers, import: A.renderImport, tags: A.renderTags,
  reports: A.renderReports, staff: A.renderStaff, settings: A.renderSettings
};
let tabs = SERVER_TABS;

function show(tab, arg) {
  if (state.cleanup) { try { state.cleanup(); } catch (e) { /* ignore */ } state.cleanup = null; }
  $('#nav').innerHTML = tabs.map(([k, l]) => `<button data-t="${k}" class="${k === tab ? 'on' : ''}">${l}</button>`).join('');
  const v = $('#view');
  v.innerHTML = '';
  VIEWS[tab](v, arg);
}

$('#nav').addEventListener('click', e => {
  const b = e.target.closest('button[data-t]');
  if (b) show(b.dataset.t);
});
document.addEventListener('goto', e => show(e.detail.tab, e.detail.arg));

$('#loginForm').addEventListener('submit', async e => {
  e.preventDefault();
  $('#loginMsg').textContent = '';
  try {
    await signInWithEmailAndPassword(auth, $('#email').value.trim(), $('#pw').value);
  } catch (err) {
    $('#loginMsg').textContent = 'Wrong email or password.';
  }
});
$('#out').addEventListener('click', async () => { await signOut(auth); location.reload(); });

onAuthStateChanged(auth, async u => {
  if (!u) { $('#login').hidden = false; $('#app').hidden = true; return; }
  let s;
  try { s = await getDoc(doc(db, 'staff', u.uid)); } catch (e) { s = null; }
  if (!s || !s.exists()) {
    $('#loginMsg').textContent = 'This account is not set up as staff. Ask the admin.';
    await signOut(auth);
    return;
  }
  state.user = u;
  state.role = s.data().role;
  state.name = s.data().name || u.email;
  tabs = state.role === 'admin' ? ADMIN_TABS : SERVER_TABS;
  $('#who').textContent = state.name;
  $('#login').hidden = true;
  $('#app').hidden = false;
  startData();
  show('scan');
});
