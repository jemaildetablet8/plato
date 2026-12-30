import { FOOD_BY_ID } from './foods.js';

export const GOALS = {
  mantener: { name: 'Mantenimiento', desc: 'Quedarte en tu peso', factor: 1, protein: 1.4 },
  deficit: { name: 'Déficit', desc: 'Perder grasa poco a poco', factor: 0.85, protein: 1.8 },
  volumen: { name: 'Volumen', desc: 'Ganar músculo', factor: 1.1, protein: 1.8 },
  recomp: { name: 'Recomposición', desc: 'Ganar músculo sin subir de peso', factor: 0.97, protein: 1.9 },
};

export const ACTIVITY = {
  baja: { name: 'Poca (casi todo el día sentado)', factor: 1.3 },
  ligera: { name: 'Ligera (1-2 entrenos por semana)', factor: 1.42 },
  media: { name: 'Media (3-4 entrenos por semana)', factor: 1.55 },
  alta: { name: 'Alta (5 o más entrenos por semana)', factor: 1.72 },
};

const SEX_CONST = { hombre: 5, mujer: -161, otro: -78 };

// Fórmula de Mifflin-St Jeor + factor de actividad.
export function targets(p) {
  const bmr = 10 * p.weight + 6.25 * p.height - 5 * p.age + SEX_CONST[p.sex];
  const bmi = p.weight / (p.height / 100) ** 2;
  let goal = p.goal;
  let note = '';
  if (goal === 'deficit' && p.age < 18) {
    goal = 'mantener';
    note = 'Con menos de 18 años sigues creciendo, así que la app no recorta calorías: usa las de mantenimiento con más proteína. Para perder peso, mejor con tu médico.';
  } else if (goal === 'deficit' && bmi < 20) {
    goal = 'mantener';
    note = 'Con tu peso y altura actuales no conviene un déficit, así que la app usa tus calorías de mantenimiento.';
  }
  const floor = Math.max(bmr, p.sex === 'hombre' ? 1500 : 1300);
  const kcal = Math.round(Math.max(floor, bmr * ACTIVITY[p.activity].factor * GOALS[goal].factor) / 10) * 10;
  const protein = Math.round(Math.min(p.weight * GOALS[p.goal].protein, (kcal * 0.3) / 4));
  const fat = Math.round((kcal * 0.3) / 9);
  const carbs = Math.round((kcal - protein * 4 - fat * 9) / 4);
  return { kcal, p: protein, c: carbs, f: fat, fib: Math.round((kcal / 1000) * 14), fv: 5, note };
}

export function sum(entries) {
  const t = { kcal: 0, p: 0, c: 0, f: 0, fib: 0, fv: 0 };
  for (const e of entries) for (const k in t) t[k] += e[k] || 0;
  return t;
}

export function portionOf(food, grams) {
  const r = grams / 100;
  return {
    kcal: food.kcal * r, p: food.p * r, c: food.c * r, f: food.f * r, fib: food.fib * r,
    fv: food.portion ? (food.fv * grams) / food.portion : 0,
  };
}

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
