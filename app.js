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
const walk = m => Math.max(1, Math.round(m / 75));
function fetchT(url, opt = {}, ms = 20000) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), ms);
  const outer = opt.signal;
  if (outer) { if (outer.aborted) c.abort(); else outer.addEventListener('abort', () => c.abort(), {once:true}); }
  return fetch(url, {...opt, signal:c.signal}).finally(() => clearTimeout(t));
}
let toastT = 0;
function toast(text) {
  const el = $('#toast'); el.textContent = text; el.classList.add('on');
  clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('on'), 2600);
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

// ---------- Horaires OpenStreetMap (formats courants) ----------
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
const hhmm = m => { m = ((m % 1440) + 1440) % 1440; const h = Math.floor(m / 60), mm = m % 60; return `${h}h${mm ? String(mm).padStart(2, '0') : ''}`; };
function openInfo(oh, now) {
  if (oh.always) return {open:true, text:'Ouvert 24 h/24'};
  const d = (now.getDay() + 6) % 7, y = (d + 6) % 7, mins = now.getHours() * 60 + now.getMinutes();
  const today = oh.week[d] || [], yest = oh.week[y] || [];
  for (const [a, b] of today) if (b > a ? (mins >= a && mins < b) : mins >= a) return {open:true, text:`Ouvert · ferme à ${hhmm(b)}`};
  for (const [a, b] of yest) if (b <= a && mins < b) return {open:true, text:`Ouvert · ferme à ${hhmm(b)}`};
  const next = today.map(([a]) => a).filter(a => a > mins).sort((p, q) => p - q)[0];
  return {open:false, text: next != null ? `Fermé · ouvre à ${hhmm(next)}` : 'Fermé maintenant'};
}
const DFR = {Mo:'lun', Tu:'mar', We:'mer', Th:'jeu', Fr:'ven', Sa:'sam', Su:'dim', PH:'jours fériés', off:'fermé', closed:'fermé'};
const ohFr = s => s === '24/7' ? '24 h/24, 7 j/7' : s.replace(/\b(Mo|Tu|We|Th|Fr|Sa|Su|PH|off|closed)\b/g, m => DFR[m]).replace(/\s*;\s*/g, ' ; ');

// ---------- Lieux ----------
function addrOf(t) {
  const street = [t['addr:housenumber'], t['addr:street'] || t['addr:place']].filter(Boolean).join(' ');
  return [street, t['addr:city']].filter(Boolean).join(', ');
}
function phoneOf(t) {
  const p = String(t.phone || t['contact:phone'] || '').split(/[;,]/)[0].trim();
  const href = p.replace(/[^+\d]/g, '');
  return href.replace(/\D/g, '').length >= 6 ? {text:p, href} : null;
}
function webOf(t) {
  let w = String(t.website || t['contact:website'] || t.url || '').split(';')[0].trim();
  if (!w) return '';
  if (!/^https?:\/\//i.test(w)) w = 'https://' + w;
  return /^https?:\/\/[^\s"'<>]+$/i.test(w) ? w : '';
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
function normalize(els, p) {
  const out = [], byName = new Map();
  for (const e of els) {
    const t = e.tags || {};
    const lat = e.lat ?? e.center?.lat, lon = e.lon ?? e.center?.lon;
    if (lat == null || lon == null || !t.name) continue;
    const key = fold(t.name);
    const same = (byName.get(key) || []).find(o => dist(o.lat, o.lon, lat, lon) < 60);
    if (same) { if (Object.keys(t).length > Object.keys(same.t).length) same.t = t; continue; }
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
    o.addr = addrOf(t);
    o.phone = phoneOf(t);
    o.web = webOf(t);
  }
  return out;
}
const good = v => v === 'yes' || v === 'limited';
function famScore(o) {
  let s = 0;
  for (const f of FEATS) {
    const v = o.f[f.k];
    if (good(v)) s += (v === 'yes' ? f.w : f.w / 2) * (prefs.feats.includes(f.k) ? 3 : 1);
  }
  for (const k of prefs.diets) { const v = o.dt[k]; if (v === 'yes') s += 3; else if (v === 'limited') s += 1.5; }
  return s;
}
function dirLink(o) {
  const w = o.d < 2000;
  return isApple
    ? `https://maps.apple.com/?daddr=${o.lat},${o.lon}&dirflg=${w ? 'w' : 'd'}`
    : `https://www.google.com/maps/dir/?api=1&destination=${o.lat},${o.lon}&travelmode=${w ? 'walking' : 'driving'}`;
}

// ---------- État ----------
let pos = null, places = [], current = [], shown = 30, searchCtl = null;
const byId = new Map();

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
    pos = {lat:p.coords.latitude, lon:p.coords.longitude, acc:p.coords.accuracy || 0, label:'votre position'};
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
  if (m) { pos = {lat:+m[1], lon:+m[2], acc:0, label:q}; search(); return; }
  setBusy(true, 'Recherche…');
  say('', 'Recherche de l\'adresse…');
  try {
    const r = await fetchT(`${NOMI}/search?format=jsonv2&limit=1&accept-language=fr&q=${encodeURIComponent(q)}`, {}, 15000);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json();
    if (!j.length) { setBusy(false); say('err', 'Adresse introuvable. Ajoutez la ville, par exemple « place Bellecour, Lyon ».'); return; }
    pos = {lat:+j[0].lat, lon:+j[0].lon, acc:0, label:String(j[0].display_name || q).split(',').slice(0, 3).join(',')};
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
    const lbl = [street, a.city || a.town || a.village || a.municipality].filter(Boolean).join(', ');
    if (lbl && pos === p) { p.label = 'près de ' + lbl; renderCount(lastExtra); }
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
  if (!data) { say('err', 'Le service de cartes ne répond pas (surchargé ou pas de réseau). Réessayez dans une minute.'); return; }
  places = normalize(data.elements || [], p);
  shown = 30;
  if (p.acc > 1000) say('err', `Position approximative (à ${fmtDist(p.acc)} près). Pour plus de précision : Réglages › Confidentialité et sécurité › Service de localisation › Sites web Safari › activer « Position exacte ».`);
  else say('', '');
  $('#intro').hidden = true;
  if (window.innerWidth < 700) $('#crit').open = false;
  render(true);
}

// ---------- Affichage ----------
function renderCount(extra) {
  if (!pos) return;
  const n = current.length;
  let h = `<strong>${n}</strong> lieu${n > 1 ? 'x' : ''} à moins de ${fmtDist(prefs.radius)}, ${esc(pos.label || '')}`;
  if (extra) h += extra;
  $('#count').innerHTML = h;
}
let lastExtra = '';
function card(o, i) {
  const feats = FEATS.map(f => {
    const v = o.f[f.k], imp = prefs.feats.includes(f.k);
    if (v === 'yes') return `<li class="b yes">✓ ${f.label}</li>`;
    if (v === 'limited') return `<li class="b yes">✓ ${f.label} (en partie)</li>`;
    if (imp) return `<li class="b unk">${f.label} : non renseigné</li>`;
    return '';
  }).join('');
  const diets = DIETS.map(d => {
    const v = o.dt[d.k];
    if (v === 'yes') return `<li class="b yes">✓ ${d.label}</li>`;
    if (v === 'limited') return `<li class="b yes">✓ ${d.label} (quelques plats)</li>`;
    if (prefs.diets.includes(d.k)) return `<li class="b unk">${d.label} : non renseigné</li>`;
    return '';
  }).join('');
  const n = FEATS.filter(f => good(o.f[f.k])).length;
  const segs = FEATS.map((f, k) => `<i class="seg${k < n ? ' on' : ''}"></i>`).join('');
  let open;
  if (o.oh) { const oi = openInfo(o.oh, new Date()); open = `<li class="b ${oi.open ? 'yes' : 'shut'}">${oi.text}</li>`; }
  else open = `<li class="b unk">${o.t.opening_hours ? 'Horaires à vérifier' : 'Horaires non renseignés'}</li>`;
  const where = `<strong>${fmtDist(o.d)}</strong>${o.d < 2500 ? ` · ≈ ${walk(o.d)} min à pied` : ''}${o.addr ? ' · ' + esc(o.addr) : ''}`;
  return `<li class="card" id="r-${o.id}">
<div class="ch"><button class="num" type="button" data-focus="${o.id}" aria-label="Voir sur la carte">${i + 1}</button>
<div><h2>${esc(o.name)}</h2><p class="kind">${esc([o.kind, o.cuis].filter(Boolean).join(' · '))}</p></div></div>
<p class="where">${where}</p>
<div class="fam">${segs}<span>${n} atout${n > 1 ? 's' : ''} famille confirmé${n > 1 ? 's' : ''} sur ${FEATS.length}</span></div>
<ul class="badges">${open}${feats}${diets}</ul>
${o.t.opening_hours ? `<details class="hrs"><summary>Horaires</summary><p>${esc(ohFr(String(o.t.opening_hours)))}</p></details>` : ''}
<div class="acts"><a class="btn pri" href="${esc(dirLink(o))}" target="_blank" rel="noopener">Itinéraire</a>${o.phone ? `<a class="btn" href="tel:${esc(o.phone.href)}">Appeler</a>` : ''}${o.web ? `<a class="btn" href="${esc(o.web)}" target="_blank" rel="noopener">Site</a>` : ''}<button class="btn" type="button" data-share="${o.id}">Partager</button></div>
</li>`;
}

function render(refit) {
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
    if (prefs.hideClosed && o.oh && !openInfo(o.oh, now).open) { hiddenClosed++; return false; }
    return true;
  });
  for (const o of list) o.score = famScore(o);
  list.sort(prefs.sort === 'near' ? (a, b) => a.d - b.d : (a, b) => b.score - a.score || a.d - b.d);
  current = list;
  byId.clear();
  for (const o of list) byId.set(o.id, o);

  let extra = '';
  if (hiddenNo) extra += `<br><span class="mut">${hiddenNo} autre${hiddenNo > 1 ? 's' : ''} masqué${hiddenNo > 1 ? 's' : ''} : ils indiquent ne pas avoir un de vos critères.</span>`;
  if (hiddenClosed) extra += `<br><span class="mut">${hiddenClosed} fermé${hiddenClosed > 1 ? 's' : ''} en ce moment, masqué${hiddenClosed > 1 ? 's' : ''}.</span>`;
  lastExtra = extra;
  renderCount(extra);

  if (!places.length) {
    $('#list').innerHTML = `<li class="empty">Aucun restaurant référencé à moins de ${fmtDist(prefs.radius)}. Agrandissez la distance dans « Nos critères ».</li>`;
  } else if (!list.length) {
    $('#list').innerHTML = `<li class="empty">Aucun lieu ne correspond à tous vos critères. Décochez un critère, ou agrandissez la distance.</li>`;
  } else {
    $('#list').innerHTML = list.slice(0, shown).map(card).join('');
  }
  $('#more').hidden = list.length <= shown;
  drawMap(list.slice(0, shown), refit);
}

// ---------- Carte ----------
let map = null, layer = null, meLayer = null;
const markers = new Map();
function drawMap(list, refit) {
  if (!window.L) return;
  $('#mapWrap').hidden = false;
  if (!map) {
    map = L.map('map', {zoomControl:true});
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {maxZoom:19, attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).addTo(map);
    meLayer = L.layerGroup().addTo(map);
    layer = L.layerGroup().addTo(map);
  }
  map.invalidateSize();
  meLayer.clearLayers(); layer.clearLayers(); markers.clear();
  if (pos.acc > 30 && pos.acc < 5000) L.circle([pos.lat, pos.lon], {radius:pos.acc, weight:1, color:'#1a73e8', fillOpacity:.08}).addTo(meLayer);
  L.circleMarker([pos.lat, pos.lon], {radius:9, weight:3, color:'#fff', fillColor:'#1a73e8', fillOpacity:1}).bindTooltip('Vous').addTo(meLayer);
  list.forEach((o, i) => {
    const m = L.marker([o.lat, o.lon], {
      icon:L.divIcon({className:'pin' + (o.score > 0 ? ' good' : ''), html:String(i + 1), iconSize:[30, 30], iconAnchor:[15, 15]}),
      title:o.name, keyboard:false
    }).addTo(layer);
    m.on('click', () => focusCard(o.id));
    markers.set(o.id, m);
  });
  if (refit !== false) {
    const pts = [[pos.lat, pos.lon]].concat(list.slice(0, 8).map(o => [o.lat, o.lon]));
    if (pts.length > 1) map.fitBounds(pts, {padding:[32, 32], maxZoom:17});
    else map.setView([pos.lat, pos.lon], 15);
  }
}
const smooth = () => matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
function focusCard(id) {
  const el = document.getElementById('r-' + id);
  if (!el) return;
  document.querySelectorAll('.card.hl').forEach(c => c.classList.remove('hl'));
  el.classList.add('hl');
  el.scrollIntoView({behavior:smooth(), block:'center'});
}

// ---------- Actions sur les cartes ----------
$('#list').addEventListener('click', async e => {
  const f = e.target.closest('[data-focus]');
  if (f && map) {
    const o = byId.get(f.dataset.focus);
    if (!o) return;
    map.setView([o.lat, o.lon], 17);
    $('#map').scrollIntoView({behavior:smooth(), block:'center'});
    return;
  }
  const s = e.target.closest('[data-share]');
  if (s) {
    const o = byId.get(s.dataset.share);
    if (!o) return;
    const link = dirLink(o);
    const text = `On se retrouve ici : ${o.name}${o.addr ? ', ' + o.addr : ''}`;
    if (navigator.share) {
      try { await navigator.share({title:o.name, text, url:link}); } catch (err) { /* partage annulé */ }
    } else {
      try { await navigator.clipboard.writeText(text + '\n' + link); toast('Copié : collez-le dans un message.'); }
      catch (err) { toast('Le partage n\'est pas disponible sur cet appareil.'); }
    }
  }
});
$('#more').addEventListener('click', () => { shown += 30; render(false); });

// ---------- Critères ----------
$('#crit').addEventListener('change', e => {
  const oldR = prefs.radius;
  const vals = n => [...document.querySelectorAll(`input[name=${n}]:checked`)].map(i => i.value);
  prefs.feats = vals('feat'); prefs.diets = vals('diet'); prefs.types = vals('type');
  prefs.radius = +$('#radius').value; prefs.sort = $('#sort').value;
  prefs.hideClosed = $('#hideClosed').checked; prefs.onlyConf = $('#onlyConf').checked;
  prefs.cuisine = $('#cuisine').value;
  savePrefs(); summary();
  if (pos && prefs.radius !== oldR) search(); else render(true);
});
$('#cuisine').addEventListener('input', () => { prefs.cuisine = $('#cuisine').value; savePrefs(); render(true); });

summary();
if (isApple && /Mobile/.test(navigator.userAgent) && !navigator.standalone) $('#install').hidden = false;

})();
