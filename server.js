import { db } from './firebase.js';
import { collection, query, where, onSnapshot, runTransaction, doc, serverTimestamp }
  from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { $, esc, state, today, MEALS, badges, beep, activeList } from './common.js';

export function renderScan(view) {
  let meal = sessionStorage.getItem('meal') || '';
  let day = today();
  const served = new Map();
  let unsub = null, scanner = null, busy = false, timer = null;
  const last = { code: '', t: 0 };

  view.innerHTML = `
    <div class="meals">${MEALS.map(m => `<button data-m="${m}" class="${m === meal ? 'on' : ''}">${m}</button>`).join('')}</div>
    <div id="dayline" class="muted"></div>
    <div id="reader"></div>
    <div class="bar">
      <button id="cam">Stop camera</button>
      <input id="q" placeholder="Search name, church or ID">
    </div>
    <div id="res"></div>
    <div id="ov" class="ov" hidden></div>`;

  function inRange() {
    const s = state.settings;
    return !s.startDate || !s.endDate || (day >= s.startDate && day <= s.endDate);
  }

  function tally() {
    const n = activeList().length;
    const c = meal ? [...served.values()].filter(x => x.meal === meal).length : 0;
    $('#dayline').innerHTML =
      `${esc(day)} · ` + (meal ? `<b>${esc(meal)}</b>: ${c} served of ${n} campers` : 'Choose a meal above') +
      (inRange() ? '' : ' <span class="warn">Outside camp dates</span>');
  }

  function subscribe() {
    if (unsub) unsub();
    day = today();
    served.clear();
    unsub = onSnapshot(query(collection(db, 'meals'), where('day', '==', day)), snap => {
      snap.docChanges().forEach(ch => {
        if (ch.type === 'removed') served.delete(ch.doc.id);
        else served.set(ch.doc.id, ch.doc.data());
      });
      tally();
    });
  }

  function close() {
    clearTimeout(timer);
    $('#ov').hidden = true;
    busy = false;
    last.t = Date.now();
  }

  function show(kind, title, c, sub) {
    busy = true;
    clearTimeout(timer);
    const o = $('#ov');
    o.className = 'ov ' + kind;
    o.hidden = false;
    o.innerHTML =
      (c && c.photo ? `<img src="${c.photo}">` : '') +
      `<h2>${esc(title)}</h2>` +
      (c ? `<div class="nm">${esc(c.name)}</div><div>${esc(c.church)} · ${esc(c.district)}</div><div class="bd">${badges(c)}</div>` : '') +
      (sub ? `<p>${esc(sub)}</p>` : '') +
      '<button>OK</button>';
    o.onclick = close;
    beep(kind === 'green');
    if (kind === 'green') timer = setTimeout(close, 2500);
  }

  async function serve(id) {
    if (!meal) return show('amber', 'Choose a meal first');
    if (day !== today()) subscribe();
    const c = state.campers.get(id);
    if (!c) return show('amber', 'Unknown tag', null, id);
    if (c.active === false) return show('amber', 'Tag cancelled', c, 'Send to the registration desk.');
    const mid = `${day}_${meal}_${c.id}`;
    const dup = d => show('red', 'Already served', c,
      `${meal} was served ` + (d && d.at && d.at.toDate ? 'at ' + d.at.toDate().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'earlier') +
      (d && d.servedByName ? ' by ' + d.servedByName : ''));
    if (served.has(mid)) return dup(served.get(mid));
    try {
      await runTransaction(db, async tx => {
        const ref = doc(db, 'meals', mid);
        const snap = await tx.get(ref);
        if (snap.exists()) { const e = new Error('dup'); e.dup = snap.data(); throw e; }
        tx.set(ref, { camperId: c.id, day, meal, servedBy: state.user.uid, servedByName: state.name, at: serverTimestamp() });
      });
      show('green', meal + ' OK', c);
    } catch (e) {
      if (e.dup) dup(e.dup);
      else show('amber', 'Not recorded', c, 'No connection or permission problem. Try again.');
    }
  }

  function onCode(text) {
    const code = String(text).trim().toUpperCase();
    if (busy || (code === last.code && Date.now() - last.t < 3000)) return;
    last.code = code;
    serve(code);
  }

  async function startCam() {
    if (scanner) return;
    scanner = new Html5Qrcode('reader');
    try {
      await scanner.start({ facingMode: 'environment' }, { fps: 10, qrbox: { width: 220, height: 220 } }, onCode, () => {});
      $('#cam').textContent = 'Stop camera';
    } catch (e) {
      scanner = null;
      $('#cam').textContent = 'Start camera';
      $('#reader').innerHTML = '<p class="warn">Camera not available. Allow camera access for this site, or use the search box.</p>';
    }
  }
  async function stopCam() {
    if (!scanner) return;
    try { await scanner.stop(); scanner.clear(); } catch (e) { /* ignore */ }
    scanner = null;
    $('#cam').textContent = 'Start camera';
  }

  view.querySelector('.meals').addEventListener('click', e => {
    const b = e.target.closest('button[data-m]');
    if (!b) return;
    meal = b.dataset.m;
    sessionStorage.setItem('meal', meal);
    view.querySelectorAll('.meals button').forEach(x => x.classList.toggle('on', x === b));
    tally();
  });
  $('#cam').onclick = () => (scanner ? stopCam() : startCam());
  $('#q').oninput = e => {
    const t = e.target.value.trim().toLowerCase();
    const box = $('#res');
    if (t.length < 2) { box.innerHTML = ''; return; }
    const hits = activeList().filter(c =>
      [c.name, c.church, c.district, c.id].join(' ').toLowerCase().includes(t)).slice(0, 8);
    box.innerHTML = hits.map(c => `
      <div class="card"><div class="info"><b>${esc(c.name)}</b><div>${esc(c.church)} · ${esc(c.district)}</div><div>${badges(c)}</div></div>
      <div class="acts"><button class="pri" data-id="${c.id}">Serve</button></div></div>`).join('') || '<p class="muted">No match.</p>';
  };
  $('#res').onclick = e => {
    const b = e.target.closest('button[data-id]');
    if (b) serve(b.dataset.id);
  };

  const tick = setInterval(() => { if (day !== today()) subscribe(); }, 60000);
  state.subs.add(tally);
  state.cleanup = () => { if (unsub) unsub(); clearInterval(tick); clearTimeout(timer); state.subs.delete(tally); stopCam(); };

  subscribe();
  tally();
  startCam();
}
