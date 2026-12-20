'use strict';
(() => {
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fold = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// Serveurs publics OpenStreetMap (gratuits, sans clé)
const OVERPASS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter'
];
const NOMI = 'https://nominatim.openstreetmap.org';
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
function fmtDist(m) { return m < 1000 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${(m / 1000).toFixed(m < 10000 ? 1 : 0).replace('.', ',').replace(',0', '')} km`; }
function fetchT(url, opt = {}, ms = 20000) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), ms);
  const outer = opt.signal;
  if (outer) { if (outer.aborted) c.abort(); else outer.addEventListener('abort', () => c.abort(), {once:true}); }
  return fetch(url, {...opt, signal:c.signal}).finally(() => clearTimeout(t));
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
  const w = o.d < 2000;
  return isApple
    ? `https://maps.apple.com/?daddr=${o.lat},${o.lon}&dirflg=${w ? 'w' : 'd'}`
    : `https://www.google.com/maps/dir/?api=1&destination=${o.lat},${o.lon}&travelmode=${w ? 'walking' : 'driving'}`;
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
    const r = await fetchT(`${NOMI}/lookup?format=jsonv2&addressdetails=1&accept-language=fr&osm_ids=${ids}`, {}, 15000);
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
    pos = {lat:p.coords.latitude, lon:p.coords.longitude, acc:p.coords.accuracy || 0, label:'votre position', city:''};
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
    const r = await fetchT(`${NOMI}/search?format=jsonv2&limit=1&addressdetails=1&accept-language=fr&q=${encodeURIComponent(q)}`, {}, 15000);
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
    const r = await fetchT(`${NOMI}/reverse?format=jsonv2&zoom=18&accept-language=fr&lat=${p.lat}&lon=${p.lon}`, {}, 10000);
    if (!r.ok) return;
    const a = (await r.json()).address || {};
    const street = [a.house_number, a.road || a.pedestrian || a.square].filter(Boolean).join(' ');
    const city = a.city || a.town || a.village || a.municipality || '';
    const lbl = [street, city].filter(Boolean).join(', ');
    if (pos === p) { p.city = city; if (lbl) { p.label = 'près de ' + lbl; renderCount(); } }
  } catch (e) {}
}

// ---------- Recherche des restaurants ----------
async function search() {
  const p = pos;
  if (!p) return;
  if (searchCtl) searchCtl.abort();
  const ctl = searchCtl = new AbortController();
  setBusy(true, 'Recherche…');
  say('', `Recherche des restaurants à moins de ${fmtDist(prefs.radius)}…`);
  const q = `[out:json][timeout:25];nwr["amenity"~"^(restaurant|fast_food|cafe|ice_cream|food_court)$"]["name"](around:${prefs.radius},${p.lat.toFixed(6)},${p.lon.toFixed(6)});out center;`;
  let data = null;
  for (const url of OVERPASS) {
    try {
      const r = await fetchT(url, {method:'POST', body:'data=' + encodeURIComponent(q), headers:{'Content-Type':'application/x-www-form-urlencoded'}, signal:ctl.signal}, 30000);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      data = await r.json();
      break;
    } catch (e) {
      if (ctl.signal.aborted) return;
    }
  }
  if (ctl !== searchCtl) return;
  setBusy(false);
  if (!data) { say('err', 'Le service de restaurants ne répond pas (surchargé ou pas de réseau). Réessayez dans une minute.'); return; }
  places = normalize(data.elements || [], p);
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
  $('#count').innerHTML = `<strong>${n}</strong> lieu${n > 1 ? 'x' : ''} à moins de ${fmtDist(prefs.radius)}, ${esc(pos.label || '')}${lastExtra}`;
}
function card(o) {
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
  return `<li class="card" id="r-${o.id}">
<div class="top"><h2>${esc(o.name)}</h2><span class="dist">${fmtDist(o.d)}</span></div>
${o.kind || o.cuis ? `<p class="kind">${esc([o.kind, o.cuis].filter(Boolean).join(' · '))}</p>` : ''}
<div class="rate">${rate}</div>
${why.length ? `<p class="why">${why.map(esc).join(' · ')}</p>` : ''}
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
  if (pos && prefs.radius !== oldR) search(); else render();
});
$('#cuisine').addEventListener('input', () => { prefs.cuisine = $('#cuisine').value; savePrefs(); render(); });

summary();
if (isApple && /Mobile/.test(navigator.userAgent) && !navigator.standalone) $('#install').hidden = false;
})();
