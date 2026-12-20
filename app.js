'use strict';
(() => {
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fold = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// Version : la changer aussi dans version.json et dans index.html (?v=) à chaque mise à jour
const APP_VERSION = '8';

// ---------- Sources ----------
// Google Maps (Places API New) avec la clé gardée sur ce téléphone ; sinon OpenStreetMap (gratuit, sans clé)
const GPLACES = 'https://places.googleapis.com/v1/places';
const GKEY = 'resto-famille-gkey';
const OVERPASS_URL = 'https://overpass-api.de/api/interpreter';
const NOMI = 'https://nominatim.openstreetmap.org';
const OVKEY = 'resto-famille-ovfail';                            // dernier échec du serveur Overpass
const isApple = /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent);
let gkey = '';
try { gkey = localStorage.getItem(GKEY) || ''; } catch (e) {}
const modeSrc = () => gkey ? 'google' : 'osm';

// ---------- Critères ----------
const yn = v => {
  if (v == null || v === '') return null;
  v = String(v).toLowerCase();
  if (v === 'no' || v === '0') return 'no';
  if (v === 'limited') return 'limited';
  return 'yes';
};
const tri = v => v === true ? 'yes' : v === false ? 'no' : null;
const FEATS_OSM = [
  {k:'highchair', label:'Chaise haute', test:t => yn(t.highchair)},
  {k:'kids_area', label:'Coin jeux', test:t => {
    const v = [t.kids_area, t['kids_area:indoor'], t['kids_area:outdoor']].map(yn);
    return v.includes('yes') ? 'yes' : v.includes('limited') ? 'limited' : v.includes('no') ? 'no' : null; }},
  {k:'changing_table', label:'Table à langer', test:t => yn(t.changing_table ?? t.diaper)},
  {k:'wheelchair', label:'Accès poussette', test:t => yn(t.wheelchair)},
  {k:'outdoor_seating', label:'Terrasse', test:t => yn(t.outdoor_seating)}
];
const FEATS_G = [
  {k:'kids', label:'Adapté aux enfants', test:x => tri(x.goodForChildren)},
  {k:'kids_menu', label:'Menu enfant', test:x => tri(x.menuForChildren)},
  {k:'restroom', label:'Toilettes', test:x => tri(x.restroom)},
  {k:'wheelchair', label:'Accès poussette', test:x => tri(x.accessibilityOptions?.wheelchairAccessibleEntrance)},
  {k:'outdoor_seating', label:'Terrasse', test:x => tri(x.outdoorSeating)}
];
const DIETS = [
  {k:'vegetarian', label:'Végétarien'},
  {k:'vegan', label:'Végan'},
  {k:'gluten_free', label:'Sans gluten'},
  {k:'lactose_free', label:'Sans lactose'},
  {k:'halal', label:'Halal'},
  {k:'kosher', label:'Casher'}
];
const DIETS_G = DIETS.filter(d => d.k === 'vegetarian'); // Google n'indique que l'option végétarienne
const featsOf = src => src === 'google' ? FEATS_G : FEATS_OSM;
const dietsOf = src => src === 'google' ? DIETS_G : DIETS;
const TYPES = [
  {k:'restaurant', label:'Restaurant'},
  {k:'fast_food', label:'Restauration rapide'},
  {k:'cafe', label:'Café, salon de thé'},
  {k:'ice_cream', label:'Glacier'}
];
const GTYPES = {restaurant:['restaurant'], fast_food:['fast_food_restaurant'], cafe:['cafe', 'coffee_shop'], ice_cream:['ice_cream_shop']};
// Recherche Google par type de lieu (recherche par texte : 3 pages de 20 lieux au plus)
const GQUERY = {restaurant:{q:'restaurant', t:'restaurant'}, fast_food:{q:'fast-food', t:'fast_food_restaurant'}, cafe:{q:'café', t:'cafe'}, ice_cream:{q:'glacier', t:'ice_cream_shop'}};
const KIND = {restaurant:'Restaurant', fast_food:'Restauration rapide', cafe:'Café', ice_cream:'Glacier', food_court:'Aire de restauration'};
const CUIS = {pizza:'pizza', italian:'italienne', french:'française', regional:'régionale', burger:'burgers', crepe:'crêperie', pancake:'crêpes', kebab:'kebab', japanese:'japonaise', sushi:'sushis', chinese:'chinoise', indian:'indienne', thai:'thaïe', vietnamese:'vietnamienne', asian:'asiatique', korean:'coréenne', lebanese:'libanaise', moroccan:'marocaine', turkish:'turque', greek:'grecque', spanish:'espagnole', portuguese:'portugaise', mexican:'mexicaine', tex_mex:'tex-mex', american:'américaine', african:'africaine', sandwich:'sandwichs', salad:'salades', chicken:'poulet', steak_house:'grillades', grill:'grillades', seafood:'fruits de mer', fish:'poisson', fish_and_chips:'fish and chips', vegetarian:'végétarienne', vegan:'végane', ice_cream:'glaces', coffee_shop:'café', tea:'thé', cake:'gâteaux', bagel:'bagels', brunch:'brunch', breakfast:'petit-déjeuner', savoyard:'savoyarde', alsatian:'alsacienne', lyonnaise:'lyonnaise', brasserie:'brasserie', international:'internationale', mediterranean:'méditerranéenne', oriental:'orientale', couscous:'couscous', noodle:'nouilles', ramen:'ramen', tapas:'tapas', bubble_tea:'bubble tea', donut:'beignets', friture:'friture', bistro:'bistrot', wok:'wok', poke:'poké'};
const cuisLabel = c => c ? String(c).split(';').slice(0, 3).map(x => { x = x.trim().toLowerCase(); return CUIS[x] || x.replace(/_/g, ' '); }).join(', ') : '';

// ---------- Préférences (gardées sur ce téléphone) ----------
const KEY = 'resto-famille-v1';
let firstVisit = true;
let prefs = {feats:['kids','highchair'], diets:[], types:['restaurant','fast_food'], radius:1000, hideClosed:false, cuisine:''};
try { const s = localStorage.getItem(KEY); if (s) { Object.assign(prefs, JSON.parse(s)); firstVisit = false; } } catch (e) {}
if (!Array.isArray(prefs.feats)) prefs.feats = [];
if (!Array.isArray(prefs.diets)) prefs.diets = [];
if (!Array.isArray(prefs.types)) prefs.types = ['restaurant','fast_food'];
delete prefs.sort; delete prefs.onlyConf; // réglages retirés (tri par note, filtre souple)
if (!prefs.g1) { if (!prefs.feats.includes('kids')) prefs.feats.unshift('kids'); prefs.g1 = true; }
const savePrefs = () => { try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch (e) {} };

const chips = (el, list, sel, name) => {
  el.innerHTML = list.map(x => `<label class="chip"><input type="checkbox" name="${name}" value="${x.k}"${sel.includes(x.k) ? ' checked' : ''}><span>${esc(x.label)}</span></label>`).join('');
};
function drawChips() {
  const src = modeSrc();
  chips($('#fFeats'), featsOf(src), prefs.feats, 'feat');
  chips($('#fDiets'), dietsOf(src), prefs.diets, 'diet');
  $('#dietG').hidden = src !== 'google';
}
drawChips();
chips($('#fTypes'), TYPES, prefs.types, 'type');
$('#radius').value = String(prefs.radius);
if (!$('#radius').value) { $('#radius').value = '1000'; prefs.radius = 1000; }
$('#hideClosed').checked = !!prefs.hideClosed;
$('#cuisine').value = prefs.cuisine || '';
if (firstVisit) $('#crit').open = true;

function summary() {
  const src = modeSrc();
  const parts = featsOf(src).filter(f => prefs.feats.includes(f.k)).map(f => f.label)
    .concat(dietsOf(src).filter(d => prefs.diets.includes(d.k)).map(d => d.label));
  if (prefs.hideClosed) parts.push('ouverts maintenant');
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
// Recherche « restaurant » dans l'app ou le site Google Maps, autour d'un point (sans clé)
const gAround = p => `https://www.google.com/maps/search/restaurant/@${p.lat.toFixed(5)},${p.lon.toFixed(5)},15z`;
const safeG = u => /^https:\/\/(?:[a-z0-9-]+\.)*google\.[a-z.]+\/|^https:\/\/maps\.app\.goo\.gl\//i.test(u || '') ? u : '';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const stem = w => { w = fold(w).trim(); return w.length > 4 ? w.replace(/(nne|ne|es|e|s)$/, '') : w; };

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
    const o = {id:String(e.type || 'x')[0] + e.id, src:'osm', lat, lon, d:dist(p.lat, p.lon, lat, lon), t, name:t.name};
    if (!byName.has(key)) byName.set(key, []);
    byName.get(key).push(o);
    out.push(o);
  }
  for (const o of out) {
    const t = o.t;
    o.f = {}; for (const f of FEATS_OSM) o.f[f.k] = f.test(t);
    o.dt = {}; for (const d of DIETS) o.dt[d.k] = dietState(t, d.k);
    o.oh = t.opening_hours ? parseOH(t.opening_hours) : null;
    o.kind = KIND[t.amenity] || '';
    o.cuis = cuisLabel(t.cuisine);
    o.site = webOf(t);
    o.cat = catOf(t);
  }
  return out;
}

// ---------- Lieux Google Maps ----------
function gType(x) {
  const pr = x.primaryType || '', ty = x.types || [];
  if (pr === 'ice_cream_shop') return 'ice_cream';
  if (pr === 'cafe' || pr === 'coffee_shop') return 'cafe';
  if (pr === 'fast_food_restaurant') return 'fast_food';
  if (ty.includes('restaurant') || /restaurant/.test(pr)) return 'restaurant';
  if (ty.includes('fast_food_restaurant')) return 'fast_food';
  if (ty.includes('cafe') || ty.includes('coffee_shop')) return 'cafe';
  if (ty.includes('ice_cream_shop')) return 'ice_cream';
  return 'restaurant';
}
function catOfG(x, name) {
  const pick = s => /ice_cream|gelato|dessert_shop/.test(s) ? 'ice'
    : /pizza|italian/.test(s) ? 'pizza'
    : /japanese|sushi|chinese|asian|thai|vietnamese|korean|ramen|indonesian/.test(s) ? 'asian'
    : /hamburger|fast_food|american|sandwich|chicken|kebab/.test(s) ? 'burger'
    : /cafe|coffee|tea_house|bakery|breakfast|brunch/.test(s) ? 'cafe' : '';
  if (/creperie|crepe/.test(fold(name))) return 'crepe';
  return pick(x.primaryType || '') || pick((x.types || []).join(' ')) || 'plate';
}
function gNorm(arr, p) {
  const out = [];
  for (const x of arr || []) {
    const name = x.displayName?.text || '';
    const lat = x.location?.latitude, lon = x.location?.longitude;
    if (!x.id || !name || typeof lat !== 'number' || typeof lon !== 'number') continue;
    if (x.businessStatus && x.businessStatus !== 'OPERATIONAL') continue;
    const type = gType(x);
    const o = {id:'g' + x.id, pid:x.id, src:'google', lat, lon, d:dist(p.lat, p.lon, lat, lon), name, t:{}, gtypes:[x.primaryType || ''].concat(x.types || [])};
    o.f = {}; for (const f of FEATS_G) o.f[f.k] = f.test(x);
    o.dt = {vegetarian:tri(x.servesVegetarianFood)};
    o.open = x.currentOpeningHours?.openNow;          // true, false ou inconnu
    o.kind = x.primaryTypeDisplayName?.text || KIND[type] || '';
    o.cuis = '';
    o.site = x.websiteUri ? webOf({website:x.websiteUri}) : null;
    o.cat = catOfG(x, name);
    o.addr = x.shortFormattedAddress || x.formattedAddress || '';
    o.gmaps = safeG(x.googleMapsUri);
    out.push(o);
  }
  return out;
}
const gSnap = o => ({name:o.name, addr:o.addr, lat:o.lat, lon:o.lon, gmaps:o.gmaps});

function dirLink(o) {
  const known = typeof o.d === 'number', w = known && o.d < 2000;
  return isApple
    ? `https://maps.apple.com/?daddr=${o.lat},${o.lon}${known ? `&dirflg=${w ? 'w' : 'd'}` : ''}`
    : `https://www.google.com/maps/dir/?api=1&destination=${o.lat},${o.lon}${known ? `&travelmode=${w ? 'walking' : 'driving'}` : ''}`;
}

// ---------- Adresses (Google, ou étiquettes OpenStreetMap complétées par Nominatim) ----------
const addrCache = new Map(), pending = new Set();
function addrFrom(o, a) {
  const t = o.t; a = a || {};
  const road = t['addr:street'] || t['addr:place'] || a.road || a.pedestrian || a.square || a.footway || a.place || '';
  const street = [t['addr:housenumber'] || a.house_number, road].filter(Boolean).join(' ');
  const loc = [t['addr:postcode'] || a.postcode, t['addr:city'] || a.city || a.town || a.village || a.municipality].filter(Boolean).join(' ');
  return road ? [street, loc].filter(Boolean).join(', ') : '';
}
const addrOf = o => o.src === 'google' ? o.addr : addrFrom(o, addrCache.get(o.id));
const needLookup = o => o.src !== 'google' && !((o.t['addr:street'] || o.t['addr:place']) && (o.t['addr:city'] || o.t['addr:postcode']));
const place = o => [o.name, addrOf(o) || pos?.city || ''].filter(Boolean).join(', ');
const gSearch = o => `https://www.google.com/search?q=${encodeURIComponent(place(o))}`;
const gMaps = o => o.gmaps || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place(o))}`;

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
let pos = null, places = [], current = [], shown = 30, searchCtl = null, searching = false, gRun = null;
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

// ---------- Google : appels ----------
const GFIELDS = ['id','displayName','shortFormattedAddress','formattedAddress','location','types','primaryType','primaryTypeDisplayName','businessStatus','websiteUri','googleMapsUri','currentOpeningHours','goodForChildren','menuForChildren','restroom','outdoorSeating','servesVegetarianFood','accessibilityOptions'].map(f => 'places.' + f).join(',');
function gErr(status, j) {
  const e = (j && j.error) || {};
  const reason = ((e.details || []).find(d => d && d.reason) || {}).reason || '';
  const msg = String(e.message || '');
  if (reason === 'API_KEY_INVALID' || /API key not valid/i.test(msg)) return 'clé invalide (vérifiez qu\u2019elle est complète)';
  if (reason === 'API_KEY_HTTP_REFERRER_BLOCKED' || /referer|referrer/i.test(msg)) return `clé limitée à un autre site (dans Google Cloud, autorisez ${location.origin}/*)`;
  if (reason === 'API_KEY_SERVICE_BLOCKED') return 'la clé n\u2019autorise pas « Places API (New) »';
  if (reason === 'SERVICE_DISABLED' || /has not been used|is disabled/i.test(msg)) return '« Places API (New) » n\u2019est pas activée dans Google Cloud';
  if (reason === 'BILLING_DISABLED' || /billing/i.test(msg)) return 'facturation non activée dans Google Cloud';
  if (status === 429 || e.status === 'RESOURCE_EXHAUSTED') return 'quota atteint (limite du jour ou du mois)';
  return 'code ' + status + (msg ? ' : ' + msg.slice(0, 140) : '');
}
async function gPost(path, body, mask, signal, key = gkey) {
  let r;
  try {
    r = await fetchT(GPLACES + path, {method:'POST', headers:{'Content-Type':'application/json', 'X-Goog-Api-Key':key, 'X-Goog-FieldMask':mask}, body:JSON.stringify(body), signal}, 15000);
  } catch (e) { throw new Error(signal && signal.aborted ? 'annulé' : 'pas de réponse'); }
  let j = null;
  try { j = await r.json(); } catch (e) {}
  if (!r.ok) {
    const e = new Error(gErr(r.status, j));
    e.status = r.status;
    e.reason = ((j && j.error && j.error.details || []).find(d => d && d.reason) || {}).reason || '';
    throw e;
  }
  if (!j) throw new Error('réponse illisible');
  return j;
}
// Recherche par texte : une par type de lieu, 20 lieux par page, 3 pages au plus. Les pages suivantes
// ne sont demandées que s'il reste peu de lieux qui confirment tous les critères.
function rectOf(p) {
  const r = prefs.radius, dLat = r / 111320, dLon = r / (111320 * Math.cos(p.lat * Math.PI / 180));
  return {low:{latitude:p.lat - dLat, longitude:p.lon - dLon}, high:{latitude:p.lat + dLat, longitude:p.lon + dLon}};
}
const gQueries = () => prefs.types.filter(k => !(k === 'fast_food' && prefs.types.includes('restaurant'))).map(k => GQUERY[k]).filter(Boolean);
async function gPage(run, s, signal) {
  const body = {textQuery:s.q, includedType:s.t, strictTypeFiltering:true, languageCode:'fr', pageSize:20, locationRestriction:{rectangle:rectOf(run.p)}};
  if (s.token) body.pageToken = s.token;
  const j = await gPost(':searchText', body, GFIELDS + ',nextPageToken', signal);
  s.pages++;
  s.token = j.nextPageToken || '';
  s.done = !s.token || s.pages >= 3;
  for (const x of j.places || []) if (x.id && !run.all.has(x.id)) run.all.set(x.id, x);
}
async function gNext(run, signal) {
  await Promise.all(run.st.filter(s => !s.done).map(async s => {
    try { await gPage(run, s, signal); }
    catch (e) {
      if (!s.pages || signal.aborted) throw e;   // 1re page : l'erreur est signalée (clé, réseau…)
      await sleep(1500);                           // page suivante : un seul nouvel essai
      try { await gPage(run, s, signal); } catch (e2) { s.done = true; }
    }
  }));
}
const gList = run => gNorm([...run.all.values()], run.p).filter(o => o.d <= prefs.radius * 1.05);
const gMatches = run => { const now = new Date(), words = cuisineWords(); return gList(run).filter(o => !check(o, now, words)).length; };
const gCanMore = () => lastSource === 'google' && !!gRun && gRun.st.some(s => !s.done);
async function viaNearby(p, signal) { // secours si la recherche par texte est refusée : 20 lieux, les plus proches
  const inc = [...new Set(prefs.types.flatMap(k => GTYPES[k] || []))];
  if (!inc.length) return [];
  const exc = TYPES.map(t => t.k).filter(k => !prefs.types.includes(k)).flatMap(k => GTYPES[k]).filter(t => !inc.includes(t));
  const body = {includedTypes:inc, maxResultCount:20, rankPreference:'DISTANCE', languageCode:'fr',
    locationRestriction:{circle:{center:{latitude:p.lat, longitude:p.lon}, radius:prefs.radius}}};
  if (exc.length) body.excludedPrimaryTypes = exc;
  const j = await gPost(':searchNearby', body, GFIELDS, signal);
  return j.places || [];
}
async function geocodeG(q) {
  const j = await gPost(':searchText', {textQuery:q, languageCode:'fr', pageSize:1}, 'places.location,places.formattedAddress', null);
  const x = (j.places || [])[0];
  if (!x || !x.location) return null;
  return {lat:x.location.latitude, lon:x.location.longitude, label:String(x.formattedAddress || q).split(',').slice(0, 2).join(','), city:''};
}

// ---------- Favoris (gardés sur ce téléphone) ----------
// Lieux Google : seul l'identifiant est gardé (règle de Google) ; nom et adresse sont redemandés à l'ouverture.
const FKEY = 'resto-famille-favs';
let favs = [];
try { favs = JSON.parse(localStorage.getItem(FKEY) || '[]'); } catch (e) {}
if (!Array.isArray(favs)) favs = [];
const gInfo = new Map(); // identifiant Google → nom, adresse… (mémoire de la page seulement)
const saveFavs = () => { try { localStorage.setItem(FKEY, JSON.stringify(favs)); } catch (e) {} };
const isFav = id => favs.some(f => f.id === id);
function renderFavs() {
  $('#favs').hidden = !favs.length;
  $('#favList').innerHTML = favs.map(f0 => {
    const G = f0.src === 'google';
    const f = G ? {...f0, ...(gInfo.get(f0.pid) || {})} : f0;
    const c = CATS.includes(f.cat) ? f.cat : 'plate';
    const site = !G && f.site && /^https?:\/\//i.test(f.site.url || '') ? f.site : null;
    const name = f.name || (G ? (gkey ? 'Chargement…' : 'Lieu Google Maps') : '');
    const gm = G ? (f.gmaps || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(f.name || 'restaurant')}&query_place_id=${encodeURIComponent(f.pid || '')}`) : '';
    const hasPos = f.lat != null && f.lon != null;
    return `<li class="fcard">
<div class="top"><span class="ava sm c-${c}">${icon(c)}</span>
<div class="ttl"><h3>${esc(name)}</h3></div>
<button class="fav" type="button" data-fav="${esc(f.id)}" aria-pressed="true" aria-label="Retirer des favoris">${HEART}</button></div>
${f.addr && hasPos ? `<a class="fl" href="${esc(dirLink({lat:+f.lat, lon:+f.lon}))}" target="_blank" rel="noopener">${esc(f.addr)}</a>` : ''}
${site ? `<a class="fl" href="${esc(site.url)}" target="_blank" rel="noopener">${esc(site.label)}</a>` : ''}
${G ? `<a class="fl" href="${esc(gm)}" target="_blank" rel="noopener">Voir sur Google Maps</a>` : ''}
</li>`;
  }).join('');
}
let gFavBusy = false;
async function loadGFavs() {
  if (!gkey || gFavBusy) return;
  const need = favs.filter(f => f.src === 'google' && f.pid && !gInfo.has(f.pid)).slice(0, 15);
  if (!need.length) return;
  gFavBusy = true;
  await Promise.all(need.map(async f => {
    try {
      const r = await fetchT(`${GPLACES}/${encodeURIComponent(f.pid)}?languageCode=fr`, {headers:{'X-Goog-Api-Key':gkey, 'X-Goog-FieldMask':'id,displayName,shortFormattedAddress,formattedAddress,location,googleMapsUri'}}, 15000);
      if (!r.ok) return;
      const x = await r.json();
      gInfo.set(f.pid, {name:x.displayName?.text || '', addr:x.shortFormattedAddress || x.formattedAddress || '', lat:x.location?.latitude, lon:x.location?.longitude, gmaps:safeG(x.googleMapsUri)});
    } catch (e) {}
  }));
  gFavBusy = false;
  renderFavs();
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
    if (o.src === 'google') { gInfo.set(o.pid, gSnap(o)); favs.unshift({id:o.id, pid:o.pid, src:'google', cat:o.cat}); }
    else favs.unshift({id:o.id, src:'osm', name:o.name, addr:addrFrom(o, addrCache.get(o.id)), site:o.site, lat:o.lat, lon:o.lon, cat:o.cat});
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
  let found = null, failed = false;
  if (gkey) { try { found = await geocodeG(q); } catch (err) { failed = true; } }
  if (!found) {
    try {
      const r = await nomi(`${NOMI}/search?format=jsonv2&limit=1&addressdetails=1&accept-language=fr&q=${encodeURIComponent(q)}`);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json();
      failed = false;
      if (j.length) {
        const a = j[0].address || {};
        found = {lat:+j[0].lat, lon:+j[0].lon, label:String(j[0].display_name || q).split(',').slice(0, 3).join(','), city:a.city || a.town || a.village || a.municipality || ''};
      }
    } catch (err) { failed = true; }
  }
  if (!found) {
    setBusy(false);
    say('err', failed ? 'Impossible de trouver cette adresse pour le moment. Vérifiez la connexion et réessayez.' : 'Adresse introuvable. Ajoutez la ville, par exemple « place Bellecour, Lyon ».');
    return;
  }
  pos = {...found, acc:0};
  search();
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
async function search(fromCrit) {
  const p = pos;
  if (!p) return;
  if (searchCtl) searchCtl.abort();
  const ctl = searchCtl = new AbortController();
  const dead = () => ctl.signal.aborted || ctl !== searchCtl;
  searching = true;
  setBusy(true, 'Recherche…');
  say('', `Recherche des restaurants à moins de ${fmtDist(prefs.radius)}…`);
  $('#intro').hidden = true;
  $('#count').textContent = ''; $('#legend').hidden = true; $('#more').hidden = true;
  $('#list').innerHTML = '<li class="sk"></li>'.repeat(3);

  let gl = null, els = null, gwhy = '', why = '', src = '';
  gRun = null;
  if (gkey) {
    try {
      const run = {p, st:gQueries().map(q => ({...q, token:'', pages:0, done:false})), all:new Map()};
      if (run.st.length) {
        await gNext(run, ctl.signal);
        while (run.st.some(s => !s.done) && gMatches(run) < 10) await gNext(run, ctl.signal);
      }
      if (dead()) return;
      gRun = run; gl = [...run.all.values()]; src = 'google';
    } catch (e) {
      if (dead()) return;
      if (e.status === 400 && !/^API_KEY/.test(e.reason || '')) {
        try { gl = await viaNearby(p, ctl.signal); src = 'google'; }
        catch (e2) { if (dead()) return; gwhy = e2.message; }
      } else gwhy = e.message;
    }
  }
  if (!gl) {
    if (gwhy) say('', `Google Maps ne répond pas (${gwhy}) : j\u2019essaie OpenStreetMap…`);
    let skip = false;
    try { skip = Date.now() - (+localStorage.getItem(OVKEY) || 0) < 15 * 60000; } catch (e) {}
    if (!skip) {
      try {
        els = await viaOverpass(p, ctl.signal);
        src = 'overpass';
        try { localStorage.removeItem(OVKEY); } catch (e) {}
      } catch (e) {
        if (dead()) return;
        why = e.message;
        try { localStorage.setItem(OVKEY, String(Date.now())); } catch (x) {}
      }
    } else why = 'indisponible il y a peu';
    if (!els) {
      say('', 'Le serveur OpenStreetMap principal ne répond pas : j\u2019utilise le service de secours…');
      try {
        els = await viaNominatim(p, ctl.signal);
        src = 'nominatim';
      } catch (e) {
        if (dead()) return;
        searching = false;
        setBusy(false);
        $('#list').innerHTML = '';
        const parts = (gwhy ? [`Google Maps : ${gwhy}`] : []).concat([`OpenStreetMap : ${why} ; secours : ${e.message}`]);
        say('err', '', `<strong>Aucun service de restaurants n'a répondu.</strong> ${esc(parts.join(' — '))}.<br>Vérifiez la connexion internet, puis réessayez. <a href="${esc(gAround(p))}" target="_blank" rel="noopener">Chercher dans Google Maps</a>`);
        return;
      }
    }
  }
  if (dead()) return;
  searching = false;
  setBusy(false);
  document.body.classList.add('used');
  lastSource = src;
  if (src === 'google') {
    places = gNorm(gl, p).filter(o => o.d <= prefs.radius * 1.05);
    for (const o of places) if (isFav(o.id)) gInfo.set(o.pid, gSnap(o));
    renderFavs();
  } else places = normalize(els, p).filter(o => o.d <= prefs.radius * 1.05);
  lastTypes = prefs.types.join();
  srcNote = src === 'nominatim' ? `${gwhy ? 'Google Maps indisponible. ' : ''}Serveur OpenStreetMap principal indisponible (${why}) : résultats du service de secours, 40 lieux au plus par type.`
    : src === 'overpass' && gwhy ? 'Résultats OpenStreetMap (Google Maps indisponible).' : '';
  shown = 30;
  if (gwhy) say('err', `Google Maps a refusé la recherche : ${gwhy}. Résultats OpenStreetMap en attendant.`);
  else if (p.acc > 1000) say('err', `Position approximative (à ${fmtDist(p.acc)} près). Pour plus de précision : Réglages › Confidentialité et sécurité › Service de localisation › Sites web Safari › activer « Position exacte ».`);
  else say('', '');
  $('#intro').hidden = true;
  if (!fromCrit && window.innerWidth < 700) $('#crit').open = false; // garder le panneau ouvert si on y règle quelque chose
  render();
}

// ---------- Affichage ----------
// Un lieu n'est affiché que s'il confirme tous les critères choisis : information présente et positive.
const cuisineWords = () => String(prefs.cuisine || '').split(',').map(stem).filter(Boolean);
function check(o, now, words) {
  const G = o.src === 'google';
  if (G) {
    const sel = prefs.types.flatMap(k => GTYPES[k]);
    if (!o.gtypes.some(t => sel.includes(t))) return 'type';
    const other = TYPES.map(t => t.k).filter(k => !prefs.types.includes(k)).flatMap(k => GTYPES[k]).filter(t => !sel.includes(t));
    if (other.includes(o.gtypes[0])) return 'type';
  } else {
    const type = o.t.amenity === 'food_court' ? 'restaurant' : o.t.amenity;
    if (!prefs.types.includes(type)) return 'type';
  }
  if (words.length) {
    const hay = fold([o.name, o.t.cuisine, o.cuis, o.kind].concat(o.gtypes || []).join(' '));
    if (!words.some(w => hay.includes(w))) return 'cuisine';
  }
  const fk = featsOf(o.src).map(f => f.k), dk = dietsOf(o.src).map(d => d.k);
  const imp = prefs.feats.filter(k => fk.includes(k)).map(k => o.f[k]).concat(prefs.diets.filter(k => dk.includes(k)).map(k => o.dt[k]));
  if (imp.includes('no')) return 'no';
  if (!imp.every(good)) return 'unknown';
  if (prefs.hideClosed && !(G ? o.open === true : !!(o.oh && isOpen(o.oh, now)))) return 'closed';
  return '';
}
function critCount() {
  const src = lastSource === 'google' ? 'google' : 'osm';
  return featsOf(src).filter(f => prefs.feats.includes(f.k)).length + dietsOf(src).filter(d => prefs.diets.includes(d.k)).length + (prefs.hideClosed ? 1 : 0);
}
const pl = (n, one, many) => n > 1 ? many : one;
let lastExtra = '';
function renderCount() {
  if (!pos || searching || !lastSource) return;
  const n = current.length;
  const src = lastSource === 'google'
    ? '<br><span class="mut">Résultats</span> <span class="gattr">Google Maps</span>'
    : `<br><a class="gm" href="${esc(gAround(pos))}" target="_blank" rel="noopener">Voir aussi les restaurants dans Google Maps</a>`;
  const what = critCount() ? ` ${pl(n, 'confirme', 'confirment')} tous vos critères` : '';
  $('#count').innerHTML = `<strong>${n}</strong> ${pl(n, 'lieu', 'lieux')}${what} à moins de ${fmtDist(prefs.radius)}, ${esc(pos.label || '')}${lastExtra}${srcNote ? `<br><span class="mut">${esc(srcNote)}</span>` : ''}${src}`;
}
function card(o, i) {
  const G = o.src === 'google';
  const why = featsOf(o.src).filter(f => good(o.f[f.k])).map(f => f.label + (o.f[f.k] === 'limited' ? ' (en partie)' : ''))
    .concat(dietsOf(o.src).filter(d => good(o.dt[d.k])).map(d => d.label + (o.dt[d.k] === 'limited' ? ' (quelques plats)' : '')));
  const addr = addrOf(o);
  const waiting = !addr && needLookup(o) && !addrCache.has(o.id);
  const addrA = addr
    ? `<a data-addr="${o.id}" href="${esc(dirLink(o))}" target="_blank" rel="noopener">${esc(addr)}</a>`
    : `<a data-addr="${o.id}">${waiting ? 'Recherche de l\'adresse…' : 'Adresse non renseignée'}</a>`;
  const site = o.site
    ? `<a href="${esc(o.site.url)}" target="_blank" rel="noopener">${esc(o.site.label)}</a>`
    : `<a class="soft" data-site="${o.id}" href="${esc(gSearch(o))}" target="_blank" rel="noopener">Non renseigné · chercher sur Google</a>`;
  const isOn = G ? o.open : (o.oh ? isOpen(o.oh, new Date()) : undefined);
  const open = isOn === true ? 'Ouvert' : isOn === false ? 'Fermé' : '';
  const fav = isFav(o.id);
  return `<li class="card" id="r-${o.id}" style="--i:${Math.min(i, 8)}">
<div class="top"><span class="ava c-${o.cat}">${icon(o.cat)}</span>
<div class="ttl"><h2>${esc(o.name)}</h2><p class="kind">${esc([o.kind, o.cuis, fmtDist(o.d), open].filter(Boolean).join(' · '))}</p></div>
<button class="fav" type="button" data-fav="${o.id}" aria-pressed="${fav}" aria-label="${fav ? 'Retirer des favoris' : 'Ajouter aux favoris'}">${HEART}</button></div>
${why.length ? `<p class="why">${why.map(w => `<span>${esc(w)}</span>`).join('')}</p>` : ''}
<p class="line"><span class="k">Adresse</span>${addrA}</p>
<p class="line"><span class="k">Site</span>${site}</p>
<p class="line"><span class="k">Fiche</span><a data-rev="${o.id}" href="${esc(gMaps(o))}" target="_blank" rel="noopener">Voir sur Google Maps</a></p>
</li>`;
}

function render() {
  if (!pos) return;
  const now = new Date(), words = cuisineWords();
  let hNo = 0, hUnknown = 0, hClosed = 0;
  const list = places.filter(o => {
    const r = check(o, now, words);
    if (r === 'no') hNo++; else if (r === 'unknown') hUnknown++; else if (r === 'closed') hClosed++;
    return !r;
  });
  list.sort((a, b) => a.d - b.d);
  current = list;
  byId.clear();
  for (const o of list) byId.set(o.id, o);

  lastExtra = '';
  const hid = [];
  if (hUnknown) hid.push(`${hUnknown} ${pl(hUnknown, 'n\u2019indique', 'n\u2019indiquent')} pas tous vos critères`);
  if (hNo) hid.push(`${hNo} ${pl(hNo, 'indique', 'indiquent')} ne pas avoir un de vos critères`);
  if (hClosed) hid.push(`${hClosed} ${pl(hClosed, 'n\u2019est pas ouvert', 'ne sont pas ouverts')} maintenant (ou horaires inconnus)`);
  const nh = hUnknown + hNo + hClosed;
  if (nh) lastExtra = `<br><span class="mut">${nh} ${pl(nh, 'autre lieu trouvé masqué', 'autres lieux trouvés masqués')} : ${hid.join(' ; ')}.</span>`;
  renderCount();
  $('#legend').textContent = 'Pastilles vertes : ce que le lieu confirme.';
  $('#legend').hidden = !list.length;

  if (!places.length) {
    $('#list').innerHTML = `<li class="empty">Aucun restaurant trouvé à moins de ${fmtDist(prefs.radius)}. Agrandissez la distance dans « Nos critères ».</li>`;
  } else if (!list.length) {
    $('#list').innerHTML = `<li class="empty">Aucun lieu ne confirme tous vos critères à moins de ${fmtDist(prefs.radius)}. Décochez un critère, ou agrandissez la distance dans « Nos critères ».</li>`;
  } else {
    $('#list').innerHTML = list.slice(0, shown).map(card).join('');
  }
  const moreLocal = list.length > shown;
  $('#more').hidden = !(moreLocal || gCanMore());
  $('#more').textContent = moreLocal ? 'Voir plus de lieux' : 'Chercher d\u2019autres lieux';
  fillAddresses(list.slice(0, shown));
}
$('#more').addEventListener('click', async () => {
  if (current.length > shown) { shown += 30; render(); return; }
  if (!gCanMore()) return;
  const run = gRun, btn = $('#more');
  btn.disabled = true; btn.textContent = 'Recherche…';
  try { await gNext(run, new AbortController().signal); } catch (e) { toast('Google ne répond pas : réessayez dans un moment.'); }
  btn.disabled = false;
  if (run !== gRun) return; // une autre recherche a commencé entre-temps
  places = gList(run);
  render();
});

// ---------- Critères ----------
$('#crit').addEventListener('change', e => {
  if (e.target.closest('#gBox')) return;
  const oldR = prefs.radius;
  const vals = n => [...document.querySelectorAll(`input[name=${n}]:checked`)].map(i => i.value);
  const shownOf = n => [...document.querySelectorAll(`input[name=${n}]`)].map(i => i.value);
  // les critères de l'autre source (cases non affichées) sont gardés
  prefs.feats = prefs.feats.filter(k => !shownOf('feat').includes(k)).concat(vals('feat'));
  prefs.diets = prefs.diets.filter(k => !shownOf('diet').includes(k)).concat(vals('diet'));
  prefs.types = vals('type');
  prefs.radius = +$('#radius').value;
  prefs.hideClosed = $('#hideClosed').checked;
  prefs.cuisine = $('#cuisine').value;
  savePrefs(); summary();
  const typesChanged = prefs.types.join() !== lastTypes;
  if (pos && (prefs.radius !== oldR || ((lastSource === 'nominatim' || lastSource === 'google') && typesChanged))) search(true); else render();
});
$('#cuisine').addEventListener('input', () => { prefs.cuisine = $('#cuisine').value; savePrefs(); render(); });

// ---------- Clé Google Maps (gardée sur ce téléphone seulement) ----------
const KEYRE = /^AIza[0-9A-Za-z_\-]{35}$/;
function keyState(text, kind) { const el = $('#gState'); el.textContent = text; el.className = 'hint' + (kind ? ' ' + kind : ''); }
function showKey() {
  $('#gDel').hidden = !gkey;
  $('#gKey').value = '';
  $('#gKey').placeholder = gkey ? `Clé ${gkey.slice(0, 4)}…${gkey.slice(-4)}` : 'Collez votre clé (AIza…)';
  $('#gSave').textContent = gkey ? 'Remplacer' : 'Enregistrer';
  keyState(gkey ? 'Clé enregistrée sur ce téléphone : les recherches passent par Google Maps.' : 'Sans clé, l\u2019app cherche dans OpenStreetMap (gratuit, sans compte).');
}
$('#gSave').addEventListener('click', async () => {
  const v = $('#gKey').value.replace(/\s+/g, '');
  if (!KEYRE.test(v)) {
    keyState(v ? 'Ce texte ne ressemble pas à une clé Google : elle commence par « AIza » et fait 39 caractères.' : 'Collez d\u2019abord votre clé dans la case.', 'bad');
    return;
  }
  $('#gSave').disabled = true;
  keyState('Vérification de la clé auprès de Google…');
  const c = pos || {lat:48.8566, lon:2.3522};
  let note = 'Clé acceptée par Google \u2713 Elle reste sur ce téléphone. Les recherches passent maintenant par Google Maps.', kind = 'ok';
  try {
    await gPost(':searchNearby', {includedTypes:['restaurant'], maxResultCount:1, locationRestriction:{circle:{center:{latitude:c.lat, longitude:c.lon}, radius:1000}}}, 'places.id', null, v);
  } catch (e) {
    if (e.message !== 'pas de réponse') { $('#gSave').disabled = false; keyState(`Google refuse cette clé : ${e.message}.`, 'bad'); return; }
    note = 'Google ne répond pas pour le moment (connexion ?) : la clé est enregistrée et sera essayée à la prochaine recherche.'; kind = 'bad';
  }
  $('#gSave').disabled = false;
  gkey = v;
  try { localStorage.setItem(GKEY, v); } catch (e) {}
  drawChips(); summary(); showKey(); keyState(note, kind);
  renderFavs(); loadGFavs();
  if (pos) search(true);
});
$('#gKey').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('#gSave').click(); } });
$('#gDel').addEventListener('click', () => {
  gkey = '';
  try { localStorage.removeItem(GKEY); } catch (e) {}
  drawChips(); summary(); showKey();
  keyState('Clé retirée de ce téléphone : l\u2019app cherche dans OpenStreetMap.');
  renderFavs();
  if (pos) search(true);
});
$('#gSite').textContent = location.origin + '/*';

// ---------- Mise à jour automatique (sinon l'iPhone peut garder une ancienne version) ----------
async function checkVersion() {
  try {
    const r = await fetch('version.json?t=' + Date.now(), {cache:'no-store'});
    if (!r.ok) return;
    const v = String((await r.json()).v || '');
    if (!v || v === APP_VERSION) return;
    let tried = '';
    try { tried = sessionStorage.getItem('resto-famille-maj') || ''; } catch (e) {}
    if (tried === v) return; // déjà rechargé pour cette version : pas de boucle
    try { sessionStorage.setItem('resto-famille-maj', v); } catch (e) {}
    location.reload();
  } catch (e) {}
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkVersion(); });

summary();
greet();
showKey();
renderFavs();
loadGFavs();
checkVersion();
if (isApple && /Mobile/.test(navigator.userAgent) && !navigator.standalone) $('#install').hidden = false;
})();
