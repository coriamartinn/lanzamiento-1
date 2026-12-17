// Contador real de cupos del lanzamiento del Club del Costo.
// Se sirve desde api/webinar-hub.js (?action=cupos; vercel.json reescribe /api/cupos): el plan Hobby admite 12 funciones como máximo.
// GET  /api/cupos?v=<visitante>        → números para la landing (y marca al visitante como «viendo»)
// POST /api/cupos?accion=compra&key=<CUPOS_KEY> → lo llama GHL cuando alguien se suscribe (descuenta un lugar)
// POST /api/cupos?accion=ajuste&key=<CUPOS_KEY>&vendidos_previos=N → corrige a mano (ej. ventas que no pasaron por GHL)
// Las tandas se abren solas: la tanda 2 abre cuando se agotó la 1 y ya llegó su hora (CUPOS_APERTURAS).
// Si a esa hora todavía quedan lugares, sigue la tanda 1 y la 2 abre apenas se agote.
// POST /api/cupos?accion=reserva&v=<visitante> → lo llama la página al tocar «Sí, quiero ser parte»: guarda un lugar 15 min.
//   Si no paga, se libera solo. Las tandas avanzan únicamente con pagos, nunca con reservas.
// Avisos para Wally: si AVISO_URL está cargada (webhook de GHL), cada compra manda {evento, quedan, mensaje}.

// Guarda todo en un Redis con API REST (Upstash, o el «Redis» del Marketplace de Vercel). Sin librerías.
const R_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const R_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
async function redis(...cmd) {
  const res = await fetch(R_URL, { method: 'POST', headers: { Authorization: `Bearer ${R_TOKEN}`, 'content-type': 'application/json' }, body: JSON.stringify(cmd), cache: 'no-store', signal: AbortSignal.timeout(5000) });
  const d = await res.json();
  if (d.error) throw new Error(d.error);
  return d.result;
}
// Un hash por tipo de dato: s = ventas, r = reservas, v = visitantes, x = varios.
const hash = (k) => 'cupos:' + (/^[srv]\//.test(k) ? k[0] : 'x');
const store = {
  async list({ prefix }) { return { blobs: ((await redis('HKEYS', hash(prefix))) || []).filter((k) => k.startsWith(prefix)).map((key) => ({ key })) }; },
  async get(k, o) { const t = await redis('HGET', hash(k), k); return t && o?.type === 'json' ? JSON.parse(t) : t; },
  async set(k, t) { await redis('HSET', hash(k), k, t); },
  async setJSON(k, d) { await this.set(k, JSON.stringify(d)); },
  async borrar(h, claves) { if (claves.length) await redis('HDEL', 'cupos:' + h, ...claves); },
};

// 50 lugares en total, escalonados: una tanda de 25 (16 al largar y después 9); desde el viernes a las 12, otra de 25 (16 y 9).
const TANDAS = (process.env.CUPOS_TANDAS || '16,9,16,9').split(',').map(Number);
const CUPO = TANDAS.reduce((a, b) => a + b, 0);
// Hora mínima de apertura de la tanda 2, 3… (vacío = abre apenas se agota la anterior)
const APERTURAS = (process.env.CUPOS_APERTURAS || ',2026-12-18T12:00:00-03:00').split(',').map((f) => Date.parse(f.trim()) || 0);
function estado(ventas, ahora = Date.now()) {
  let i = 0, antes = 0;
  while (i < TANDAS.length - 1 && ventas >= antes + TANDAS[i] && ahora >= (APERTURAS[i] || 0)) antes += TANDAS[i++];
  const total = TANDAS[i], vendidos = Math.min(total, ventas - antes), quedan = total - vendidos;
  const abre = quedan === 0 && i < TANDAS.length - 1 ? new Date(APERTURAS[i]).toISOString() : null;
  return { tanda: i + 1, tandas: TANDAS.length, cupo: CUPO, total, vendidos, quedan, abre };
}
// Ventas reales del Club ya cobradas (Central > Comprobantes, tipo Venta, Club), solo nombre de pila por confidencialidad (pedido de Walter, 17/12).
// Se muestran de a una cada tanto como avisos, con su fecha real («hace 3 días»). No cuentan en los lugares: son altas anteriores a esta tanda.
const HISTORIAL = [['Franco', '2026-12-14'], ['Fernando', '2026-12-13'], ['Eli', '2026-12-10'], ['Jonatan', '2026-12-07'], ['Gonzalo', '2026-12-06'], ['Ezequiel', '2026-12-03'], ['Darío', '2026-12-02'], ['Yessenia', '2026-11-29'], ['Laura', '2026-11-28'], ['Valeria', '2026-11-28'], ['Florencia', '2026-11-28'], ['Luis', '2026-11-18'], ['Emmanuel', '2026-11-16'], ['Damian', '2026-11-13'], ['Clau', '2026-11-06']];
const RESERVA_MS = Number(process.env.CUPOS_RESERVA_MIN || 15) * 60000;
async function reservas(store, ahora) {
  const { blobs } = await store.list({ prefix: 'r/' });
  return new Map(blobs.map((x) => x.key.split('/')).filter((k) => ahora - Number(k[1]) < RESERVA_MS).map((k) => [k[2], Number(k[1])]));
}
const previos = (aj) => (aj && aj.vendidos_previos) || 0;
async function avisar(d) {
  if (!process.env.AVISO_URL) return;
  try {
    await fetch(process.env.AVISO_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(d), signal: AbortSignal.timeout(4000) });
  } catch (e) { console.error('No salió el aviso', e.message); }
}
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type', 'Cache-Control': 'no-store' };
const json = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { ...CORS, 'content-type': 'application/json' } });
const limpio = (t, n = 40) => String(t || '').replace(/[<>"]/g, '').trim().slice(0, n);
const nombrePila = (t) => limpio(t).split(/\s+/)[0] || '';
const cap = (t) => t ? t.charAt(0).toUpperCase() + t.slice(1).toLowerCase() : t;

async function registrar(store, { id, nombre, lugar, ts }) {
  const ya = await store.list({ prefix: 's/' });
  if (ya.blobs.some((x) => x.key.endsWith('/' + id))) return { ok: true, repetida: true };
  await store.setJSON(`s/${String(ts).padStart(14, '0')}/${id}`, { nombre: nombre || 'Alguien', lugar, ts });
  const { tanda, quedan, abre } = estado(ya.blobs.length + 1 + previos(await store.get('ajuste', { type: 'json' })));
  const quien = `${nombre || 'Alguien'}${lugar ? ', de ' + lugar + ',' : ''} se sumó al Club.`;
  const evento = quedan === 0 ? 'agotado' : quedan <= 5 ? 'pocos_lugares' : 'compra';
  await avisar({ evento, tanda, nombre, lugar, quedan, mensaje: quedan === 0 ? `${quien} Se agotó la tanda ${tanda}.${abre ? ' La siguiente se abre sola.' : ''}` : `${quien} Quedan ${quedan} lugares en la tanda ${tanda}.` });
  return { ok: true, quedan };
}

// Le pregunta a Mercado Pago qué suscripciones del plan están autorizadas (los planes del panel no mandan webhooks).
const { MP_TOKEN, MP_PLAN = '480a230c888a412b85aa691887897f76', MP_URL = 'https://api.mercadopago.com' } = process.env;
const DESDE = Date.parse(process.env.CUPOS_DESDE || '') || 0; // ignora las suscripciones anteriores al lanzamiento
async function mirarPagos(store, ahora) {
  if (!MP_TOKEN || ahora - Number((await store.get('mp_ultima')) || 0) < 45000) return;
  await store.set('mp_ultima', String(ahora));
  try {
    for (let offset = 0, total = 1; offset < total; offset += 50) {
      const q = new URLSearchParams({ preapproval_plan_id: MP_PLAN, status: 'authorized', limit: 50, offset });
      const res = await fetch(`${MP_URL}/preapproval/search?${q}`, { headers: { Authorization: `Bearer ${MP_TOKEN}` }, signal: AbortSignal.timeout(6000) });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const d = await res.json();
      total = d.paging?.total || 0;
      for (const x of (d.results || []).sort((a, b) => Date.parse(a.date_created) - Date.parse(b.date_created))) {
        const ts = Date.parse(x.date_created) || ahora;
        if (x.preapproval_plan_id === MP_PLAN && x.status === 'authorized' && ts >= DESDE)
          await registrar(store, { id: 'mp-' + limpio(x.id, 60).replace(/[^\w-]/g, ''), nombre: cap(nombrePila(x.payer_first_name)), lugar: '', ts });
      }
    }
  } catch (e) { console.error('Mercado Pago no respondió', e.message); }
}

async function atender(req) {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  const url = new URL(req.url);
  const ruta = url.pathname.replace(/\/+$/, '');
  const accion = url.searchParams.get('accion') || '';

  if (req.method === 'POST' && (accion === 'reserva' || ruta.endsWith('/reserva'))) {
    const v = limpio(url.searchParams.get('v'), 24).replace(/[^\w-]/g, ''), ahora = Date.now();
    if (!v) return json({ error: 'visitante' }, 400);
    await store.set(`clic/${v}`, String(ahora)); // clic único por visitante en «Sí, quiero ser parte» (solo medición)
    if (!(await reservas(store, ahora)).has(v)) await store.set(`r/${ahora}/${v}`, '1');
    return json({ ok: true, minutos: RESERVA_MS / 60000 });
  }
  if (req.method === 'POST') {
    if (!process.env.CUPOS_KEY || url.searchParams.get('key') !== process.env.CUPOS_KEY) return json({ error: 'clave' }, 401);
    if ((accion === 'ajuste' || ruta.endsWith('/ajuste'))) {
      const n = Math.max(0, Number(url.searchParams.get('vendidos_previos') || 0));
      await store.setJSON('ajuste', { vendidos_previos: n });
      return json({ ok: true, vendidos_previos: n });
    }
    if ((accion === 'compra' || ruta.endsWith('/compra'))) {
      let b = {};
      try { b = await req.json(); } catch { b = Object.fromEntries(url.searchParams); }
      const c = b.contact || b;
      const id = limpio(c.contact_id || c.id || b.contact_id || c.email || c.phone || crypto.randomUUID(), 80).replace(/[^\w@.+-]/g, '');
      const nombre = cap(nombrePila(c.first_name || c.firstName || c.nombre || c.full_name || c.name));
      const lugar = limpio(c.city || c.ciudad || c.state || c.provincia, 30);
      return json(await registrar(store, { id, nombre, lugar, ts: Date.now() }));
    }
    return json({ error: 'ruta' }, 404);
  }

  // GET: números para la landing
  const ahora = Date.now(), min = Math.floor(ahora / 60000);
  const v = limpio(url.searchParams.get('v'), 24).replace(/[^\w-]/g, '');
  await mirarPagos(store, ahora);
  if (v) await store.set(`v/${min}/${v}`, '1');
  const [ventas, v0, v1, aj, res] = await Promise.all([
    store.list({ prefix: 's/' }), store.list({ prefix: `v/${min}/` }), store.list({ prefix: `v/${min - 1}/` }), store.get('ajuste', { type: 'json' }), reservas(store, ahora),
  ]);
  // Limpieza: visitantes de hace más de 2 minutos y reservas vencidas.
  if (Math.random() < 0.1) {
    const vs = await store.list({ prefix: 'v/' }), rs = await store.list({ prefix: 'r/' });
    await store.borrar('v', vs.blobs.map((x) => x.key).filter((k) => Number(k.split('/')[1]) < min - 2).slice(0, 500));
    await store.borrar('r', rs.blobs.map((x) => x.key).filter((k) => ahora - Number(k.split('/')[1]) > RESERVA_MS * 2).slice(0, 500));
  }
  const viendo = new Set([...v0.blobs, ...v1.blobs].map((x) => x.key.split('/')[2])).size;
  const claves = ventas.blobs.map((x) => x.key).sort();
  const e = estado(claves.length + previos(aj), ahora);
  // Quien ya pagó no cuenta dos veces: cada pago consume la reserva más vieja hecha antes de ese pago.
  const libres = [...res.values()].sort((a, b) => a - b);
  for (const k of claves) { const t = Number(k.split('/')[1]); if (libres.length && libres[0] <= t) libres.shift(); }
  // Las reservas (clics) ya no descuentan lugares: la barra baja solo con pagos reales.
  const reservados = Math.min(e.quedan, libres.length);
  const ultimas = await Promise.all(claves.slice(-8).map(async (k) => ({ k, d: await store.get(k, { type: 'json' }) })));
  const ultimos = ultimas.filter((x) => x.d).map((x) => ({ id: x.k.split('/')[2], nombre: x.d.nombre, lugar: x.d.lugar, hace_seg: Math.round((ahora - x.d.ts) / 1000) })).reverse();
  // Cada reserva de otra persona también es un aviso, sin nombre: «Alguien acaba de reservar su lugar».
  for (const [quien, t] of res) if (quien !== v) ultimos.push({ id: 'r' + t, reserva: true, hace_seg: Math.round((ahora - t) / 1000) });
  ultimos.sort((a, b) => a.hace_seg - b.hace_seg).splice(8);
  const clics = (await store.list({ prefix: 'clic/' })).blobs.length;
  const historial = HISTORIAL.map(([nombre, dia]) => ({ nombre, hace_seg: Math.max(0, Math.round((ahora - Date.parse(dia + 'T12:00:00-03:00')) / 1000)) }));
  return json({ ...e, reservados, mi_reserva: res.has(v), viendo, clics, ultimos, historial });
}

const manejar = async (req) => {
  try { return await atender(req); } catch (e) { console.error('cupos', e.message); return json({ error: 'contador' }, 503); }
};
export { manejar };
