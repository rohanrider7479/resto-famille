'use strict';
(() => {
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fold = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// Serveurs publics OpenStreetMap (gratuits, sans clé)
const OVERPASS_URL = 'https://overpass-api.de/api/interpreter'; // source principale (tous les lieux)
const NOMI = 'https://nominatim.openstreetmap.org';             // adresses + source de secours
const OVKEY = 'resto-famille-ovfail';                            // dernier échec du serveur principal
const isApple = /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent);

// ---------- Critères ----------
const yn = v => {
  if (v == null || v === '') return null;
  v = String(v).toLowerCase();
  if (v === 'no' || v === '0') return 'no';
  if (v === 'limited') return 'limited';
  return 'yes';
};
const FEATS = [
  {k:'highchair', label:'Chaise haute', w:3, test:t => yn(t.highchair)},
  {k:'kids_area', label:'Coin jeux', w:3, test:t => {
    const v = [t.kids_area, t['kids_area:indoor'], t['kids_area:outdoor']].map(yn);
    return v.includes('yes') ? 'yes' : v.includes('limited') ? 'limited' : v.includes('no') ? 'no' : null; }},
  {k:'changing_table', label:'Table à langer', w:2, test:t => yn(t.changing_table ?? t.diaper)},
  {k:'wheelchair', label:'Accès poussette', w:1, test:t => yn(t.wheelchair)},
  {k:'outdoor_seating', label:'Terrasse', w:1, test:t => yn(t.outdoor_seating)}
];
const DIETS = [
  {k:'vegetarian', label:'Végétarien'},
  {k:'vegan', label:'Végan'},
  {k:'gluten_free', label:'Sans gluten'},
  {k:'lactose_free', label:'Sans lactose'},
  {k:'halal', label:'Halal'},
  {k:'kosher', label:'Casher'}
];
const TYPES = [
  {k:'restaurant', label:'Restaurant'},
  {k:'fast_food', label:'Restauration rapide'},
  {k:'cafe', label:'Café, salon de thé'},
  {k:'ice_cream', label:'Glacier'}
];
const KIND = {restaurant:'Restaurant', fast_food:'Restauration rapide', cafe:'Café', ice_cream:'Glacier', food_court:'Aire de restauration'};
const CUIS = {pizza:'pizza', italian:'italienne', french:'française', regional:'régionale', burger:'burgers', crepe:'crêperie', pancake:'crêpes', kebab:'kebab', japanese:'japonaise', sushi:'sushis', chinese:'chinoise', indian:'indienne', thai:'thaïe', vietnamese:'vietnamienne', asian:'asiatique', korean:'coréenne', lebanese:'libanaise', moroccan:'marocaine', turkish:'turque', greek:'grecque', spanish:'espagnole', portuguese:'portugaise', mexican:'mexicaine', tex_mex:'tex-mex', american:'américaine', african:'africaine', sandwich:'sandwichs', salad:'salades', chicken:'poulet', steak_house:'grillades', grill:'grillades', seafood:'fruits de mer', fish:'poisson', fish_and_chips:'fish and chips', vegetarian:'végétarienne', vegan:'végane', ice_cream:'glaces', coffee_shop:'café', tea:'thé', cake:'gâteaux', bagel:'bagels', brunch:'brunch', breakfast:'petit-déjeuner', savoyard:'savoyarde', alsatian:'alsacienne', lyonnaise:'lyonnaise', brasserie:'brasserie', international:'internationale', mediterranean:'méditerranéenne', oriental:'orientale', couscous:'couscous', noodle:'nouilles', ramen:'ramen', tapas:'tapas', bubble_tea:'bubble tea', donut:'beignets', friture:'friture', bistro:'bistrot', wok:'wok', poke:'poké'};
const cuisLabel = c => c ? String(c).split(';').slice(0, 3).map(x => { x = x.trim().toLowerCase(); return CUIS[x] || x.replace(/_/g, ' '); }).join(', ') : '';

// ---------- Préférences (gardées sur ce téléphone) ----------
const KEY = 'resto-famille-v1';
let firstVisit = true;
let prefs = {feats:['highchair','kids_area'], diets:[], types:['restaurant','fast_food'], radius:1000, sort:'fam', hideClosed:false, onlyConf:false, cuisine:''};
try { const s = localStorage.getItem(KEY); if (s) { Object.assign(prefs, JSON.parse(s)); firstVisit = false; } } catch (e) {}
const savePrefs = () => { try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch (e) {} };

const chips = (el, list, sel, name) => {
  el.innerHTML = list.map(x => `<label class="chip"><input type="checkbox" name="${name}" value="${x.k}"${sel.includes(x.k) ? ' checked' : ''}><span>${esc(x.label)}</span></label>`).join('');
};
chips($('#fFeats'), FEATS, prefs.feats, 'feat');
chips($('#fDiets'), DIETS, prefs.diets, 'diet');
chips($('#fTypes'), TYPES, prefs.types, 'type');
$('#radius').value = String(prefs.radius);
if (!$('#radius').value) { $('#radius').value = '1000'; prefs.radius = 1000; }
$('#sort').value = prefs.sort === 'near' ? 'near' : 'fam';
$('#hideClosed').checked = !!prefs.hideClosed;
$('#onlyConf').checked = !!prefs.onlyConf;
$('#cuisine').value = prefs.cuisine || '';
if (firstVisit) $('#crit').open = true;

function summary() {
  const parts = FEATS.filter(f => prefs.feats.includes(f.k)).map(f => f.label)
    .concat(DIETS.filter(d => prefs.diets.includes(d.k)).map(d => d.label));
  parts.push(fmtDist(prefs.radius));
  $('#critSum').textContent = '· ' + parts.join(', ');
}

// ---------- Outils ----------
function dist(a, b, c, d) {
  const R = 6371000, r = Math.PI / 180;
  const x = Math.sin((c - a) * r / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin((d - b) * r / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}
function fmtDist(m) { return m < 1000 ? `${Math.max(10, Math.round(m / 10) * 10)}\u00a0m` : `${(m / 1000).toFixed(m < 10000 ? 1 : 0).replace('.', ',').replace(',0', '')}\u00a0km`; }
function fetchT(url, opt = {}, ms = 20000) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), ms);
  const outer = opt.signal;
  if (outer) { if (outer.aborted) c.abort(); else outer.addEventListener('abort', () => c.abort(), {once:true}); }
  return fetch(url, {...opt, signal:c.signal}).finally(() => clearTimeout(t));
}
let nomiChain = Promise.resolve(), nomiLast = 0;
function nomi(url, ms = 15000) {
  const run = async () => {
    const wait = nomiLast + 1100 - Date.now();
    if (wait > 0) await new Promise(r => setTimeout(r, wait));
    nomiLast = Date.now();
    return fetchT(url, {}, ms);
  };
  const p = nomiChain.then(run, run);
  nomiChain = p.catch(() => {});
  return p;
}
function say(kind, text, html) {
  const el = $('#msg'); el.className = 'msg' + (kind ? ' ' + kind : '');
  if (html) el.innerHTML = html; else el.textContent = text || '';
}
function setBusy(b, label) {
  $('#locate').disabled = b; $('#go').disabled = b;
  $('#locate').classList.toggle('busy', b);
  $('#locTxt').textContent = b ? (label || 'Recherche…') : 'Partager ma position';
}

// ---------- Horaires OpenStreetMap (pour « masquer les lieux fermés ») ----------
const DAYS = ['Mo','Tu','We','Th','Fr','Sa','Su'];
function expandDays(spec) {
  const out = new Set();
  for (const part of spec.split(',')) {
    const [a, b] = part.split('-');
    const i = DAYS.indexOf(a), j = b ? DAYS.indexOf(b) : i;
    if (i < 0 || j < 0) return null;
    for (let k = i; ; k = (k + 1) % 7) { out.add(k); if (k === j) break; }
  }
  return [...out];
}
const D = '(?:Mo|Tu|We|Th|Fr|Sa|Su)';
const RULE = new RegExp(`^(${D}(?:\\s*-\\s*${D})?(?:\\s*,\\s*${D}(?:\\s*-\\s*${D})?)*)?\\s*(.*)$`);
function parseOH(s) {
  s = String(s).trim();
  if (/^24\/7$/.test(s)) return {always:true};
  const week = Array(7).fill(null);
  let any = false;
  for (let rule of s.split(';')) {
    rule = rule.trim();
    if (!rule) continue;
    if (/^PH\b/.test(rule)) continue; // jours fériés : ignorés
    const m = rule.match(RULE);
    if (!m) return null;
    const days = m[1] ? expandDays(m[1].replace(/\s+/g, '')) : [0,1,2,3,4,5,6];
    if (!days) return null;
    const rest = m[2].trim();
    let iv;
    if (/^(off|closed)$/i.test(rest)) iv = [];
    else {
      if (!rest) return null;
      iv = [];
      for (const p of rest.split(/\s*,\s*/)) {
        const t = p.match(/^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})\+?$/);
        if (!t) return null;
        const a = +t[1] * 60 + +t[2];
        let b = +t[3] * 60 + +t[4];
        if (a > 1440 || b > 2880) return null;
        if (b > 1440) b -= 1440;
        iv.push([a, b]);
      }
    }
    for (const d of days) week[d] = iv;
    any = true;
  }
  return any ? {week} : null;
}
function isOpen(oh, now) {
  if (oh.always) return true;
  const d = (now.getDay() + 6) % 7, y = (d + 6) % 7, mins = now.getHours() * 60 + now.getMinutes();
  for (const [a, b] of oh.week[d] || []) if (b > a ? (mins >= a && mins < b) : mins >= a) return true;
  for (const [a, b] of oh.week[y] || []) if (b <= a && mins < b) return true;
  return false;
}

// ---------- Lieux ----------
function webOf(t) {
  let w = String(t.website || t['contact:website'] || t.url || '').split(';')[0].trim();
  if (w) {
    if (!/^https?:\/\//i.test(w)) w = 'https://' + w;
    if (/^https?:\/\/[^\s"'<>]+$/i.test(w)) {
      let label = w;
      try { label = new URL(w).hostname.replace(/^www\./, ''); } catch (e) {}
      return {url:w, label};
    }
  }
  let f = String(t['contact:facebook'] || t.facebook || '').split(';')[0].trim();
  if (f) {
    if (!/^https?:\/\//i.test(f)) f = /^[\w.\-]+$/.test(f) ? 'https://www.facebook.com/' + f : '';
    if (f && /^https?:\/\/[^\s"'<>]+$/i.test(f)) return {url:f, label:'Page Facebook'};
  }
  return null;
}
function dietState(t, k) {
  const v = t['diet:' + k];
  if (v === 'yes' || v === 'only') return 'yes';
  if (v === 'limited') return 'limited';
  if (v === 'no') return 'no';
  const c = fold(t.cuisine);
  if ((k === 'vegetarian' && /vegetarian|vegan/.test(c)) || (k === 'vegan' && /vegan/.test(c))) return 'yes';
  return null;
}
const good = v => v === 'yes' || v === 'limited';
const CATS = ['pizza','burger','crepe','asian','ice','cafe','plate'];
function catOf(t) {
  const c = fold(t.cuisine), a = t.amenity;
  if (a === 'ice_cream' || /ice_cream|gelato|frozen_yogurt/.test(c)) return 'ice';
  if (/pizza|italian/.test(c)) return 'pizza';
  if (/crepe|pancake|breton/.test(c)) return 'crepe';
  if (/sushi|japanese|chinese|asian|thai|vietnamese|korean|ramen|noodle|wok|poke/.test(c)) return 'asian';
  if (/burger|american|hot_dog|chicken|sandwich|kebab/.test(c)) return 'burger';
  if (a === 'cafe' || /coffee|tea|cake|bakery|brunch|breakfast/.test(c)) return 'cafe';
  if (a === 'fast_food') return 'burger';
  return 'plate';
}
const icon = c => `<svg aria-hidden="true"><use href="#i-${CATS.includes(c) ? c : 'plate'}"/></svg>`;
const HEART = '<svg aria-hidden="true"><use href="#i-heart"/></svg>';
function normalize(els, p) {
  const out = [], byName = new Map();
  for (const e of els) {
    const t = e.tags || {};
    const lat = e.lat ?? e.center?.lat, lon = e.lon ?? e.center?.lon;
    if (lat == null || lon == null || !t.name) continue;
    const key = fold(t.name);
    const same = (byName.get(key) || []).find(o => dist(o.lat, o.lon, lat, lon) < 60);
    if (same) { if (Object.keys(t).length > Object.keys(same.t).length) { same.t = t; same.id = String(e.type || 'x')[0] + e.id; } continue; }
    const o = {id:String(e.type || 'x')[0] + e.id, lat, lon, d:dist(p.lat, p.lon, lat, lon), t, name:t.name};
    if (!byName.has(key)) byName.set(key, []);
    byName.get(key).push(o);
    out.push(o);
  }
  for (const o of out) {
    const t = o.t;
    o.f = {}; for (const f of FEATS) o.f[f.k] = f.test(t);
    o.dt = {}; for (const d of DIETS) o.dt[d.k] = dietState(t, d.k);
    o.oh = t.opening_hours ? parseOH(t.opening_hours) : null;
    o.kind = KIND[t.amenity] || '';
    o.cuis = cuisLabel(t.cuisine);
    o.site = webOf(t);
    o.cat = catOf(t);
    // Note famille : 1 étoile par équipement enfant confirmé (½ si « en partie »)
    o.note = FEATS.reduce((s, f) => s + (o.f[f.k] === 'yes' ? 1 : o.f[f.k] === 'limited' ? .5 : 0), 0);
  }
  return out;
}
function famScore(o) {
  let s = 0;
  for (const f of FEATS) {
    const v = o.f[f.k];
    if (good(v)) s += (v === 'yes' ? f.w : f.w / 2) * (prefs.feats.includes(f.k) ? 3 : 1);
  }
  for (const k of prefs.diets) { const v = o.dt[k]; if (v === 'yes') s += 3; else if (v === 'limited') s += 1.5; }
  return s;
}
const fmtNote = n => String(n).replace('.', ',');
function dirLink(o) {
  const known = typeof o.d === 'number', w = known && o.d < 2000;
  return isApple
    ? `https://maps.apple.com/?daddr=${o.lat},${o.lon}${known ? `&dirflg=${w ? 'w' : 'd'}` : ''}`
    : `https://www.google.com/maps/dir/?api=1&destination=${o.lat},${o.lon}${known ? `&travelmode=${w ? 'walking' : 'driving'}` : ''}`;
}

// ---------- Adresses (étiquettes OpenStreetMap, complétées par Nominatim) ----------
const addrCache = new Map(), pending = new Set();
function addrFrom(o, a) {
  const t = o.t; a = a || {};
  const road = t['addr:street'] || t['addr:place'] || a.road || a.pedestrian || a.square || a.footway || a.place || '';
  const street = [t['addr:housenumber'] || a.house_number, road].filter(Boolean).join(' ');
  const loc = [t['addr:postcode'] || a.postcode, t['addr:city'] || a.city || a.town || a.village || a.municipality].filter(Boolean).join(' ');
  return road ? [street, loc].filter(Boolean).join(', ') : '';
}
const needLookup = o => !((o.t['addr:street'] || o.t['addr:place']) && (o.t['addr:city'] || o.t['addr:postcode']));
const place = o => [o.name, addrFrom(o, addrCache.get(o.id)) || pos?.city || ''].filter(Boolean).join(', ');
const gSearch = o => `https://www.google.com/search?q=${encodeURIComponent(place(o))}`;
const gMaps = o => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place(o))}`;

async function fillAddresses(list) {
  const need = list.filter(o => needLookup(o) && !addrCache.has(o.id) && !pending.has(o.id)).slice(0, 50);
  if (!need.length) return;
  need.forEach(o => pending.add(o.id));
  try {
    const ids = need.map(o => o.id[0].toUpperCase() + o.id.slice(1)).join(',');
    const r = await nomi(`${NOMI}/lookup?format=jsonv2&addressdetails=1&accept-language=fr&osm_ids=${ids}`);
    if (r.ok) for (const p of await r.json()) addrCache.set(String(p.osm_type || '')[0] + p.osm_id, p.address || {});
  } catch (e) {}
  for (const o of need) {
    pending.delete(o.id);
    if (!addrCache.has(o.id)) addrCache.set(o.id, null);
    paint(o);
  }
}
function paint(o) {
  const el = document.querySelector(`[data-addr="${o.id}"]`);
  if (!el) return;
  const s = addrFrom(o, addrCache.get(o.id));
  el.textContent = s || 'Adresse non renseignée';
  if (s) { el.href = dirLink(o); el.target = '_blank'; el.rel = 'noopener'; } else el.removeAttribute('href');
  const se = document.querySelector(`[data-site="${o.id}"]`); if (se) se.href = gSearch(o);
  const rv = document.querySelector(`[data-rev="${o.id}"]`); if (rv) rv.href = gMaps(o);
}

// ---------- État ----------
let pos = null, places = [], current = [], shown = 30, searchCtl = null;
const byId = new Map();

// ---------- Petits plaisirs : salutation, toast ----------
function greet() {
  const h = new Date().getHours();
  $('#hello').textContent = h >= 6 && h < 10 ? 'Bonjour ! Un petit-déjeuner en famille ?'
    : h >= 10 && h < 11 ? 'Une petite faim ?'
    : h >= 11 && h < 14 ? 'C\u2019est l\u2019heure du déjeuner !'
    : h >= 14 && h < 17 ? 'Une pause goûter ?'
    : h >= 17 && h < 22 ? 'Ce soir, on dîne où ?'
    : 'Une envie de dernière minute ?';
}
let toastT = 0;
function toast(text) {
  const el = $('#toast'); el.textContent = text; el.classList.add('on');
  clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('on'), 2200);
}

// ---------- Favoris (gardés sur ce téléphone) ----------
const FKEY = 'resto-famille-favs';
let favs = [];
try { favs = JSON.parse(localStorage.getItem(FKEY) || '[]'); } catch (e) {}
if (!Array.isArray(favs)) favs = [];
const saveFavs = () => { try { localStorage.setItem(FKEY, JSON.stringify(favs)); } catch (e) {} };
const isFav = id => favs.some(f => f.id === id);
function renderFavs() {
  $('#favs').hidden = !favs.length;
  $('#favList').innerHTML = favs.map(f => {
    const c = CATS.includes(f.cat) ? f.cat : 'plate';
    const site = f.site && /^https?:\/\//i.test(f.site.url || '') ? f.site : null;
    return `<li class="fcard">
<div class="top"><span class="ava sm c-${c}">${icon(c)}</span>
<div class="ttl"><h3>${esc(f.name)}</h3>${f.note > 0 ? `<span class="stars sm" style="--p:${Math.min(5, +f.note || 0) * 20}%" aria-hidden="true"></span>` : ''}</div>
<button class="fav" type="button" data-fav="${esc(f.id)}" aria-pressed="true" aria-label="Retirer des favoris">${HEART}</button></div>
${f.addr ? `<a class="fl" href="${esc(dirLink({lat:+f.lat, lon:+f.lon}))}" target="_blank" rel="noopener">${esc(f.addr)}</a>` : ''}
${site ? `<a class="fl" href="${esc(site.url)}" target="_blank" rel="noopener">${esc(site.label)}</a>` : ''}
</li>`;
  }).join('');
}
function syncHearts() {
  document.querySelectorAll('.card [data-fav]').forEach(b => {
    const on = isFav(b.dataset.fav);
    b.setAttribute('aria-pressed', on);
    b.setAttribute('aria-label', on ? 'Retirer des favoris' : 'Ajouter aux favoris');
  });
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-fav]');
  if (!b) return;
  const id = b.dataset.fav;
  if (isFav(id)) { favs = favs.filter(f => f.id !== id); toast('Retiré de vos favoris'); }
  else {
    const o = byId.get(id);
    if (!o) return;
    favs.unshift({id:o.id, name:o.name, addr:addrFrom(o, addrCache.get(o.id)), site:o.site, lat:o.lat, lon:o.lon, note:o.note, cat:o.cat});
    toast('Ajouté à vos favoris \u2665');
  }
  saveFavs(); renderFavs(); syncHearts();
  const btn = document.querySelector(`.card [data-fav="${CSS.escape(id)}"]`);
  if (btn) { btn.classList.remove('pop'); void btn.offsetWidth; btn.classList.add('pop'); }
});

// ---------- Position ----------
function geoError(err) {
  if (err && err.code === 1) {
    say('err', '', `<strong>La position a été refusée.</strong> Pour l'autoriser sur iPhone :<ol>
<li>Réglages › Confidentialité et sécurité › Service de localisation : activé.</li>
<li>Sur la même page, « Sites web Safari » : choisir « Lorsque l'app est active » et activer « Position exacte ».</li>
<li>Dans Safari, menu de la page (aA ou •••) › Réglages du site web › Position › Autoriser.</li>
</ol>Puis touchez à nouveau « Partager ma position ». Vous pouvez aussi taper une adresse.`);
  } else if (err && err.code === 3) {
    say('err', 'La position met trop de temps à arriver. Réessayez, ou tapez une adresse.');
  } else {
    say('err', 'Position introuvable pour le moment (signal faible ?). Réessayez, ou tapez une adresse.');
  }
}
$('#locate').addEventListener('click', () => {
  if (!window.isSecureContext) { say('err', 'Cette page doit être ouverte en https pour accéder à votre position.'); return; }
  if (!('geolocation' in navigator)) { say('err', 'Ce navigateur ne donne pas accès à la position. Tapez une adresse.'); return; }
  setBusy(true, 'Localisation…');
  say('', 'Recherche de votre position…');
  navigator.geolocation.getCurrentPosition(p => {
    pos = {lat:p.coords.latitude, lon:p.coords.longitude, acc:p.coords.accuracy || 0, label:'autour de vous', city:''};
    reverse(pos);
    search();
  }, err => { setBusy(false); geoError(err); }, {enableHighAccuracy:true, timeout:15000, maximumAge:60000});
});

$('#addr').addEventListener('submit', async e => {
  e.preventDefault();
  const q = $('#q').value.trim();
  if (!q) { say('err', 'Tapez une adresse, un quartier ou une ville.'); return; }
  $('#q').blur();
  const m = q.match(/^\s*(-?\d{1,2}(?:[.]\d+)?)\s*[,; ]\s*(-?\d{1,3}(?:[.]\d+)?)\s*$/);
  if (m) { pos = {lat:+m[1], lon:+m[2], acc:0, label:q, city:''}; search(); return; }
  setBusy(true, 'Recherche…');
  say('', 'Recherche de l\'adresse…');
  try {
    const r = await nomi(`${NOMI}/search?format=jsonv2&limit=1&addressdetails=1&accept-language=fr&q=${encodeURIComponent(q)}`);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json();
    if (!j.length) { setBusy(false); say('err', 'Adresse introuvable. Ajoutez la ville, par exemple « place Bellecour, Lyon ».'); return; }
    const a = j[0].address || {};
    pos = {lat:+j[0].lat, lon:+j[0].lon, acc:0, label:String(j[0].display_name || q).split(',').slice(0, 3).join(','), city:a.city || a.town || a.village || a.municipality || ''};
    search();
  } catch (err) {
    setBusy(false);
    say('err', 'Impossible de trouver cette adresse pour le moment. Vérifiez la connexion et réessayez.');
  }
});

async function reverse(p) {
  try {
    const r = await nomi(`${NOMI}/reverse?format=jsonv2&zoom=18&accept-language=fr&lat=${p.lat}&lon=${p.lon}`, 10000);
    if (!r.ok) return;
    const a = (await r.json()).address || {};
    const street = [a.house_number, a.road || a.pedestrian || a.square].filter(Boolean).join(' ');
    const city = a.city || a.town || a.village || a.municipality || '';
    const lbl = [street, city].filter(Boolean).join(', ');
    if (pos === p) { p.city = city; if (lbl) { p.label = 'près de ' + lbl; renderCount(); } }
  } catch (e) {}
}

// ---------- Recherche des restaurants ----------
let lastSource = '', lastTypes = '', srcNote = '';
async function viaOverpass(p, signal) {
  const q = `[out:json][timeout:25];nwr["amenity"~"^(restaurant|fast_food|cafe|ice_cream|food_court)$"]["name"](around:${prefs.radius},${p.lat.toFixed(6)},${p.lon.toFixed(6)});out center;`;
  let r;
  try {
    r = await fetchT(OVERPASS_URL, {method:'POST', body:'data=' + encodeURIComponent(q), headers:{'Content-Type':'application/x-www-form-urlencoded'}, signal}, 12000);
  } catch (e) { throw new Error(signal.aborted ? 'annulé' : 'pas de réponse'); }
  if (!r.ok) throw new Error('code ' + r.status);
  let j;
  try { j = await r.json(); } catch (e) { throw new Error('réponse illisible'); }
  const els = j.elements || [];
  if (!els.length && /error/i.test(j.remark || '')) throw new Error('surchargé');
  return els;
}
async function viaNominatim(p, signal) {
  const dLat = prefs.radius / 111320, dLon = prefs.radius / (111320 * Math.cos(p.lat * Math.PI / 180));
  const vb = [p.lon - dLon, p.lat + dLat, p.lon + dLon, p.lat - dLat].map(v => v.toFixed(5)).join(',');
  const els = [];
  let ok = 0;
  for (const k of prefs.types) {
    if (signal.aborted) throw new Error('annulé');
    try {
      const r = await nomi(`${NOMI}/search?format=jsonv2&amenity=${k}&viewbox=${vb}&bounded=1&limit=40&extratags=1&addressdetails=1&accept-language=fr`);
      if (!r.ok) continue;
      const arr = await r.json();
      ok++;
      for (const x of arr) {
        if (x.category && x.category !== 'amenity') continue;
        const id = String(x.osm_type || '')[0] + x.osm_id;
        if (x.address) addrCache.set(id, x.address);
        els.push({type:x.osm_type, id:x.osm_id, lat:+x.lat, lon:+x.lon, tags:{...(x.extratags || {}), amenity:x.type || k, name:x.name || ''}});
      }
    } catch (e) {}
  }
  if (!ok) throw new Error('pas de réponse');
  return els;
}
async function search() {
  const p = pos;
  if (!p) return;
  if (searchCtl) searchCtl.abort();
  const ctl = searchCtl = new AbortController();
  setBusy(true, 'Recherche…');
  say('', `Recherche des restaurants à moins de ${fmtDist(prefs.radius)}…`);
  $('#intro').hidden = true;
  $('#count').textContent = ''; $('#legend').hidden = true; $('#more').hidden = true;
  $('#list').innerHTML = '<li class="sk"></li>'.repeat(3);

  let els = null, why = '';
  let skip = false;
  try { skip = Date.now() - (+localStorage.getItem(OVKEY) || 0) < 15 * 60000; } catch (e) {}
  if (!skip) {
    try {
      els = await viaOverpass(p, ctl.signal);
      lastSource = 'overpass';
      try { localStorage.removeItem(OVKEY); } catch (e) {}
    } catch (e) {
      if (ctl.signal.aborted || ctl !== searchCtl) return;
      why = e.message;
      try { localStorage.setItem(OVKEY, String(Date.now())); } catch (x) {}
    }
  } else why = 'indisponible il y a peu';
  if (!els) {
    say('', 'Le serveur principal ne répond pas : j\u2019utilise le service de secours…');
    try {
      els = await viaNominatim(p, ctl.signal);
      lastSource = 'nominatim';
    } catch (e) {
      if (ctl.signal.aborted || ctl !== searchCtl) return;
      setBusy(false);
      $('#list').innerHTML = '';
      say('err', `Aucun service de restaurants n'a répondu (principal : ${why} ; secours : ${e.message}). Vérifiez la connexion internet, puis réessayez dans une minute.`);
      return;
    }
  }
  if (ctl !== searchCtl) return;
  setBusy(false);
  document.body.classList.add('used');
  places = normalize(els, p).filter(o => o.d <= prefs.radius * 1.05);
  lastTypes = prefs.types.join();
  srcNote = lastSource === 'nominatim' ? `Serveur principal indisponible (${why}) : résultats du service de secours OpenStreetMap, 40 lieux au plus par type.` : '';
  shown = 30;
  if (p.acc > 1000) say('err', `Position approximative (à ${fmtDist(p.acc)} près). Pour plus de précision : Réglages › Confidentialité et sécurité › Service de localisation › Sites web Safari › activer « Position exacte ».`);
  else say('', '');
  $('#intro').hidden = true;
  if (window.innerWidth < 700) $('#crit').open = false;
  render();
}

// ---------- Affichage ----------
let lastExtra = '';
function renderCount() {
  if (!pos) return;
  const n = current.length;
  $('#count').innerHTML = `<strong>${n}</strong> lieu${n > 1 ? 'x' : ''} à moins de ${fmtDist(prefs.radius)}, ${esc(pos.label || '')}${lastExtra}${srcNote ? `<br><span class="mut">${esc(srcNote)}</span>` : ''}`;
}
function card(o, i) {
  const n = o.note;
  const why = FEATS.filter(f => good(o.f[f.k])).map(f => f.label + (o.f[f.k] === 'limited' ? ' (en partie)' : ''))
    .concat(DIETS.filter(d => good(o.dt[d.k])).map(d => d.label + (o.dt[d.k] === 'limited' ? ' (quelques plats)' : '')));
  const addr = addrFrom(o, addrCache.get(o.id));
  const waiting = !addr && needLookup(o) && !addrCache.has(o.id);
  const rate = n > 0
    ? `<span class="stars" style="--p:${n * 20}%" aria-hidden="true"></span><strong>${fmtNote(n)}/5</strong><span class="lbl">note famille</span>`
    : `<span class="stars" style="--p:0%" aria-hidden="true"></span><span class="lbl">Pas de note : équipements enfants non renseignés</span>`;
  const addrA = addr
    ? `<a data-addr="${o.id}" href="${esc(dirLink(o))}" target="_blank" rel="noopener">${esc(addr)}</a>`
    : `<a data-addr="${o.id}">${waiting ? 'Recherche de l\'adresse…' : 'Adresse non renseignée'}</a>`;
  const site = o.site
    ? `<a href="${esc(o.site.url)}" target="_blank" rel="noopener">${esc(o.site.label)}</a>`
    : `<a class="soft" data-site="${o.id}" href="${esc(gSearch(o))}" target="_blank" rel="noopener">Non renseigné · chercher sur Google</a>`;
  const fav = isFav(o.id);
  const best = prefs.sort !== 'near' && i === 0 && n >= 3;
  return `<li class="card" id="r-${o.id}" style="--i:${Math.min(i, 8)}">
${best ? '<span class="ribbon">Coup de cœur famille</span>' : ''}
<div class="top"><span class="ava c-${o.cat}">${icon(o.cat)}</span>
<div class="ttl"><h2>${esc(o.name)}</h2><p class="kind">${esc([o.kind, o.cuis, fmtDist(o.d)].filter(Boolean).join(' · '))}</p></div>
<button class="fav" type="button" data-fav="${o.id}" aria-pressed="${fav}" aria-label="${fav ? 'Retirer des favoris' : 'Ajouter aux favoris'}">${HEART}</button></div>
<div class="rate" style="--i:${Math.min(i, 8)}">${rate}</div>
${why.length ? `<p class="why">${why.map(w => `<span>${esc(w)}</span>`).join('')}</p>` : ''}
<p class="line"><span class="k">Adresse</span>${addrA}</p>
<p class="line"><span class="k">Site</span>${site}</p>
<p class="line"><span class="k">Avis</span><a data-rev="${o.id}" href="${esc(gMaps(o))}" target="_blank" rel="noopener">Voir les avis Google</a></p>
</li>`;
}

function render() {
  if (!pos) return;
  const now = new Date();
  const cq = fold((prefs.cuisine || '').trim());
  let hiddenNo = 0, hiddenClosed = 0;
  const list = places.filter(o => {
    const type = o.t.amenity === 'food_court' ? 'restaurant' : o.t.amenity;
    if (!prefs.types.includes(type)) return false;
    if (cq && !fold([o.name, o.t.cuisine, o.cuis].join(' ')).includes(cq)) return false;
    const imp = prefs.feats.map(k => o.f[k]).concat(prefs.diets.map(k => o.dt[k]));
    if (imp.includes('no')) { hiddenNo++; return false; }
    if (prefs.onlyConf && !imp.every(good)) return false;
    if (prefs.hideClosed && o.oh && !isOpen(o.oh, now)) { hiddenClosed++; return false; }
    return true;
  });
  for (const o of list) o.score = famScore(o);
  list.sort(prefs.sort === 'near' ? (a, b) => a.d - b.d : (a, b) => b.note - a.note || b.score - a.score || a.d - b.d);
  current = list;
  byId.clear();
  for (const o of list) byId.set(o.id, o);

  lastExtra = '';
  if (hiddenNo) lastExtra += `<br><span class="mut">${hiddenNo} autre${hiddenNo > 1 ? 's' : ''} masqué${hiddenNo > 1 ? 's' : ''} : ils indiquent ne pas avoir un de vos critères.</span>`;
  if (hiddenClosed) lastExtra += `<br><span class="mut">${hiddenClosed} fermé${hiddenClosed > 1 ? 's' : ''} en ce moment, masqué${hiddenClosed > 1 ? 's' : ''}.</span>`;
  renderCount();
  $('#legend').hidden = !list.length;

  if (!places.length) {
    $('#list').innerHTML = `<li class="empty">Aucun restaurant référencé à moins de ${fmtDist(prefs.radius)}. Agrandissez la distance dans « Nos critères ».</li>`;
  } else if (!list.length) {
    $('#list').innerHTML = `<li class="empty">Aucun lieu ne correspond à tous vos critères. Décochez un critère, ou agrandissez la distance.</li>`;
  } else {
    $('#list').innerHTML = list.slice(0, shown).map(card).join('');
  }
  $('#more').hidden = list.length <= shown;
  fillAddresses(list.slice(0, shown));
}
$('#more').addEventListener('click', () => { shown += 30; render(); });

// ---------- Critères ----------
$('#crit').addEventListener('change', () => {
  const oldR = prefs.radius;
  const vals = n => [...document.querySelectorAll(`input[name=${n}]:checked`)].map(i => i.value);
  prefs.feats = vals('feat'); prefs.diets = vals('diet'); prefs.types = vals('type');
  prefs.radius = +$('#radius').value; prefs.sort = $('#sort').value;
  prefs.hideClosed = $('#hideClosed').checked; prefs.onlyConf = $('#onlyConf').checked;
  prefs.cuisine = $('#cuisine').value;
  savePrefs(); summary();
  if (pos && (prefs.radius !== oldR || (lastSource === 'nominatim' && prefs.types.join() !== lastTypes))) search(); else render();
});
$('#cuisine').addEventListener('input', () => { prefs.cuisine = $('#cuisine').value; savePrefs(); render(); });

summary();
greet();
renderFavs();
if (isApple && /Mobile/.test(navigator.userAgent) && !navigator.standalone) $('#install').hidden = false;
})();
