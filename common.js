import { db } from './firebase.js';
import { collection, doc, onSnapshot } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { esc } from './util.js';
export * from './util.js';

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

export const state = {
  user: null, role: '', name: '',
  campers: new Map(),
  settings: { campName: 'Youth Camp', startDate: '', endDate: '' },
  subs: new Set(), cleanup: null
};
const notify = () => state.subs.forEach(f => f());

export function startData() {
  onSnapshot(collection(db, 'campers'), snap => {
    snap.docChanges().forEach(ch => {
      if (ch.type === 'removed') state.campers.delete(ch.doc.id);
      else state.campers.set(ch.doc.id, { id: ch.doc.id, ...ch.doc.data() });
    });
    notify();
  });
  onSnapshot(doc(db, 'settings', 'camp'), s => {
    if (s.exists()) Object.assign(state.settings, s.data());
    const t = document.getElementById('title');
    if (t) t.textContent = state.settings.campName || 'Camp Meal Pass';
    notify();
  });
}

export const activeList = () => [...state.campers.values()].filter(c => c.active !== false);

export function toast(m) {
  const t = $('#toast');
  t.textContent = m; t.className = 'show';
  clearTimeout(toast.t);
  toast.t = setTimeout(() => (t.className = ''), 2800);
}

export function badges(c) {
  let h = c.mealType === 'Vegetarian'
    ? '<span class="b v">VEGETARIAN</span>'
    : '<span class="b r">REGULAR</span>';
  if (c.diet === 'Pepper-free') h += '<span class="b p">NO PEPPER</span>';
  if (c.diet === 'Other' || (c.dietNote && c.diet !== 'Pepper-free')) h += `<span class="b o">${esc(c.dietNote || 'SPECIAL DIET')}</span>`;
  else if (c.diet === 'Pepper-free' && c.dietNote) h += `<span class="b o">${esc(c.dietNote)}</span>`;
  return h;
}

export async function resizeImage(file, w = 160, h = 200) {
  const bmp = await createImageBitmap(file);
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const s = Math.max(w / bmp.width, h / bmp.height);
  const dw = bmp.width * s, dh = bmp.height * s;
  cv.getContext('2d').drawImage(bmp, (w - dw) / 2, (h - dh) / 2, dw, dh);
  return cv.toDataURL('image/jpeg', 0.65);
}

export function beep(ok) {
  try {
    if (navigator.vibrate) navigator.vibrate(ok ? 80 : [120, 60, 120]);
    const ac = beep.ac || (beep.ac = new (window.AudioContext || window.webkitAudioContext)());
    const o = ac.createOscillator(), g = ac.createGain();
    o.connect(g); g.connect(ac.destination);
    o.frequency.value = ok ? 880 : 220; g.gain.value = 0.15;
    o.start(); o.stop(ac.currentTime + (ok ? 0.12 : 0.35));
  } catch (e) { /* ignore */ }
}

export function download(name, text, type = 'text/csv') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
}
