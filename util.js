// Pure helpers (no browser or Firebase imports) so they can be tested in Node.
export const MEALS = ['Breakfast', 'Lunch', 'Supper'];

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function today() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

export const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

const AL = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function newId(taken) {
  let id;
  do {
    id = 'C' + Array.from(crypto.getRandomValues(new Uint8Array(6)), b => AL[b % AL.length]).join('');
  } while (taken.has(id));
  taken.add(id);
  return id;
}

export function parseCSV(text) {
  text = String(text).replace(/^﻿/, '');
  const rows = [];
  let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; }
      else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cur); cur = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cur); cur = ''; rows.push(row); row = [];
    } else cur += ch;
  }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
  return rows.filter(r => r.some(x => x.trim() !== ''));
}

export function rowsToCampers(rows) {
  const out = { campers: [], errors: [] };
  if (!rows.length) { out.errors.push('The file is empty.'); return out; }
  const h = rows[0].map(x => x.toLowerCase().replace(/[^a-z]/g, ''));
  const col = names => h.findIndex(x => names.includes(x));
  const iN = col(['name', 'fullname', 'camper']);
  const iC = col(['church']);
  const iD = col(['district']);
  const iM = col(['mealtype', 'meal', 'diettype']);
  const iS = col(['specialdiet', 'special', 'diet', 'notes', 'dietnote']);
  if (iN < 0) { out.errors.push('No "name" column found in the first row.'); return out; }
  rows.slice(1).forEach((r, i) => {
    const get = k => (k < 0 ? '' : (r[k] || '').trim());
    const name = get(iN);
    if (!name) { out.errors.push('Row ' + (i + 2) + ': no name, skipped'); return; }
    const mealType = /^v/i.test(get(iM)) ? 'Vegetarian' : 'Regular';
    const s = get(iS);
    let diet = 'None', dietNote = '';
    if (s && !/^(none|no|n\/a|nil|-)$/i.test(s)) {
      if (/pepper/i.test(s)) { diet = 'Pepper-free'; dietNote = s.length > 20 ? s : ''; }
      else { diet = 'Other'; dietNote = s; }
    }
    out.campers.push({ name, church: get(iC), district: get(iD), mealType, diet, dietNote });
  });
  return out;
}

const csvEscape = v => { v = String(v ?? ''); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
export const toCSV = rows => rows.map(r => r.map(csvEscape).join(',')).join('\n');
