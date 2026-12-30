import { FOOD_BY_ID } from './foods.js';

export const GOALS = {
  mantener: { name: 'Mantenimiento', desc: 'Quedarte en tu peso', factor: 1, protein: 1.4 },
  deficit: { name: 'Déficit', desc: 'Perder grasa sin perder músculo' },
  volumen: { name: 'Volumen', desc: 'Ganar músculo' },
  recomp: { name: 'Recomposición', desc: 'Ganar músculo sin subir de peso', factor: 0.97, protein: 1.9 },
};

export const LEVELS = {
  deficit: {
    suave: { name: 'Suave', desc: '10 % menos. Lento, casi sin hambre', factor: 0.9, protein: 1.8 },
    medio: { name: 'Medio', desc: '15 % menos. El más equilibrado', factor: 0.85, protein: 2 },
    agresivo: { name: 'Agresivo', desc: '20 % menos y mucha proteína. Solo unas semanas', factor: 0.8, protein: 2.2 },
  },
  volumen: {
    suave: { name: 'Limpio', desc: '5 % más. Ganas despacio y con poca grasa', factor: 1.05, protein: 1.8 },
    medio: { name: 'Medio', desc: '10 % más. El más equilibrado', factor: 1.1, protein: 1.8 },
    agresivo: { name: 'Agresivo', desc: '15 % más. Más rápido, pero también más grasa', factor: 1.15, protein: 1.8 },
  },
};

// MET: gasto aproximado de cada deporte.
export const SPORTS = {
  pesas: { name: 'Pesas', met: 5 }, correr: { name: 'Correr', met: 9 }, futbol: { name: 'Fútbol', met: 8 },
  bici: { name: 'Bici', met: 7 }, nadar: { name: 'Natación', met: 7 }, padel: { name: 'Pádel o tenis', met: 6.5 },
  andar: { name: 'Andar', met: 3.5 }, otro: { name: 'Otro', met: 5 },
};

export const ACTIVITY = {
  baja: { name: 'Poca (casi todo el día sentado)', factor: 1.3 },
  ligera: { name: 'Ligera (1-2 entrenos por semana)', factor: 1.42 },
  media: { name: 'Media (3-4 entrenos por semana)', factor: 1.55 },
  alta: { name: 'Alta (5 o más entrenos por semana)', factor: 1.72 },
};

const SEX_CONST = { hombre: 5, mujer: -161, otro: -78 };

// Fórmula de Mifflin-St Jeor + factor de actividad.
export function targets(p, adjust = 0) {
  const bmr = 10 * p.weight + 6.25 * p.height - 5 * p.age + SEX_CONST[p.sex];
  const bmi = p.weight / (p.height / 100) ** 2;
  let plan = LEVELS[p.goal]?.[p.level] || LEVELS[p.goal]?.medio || GOALS[p.goal];
  let note = '';
  if (p.goal === 'deficit' && p.age < 18) {
    plan = { factor: 1, protein: 1.6 };
    note = 'Con menos de 18 años sigues creciendo, así que la app no recorta calorías: usa las de mantenimiento con más proteína. Para perder peso, mejor con tu médico.';
  } else if (p.goal === 'deficit' && bmi < 20) {
    plan = { factor: 1, protein: 1.6 };
    note = 'Con tu peso y altura actuales no conviene un déficit, así que la app usa tus calorías de mantenimiento.';
  } else if (p.goal === 'deficit' && p.level === 'agresivo' && bmi < 23) {
    plan = LEVELS.deficit.medio;
    note = 'Con tu peso actual, un déficit agresivo te haría perder músculo, así que la app usa el medio.';
  }
  const keep = bmr * ACTIVITY[p.activity].factor;
  const floor = Math.max(bmr, p.sex === 'hombre' ? 1500 : 1300);
  const kcal = Math.round(Math.max(floor, keep * plan.factor + adjust) / 10) * 10;
  const protein = Math.round(Math.min(p.weight * plan.protein, (kcal * 0.35) / 4));
  const fat = Math.round((kcal * 0.28) / 9);
  const carbs = Math.round((kcal - protein * 4 - fat * 9) / 4);
  return { kcal, p: protein, c: carbs, f: fat, fib: Math.round((kcal / 1000) * 14), fv: 5, note, gap: keep * plan.factor - keep, atFloor: kcal <= floor + 10 };
}

// Compara el peso real con el esperado y propone un ajuste, como mucho cada 2 semanas.
export function weightAdvice(db, today) {
  const DAY = 864e5, at = k => +new Date(`${k}T12:00`);
  const pts = Object.keys(db.weights).filter(k => k <= today && at(today) - at(k) <= 28 * DAY && (!db.adjustedAt || k >= db.adjustedAt)).sort().map(k => ({ x: (at(k) - at(today)) / DAY / 7, y: +db.weights[k] }));
  const span = pts.length > 1 ? (pts.at(-1).x - pts[0].x) * 7 : 0;
  if (pts.length < 4 || span < 13) return { text: db.adjustedAt ? 'Cambiaste tu plan hace poco. Con 4 pesajes en las 2 semanas siguientes, la app te dirá si conviene ajustarlo.' : 'Con 4 pesajes repartidos en 2 semanas, la app te dirá si conviene ajustar tus calorías.' };
  const g = targets(db.profile, db.adjust);
  const days = Object.keys(db.days).filter(k => k < today && at(today) - at(k) <= 14 * DAY).map(k => sum(db.days[k]).kcal).filter(k => k > 800);
  const eaten = days.reduce((a, b) => a + b, 0) / (days.length || 1);
  if (days.length < 8) return { text: 'Para ajustar tus calorías hace falta que registres todas las comidas al menos 8 días de cada 14.' };
  if (Math.abs(eaten - g.kcal) > g.kcal * 0.12) return { text: `Has comido de media ${Math.round(eaten)} kcal y tu objetivo son ${g.kcal}. Acércate primero al objetivo antes de cambiarlo.` };
  const mx = pts.reduce((a, p) => a + p.x, 0) / pts.length, my = pts.reduce((a, p) => a + p.y, 0) / pts.length;
  const real = pts.reduce((a, p) => a + (p.x - mx) * (p.y - my), 0) / pts.reduce((a, p) => a + (p.x - mx) ** 2, 0);
  const plan = (g.gap * 7) / 7700;
  const pace = v => `${v > 0 ? '+' : ''}${(Math.round(v * 100) / 100).toLocaleString('es-ES')} kg por semana`;
  const delta = Math.max(-150, Math.min(150, Math.round(((plan - real) * 7700) / 7 / 50) * 50));
  const text = `Tu ritmo es de ${pace(real)} y lo previsto, ${pace(plan)}.`;
  if (Math.abs(plan - real) < 0.12 || !delta) return { text: `${text} Vas bien, no hace falta tocar nada.` };
  if (delta < 0 && (db.profile.age < 18 || g.atFloor)) return { text: `${text} No conviene bajar más las calorías; si te preocupa, coméntalo con tu médico.` };
  return { text: `${text} Puedes ajustar tus calorías para acercarte.`, delta };
}

export function sum(entries) {
  const t = { kcal: 0, p: 0, c: 0, f: 0, fib: 0, fv: 0 };
  for (const e of entries) for (const k in t) t[k] += e[k] || 0;
  return t;
}

// Un ingrediente guarda sus gramos (g) y sus valores por 100 g.
export function totalOf(items) {
  const t = { kcal: 0, p: 0, c: 0, f: 0, fib: 0, fv: 0 };
  for (const i of items) {
    const r = (+i.g || 0) / 100;
    t.kcal += i.k * r; t.p += i.p * r; t.c += i.c * r; t.f += i.f * r; t.fib += i.fib * r; t.fv += (i.fv || 0) * r;
  }
  return t;
}

export const foodItem = f => ({ n: f.name, g: f.portion, k: f.kcal, p: f.p, c: f.c, f: f.f, fib: f.fib, fv: (f.fv / f.portion) * 100 });

// Hábitos del día. Con 3 de 4, el día cuenta para la racha.
export function habits(entries, g) {
  const t = sum(entries);
  const meals = new Set(entries.map(e => e.meal)).size;
  return [
    { name: 'Registrar 3 comidas', ok: meals >= 3, detail: `${meals} de 3` },
    { name: 'Llegar a la proteína', ok: t.p >= g.p * 0.85, detail: `${Math.round(t.p)} de ${g.p} g` },
    { name: 'Fruta y verdura', ok: t.fv >= 2.9, detail: `${fmt1(t.fv)} de 3 raciones` },
    { name: 'Comer lo que necesitas', ok: t.kcal >= g.kcal * 0.85 && t.kcal <= g.kcal * 1.15, detail: `${Math.round(t.kcal)} de ${g.kcal} kcal` },
  ];
}

export const dayDone = (entries, g) => habits(entries, g).filter(h => h.ok).length >= 3;

export function fmt1(n) {
  return (Math.round(n * 10) / 10).toLocaleString('es-ES');
}

function gramsFor(id, nutrient, amount) {
  const food = FOOD_BY_ID[id];
  return Math.max(30, Math.round((amount / food[nutrient]) * 10) * 10);
}

// Consejos concretos según lo que falta. isToday/hour evitan regañar a primera hora.
export function tips(entries, g, isToday, hour) {
  if (!entries.length) {
    return [{ kind: 'info', title: isToday ? 'Empieza por lo primero que hayas comido' : 'No registraste nada este día',
      text: isToday ? 'Haz una foto o búscalo, y aquí verás qué te conviene añadir.' : 'Puedes añadirlo ahora si te acuerdas.' }];
  }
  const t = sum(entries);
  const out = [];
  const left = g.kcal - t.kcal;
  const missP = g.p - t.p;

  if (missP > g.p * 0.15) {
    const some = Math.min(missP, 35);
    out.push({ kind: 'p', title: `Te faltan ${Math.round(missP)} g de proteína`,
      text: `${gramsFor('pollo-plancha', 'p', some)} g de pollo, ${gramsFor('merluza', 'p', some)} g de merluza o ${gramsFor('queso-batido', 'p', some)} g de queso batido suman unos ${Math.round(some)} g.` });
  }
  if (t.fv < 2.9) {
    out.push({ kind: 'fv', title: 'Falta fruta y verdura',
      text: `Llevas ${fmt1(t.fv)} raciones y lo ideal son 5. Una ensalada en la comida y una fruta de postre suben 2 o 3.` });
  }
  if (g.fib - t.fib > g.fib * 0.35) {
    out.push({ kind: 'fib', title: `Te faltan ${Math.round(g.fib - t.fib)} g de fibra`,
      text: 'Un plato de lentejas aporta unos 16 g. También ayudan el pan integral y la fruta entera.' });
  }
  if (left < -g.kcal * 0.15) {
    out.push({ kind: 'kcal', title: 'Hoy has comido más de lo previsto',
      text: 'Un día suelto no cambia nada. Mañana come normal, sin saltarte comidas para compensar.' });
  } else if ((!isToday || hour >= 20) && t.kcal < g.kcal * 0.65) {
    out.push({ kind: 'kcal', title: 'Has comido bastante menos de lo que necesitas',
      text: `Faltan ${Math.round(left)} kcal. Una cena completa con hidratos, proteína y verdura te vendrá bien.` });
  }
  if (t.f > g.f * 1.2) {
    out.push({ kind: 'f', title: 'Vas alto de grasas',
      text: 'Para lo que queda, mejor plancha u horno que frito, y cuidado con las salsas.' });
  }
  if (!out.length) {
    out.push({ kind: 'ok', title: 'Vas muy bien', text: 'Proteína, fibra y verdura en su sitio. Sigue así.' });
  }
  return out.slice(0, 3);
}
