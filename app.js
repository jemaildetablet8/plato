import { FOODS, FOOD_BY_ID } from './foods.js';
import { GOALS, LEVELS, ACTIVITY, SPORTS, targets, sum, totalOf, foodItem, habits, dayDone, tips, fmt1, weightAdvice } from './nutrition.js';
import { API } from './config.js';
import { shrink, readBarcode, findProduct } from './scan.js';

const $ = s => document.querySelector(s);
const $$ = s => document.querySelectorAll(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const n0 = n => Math.round(+n || 0).toLocaleString('es-ES');
const plain = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const uid = () => crypto.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
const icon = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const MEALS = ['Desayuno', 'Comida', 'Merienda', 'Cena'];
const X = icon('<path d="M6 6l12 12M18 6L6 18"/>');
const CHECK = icon('<path d="M5 12.500l4.500 4.500L19 7.500"/>');
const CAM = icon('<path d="M4 8h3.500L9 5.500h6L16.500 8H20v11H4z"/><circle cx="12" cy="13" r="3.500"/>');
const BARS = icon('<path d="M4 6v12M8 6v12M11 6v12M15 6v12M20 6v12"/>');
const STAR = icon('<path d="M12 4l2.500 5.200 5.700.7-4.200 3.900 1.100 5.700L12 16.700l-5.100 2.800L8 13.800 3.800 9.900l5.700-.7z"/>');

// ---------- Datos (en este móvil) ----------
const KEY = 'plato-v1';
const EMPTY = { profile: null, days: {}, favs: [], weights: {}, water: {}, sport: {}, adjust: 0, adjustedAt: '', codigo: '', uid: '', apodo: '' };
let db = { ...EMPTY };
try { db = { ...EMPTY, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { /* datos ilegibles: se empieza de cero */ }
db.uid ||= uid();
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(db)); return true; }
  catch { toast('No se ha podido guardar: falta espacio'); return false; }
}

const dayKey = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const shift = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, 12);
const todayKey = () => dayKey(new Date());
const entriesOf = k => db.days[k] || [];
const goalNow = () => targets(db.profile, db.adjust);

let tab = 'hoy';
let day = shift(new Date(), 0);
let today = todayKey();
let meal = MEALS[0];
let draft = null; // comida que se está añadiendo o corrigiendo
let friends = null; // null = sin cargar, [] = nadie, 'error'

function mealNow() {
  const h = new Date().getHours();
  return h < 12 ? MEALS[0] : h < 17 ? MEALS[1] : h < 20 ? MEALS[2] : MEALS[3];
}
function toast(text) {
  const t = $('#toast');
  ($('#sheet').open ? $('#sheet') : document.body).append(t);
  t.textContent = text;
  t.classList.add('on');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove('on'), 2600);
}

// ---------- Servidor ----------
class ApiError extends Error { constructor(kind) { super(kind); this.kind = kind; } }
async function api(path, body) {
  let r;
  try {
    r = await fetch(API + path, {
      method: 'POST', body: JSON.stringify(body), signal: AbortSignal.timeout(60000),
      headers: { 'Content-Type': 'application/json', 'X-Codigo': db.codigo, 'X-Id': db.uid },
    });
  } catch { throw new ApiError('red'); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError(d.error || 'servidor');
  return d;
}
const REASONS = {
  red: 'No hay conexión con la IA. Mira si tienes internet.',
  cupo: 'Se han acabado los análisis gratis de hoy. Vuelven esta madrugada.',
  ia: 'La IA no ha respondido bien esta vez.', servidor: 'La IA no está disponible ahora mismo.',
  foto_grande: 'La foto pesa demasiado. Prueba con otra.',
};

// ---------- Pantallas ----------
function render() {
  $('#tabs').hidden = !db.profile;
  for (const b of $$('#tabs [data-tab]')) {
    if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  }
  $('#view').innerHTML = !db.profile || tab === 'perfil' ? viewProfile() : tab === 'progreso' ? viewProgress() : viewDay();
}

const macro = (name, val, goal, col) => `<div style="--col:var(--${col})"><div>${name}<span>${n0(val)} / ${goal} g</span></div>
  <div class="bar"><i style="width:${Math.min(100, (val / goal) * 100)}%"></i></div></div>`;

function viewDay() {
  const k = dayKey(day);
  const isToday = k === todayKey();
  const g = goalNow();
  const list = entriesOf(k);
  const t = sum(list);
  const left = g.kcal - t.kcal;
  const len = 2 * Math.PI * 56;
  const title = isToday ? 'Hoy' : k === dayKey(shift(new Date(), -1)) ? 'Ayer'
    : day.toLocaleDateString('es-ES', { weekday: 'long' }).replace(/^./, c => c.toUpperCase());
  const col = { p: 'p', f: 'f', kcal: 'c' };
  const water = db.water[k] || 0;
  const sport = db.sport[k] || [];
  return `
  <header class="head"><div><p>${day.toLocaleDateString('es-ES', { day: 'numeric', month: 'long' })}</p><h1>${title}</h1></div>
    <div class="days">
      <button class="round" data-act="day" data-n="-1" aria-label="Día anterior">${icon('<path d="M15 5l-7 7 7 7"/>')}</button>
      <button class="round" data-act="day" data-n="1" aria-label="Día siguiente" ${isToday ? 'disabled' : ''}>${icon('<path d="M9 5l7 7-7 7"/>')}</button>
    </div></header>
  <section class="card summary">
    <div class="ring"><svg viewBox="0 0 136 136" aria-hidden="true"><circle class="track" cx="68" cy="68" r="56"/>
      ${t.kcal ? `<circle class="fill" cx="68" cy="68" r="56" stroke-dasharray="${len}" stroke-dashoffset="${len * (1 - Math.min(1, t.kcal / g.kcal))}"/>` : ''}</svg>
      <div><strong>${n0(Math.abs(left))}</strong><span>${left >= 0 ? 'kcal te quedan' : 'kcal de más'}</span></div></div>
    <div class="macros">${macro('Proteína', t.p, g.p, 'p')}${macro('Hidratos', t.c, g.c, 'c')}${macro('Grasas', t.f, g.f, 'f')}${macro('Fibra', t.fib, g.fib, 'fib')}</div>
  </section>
  <p class="note">${n0(t.kcal)} de ${n0(g.kcal)} kcal</p>
  <h2 class="section">Cómo mejorar</h2>
  <div class="list">${tips(list, g, isToday, new Date().getHours()).map(x => `<div class="row"><i class="dot" style="--col:var(--${col[x.kind] || 'tint'})"></i><div class="grow"><b>${esc(x.title)}</b><small>${esc(x.text)}</small></div></div>`).join('')}</div>
  <h2 class="section">Comidas</h2>
  ${list.length ? MEALS.map(m => {
    const items = list.filter(e => e.meal === m);
    return !items.length ? '' : `<div class="meal-head"><span>${m}</span><span>${n0(sum(items).kcal)} kcal</span></div>
      <div class="list">${items.map(e => `<button class="row" data-act="edit" data-id="${esc(e.id)}"><span class="grow">${esc(e.name)}<small>${e.pend ? (e.pend.fallo ? 'No la he reconocido. Toca para escribir qué era' : 'Pendiente de calcular') : `${n0(e.p)} g de proteína`}</small></span><span class="val">${e.pend ? '…' : n0(e.kcal)}</span>${icon('<path d="M9 5l7 7-7 7"/>')}</button>`).join('')}</div>`;
  }).join('') : '<button class="btn" data-act="add">Añadir comida</button>'}
  <h2 class="section">Agua y entreno</h2>
  <div class="list">
    <div class="row"><span class="grow">Agua<small>${water} de 8 vasos</small></span><button class="step" data-act="water" data-n="-1" aria-label="Quitar un vaso" ${water ? '' : 'disabled'}>−</button><button class="step" data-act="water" data-n="1" aria-label="Añadir un vaso">+</button></div>
    ${sport.map((s, i) => `<div class="row"><span class="grow">${esc(s.name)}<small>${n0(s.min)} min, unas ${n0(s.kcal)} kcal</small></span><button class="del" data-act="del-sport" data-i="${i}" aria-label="Borrar ${esc(s.name)}">${X}</button></div>`).join('')}
    <button class="row link" data-act="sport">Añadir entreno</button>
  </div>
  <p class="note">El entreno no suma calorías para comer: ya están contadas en la actividad de tu perfil.</p>`;
}

function streak() {
  const g = goalNow();
  let n = 0;
  let d = shift(new Date(), 0);
  if (dayDone(entriesOf(dayKey(d)), g)) n++;
  for (d = shift(d, -1); dayDone(entriesOf(dayKey(d)), g); d = shift(d, -1)) n++;
  return n;
}

function chart() {
  const pts = Object.keys(db.weights).sort().slice(-60).map(k => ({ t: +new Date(`${k}T12:00`), v: +db.weights[k], k }));
  if (pts.length < 2) return '<p class="note" style="margin:0">Apunta tu peso un par de días por semana y aquí verás la evolución.</p>';
  const vs = pts.map(p => p.v), lo = Math.min(...vs) - 0.5, hi = Math.max(...vs) + 0.5;
  const x = p => 34 + ((p.t - pts[0].t) / (pts.at(-1).t - pts[0].t)) * 280;
  const y = v => 110 - ((v - lo) / (hi - lo)) * 96;
  const date = k => new Date(`${k}T12:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
  const last = pts.at(-1);
  return `<svg class="chart" viewBox="0 0 330 134" role="img" aria-label="Peso de ${fmt1(pts[0].v)} a ${fmt1(last.v)} kilos">
    ${[hi - 0.5, lo + 0.5].map(v => `<path class="grid" d="M34 ${y(v)}H320"/><text x="0" y="${y(v) + 4}">${fmt1(v)}</text>`).join('')}
    <path class="line" d="M${pts.map(p => `${x(p).toFixed(1)} ${y(p.v).toFixed(1)}`).join('L')}"/>
    <circle cx="${x(last)}" cy="${y(last.v)}" r="4.500"/><text x="34" y="131">${date(pts[0].k)}</text><text x="320" y="131" text-anchor="end">${date(last.k)}</text></svg>`;
}

function groupView() {
  if (!db.codigo) return '<div class="list"><button class="row link" data-act="code">Meter el código del grupo</button></div>';
  if (!db.apodo) return '<div class="list"><button class="row link" data-act="join">Unirme a la racha del grupo</button></div><p class="note">Tus amigos verán tu apodo, tu racha y si hoy has cumplido. Nunca tu peso ni lo que comes.</p>';
  const now = todayKey();
  return `<div class="list">${friends === 'error' ? '<div class="row"><small>No se ha podido cargar el grupo. Mira si tienes internet.</small></div>'
    : !friends ? '<div class="row"><small>Cargando…</small></div>'
      : friends.map(f => { const ok = f.ok && f.fecha === now; return `<div class="row"><div class="check ${ok ? 'on' : ''}">${ok ? CHECK : ''}</div><span class="grow">${esc(f.apodo)}${f.yo ? ' (tú)' : ''}<small>${ok ? 'Hoy ha cumplido' : 'Hoy todavía no'}</small></span><span class="val">${n0(f.racha)} ${f.racha === 1 ? 'día' : 'días'}</span></div>`; }).join('')}
    <button class="row link" data-act="share">Avisar a mis amigos</button></div>`;
}

function viewProgress() {
  const g = goalNow();
  const s = streak();
  const now = new Date();
  const monday = shift(now, -((now.getDay() + 6) % 7));
  const mine = entriesOf(todayKey());
  const adv = weightAdvice(db, todayKey());
  return `
  <header class="head"><h1>Progreso</h1></header>
  <section class="card streak"><strong>${s}</strong><p>${s === 1 ? 'día seguido' : 'días seguidos'}</p>
    <div class="week">${['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((l, i) => {
      const k = dayKey(shift(monday, i));
      const ok = dayDone(entriesOf(k), g);
      return `<div class="${k === todayKey() ? 'today' : ''}">${l}<div class="check ${ok ? 'on' : ''}" role="img" aria-label="${ok ? 'Conseguido' : 'Sin conseguir'}">${ok ? CHECK : ''}</div></div>`;
    }).join('')}</div></section>
  <h2 class="section">Retos de hoy</h2>
  <div class="list">${habits(mine, g).map(h => `<div class="row"><div class="check ${h.ok ? 'on' : ''}">${h.ok ? CHECK : ''}</div><div class="grow">${h.name}</div><span class="val">${h.detail}</span></div>`).join('')}</div>
  <p class="note">${dayDone(mine, g) ? 'Hoy ya cuenta para tu racha.' : 'Cumple 3 de los 4 y el día cuenta para tu racha.'}</p>
  <h2 class="section">El grupo</h2>${groupView()}
  <h2 class="section">Peso</h2>
  <section class="card">${chart()}</section>
  <div class="list"><button class="row link" data-act="weigh">Apuntar mi peso</button></div>
  <p class="note">${esc(adv.text)}</p>
  ${adv.delta ? `<br><button class="btn" data-act="adjust" data-n="${adv.delta}">${adv.delta > 0 ? 'Subir' : 'Bajar'} ${Math.abs(adv.delta)} kcal al día</button>` : ''}`;
}

function viewProfile() {
  const p = db.profile || { sex: 'hombre', activity: 'ligera', goal: 'mantener', level: 'medio' };
  const g = db.profile && goalNow();
  const opts = (o, sel) => Object.entries(o).map(([k, v]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${v.name || v}</option>`).join('');
  const num = (name, label, min, max, unit, step = 1) => `<label class="row"><span class="grow">${label}</span><input name="${name}" type="number" inputmode="decimal" required min="${min}" max="${max}" step="${step}" value="${esc(p[name] ?? '')}" placeholder="0"><span class="val">${unit}</span></label>`;
  return `
  <header class="head"><div>${db.profile ? '' : '<p>Dos datos y empezamos</p>'}<h1>${db.profile ? 'Perfil' : 'Tu objetivo'}</h1></div></header>
  <form id="profile">
    <div class="goals">${Object.entries(GOALS).map(([k, v]) => `<label><input type="radio" name="goal" value="${k}" ${k === p.goal ? 'checked' : ''}><b>${v.name}</b><small>${v.desc}</small></label>`).join('')}</div>
    <div id="levels">${levelPicker(p.goal, p.level)}</div>
    <h2 class="section">Tus datos</h2>
    <div class="list">
      <label class="row"><span class="grow">Sexo</span><select name="sex">${opts({ hombre: 'Hombre', mujer: 'Mujer', otro: 'Prefiero no decirlo' }, p.sex)}</select></label>
      ${num('age', 'Edad', 14, 100, 'años')}${num('height', 'Altura', 120, 230, 'cm')}${num('weight', 'Peso', 35, 250, 'kg', 0.1)}
      <label class="row"><span class="grow">Actividad</span><select name="activity">${opts(ACTIVITY, p.activity)}</select></label>
    </div>
    <button class="btn">${db.profile ? 'Guardar cambios' : 'Calcular y empezar'}</button>
  </form>
  ${g ? `<h2 class="section">Tu día ideal</h2><section class="card four"><div><strong>${n0(g.kcal)}</strong><span>kcal</span></div><div><strong>${g.p} g</strong><span>proteína</span></div><div><strong>${g.c} g</strong><span>hidratos</span></div><div><strong>${g.f} g</strong><span>grasas</span></div></section>
  ${g.note ? `<p class="note">${g.note}</p>` : ''}${db.adjust ? `<p class="note">Incluye un ajuste de ${db.adjust > 0 ? '+' : '−'}${Math.abs(db.adjust)} kcal según tu peso.</p>` : ''}
  <h2 class="section">Grupo</h2>
  <div class="list"><button class="row" data-act="code"><span class="grow">Código de acceso</span><span class="val">${db.codigo ? 'Puesto' : 'Falta'}</span></button>
    ${db.codigo ? `<button class="row" data-act="join"><span class="grow">Apodo</span><span class="val">${db.apodo ? esc(db.apodo) : 'Sin unir'}</span></button>` : ''}
    ${db.apodo ? '<button class="row danger" data-act="leave">Salir del grupo</button>' : ''}</div>
  <h2 class="section">Tus datos en este móvil</h2>
  <div class="list"><button class="row link" data-act="backup">Guardar una copia</button><button class="row link" data-act="restore">Recuperar una copia</button><button class="row danger" data-act="wipe">Borrar todo</button></div>` : ''}
  <p class="note">Tu perfil, tu peso y tu diario se guardan solo en este móvil. Las fotos y textos de comida se envían a Cloudflare para que la IA los analice; Plato no los guarda allí. Las cifras son orientativas y no sustituyen a un médico o nutricionista.</p>`;
}
function levelPicker(goal, level = 'medio') {
  const l = LEVELS[goal];
  return !l ? '' : `<h2 class="section">Ritmo</h2><div class="list">${Object.entries(l).map(([k, v]) => `<label class="row"><span class="grow">${v.name}<small>${v.desc}</small></span><input class="radio" type="radio" name="level" value="${k}" ${k === level ? 'checked' : ''}></label>`).join('')}</div>`;
}

// ---------- Hoja inferior ----------
function sheet(title, back, html) {
  $('#sheet-body').innerHTML = `<div class="sheet-head"><button data-act="${back}">${back === 'close' ? 'Cancelar' : 'Atrás'}</button><h2>${esc(title)}</h2><span></span></div>${html}`;
  if (!$('#sheet').open) $('#sheet').showModal();
  $('#sheet').scrollTop = 0;
}
const segMeals = () => `<div class="seg" role="group" aria-label="Comida del día">${MEALS.map(m => `<button type="button" data-act="meal" data-meal="${m}" aria-pressed="${m === meal}">${m}</button>`).join('')}</div>`;
const four = t => `<div><strong>${n0(t.kcal)}</strong><span>kcal</span></div><div><strong>${n0(t.p)}</strong><span>proteína</span></div><div><strong>${n0(t.c)}</strong><span>hidratos</span></div><div><strong>${n0(t.f)}</strong><span>grasas</span></div>`;

function openAdd() {
  draft ||= { texto: '', img: null, day: dayKey(day) };
  const [y, m, d] = draft.day.split('-').map(Number);
  const before = entriesOf(dayKey(shift(new Date(y, m - 1, d), -1))).filter(e => e.meal === meal && !e.pend);
  sheet(draft.id ? 'Volver a calcular' : 'Añadir comida', 'close', `${segMeals()}
    ${draft.img ? `<div class="shotbox"><img class="shot" src="${esc(draft.img)}" alt="Tu foto"><button class="round" data-act="no-photo" aria-label="Quitar foto">${X}</button></div>` : ''}
    <textarea id="texto" rows="3" maxlength="500" aria-label="Qué has comido" placeholder="${draft.img ? 'Opcional: lleva aceite, era ración grande…' : 'Escribe qué has comido: alubias con chorizo y un trozo de pan'}">${esc(draft.texto)}</textarea>
    <div class="two"><button class="btn soft" data-act="photo">${CAM}${draft.img ? 'Otra foto' : 'Foto'}</button><button class="btn soft" data-act="barcode">${BARS}Código</button></div>
    <button class="btn" data-act="calc">Calcular</button>
    ${draft.id ? '<button class="btn soft danger" data-act="del-draft">Borrar</button>' : `
    ${before.length ? `<h2 class="section">Repetir</h2><div class="list"><button class="row" data-act="repeat"><span class="grow">${meal} del día anterior<small>${esc(before.map(e => e.name).join(', '))}</small></span><span class="val">${n0(sum(before).kcal)} kcal</span></button></div>` : ''}
    ${db.favs.length ? `<h2 class="section">Favoritas</h2><div class="list">${db.favs.map(f => `<div class="row"><button class="grow fav" data-act="fav" data-id="${esc(f.id)}">${esc(f.name)}<small>${n0(totalOf(f.items).kcal)} kcal</small></button><button class="del" data-act="unfav" data-id="${esc(f.id)}" aria-label="Quitar ${esc(f.name)} de favoritas">${X}</button></div>`).join('')}</div>` : ''}
    <div class="list" style="margin-top:20px"><button class="row link" data-act="browse">Buscar en la lista sin IA</button></div>`}`);
}

function openWork() {
  sheet('Calculando', 'to-add', `${draft.img ? `<img class="shot" src="${esc(draft.img)}" alt="Tu foto">` : ''}<section class="card"><b>Mirando qué has comido…</b><p class="note" style="margin:6px 0 12px">Suele tardar unos segundos.</p><progress></progress></section>`);
}

function openFail(kind) {
  sheet('Sin resultado', 'to-add', `<section class="card"><b>${kind === 'nada' ? 'No veo comida' : 'No se ha podido calcular'}</b><p class="note" style="margin:6px 0 0">${kind === 'nada' ? 'Escribe qué era, o prueba con otra foto más cerca y con luz.' : esc(REASONS[kind] || REASONS.servidor)}</p></section>
    ${kind === 'nada' ? '<button class="btn" data-act="to-add">Volver</button>' : '<button class="btn" data-act="pend">Guardar y calcularla después</button><button class="btn soft" data-act="calc">Reintentar</button>'}`);
}

function openCode(next = '') {
  sheet('Código del grupo', 'close', `<form id="code" data-next="${next}"><p class="note" style="margin:0 4px 12px">La IA es gratis, pero solo para vosotros. Mete el código que te hayan pasado; se pide una vez.</p>
    <input class="search" name="codigo" required maxlength="12" autocapitalize="characters" autocomplete="off" autocorrect="off" placeholder="XXXX-XXXX" aria-label="Código"><button class="btn">Entrar</button></form>`);
}

function openReview() {
  const d = draft;
  const fav = db.favs.some(f => f.name === d.name);
  sheet(d.id ? 'Editar comida' : 'Revisa tu comida', d.id ? 'close' : 'to-add', `${segMeals()}
    ${d.img ? `<img class="shot" src="${esc(d.img)}" alt="Tu foto">` : ''}
    <div class="titlebar"><input id="name" value="${esc(d.name)}" maxlength="60" aria-label="Nombre de la comida"><button class="star ${fav ? 'on' : ''}" data-act="star" aria-pressed="${fav}" aria-label="Favorita">${STAR}</button></div>
    <section class="card four" id="calc">${four(totalOf(d.items))}</section>
    ${d.duda ? `<p class="ask">${esc(d.duda)}</p>` : ''}
    <div class="seg" role="group" aria-label="Cantidad">${[['Poco', 0.7], ['Normal', 1], ['Mucho', 1.4]].map(([l, r]) => `<button data-act="scale" data-r="${r}" aria-pressed="${r === (d.scale || 1)}">${l}</button>`).join('')}</div>
    <div class="list">${d.items.map((i, n) => `<div class="row"><span class="grow">${esc(i.n)}<small id="k${n}">${n0((i.k * i.g) / 100)} kcal</small></span><input class="g" data-i="${n}" type="number" inputmode="numeric" min="0" max="3000" value="${n0(i.g).replace(/\D/g, '')}" aria-label="Gramos de ${esc(i.n)}"><span class="val">g</span><button class="del" data-act="del-item" data-i="${n}" aria-label="Quitar ${esc(i.n)}">${X}</button></div>`).join('')}</div>
    <form id="fix"><input class="search" name="fix" maxlength="300" autocomplete="off" aria-label="Corregir escribiendo" placeholder="Corregir: era menos arroz y sin aceite"><button class="btn soft">Corregir con la IA</button></form>
    <button class="btn" data-act="save">${d.id ? 'Guardar' : 'Añadir'}</button>
    ${d.id ? '<button class="btn soft danger" data-act="del-draft">Borrar</button>' : ''}`);
}

function foodRows(q) {
  const words = plain(q).split(/\s+/).filter(Boolean);
  const list = FOODS.filter(f => words.every(w => plain(f.name).includes(w)));
  return list.length ? list.map(f => `<button class="row" data-act="food" data-id="${f.id}"><span class="grow">${f.name}<small>Ración de ${f.portion} g</small></span><span class="val">${n0((f.kcal * f.portion) / 100)} kcal</span></button>`).join('')
    : '<div class="row"><small>No está en la lista. Vuelve atrás y escríbelo: la IA lo calcula.</small></div>';
}

// ---------- Calcular con la IA ----------
const keepText = () => { if (draft && $('#texto')) draft.texto = $('#texto').value.trim(); };

async function calculate(extra) {
  const d = draft;
  if (!d.texto && !d.img && !extra) return toast('Escribe qué has comido o haz una foto');
  if (!db.codigo) return openCode('calc');
  const kept = extra && { items: d.items, name: d.name };
  openWork();
  try {
    const r = await api('/analizar', { texto: extra || d.texto, imagen: d.img, ...(extra ? { anterior: d.items } : {}) });
    if (draft !== d) return;
    if (!r.hay) { if (kept) { openReview(); toast('No he entendido la corrección'); } else openFail('nada'); return; }
    Object.assign(d, { name: r.nombre, items: r.items, base: r.items.map(i => i.g), scale: 1, duda: r.duda });
    openReview();
  } catch (e) {
    if (draft !== d) return;
    if (e.kind === 'codigo') { db.codigo = ''; save(); openCode(kept ? '' : 'calc'); toast('Ese código no vale'); }
    else if (kept) { openReview(); toast(REASONS[e.kind] || REASONS.servidor); }
    else openFail(e.kind);
  }
}

function putEntry(e) {
  const list = (db.days[draft.day] ||= []);
  const i = draft.id ? list.findIndex(x => x.id === draft.id) : -1;
  const entry = { id: draft.id || uid(), meal, ...e };
  if (i >= 0) list[i] = entry; else list.push(entry);
  const ok = save();
  $('#sheet').close();
  if (ok) toast(e.pend ? 'Guardada. Se calculará sola' : `${e.name}: ${draft?.id ? 'guardado' : 'añadido'}`);
  syncGroup();
}

let busy = false;
async function runPending() {
  if (busy || !db.codigo || !navigator.onLine) return;
  busy = true;
  try {
    for (const k of Object.keys(db.days)) {
      for (const { id, pend } of db.days[k].filter(e => e.pend && !e.pend.fallo)) {
        const r = await api('/analizar', { texto: pend.texto, imagen: pend.img });
        const e = entriesOf(k).find(x => x.id === id && x.pend);
        if (!e) continue;
        if (r.hay) { delete e.pend; Object.assign(e, { name: r.nombre, items: r.items, ...totalOf(r.items) }); } else e.pend.fallo = true;
        save();
        if (!$('#sheet').open) { render(); toast(r.hay ? `${r.nombre}: calculado` : 'Una comida pendiente necesita que la escribas'); }
      }
    }
  } catch { /* sigue pendiente: se reintenta al volver a abrir */ } finally { busy = false; }
}

// ---------- Grupo ----------
async function syncGroup() {
  if (!db.codigo || !db.apodo || !db.profile) return;
  try {
    friends = (await api('/grupo', { apodo: db.apodo, racha: streak(), fecha: todayKey(), ok: dayDone(entriesOf(todayKey()), goalNow()) })).amigos;
  } catch { friends = 'error'; }
  if (tab === 'progreso' && !$('#sheet').open) render();
}

// ---------- Acciones ----------
const actions = {
  tab: b => { tab = b.dataset.tab; if (tab === 'hoy') day = shift(new Date(), 0); render(); scrollTo(0, 0); if (tab === 'progreso') syncGroup(); },
  day: b => { day = shift(day, +b.dataset.n); render(); },
  add: () => { meal = mealNow(); if (tab !== 'hoy') day = shift(new Date(), 0); draft = null; openAdd(); },
  'to-add': () => { if (draft?.items && draft.id) return $('#sheet').close(); openAdd(); },
  close: () => $('#sheet').close(),
  meal: b => {
    meal = b.dataset.meal;
    if ($('#texto')) { keepText(); openAdd(); } else for (const x of $$('[data-act="meal"]')) x.setAttribute('aria-pressed', x === b);
  },
  photo: () => { keepText(); $('#photo').value = ''; $('#photo').click(); },
  'no-photo': () => { keepText(); draft.img = null; openAdd(); },
  barcode: () => {
    keepText();
    sheet('Código de barras', 'to-add', `<p class="note" style="margin:0 4px 12px">Haz una foto al código, de cerca y recta.</p><button class="btn" data-act="scan">${BARS}Foto del código</button>
      <form id="ean"><input class="search" name="ean" inputmode="numeric" pattern="[0-9 ]{8,16}" required placeholder="O escribe los números" aria-label="Números del código"><button class="btn soft">Buscar producto</button></form>`);
  },
  scan: () => { $('#code-photo').value = ''; $('#code-photo').click(); },
  calc: () => { keepText(); calculate(); },
  pend: () => putEntry({ name: draft.texto.slice(0, 60) || 'Foto de comida', pend: { texto: draft.texto, img: draft.img } }),
  save: () => {
    draft.name = $('#name').value.trim() || 'Mi plato';
    const items = draft.items.filter(i => i.g > 0);
    if (!items.length) return toast('Pon al menos un ingrediente');
    putEntry({ name: draft.name, items, ...totalOf(items) });
  },
  edit: b => {
    const e = entriesOf(dayKey(day)).find(x => x.id === b.dataset.id);
    if (!e) return;
    meal = e.meal;
    if (e.pend) { draft = { id: e.id, day: dayKey(day), texto: e.pend.texto, img: e.pend.img }; return openAdd(); }
    // Las comidas de la versión anterior no tienen ingredientes: se tratan como uno solo.
    const g = e.g || 100, per = v => ((v || 0) * 100) / g;
    const items = structuredClone(e.items || [{ n: e.name, g, k: per(e.kcal), p: per(e.p), c: per(e.c), f: per(e.f), fib: per(e.fib), fv: per(e.fv) }]);
    draft = { id: e.id, day: dayKey(day), texto: '', img: null, name: e.name, items, base: items.map(i => i.g) };
    openReview();
  },
  'del-draft': () => { const { day: k, id } = draft; db.days[k] = entriesOf(k).filter(e => e.id !== id); save(); $('#sheet').close(); toast('Borrado'); syncGroup(); },
  'del-item': b => { draft.name = $('#name').value; draft.items.splice(+b.dataset.i, 1); draft.base.splice(+b.dataset.i, 1); openReview(); },
  scale: b => { draft.name = $('#name').value; draft.scale = +b.dataset.r; draft.items.forEach((i, n) => { i.g = Math.round(draft.base[n] * draft.scale); }); openReview(); },
  star: () => {
    const name = draft.name = $('#name').value.trim() || 'Mi plato';
    const had = db.favs.some(f => f.name === name);
    db.favs = db.favs.filter(f => f.name !== name);
    if (!had) db.favs.unshift({ id: uid(), name, items: structuredClone(draft.items) });
    save(); $('.star').classList.toggle('on', !had); $('.star').setAttribute('aria-pressed', !had); toast(had ? 'Quitada de favoritas' : 'Guardada en favoritas');
  },
  fav: b => { const f = db.favs.find(x => x.id === b.dataset.id); Object.assign(draft, { name: f.name, items: structuredClone(f.items), base: f.items.map(i => i.g), img: null, duda: '', scale: 1 }); openReview(); },
  unfav: b => { keepText(); db.favs = db.favs.filter(f => f.id !== b.dataset.id); save(); openAdd(); },
  repeat: () => {
    const [y, m, d] = draft.day.split('-').map(Number);
    const src = entriesOf(dayKey(shift(new Date(y, m - 1, d), -1))).filter(e => e.meal === meal && !e.pend);
    (db.days[draft.day] ||= []).push(...src.map(e => ({ ...structuredClone(e), id: uid() })));
    save(); $('#sheet').close(); toast('Repetido'); syncGroup();
  },
  browse: () => { keepText(); sheet('Lista de alimentos', 'to-add', `<input class="search" id="q" type="search" placeholder="Buscar alimento" aria-label="Buscar alimento" autocomplete="off"><div class="list" id="found">${foodRows('')}</div>`); },
  food: b => { const f = FOOD_BY_ID[b.dataset.id]; Object.assign(draft, { name: f.name, items: [foodItem(f)], base: [f.portion], img: null, duda: '', scale: 1 }); openReview(); },
  water: b => { const k = dayKey(day); db.water[k] = Math.min(30, Math.max(0, (db.water[k] || 0) + +b.dataset.n)); save(); render(); },
  sport: () => sheet('Añadir entreno', 'close', `<form id="sport"><div class="list"><label class="row"><span class="grow">Tipo</span><select name="type">${Object.entries(SPORTS).map(([k, v]) => `<option value="${k}">${v.name}</option>`).join('')}</select></label>
    <label class="row"><span class="grow">Duración</span><input name="min" type="number" inputmode="numeric" min="1" max="600" required placeholder="60"><span class="val">min</span></label></div><button class="btn">Añadir</button></form>`),
  'del-sport': b => { db.sport[dayKey(day)].splice(+b.dataset.i, 1); save(); render(); },
  weigh: () => sheet('Mi peso', 'close', `<form id="weigh"><div class="list"><label class="row"><span class="grow">Peso de hoy</span><input name="kg" type="number" inputmode="decimal" min="35" max="250" step="0.1" required value="${esc(db.weights[todayKey()] ?? '')}" placeholder="${esc(db.profile.weight)}"><span class="val">kg</span></label></div><p class="note" style="margin-bottom:14px">Mejor por la mañana y en ayunas. De un día para otro es normal que baile un kilo.</p><button class="btn">Guardar</button></form>`),
  adjust: b => { db.adjust = Math.max(-400, Math.min(400, db.adjust + +b.dataset.n)); db.adjustedAt = todayKey(); save(); render(); toast('Calorías ajustadas'); },
  code: () => openCode(),
  join: () => sheet('Tu apodo', 'close', `<form id="join"><input class="search" name="apodo" required maxlength="20" autocomplete="off" value="${esc(db.apodo)}" placeholder="Cómo te verán" aria-label="Apodo"><p class="note" style="margin:0 4px 14px">El grupo verá tu apodo, tu racha y si hoy has cumplido. Nada más.</p><button class="btn">Guardar</button></form>`),
  leave: async () => {
    if (!confirm('¿Salir del grupo? Tus amigos dejarán de ver tu racha.')) return;
    try { await api('/grupo', { salir: true }); db.apodo = ''; friends = null; save(); render(); toast('Has salido del grupo'); } catch { toast('Hace falta internet para salir'); }
  },
  share: async () => {
    const s = streak();
    const text = `Llevo ${s} ${s === 1 ? 'día' : 'días'} de racha en Plato. ¿Tú has apuntado ya lo de hoy?`;
    try {
      if (navigator.share) await navigator.share({ text });
      else { await navigator.clipboard.writeText(text); toast('Mensaje copiado'); }
    } catch (e) { if (e.name !== 'AbortError') toast('No se ha podido compartir'); }
  },
  backup: async () => {
    const { codigo, uid: _, ...rest } = db; // el código no va en la copia, por si la compartes
    const file = new File([JSON.stringify(rest)], `plato-copia-${todayKey()}.json`, { type: 'application/json' });
    try {
      if (navigator.canShare?.({ files: [file] })) return await navigator.share({ files: [file] });
    } catch (e) { if (e.name === 'AbortError') return; }
    Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: file.name }).click();
  },
  restore: () => { $('#restore').value = ''; $('#restore').click(); },
  wipe: () => { if (confirm('¿Borrar tu perfil y todas tus comidas de este móvil? No se puede deshacer.')) { db = { ...structuredClone(EMPTY), uid: db.uid, codigo: db.codigo }; save(); tab = 'hoy'; render(); } },
};

document.addEventListener('click', e => {
  if (e.target === $('#sheet')) return $('#sheet').close();
  const b = e.target.closest('[data-act]');
  if (b) actions[b.dataset.act](b);
});
document.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'q') $('#found').innerHTML = foodRows(t.value);
  if (t.classList.contains('g')) {
    const i = draft.items[+t.dataset.i];
    i.g = Math.min(3000, Math.max(0, +t.value || 0));
    draft.base[+t.dataset.i] = i.g / (draft.scale || 1);
    $(`#k${t.dataset.i}`).textContent = `${n0((i.k * i.g) / 100)} kcal`;
    $('#calc').innerHTML = four(totalOf(draft.items));
  }
  if (t.name === 'goal') $('#levels').innerHTML = levelPicker(t.value);
});

const forms = {
  profile: v => {
    const first = !db.profile;
    if (!first && (v.goal !== db.profile.goal || (v.level || 'medio') !== (db.profile.level || 'medio'))) { db.adjust = 0; db.adjustedAt = todayKey(); }
    if (first || +v.weight !== db.profile.weight) db.weights[todayKey()] = +v.weight;
    db.profile = { sex: v.sex, activity: v.activity, goal: v.goal, level: v.level || 'medio', age: +v.age, height: +v.height, weight: +v.weight };
    save();
    const { note } = goalNow();
    tab = first && !note ? 'hoy' : 'perfil';
    render(); scrollTo(0, 0);
    toast(note ? 'Guardado. Mira la nota sobre tu objetivo' : 'Guardado');
    navigator.storage?.persist?.();
  },
  code: async (v, f) => {
    const old = db.codigo;
    db.codigo = v.codigo.trim();
    try {
      await api('/entrar', {});
      save();
      toast('Código correcto');
      if (f.dataset.next === 'calc' && draft) calculate(); else $('#sheet').close();
      runPending();
    } catch (e) { db.codigo = old; toast(e.kind === 'codigo' ? 'Ese código no es' : REASONS.red); }
  },
  join: v => { db.apodo = v.apodo.trim(); if (!db.apodo) return; friends = null; save(); $('#sheet').close(); syncGroup(); },
  weigh: v => { db.weights[todayKey()] = +v.kg; db.profile.weight = +v.kg; save(); $('#sheet').close(); toast('Peso guardado'); },
  sport: v => { const s = SPORTS[v.type]; (db.sport[dayKey(day)] ||= []).push({ name: s.name, min: +v.min, kcal: Math.round((s.met * db.profile.weight * +v.min) / 60) }); save(); $('#sheet').close(); },
  fix: v => { draft.name = $('#name').value; if (!v.fix.trim()) return toast('Escribe qué hay que cambiar'); calculate(v.fix.trim()); },
  ean: v => product(v.ean.replace(/\D/g, '')),
};
document.addEventListener('submit', e => { e.preventDefault(); forms[e.target.id](Object.fromEntries(new FormData(e.target)), e.target); });

async function product(ean) {
  const d = draft;
  toast('Buscando producto…');
  try {
    const item = await findProduct(ean);
    if (draft !== d) return;
    if (!item) return toast('No está en la base de datos. Escríbelo o hazle una foto');
    Object.assign(d, { name: item.n, items: [item], base: [item.g], img: null, duda: '', scale: 1 });
    openReview();
  } catch { toast('No se ha podido buscar. Mira si tienes internet'); }
}
$('#photo').addEventListener('change', async e => {
  const d = draft;
  if (!e.target.files[0] || !d) return;
  try { const img = await shrink(e.target.files[0]); if (draft !== d) return; d.img = img; openAdd(); } catch { toast('No se ha podido abrir esa foto'); }
});
$('#code-photo').addEventListener('change', async e => {
  if (!e.target.files[0]) return;
  toast('Leyendo el código…');
  try { const ean = await readBarcode(e.target.files[0]); if (ean) product(ean); else toast('No se lee bien. Acércate más o escribe los números'); }
  catch (err) { console.error(err); toast('No se ha podido leer. Escribe los números'); }
});
$('#restore').addEventListener('change', async e => {
  try {
    const x = JSON.parse(await e.target.files[0].text());
    const pr = x.profile;
    if (!pr || !GOALS[pr.goal] || !ACTIVITY[pr.activity] || !['hombre', 'mujer', 'otro'].includes(pr.sex) || ![pr.age, pr.height, pr.weight].every(n => n > 0)) throw new Error('formato');
    if (typeof x.days !== 'object' || !Object.values(x.days).every(Array.isArray) || !Array.isArray(x.favs || [])) throw new Error('formato');
    if (!confirm('La copia sustituirá lo que hay ahora en este móvil. ¿Seguir?')) return;
    db = { ...structuredClone(EMPTY), ...x, uid: db.uid, codigo: db.codigo };
    save(); render(); toast('Copia recuperada');
  } catch { toast('Ese archivo no es una copia de Plato'); }
});
$('#sheet').addEventListener('close', () => { draft = null; render(); });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  if (todayKey() !== today) { today = todayKey(); day = shift(new Date(), 0); if (!$('#sheet').open) render(); }
  runPending();
});
addEventListener('online', runPending);

save();
render();
runPending();
syncGroup();
navigator.serviceWorker?.register('sw.js').catch(console.error);
