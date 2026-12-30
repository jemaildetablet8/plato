// Reconocimiento de platos en el propio móvil con CLIP (OpenAI, licencia MIT).
// La foto no se envía a ningún sitio: solo se descarga el modelo, una vez.
import { NOT_FOOD } from './foods.js';

export const LIB = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.4.0';
export const MODEL = 'Xenova/clip-vit-base-patch32';

let ready;

async function load(onProgress) {
  const [T, emb] = await Promise.all([
    import(LIB),
    fetch('embeddings.json').then(r => { if (!r.ok) throw new Error('Falta embeddings.json'); return r.json(); }),
  ]);
  T.env.allowLocalModels = false;
  const progress_callback = i => {
    if (i.status === 'progress' && i.file.endsWith('.onnx') && i.total) onProgress(Math.floor((i.loaded / i.total) * 100));
  };
  const [processor, model] = await Promise.all([
    T.AutoProcessor.from_pretrained(MODEL),
    T.CLIPVisionModelWithProjection.from_pretrained(MODEL, { dtype: 'q8', device: 'wasm', progress_callback }),
  ]);
  const bytes = Int8Array.from(atob(emb.data), c => c.charCodeAt(0));
  const vectors = emb.ids.map((id, i) => ({ id, v: unit(Float32Array.from(bytes.subarray(i * emb.dim, (i + 1) * emb.dim))) }));
  return { T, processor, model, vectors };
}

export function unit(v) {
  const len = Math.hypot(...v);
  return v.map(x => x / len);
}

export async function recognise(url, onProgress) {
  ready ||= load(onProgress).catch(e => { ready = null; throw e; });
  const { T, processor, model, vectors } = await ready;
  onProgress(100);
  const image = await T.RawImage.read(url);
  const { image_embeds } = await model(await processor(image));
  const img = unit(Float32Array.from(image_embeds.data));

  const scored = vectors.map(({ id, v }) => ({ id, s: 100 * v.reduce((a, x, i) => a + x * img[i], 0) }));
  const max = Math.max(...scored.map(x => x.s));
  const total = scored.reduce((a, x) => a + Math.exp(x.s - max), 0);
  for (const x of scored) x.prob = Math.exp(x.s - max) / total;
  scored.sort((a, b) => b.prob - a.prob);

  const notFood = scored.filter(x => x.id.startsWith('!')).reduce((a, x) => a + x.prob, 0);
  const foods = scored.filter(x => !x.id.startsWith('!')).slice(0, 5);
  return {
    notFood: notFood > 0.5,
    unsure: foods[0].prob < 0.25,
    results: foods.map(x => ({ id: x.id, pct: Math.max(1, Math.round(x.prob * 100)) })),
  };
}

export const NEGATIVES = NOT_FOOD.map((text, i) => ({ id: `!${i}`, text }));
