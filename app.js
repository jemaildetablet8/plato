import { FOODS, FOOD_BY_ID } from './foods.js';
import { GOALS, ACTIVITY, targets, sum, portionOf, habits, dayDone, tips, fmt1 } from './nutrition.js';

const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const n0 = n => Math.round(n).toLocaleString('es-ES');
const plain = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const MEALS = ['Desayuno', 'Comida', 'Merienda', 'Cena'];
const X = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
const CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.500l4.500 4.500L19 7.500"/></svg>';
const CAM = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3.500L9 5.500h6L16.500 8H20v11H4z"/><circle cx="12" cy="13" r="3.500"/></svg>';

// ---------- Datos (solo en este móvil) ----------
const KEY = 'plato-v1';
let db = { profile: null, days: {} };
try { db = { ...db, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { /* datos ilegibles: se empieza de cero */ }
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(db)); return true; }
  catch { toast('No se ha podido guardar: falta espacio'); return false; }
}

const dayKey = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const shift = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, 12);
const entriesOf = d => db.days[dayKey(d)] || [];

let tab = 'hoy';
let day = shift(new Date(), 0);
let today = dayKey(new Date());
let meal = MEALS[0];
let chosen = null; // alimento en la hoja de cantidad
let photo = null; // { url, status, text, progress, results }

const isToday = () => dayKey(day) === dayKey(new Date());
function mealNow() {
  const h = new Date().getHours();
  return h < 12 ? MEALS[0] : h < 17 ? MEALS[1] : h < 20 ? MEALS[2] : MEALS[3];
}

function toast(text) {
  const t = $('#toast');
  // Dentro de un <dialog> abierto el aviso quedaría tapado, así que se mueve con él.
  ($('#sheet').open ? $('#sheet') : document.body).append(t);
  t.textContent = text;
  t.classList.add('on');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove('on'), 2400);
}

// ---------- Pantallas ----------
function render() {
  $('#tabs').hidden = !db.profile;
  for (const b of document.querySelectorAll('#tabs [data-tab]')) {
    if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  }
  $('#view').innerHTML = !db.profile || tab === 'perfil' ? viewProfile() : tab === 'racha' ? viewStreak() : viewDay();
}

function macro(name, val, goal, col) {
  return `<div style="--col:var(--${col})"><div>${name}<span>${n0(val)} / ${goal} g</span></div>
    <div class="bar"><i style="width:${Math.min(100, (val / goal) * 100)}%"></i></div></div>`;
}

function viewDay() {
  const g = targets(db.profile);
  const list = entriesOf(day);
  const t = sum(list);
  const left = g.kcal - t.kcal;
  const len = 2 * Math.PI * 56;
  const title = isToday() ? 'Hoy' : dayKey(day) === dayKey(shift(new Date(), -1)) ? 'Ayer'
    : day.toLocaleDateString('es-ES', { weekday: 'long' }).replace(/^./, c => c.toUpperCase());
  const col = { p: 'p', f: 'f', kcal: 'c' };
  return `
  <header class="head"><div><p>${day.toLocaleDateString('es-ES', { day: 'numeric', month: 'long' })}</p><h1>${title}</h1></div>
    <div class="days">
      <button class="round" data-act="day" data-n="-1" aria-label="Día anterior"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button>
      <button class="round" data-act="day" data-n="1" aria-label="Día siguiente" ${isToday() ? 'disabled' : ''}><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></button>
    </div></header>
  <section class="card summary">
    <div class="ring"><svg viewBox="0 0 136 136" aria-hidden="true"><circle class="track" cx="68" cy="68" r="56"/>
      <circle class="fill" cx="68" cy="68" r="56" stroke-dasharray="${len}" stroke-dashoffset="${len * (1 - Math.min(1, t.kcal / g.kcal))}" ${t.kcal ? '' : 'stroke="none" style="stroke:none"'}/></svg>
      <div><strong>${n0(Math.abs(left))}</strong><span>${left >= 0 ? 'kcal te quedan' : 'kcal de más'}</span></div></div>
    <div class="macros">${macro('Proteína', t.p, g.p, 'p')}${macro('Hidratos', t.c, g.c, 'c')}${macro('Grasas', t.f, g.f, 'f')}${macro('Fibra', t.fib, g.fib, 'fib')}</div>
  </section>
  <p class="note">${n0(t.kcal)} de ${n0(g.kcal)} kcal</p>
  <h2 class="section">Cómo mejorar</h2>
  <div class="list">${tips(list, g, isToday(), new Date().getHours()).map(x => `<div class="row"><i class="dot" style="--col:var(--${col[x.kind] || 'tint'})"></i><div class="grow"><b>${esc(x.title)}</b><small>${esc(x.text)}</small></div></div>`).join('')}</div>
  <h2 class="section">Comidas</h2>
  ${list.length ? MEALS.map(m => {
    const items = list.filter(e => e.meal === m);
    return !items.length ? '' : `<div class="meal-head"><span>${m}</span><span>${n0(sum(items).kcal)} kcal</span></div>
      <div class="list">${items.map(e => `<div class="row"><div class="grow">${esc(e.name)}<small>${e.g ? `${n0(e.g)} g, ` : ''}${n0(e.p)} g de proteína</small></div><span class="val">${n0(e.kcal)}</span>
      <button class="del" data-act="del" data-id="${esc(e.id)}" aria-label="Borrar ${esc(e.name)}">${X}</button></div>`).join('')}</div>`;
  }).join('') : `<button class="btn" data-act="add">Añadir comida</button>`}`;
}

function streak() {
  const g = targets(db.profile);
  let n = 0;
  let d = shift(new Date(), 0);
  if (dayDone(entriesOf(d), g)) n++;
  for (d = shift(d, -1); dayDone(entriesOf(d), g); d = shift(d, -1)) n++;
  return n;
}

function viewStreak() {
  const g = targets(db.profile);
  const s = streak();
  const now = new Date();
  const monday = shift(now, -((now.getDay() + 6) % 7));
  const done = dayDone(entriesOf(now), g);
  return `
  <header class="head"><h1>Racha</h1></header>
  <section class="card streak"><strong>${s}</strong><p>${s === 1 ? 'día seguido' : 'días seguidos'}</p>
    <div class="week">${['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((l, i) => {
      const d = shift(monday, i);
      const ok = dayDone(entriesOf(d), g);
      return `<div class="${dayKey(d) === dayKey(now) ? 'today' : ''}">${l}<div class="check ${ok ? 'on' : ''}" role="img" aria-label="${ok ? 'Conseguido' : 'Sin conseguir'}">${ok ? CHECK : ''}</div></div>`;
    }).join('')}</div></section>
  <h2 class="section">Retos de hoy</h2>
  <div class="list">${habits(entriesOf(now), g).map(h => `<div class="row"><div class="check ${h.ok ? 'on' : ''}">${h.ok ? CHECK : ''}</div><div class="grow">${h.name}</div><span class="val">${h.detail}</span></div>`).join('')}</div>
  <p class="note">${done ? 'Hoy ya cuenta para tu racha.' : 'Cumple 3 de los 4 y el día cuenta para tu racha.'}</p>
  <br><button class="btn" data-act="share">Enviar mi racha a mis amigos</button>`;
}

function viewProfile() {
  const p = db.profile || { sex: 'hombre', activity: 'ligera', goal: 'mantener' };
  const g = db.profile && targets(p);
  const opts = (o, sel) => Object.entries(o).map(([k, v]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${v.name || v}</option>`).join('');
  const num = (name, label, min, max, unit, step = 1) => `<label class="row"><span class="grow">${label}</span><input name="${name}" type="number" inputmode="decimal" required min="${min}" max="${max}" step="${step}" value="${esc(p[name] ?? '')}" placeholder="0"><span class="val">${unit}</span></label>`;
  return `
  <header class="head"><div>${db.profile ? '' : '<p>Dos datos y empezamos</p>'}<h1>${db.profile ? 'Perfil' : 'Tu objetivo'}</h1></div></header>
  <form id="profile">
    <div class="goals">${Object.entries(GOALS).map(([k, v]) => `<label><input type="radio" name="goal" value="${k}" ${k === p.goal ? 'checked' : ''}><b>${v.name}</b><small>${v.desc}</small></label>`).join('')}</div>
    <h2 class="section">Tus datos</h2>
    <div class="list">
      <label class="row"><span class="grow">Sexo</span><select name="sex">${opts({ hombre: 'Hombre', mujer: 'Mujer', otro: 'Prefiero no decirlo' }, p.sex)}</select></label>
      ${num('age', 'Edad', 14, 100, 'años')}${num('height', 'Altura', 120, 230, 'cm')}${num('weight', 'Peso', 35, 250, 'kg', 0.1)}
      <label class="row"><span class="grow">Actividad</span><select name="activity">${opts(ACTIVITY, p.activity)}</select></label>
    </div>
    <button class="btn">${db.profile ? 'Guardar cambios' : 'Calcular y empezar'}</button>
  </form>
  ${g ? `<h2 class="section">Tu día ideal</h2><section class="card four"><div><strong>${n0(g.kcal)}</strong><span>kcal</span></div><div><strong>${g.p} g</strong><span>proteína</span></div><div><strong>${g.c} g</strong><span>hidratos</span></div><div><strong>${g.f} g</strong><span>grasas</span></div></section>
  ${g.note ? `<p class="note">${g.note}</p>` : ''}
  <h2 class="section">Tus datos en este móvil</h2>
  <div class="list"><button class="row link" data-act="backup">Guardar una copia</button><button class="row link" data-act="restore">Recuperar una copia</button><button class="row danger" data-act="wipe">Borrar todo</button></div>` : ''}
  <p class="note">Tus datos y tus fotos no salen de tu móvil. Las cifras son orientativas y no sustituyen a un médico o nutricionista.</p>`;
}

// ---------- Hoja inferior ----------
function sheet(title, back, html) {
  $('#sheet-body').innerHTML = `<div class="sheet-head"><button data-act="${back}">${back === 'close' ? 'Cancelar' : 'Atrás'}</button><h2>${title}</h2><span></span></div>${html}`;
  if (!$('#sheet').open) $('#sheet').showModal();
  $('#sheet').scrollTop = 0;
}
const segMeals = () => `<div class="seg" role="group" aria-label="Comida del día">${MEALS.map(m => `<button data-act="meal" data-meal="${m}" aria-pressed="${m === meal}">${m}</button>`).join('')}</div>`;

function foodRows(q) {
  const words = plain(q).split(/\s+/).filter(Boolean);
  let list = FOODS.filter(f => words.every(w => plain(f.name).includes(w)));
  if (!words.length) {
    const recent = [...new Set(Object.keys(db.days).sort().reverse().slice(0, 14).flatMap(k => db.days[k].map(e => e.food)))].filter(id => FOOD_BY_ID[id]).slice(0, 8);
    list = [...recent.map(id => FOOD_BY_ID[id]), ...FOODS.filter(f => !recent.includes(f.id))];
  }
  return list.length ? list.map(f => `<button class="row" data-act="food" data-id="${f.id}"><span class="grow">${f.name}<small>Ración de ${f.portion} g</small></span><span class="val">${n0((f.kcal * f.portion) / 100)} kcal</span></button>`).join('')
    : '<div class="row"><small>No está en la lista. Puedes apuntarlo a mano aquí debajo.</small></div>';
}

function openAdd() {
  photo = null;
  sheet('Añadir comida', 'close', `${segMeals()}<button class="btn" data-act="photo">${CAM}Hacer foto al plato</button>
    <input class="search" id="q" type="search" placeholder="Buscar alimento" aria-label="Buscar alimento" autocomplete="off">
    <div class="list" id="found">${foodRows('')}</div><button class="btn soft" data-act="manual">Apuntar a mano</button>`);
}

function openFood(id) {
  chosen = FOOD_BY_ID[id];
  sheet(chosen.name, photo ? 'to-photo' : 'add', `${segMeals()}<div class="grams"><button data-act="g" data-n="-10" aria-label="Quitar 10 gramos">−</button>
    <div><input id="g" type="number" inputmode="numeric" min="1" max="3000" value="${chosen.portion}" aria-label="Gramos"><small>gramos</small></div>
    <button data-act="g" data-n="10" aria-label="Añadir 10 gramos">+</button></div>
    <div class="seg" role="group" aria-label="Tamaño">${[['Poco', 0.6], ['Normal', 1], ['Mucho', 1.5]].map(([l, r]) => `<button data-act="size" data-g="${Math.round((chosen.portion * r) / 5) * 5}" aria-pressed="${r === 1}">${l}</button>`).join('')}</div>
    <section class="card four" id="calc"></section><button class="btn" data-act="save-food">Añadir</button>`);
  calc();
}

function calc() {
  const x = portionOf(chosen, Math.max(0, +$('#g').value || 0));
  $('#calc').innerHTML = `<div><strong>${n0(x.kcal)}</strong><span>kcal</span></div><div><strong>${fmt1(x.p)}</strong><span>proteína</span></div><div><strong>${fmt1(x.c)}</strong><span>hidratos</span></div><div><strong>${fmt1(x.f)}</strong><span>grasas</span></div>`;
  for (const b of document.querySelectorAll('[data-act="size"]')) b.setAttribute('aria-pressed', b.dataset.g === $('#g').value);
}

function openManual() {
  const num = (name, label, max, req) => `<label class="row"><span class="grow">${label}</span><input name="${name}" type="number" inputmode="decimal" min="0" max="${max}" step="any" placeholder="0" ${req ? 'required' : ''}></label>`;
  sheet('Apuntar a mano', 'add', `${segMeals()}<form id="manual"><div class="list"><label class="row"><span class="grow">Nombre</span><input name="name" required maxlength="60" style="width:58%" placeholder="Mi plato"></label>
    ${num('kcal', 'Calorías', 5000, true)}${num('p', 'Proteína (g)', 400)}${num('c', 'Hidratos (g)', 800)}${num('f', 'Grasas (g)', 400)}${num('fib', 'Fibra (g)', 100)}</div><button class="btn">Añadir</button></form>`);
}

function addEntry(e) {
  const k = dayKey(day);
  (db.days[k] ||= []).push({ id: crypto.randomUUID?.() || String(Date.now() + Math.random()), meal, ...e });
  if (save()) toast(`${e.name}: añadido`);
  render();
}

// ---------- Foto ----------
function openPhoto() {
  const p = photo;
  let body = '';
  if (p.status === 'work') {
    body = `<section class="card"><b>${esc(p.text)}</b><p class="note" style="margin:6px 0 12px">${p.progress != null ? 'Solo la primera vez: son unos 90 MB, mejor con wifi.' : 'La foto se analiza en tu móvil y no se envía a nadie.'}</p>
      <progress ${p.progress != null ? `value="${p.progress}" max="100"` : ''}></progress></section>`;
  } else if (p.status === 'error') {
    body = `<section class="card"><b>No se ha podido analizar la foto</b><p class="note" style="margin:6px 0 0">${esc(p.text)}</p></section><button class="btn" data-act="retry">Reintentar</button><br><button class="btn soft" data-act="add">Buscarlo por nombre</button>`;
  } else if (p.notFood) {
    body = `<section class="card"><b>No veo comida en esta foto</b><p class="note" style="margin:6px 0 0">Prueba más cerca, desde arriba y con buena luz.</p></section><button class="btn" data-act="photo">${CAM}Hacer otra foto</button><br><button class="btn soft" data-act="add">Buscarlo por nombre</button>`;
  } else {
    body = `<h2 class="section" style="margin-top:4px">${p.unsure ? 'No lo tengo claro. ¿Es alguno de estos?' : '¿Qué hay en el plato?'}</h2>
      <div class="list">${p.results.map(r => `<button class="row" data-act="food" data-id="${r.id}"><span class="grow">${FOOD_BY_ID[r.id].name}<small>Unas ${n0((FOOD_BY_ID[r.id].kcal * FOOD_BY_ID[r.id].portion) / 100)} kcal por ración</small></span><span class="val">${r.pct} %</span></button>`).join('')}</div>
      <p class="note">Toca lo que sea correcto. Si hay varias cosas, añádelas de una en una. El aceite y las salsas no se ven en la foto.</p><br>
      <button class="btn soft" data-act="add">No está aquí, buscarlo</button><br><button class="btn soft" data-act="close">Terminar</button>`;
  }
  sheet('Foto del plato', 'add', `<img class="shot" src="${p.url}" alt="Tu foto">${body}`);
}

async function analyse(file) {
  const p = photo = { file, url: URL.createObjectURL(file), status: 'work', text: 'Mirando el plato…', progress: null };
  const show = patch => { Object.assign(p, patch); if (photo === p && $('#sheet').open && !$('#g')) openPhoto(); };
  show({});
  try {
    const { recognise } = await import('./vision.js');
    const out = await recognise(p.url, pct => {
      if (pct === p.progress) return;
      show(pct >= 100 ? { text: 'Mirando el plato…', progress: null } : { text: 'Descargando la IA…', progress: pct });
    });
    show({ status: 'done', ...out });
  } catch (err) {
    console.error(err);
    show({ status: 'error', text: navigator.onLine ? 'Prueba otra vez o búscalo por su nombre.' : 'La primera vez hace falta internet para descargar la IA.' });
  }
}

// ---------- Acciones ----------
const actions = {
  tab: b => { tab = b.dataset.tab; if (tab === 'hoy') day = shift(new Date(), 0); render(); scrollTo(0, 0); },
  day: b => { day = shift(day, +b.dataset.n); render(); },
  add: () => { if (!$('#sheet').open) { meal = mealNow(); if (tab !== 'hoy') day = shift(new Date(), 0); } openAdd(); },
  close: () => $('#sheet').close(),
  meal: b => { meal = b.dataset.meal; for (const x of document.querySelectorAll('[data-act="meal"]')) x.setAttribute('aria-pressed', x === b); },
  photo: () => { $('#photo').value = ''; $('#photo').click(); },
  retry: () => analyse(photo.file),
  'to-photo': () => openPhoto(),
  manual: openManual,
  food: b => openFood(b.dataset.id),
  g: b => { $('#g').value = Math.max(5, (+$('#g').value || 0) + +b.dataset.n); calc(); },
  size: b => { $('#g').value = b.dataset.g; calc(); },
  'save-food': () => {
    const g = +$('#g').value;
    if (!(g > 0 && g <= 3000)) return toast('Pon una cantidad entre 1 y 3000 g');
    addEntry({ food: chosen.id, name: chosen.name, g, ...portionOf(chosen, g) });
    if (photo) openPhoto(); else $('#sheet').close();
  },
  del: b => { const k = dayKey(day); db.days[k] = db.days[k].filter(e => e.id !== b.dataset.id); save(); render(); toast('Borrado'); },
  share: async () => {
    const s = streak();
    const text = `Llevo ${s} ${s === 1 ? 'día' : 'días'} de racha comiendo bien en Plato. ¿Y tú?`;
    try {
      if (navigator.share) await navigator.share({ text });
      else { await navigator.clipboard.writeText(text); toast('Mensaje copiado'); }
    } catch (e) { if (e.name !== 'AbortError') toast('No se ha podido compartir'); }
  },
  backup: async () => {
    const file = new File([JSON.stringify(db)], `plato-copia-${dayKey(new Date())}.json`, { type: 'application/json' });
    try {
      if (navigator.canShare?.({ files: [file] })) return await navigator.share({ files: [file] });
    } catch (e) { if (e.name === 'AbortError') return; }
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: file.name });
    a.click();
  },
  restore: () => { $('#restore').value = ''; $('#restore').click(); },
  wipe: () => { if (confirm('¿Borrar tu perfil y todas tus comidas de este móvil? No se puede deshacer.')) { db = { profile: null, days: {} }; save(); tab = 'hoy'; render(); } },
};

document.addEventListener('click', e => {
  if (e.target === $('#sheet')) return $('#sheet').close();
  const b = e.target.closest('[data-act]');
  if (b) actions[b.dataset.act](b);
});
document.addEventListener('input', e => {
  if (e.target.id === 'q') $('#found').innerHTML = foodRows(e.target.value);
  if (e.target.id === 'g') calc();
});
document.addEventListener('submit', e => {
  e.preventDefault();
  const v = Object.fromEntries(new FormData(e.target));
  if (e.target.id === 'profile') {
    const first = !db.profile;
    db.profile = { sex: v.sex, activity: v.activity, goal: v.goal, age: +v.age, height: +v.height, weight: +v.weight };
    save();
    const { note } = targets(db.profile);
    tab = first && !note ? 'hoy' : 'perfil';
    render();
    scrollTo(0, 0);
    toast(note ? 'Guardado. Mira la nota sobre tu objetivo' : 'Guardado');
    navigator.storage?.persist?.();
  } else if (e.target.id === 'manual') {
    addEntry({ name: v.name.trim() || 'Mi plato', kcal: +v.kcal, p: +v.p, c: +v.c, f: +v.f, fib: +v.fib, fv: 0 });
    $('#sheet').close();
  }
});
$('#photo').addEventListener('change', e => { if (e.target.files[0]) analyse(e.target.files[0]); });
$('#restore').addEventListener('change', async e => {
  try {
    const x = JSON.parse(await e.target.files[0].text());
    const pr = x.profile;
    if (!pr || !GOALS[pr.goal] || !ACTIVITY[pr.activity] || !['hombre', 'mujer', 'otro'].includes(pr.sex) || ![pr.age, pr.height, pr.weight].every(n => n > 0)) throw new Error('formato');
    if (typeof x.days !== 'object' || !Object.values(x.days).every(Array.isArray)) throw new Error('formato');
    if (!confirm('La copia sustituirá lo que hay ahora en este móvil. ¿Seguir?')) return;
    db = { profile: pr, days: x.days };
    save(); render(); toast('Copia recuperada');
  } catch { toast('Ese archivo no es una copia de Plato'); }
});
$('#sheet').addEventListener('close', () => { if (photo) URL.revokeObjectURL(photo.url); photo = null; render(); });
// Si la app se queda abierta de un día para otro, vuelve a hoy.
document.addEventListener('visibilitychange', () => {
  const now = dayKey(new Date());
  if (!document.hidden && now !== today) { today = now; day = shift(new Date(), 0); if (!$('#sheet').open) render(); }
});

render();
navigator.serviceWorker?.register('sw.js').catch(console.error);
