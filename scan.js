// Fotos y códigos de barras.
const ZXING = 'https://cdn.jsdelivr.net/npm/zxing-wasm@3.1.9/dist/es/reader/index.js';

async function draw(file, max) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * k);
    c.height = Math.round(img.naturalHeight * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c;
  } finally { URL.revokeObjectURL(url); }
}

// Reduce la foto y, al redibujarla, le quita los datos ocultos (ubicación, fecha...).
export async function shrink(file) {
  return (await draw(file, 896)).toDataURL('image/jpeg', 0.8);
}

export async function readBarcode(file) {
  const c = await draw(file, 1600);
  const { readBarcodes } = await import(ZXING);
  const found = await readBarcodes(c.getContext('2d').getImageData(0, 0, c.width, c.height), { formats: ['EAN-13', 'EAN-8', 'UPC-A', 'UPC-E'], tryHarder: true });
  return found.find(r => r.text)?.text || null;
}

// Open Food Facts: base de datos libre. Solo se envía el número del código.
export async function findProduct(ean) {
  if (!/^\d{8,14}$/.test(ean)) return null;
  const r = await fetch(`https://world.openfoodfacts.org/api/v2/product/${ean}.json?fields=product_name,product_name_es,brands,nutriments,serving_quantity`, { signal: AbortSignal.timeout(15000) });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`off ${r.status}`);
  const { product: x } = await r.json();
  const n = x?.nutriments || {};
  const v = (k, max) => Math.min(max, Math.max(0, +n[`${k}_100g`] || 0));
  const kcal = v('energy-kcal', 900) || v('energy', 3800) / 4.184;
  if (!x || (!kcal && n['energy-kcal_100g'] == null)) return null;
  const name = [x.product_name_es || x.product_name || 'Producto', (x.brands || '').split(',')[0]].filter(Boolean).join(', ').slice(0, 60);
  const g = +x.serving_quantity;
  return { n: name, g: g > 0 && g <= 1000 ? Math.round(g) : 100, k: kcal, p: v('proteins', 100), c: v('carbohydrates', 100), f: v('fat', 100), fib: v('fiber', 60), fv: 0 };
}
