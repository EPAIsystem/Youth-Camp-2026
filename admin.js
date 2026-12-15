import { db, firebaseConfig } from './firebase.js';
import { initializeApp, deleteApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth, createUserWithEmailAndPassword, signOut } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { collection, doc, getDocs, setDoc, updateDoc, deleteDoc, writeBatch, query, where, onSnapshot, serverTimestamp }
  from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { $, esc, state, toast, badges, newId, norm, parseCSV, rowsToCampers, toCSV, download, resizeImage, activeList, today, MEALS }
  from './common.js';

const NOPIC = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="48" height="60"><rect width="48" height="60" fill="#ddd"/><circle cx="24" cy="22" r="10" fill="#aaa"/><rect x="8" y="36" width="32" height="24" rx="12" fill="#aaa"/></svg>');
const sortC = (a, b) => (a.district || '').localeCompare(b.district || '') || (a.church || '').localeCompare(b.church || '') || (a.name || '').localeCompare(b.name || '');
const goto = (tab, arg) => document.dispatchEvent(new CustomEvent('goto', { detail: { tab, arg } }));

/* ---------------- Campers ---------------- */
export function renderCampers(view) {
  view.innerHTML = `
    <div class="bar"><input id="q" placeholder="Search name, church, district, ID"><button id="add" class="pri">+ Add</button></div>
    <div id="cnt" class="muted"></div><div id="list"></div><dialog id="dlg"></dialog>`;

  const draw = () => {
    const t = $('#q').value.trim().toLowerCase();
    const all = [...state.campers.values()].sort(sortC);
    const hits = t ? all.filter(c => [c.name, c.church, c.district, c.id].join(' ').toLowerCase().includes(t)) : all;
    $('#cnt').textContent = `${all.length} campers (${all.filter(c => c.active !== false).length} active). Showing ${Math.min(hits.length, 150)} of ${hits.length}.`;
    $('#list').innerHTML = hits.slice(0, 150).map(c => `
      <div class="card ${c.active === false ? 'off' : ''}">
        <img class="th" src="${c.photo || NOPIC}">
        <div class="info"><b>${esc(c.name)}</b><div>${esc(c.church)} · ${esc(c.district)}</div><div>${badges(c)}</div><small>${c.id}${c.active === false ? ' · CANCELLED' : ''}</small></div>
        <div class="acts">
          <button data-a="edit" data-id="${c.id}">Edit</button>
          <button data-a="tag" data-id="${c.id}">Tag</button>
          <button data-a="toggle" data-id="${c.id}">${c.active === false ? 'Restore' : 'Cancel'}</button>
          <button data-a="del" data-id="${c.id}">Delete</button>
        </div>
      </div>`).join('');
  };

  function openForm(id) {
    const c = id ? state.campers.get(id) : { mealType: 'Regular', diet: 'None' };
    let photo = c.photo || '';
    const d = $('#dlg');
    d.innerHTML = `
      <h3>${id ? 'Edit' : 'Add'} camper</h3>
      <label>Name<input id="f_name" value="${esc(c.name)}"></label>
      <label>Church<input id="f_church" value="${esc(c.church)}"></label>
      <label>District<input id="f_district" value="${esc(c.district)}"></label>
      <label>Meal type<select id="f_meal">${['Regular', 'Vegetarian'].map(x => `<option ${c.mealType === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
      <label>Special diet<select id="f_diet">${['None', 'Pepper-free', 'Other'].map(x => `<option ${c.diet === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
      <label>Notes (other diet)<input id="f_note" value="${esc(c.dietNote)}"></label>
      <div class="photoRow"><img id="pv" class="th" src="${photo || NOPIC}">
        <div><label class="fbtn">Take photo<input id="f_cam" type="file" accept="image/*" capture="user" hidden></label>
        <label class="fbtn">Choose photo<input id="f_file" type="file" accept="image/*" hidden></label></div></div>
      <div class="row"><button id="cx">Cancel</button><button id="sv" class="pri">Save</button></div>`;
    d.showModal();
    const pick = async e => {
      const f = e.target.files[0];
      if (!f) return;
      photo = await resizeImage(f);
      $('#pv').src = photo;
    };
    $('#f_cam').onchange = pick;
    $('#f_file').onchange = pick;
    $('#cx').onclick = () => d.close();
    $('#sv').onclick = async () => {
      const name = $('#f_name').value.trim();
      if (!name) return toast('Name is required');
      const data = {
        name, church: $('#f_church').value.trim(), district: $('#f_district').value.trim(),
        mealType: $('#f_meal').value, diet: $('#f_diet').value, dietNote: $('#f_note').value.trim(), photo
      };
      try {
        if (id) await updateDoc(doc(db, 'campers', id), data);
        else await setDoc(doc(db, 'campers', newId(new Set(state.campers.keys()))), { ...data, active: true, createdAt: serverTimestamp() });
        d.close();
        toast('Saved');
      } catch (e) { toast('Could not save. Check connection.'); }
    };
  }

  $('#q').oninput = draw;
  $('#add').onclick = () => openForm(null);
  $('#list').onclick = async e => {
    const b = e.target.closest('button[data-a]');
    if (!b) return;
    const id = b.dataset.id, c = state.campers.get(id);
    try {
      if (b.dataset.a === 'edit') openForm(id);
      else if (b.dataset.a === 'tag') goto('tags', [id]);
      else if (b.dataset.a === 'toggle') await updateDoc(doc(db, 'campers', id), { active: c.active === false });
      else if (b.dataset.a === 'del' && confirm(`Delete ${c.name} permanently?`)) await deleteDoc(doc(db, 'campers', id));
    } catch (err) { toast('Action failed'); }
  };
  state.subs.add(draw);
  state.cleanup = () => state.subs.delete(draw);
  draw();
}

/* ---------------- Import ---------------- */
export function renderImport(view) {
  view.innerHTML = `
    <h3>1. Import campers (CSV)</h3>
    <p class="muted">Columns: name, church, district, meal_type (Regular or Vegetarian), special_diet (None, Pepper-free, or other text). Save an Excel sheet as CSV.</p>
    <div class="bar"><button id="tpl">Download template</button><input type="file" id="csv" accept=".csv,text/csv"></div>
    <div id="prev"></div><button id="go" class="pri" hidden>Import</button>
    <hr>
    <h3>2. Import photos</h3>
    <p class="muted">Name each photo file with the camper's exact name (Kofi Mensah.jpg) or tag ID. Photos are shrunk automatically.</p>
    <input type="file" id="ph" accept="image/*" multiple><div id="pres"></div>`;

  let pending = [];
  $('#tpl').onclick = () => download('campers-template.csv', toCSV([
    ['name', 'church', 'district', 'meal_type', 'special_diet'],
    ['Kofi Mensah', 'Peki Central', 'Peki', 'Regular', 'None'],
    ['Ama Owusu', 'Peki Central', 'Peki', 'Vegetarian', 'Pepper-free']
  ]));

  $('#csv').onchange = async e => {
    const f = e.target.files[0];
    if (!f) return;
    const { campers, errors } = rowsToCampers(parseCSV(await f.text()));
    const seen = new Set([...state.campers.values()].map(c => norm(c.name) + '|' + norm(c.church)));
    pending = campers.filter(c => { const k = norm(c.name) + '|' + norm(c.church); if (seen.has(k)) return false; seen.add(k); return true; });
    const skipped = campers.length - pending.length;
    $('#prev').innerHTML = `<p><b>${pending.length}</b> new campers ready` + (skipped ? `, ${skipped} duplicates skipped` : '') + '.</p>' +
      (errors.length ? `<p class="warn">${errors.slice(0, 5).map(esc).join('<br>')}${errors.length > 5 ? '<br>...' : ''}</p>` : '') +
      pending.slice(0, 5).map(c => `<div class="muted">${esc(c.name)} · ${esc(c.church)} · ${esc(c.district)} · ${esc(c.mealType)} · ${esc(c.diet)}</div>`).join('');
    $('#go').hidden = !pending.length;
  };

  $('#go').onclick = async () => {
    $('#go').disabled = true;
    const taken = new Set(state.campers.keys());
    try {
      for (let i = 0; i < pending.length; i += 400) {
        const batch = writeBatch(db);
        pending.slice(i, i + 400).forEach(c =>
          batch.set(doc(db, 'campers', newId(taken)), { ...c, photo: '', active: true, createdAt: serverTimestamp() }));
        await batch.commit();
      }
      toast(`Imported ${pending.length} campers`);
      $('#prev').innerHTML = `<p><b>Done.</b> ${pending.length} campers imported.</p>`;
      pending = [];
      $('#go').hidden = true;
    } catch (e) { toast('Import failed. Check connection and try again.'); }
    $('#go').disabled = false;
  };

  $('#ph').onchange = async e => {
    const files = [...e.target.files];
    const byId = new Map(), byName = new Map();
    state.campers.forEach(c => {
      byId.set(c.id.toLowerCase(), c);
      const k = norm(c.name);
      byName.set(k, byName.has(k) ? null : c);
    });
    let ok = 0;
    const bad = [];
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      const base = f.name.replace(/\.[^.]+$/, '');
      const c = byId.get(base.toLowerCase()) || byName.get(norm(base));
      $('#pres').textContent = `Working ${i + 1} of ${files.length}...`;
      if (!c) { bad.push(f.name); continue; }
      try { await updateDoc(doc(db, 'campers', c.id), { photo: await resizeImage(f) }); ok++; }
      catch (err) { bad.push(f.name); }
    }
    $('#pres').innerHTML = `<p><b>${ok}</b> photos attached.</p>` +
      (bad.length ? `<p class="warn">No match or failed (${bad.length}): ${bad.slice(0, 20).map(esc).join(', ')}</p>` : '');
  };
}

/* ---------------- Tags ---------------- */
export function renderTags(view, ids) {
  const act = activeList().sort(sortC);
  const districts = [...new Set(act.map(c => c.district))].sort();
  const churches = [...new Set(act.map(c => c.church))].sort();
  view.innerHTML = `
    <div class="bar noprint">
      <select id="scope"><option value="all">All active campers</option>
        ${districts.map(d => `<option value="d:${esc(d)}">District: ${esc(d)}</option>`).join('')}
        ${churches.map(d => `<option value="c:${esc(d)}">Church: ${esc(d)}</option>`).join('')}</select>
      <button id="show">Show tags</button><button id="prt" class="pri">Print</button>
    </div>
    <p class="muted noprint" id="note">Print on A4: 8 tags per page. Use "Save as PDF" on a phone, then print from the PDF.</p>
    <div id="sheet" class="sheet"></div>`;

  const tag = c => {
    const q = qrcode(0, 'M'); q.addData(c.id); q.make();
    return `<div class="tag"><div class="tt">${esc(state.settings.campName)}</div>
      <div class="tb"><div class="ph">${c.photo ? `<img src="${c.photo}">` : ''}</div>
      <div class="mid"><div class="tn">${esc(c.name)}</div><div class="ts">${esc(c.church)}</div><div class="ts">${esc(c.district)}</div><div class="tg">${badges(c)}</div></div>
      <div class="qr"><img src="${q.createDataURL(4, 8)}"><small>${c.id}</small></div></div></div>`;
  };
  const draw = list => {
    $('#sheet').innerHTML = list.map(tag).join('');
    $('#note').textContent = `${list.length} tags ready. Print on A4: 8 tags per page, or Save as PDF.`;
  };
  $('#show').onclick = () => {
    const v = $('#scope').value;
    draw(v === 'all' ? act : act.filter(c => (v.startsWith('d:') ? c.district : c.church) === v.slice(2)));
  };
  $('#prt').onclick = () => window.print();
  if (ids) draw(ids.map(i => state.campers.get(i)).filter(Boolean));
}

/* ---------------- Reports ---------------- */
export function renderReports(view) {
  let day = today(), served = [], unsub = null;
  view.innerHTML = `
    <div class="bar"><input type="date" id="d" value="${day}"><button id="exp">Export log (CSV)</button></div>
    <div id="sum"></div>
    <h3>Not yet served</h3>
    <div class="bar"><select id="m">${MEALS.map(m => `<option>${m}</option>`).join('')}</select></div>
    <div id="nys"></div>
    <h3>By district</h3><div id="dist"></div>`;

  const setOf = m => new Set(served.filter(s => s.meal === m).map(s => s.camperId));

  function draw() {
    const act = activeList();
    const veg = act.filter(c => c.mealType === 'Vegetarian').length;
    const pep = act.filter(c => c.diet === 'Pepper-free').length;
    const oth = act.filter(c => c.diet === 'Other' || c.dietNote).length;
    $('#sum').innerHTML = `<p><b>${act.length}</b> active campers · <b>${veg}</b> vegetarian · <b>${pep}</b> pepper-free · <b>${oth}</b> other special diets</p>
      <table><tr><th>Meal</th><th>Served</th><th>Veg</th><th>No pepper</th><th>Left</th></tr>
      ${MEALS.map(m => {
        const s = setOf(m), got = act.filter(c => s.has(c.id));
        return `<tr><td>${m}</td><td>${got.length}</td><td>${got.filter(c => c.mealType === 'Vegetarian').length}</td><td>${got.filter(c => c.diet === 'Pepper-free').length}</td><td>${act.length - got.length}</td></tr>`;
      }).join('')}</table>`;

    const s = setOf($('#m').value);
    const left = act.filter(c => !s.has(c.id)).sort(sortC);
    $('#nys').innerHTML = `<p class="muted">${left.length} campers not yet served.</p>` +
      left.slice(0, 200).map(c => `<div class="row2"><b>${esc(c.name)}</b> <span class="muted">${esc(c.church)} · ${esc(c.district)}</span> ${badges(c)}</div>`).join('');

    const ds = [...new Set(act.map(c => c.district))].sort();
    $('#dist').innerHTML = `<table><tr><th>District</th><th>Campers</th>${MEALS.map(m => `<th>${m[0]}</th>`).join('')}</tr>
      ${ds.map(d => {
        const mine = act.filter(c => c.district === d);
        return `<tr><td>${esc(d || '(none)')}</td><td>${mine.length}</td>${MEALS.map(m => { const s2 = setOf(m); return `<td>${mine.filter(c => s2.has(c.id)).length}</td>`; }).join('')}</tr>`;
      }).join('')}</table>`;
  }

  function sub() {
    if (unsub) unsub();
    unsub = onSnapshot(query(collection(db, 'meals'), where('day', '==', day)), snap => {
      served = snap.docs.map(x => x.data());
      draw();
    });
  }

  $('#d').onchange = e => { day = e.target.value || today(); sub(); };
  $('#m').onchange = draw;
  $('#exp').onclick = () => {
    const rows = [['Name', 'Church', 'District', 'Meal', 'Time', 'Served by']];
    served.slice().sort((a, b) => (a.at && b.at && a.at.seconds - b.at.seconds) || 0).forEach(s => {
      const c = state.campers.get(s.camperId) || {};
      rows.push([c.name, c.church, c.district, s.meal, s.at && s.at.toDate ? s.at.toDate().toLocaleTimeString() : '', s.servedByName]);
    });
    download(`meal-log-${day}.csv`, toCSV(rows));
  };
  state.subs.add(draw);
  state.cleanup = () => { if (unsub) unsub(); state.subs.delete(draw); };
  sub();
  draw();
}

/* ---------------- Staff ---------------- */
export async function renderStaff(view) {
  view.innerHTML = `
    <h3>Add staff login</h3>
    <label>Name<input id="s_name"></label>
    <label>Email<input id="s_email" type="email"></label>
    <label>Password (min 6)<input id="s_pw" type="text"></label>
    <label>Role<select id="s_role"><option value="server">Server (scan only)</option><option value="admin">Admin</option></select></label>
    <button id="s_add" class="pri">Create login</button>
    <h3>Staff</h3><div id="s_list" class="muted">Loading...</div>`;

  async function load() {
    const snap = await getDocs(collection(db, 'staff'));
    $('#s_list').innerHTML = snap.docs.map(d => {
      const s = d.data();
      return `<div class="card"><div class="info"><b>${esc(s.name)}</b> · ${esc(s.role)}<div class="muted">${esc(s.email)}</div></div>
        <div class="acts">${d.id === state.user.uid ? '' : `<button data-id="${d.id}">Remove</button>`}</div></div>`;
    }).join('') || 'No staff yet.';
  }
  $('#s_list').onclick = async e => {
    const b = e.target.closest('button[data-id]');
    if (!b || !confirm('Remove this staff access?')) return;
    await deleteDoc(doc(db, 'staff', b.dataset.id));
    load();
  };
  $('#s_add').onclick = async () => {
    const name = $('#s_name').value.trim(), email = $('#s_email').value.trim(), pw = $('#s_pw').value;
    if (!name || !email || pw.length < 6) return toast('Fill name, email and a password of 6+ characters');
    const sec = initializeApp(firebaseConfig, 'sec' + Date.now());
    try {
      const a2 = getAuth(sec);
      const cred = await createUserWithEmailAndPassword(a2, email, pw);
      await setDoc(doc(db, 'staff', cred.user.uid), { name, email, role: $('#s_role').value });
      await signOut(a2);
      toast('Login created');
      ['s_name', 's_email', 's_pw'].forEach(i => ($('#' + i).value = ''));
      load();
    } catch (e) { toast('Could not create: ' + (e.code || 'error')); }
    deleteApp(sec);
  };
  load();
}

/* ---------------- Settings ---------------- */
export function renderSettings(view) {
  const s = state.settings;
  view.innerHTML = `
    <h3>Camp settings</h3>
    <label>Camp name (printed on tags)<input id="c_name" value="${esc(s.campName)}"></label>
    <label>First day<input id="c_start" type="date" value="${esc(s.startDate)}"></label>
    <label>Last day<input id="c_end" type="date" value="${esc(s.endDate)}"></label>
    <button id="c_save" class="pri">Save</button>
    <hr>
    <h3>Clear test scans</h3>
    <p class="muted">Deletes every meal scan recorded on one date, so test scans do not count.</p>
    <input id="c_clr" type="date" value="${today()}"><button id="c_go">Delete scans for this date</button>`;
  $('#c_save').onclick = async () => {
    try {
      await setDoc(doc(db, 'settings', 'camp'), { campName: $('#c_name').value.trim() || 'Youth Camp', startDate: $('#c_start').value, endDate: $('#c_end').value }, { merge: true });
      toast('Saved');
    } catch (e) { toast('Could not save'); }
  };
  $('#c_go').onclick = async () => {
    const d = $('#c_clr').value;
    if (!d || !confirm(`Delete ALL meal scans for ${d}?`)) return;
    try {
      const snap = await getDocs(query(collection(db, 'meals'), where('day', '==', d)));
      for (let i = 0; i < snap.docs.length; i += 400) {
        const b = writeBatch(db);
        snap.docs.slice(i, i + 400).forEach(x => b.delete(x.ref));
        await b.commit();
      }
      toast(`Deleted ${snap.size} scans`);
    } catch (e) { toast('Failed'); }
  };
}
