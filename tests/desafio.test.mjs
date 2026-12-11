import test from 'node:test';
import assert from 'node:assert/strict';
import { lookupPhone, parseRegistration, splitName, signReceipt, verifyReceipt, customFields, FACTURACION_CRM } from '../server/desafio.js';
import { createDesafioRegisterHandler } from '../api/desafio-register.js';
import { createDesafioWhatsappHandler } from '../api/desafio-whatsapp.js';
import { COMMUNITY_INVITE_URL, DESAFIO_REGISTERED_TAG, DESAFIO_GROUP_CLICK_TAG } from '../shared/launch.js';

const env = { GHL_API_KEY: 'test-key', GHL_LOCATION_ID: 'LOC', GHL_REVENUE_FIELD_ID: 'REVFIELD' };
const body = { nombreCompleto: '  Laura   Gómez Paz ', facturacion: '1M-3M', telefono: '+54 9 11 2345-6789', attribution: { utm_source: 'ig', otro: 'x' } };
const res = () => { const r = { headers: {}, setHeader(k, v) { r.headers[k] = v; }, status(c) { r.code = c; return r; }, json(b) { r.body = b; return r; }, redirect(c, u) { r.code = c; r.location = u; return r; } }; return r; };

test('splitName separa nombre y apellidos', () => {
  assert.deepEqual(splitName('María Eugenia Soliz'), { firstName: 'María', lastName: 'Eugenia Soliz' });
  assert.deepEqual(splitName('Cher'), { firstName: 'Cher', lastName: '' });
});

test('parseRegistration normaliza y descarta UTM desconocidas', () => {
  const r = parseRegistration(body);
  assert.equal(r.ok, true);
  assert.equal(r.value.nombre, 'Laura Gómez Paz');
  assert.equal(r.value.telefono, '+5491123456789');
  assert.equal(r.value.facturacionTexto, FACTURACION_CRM['1M-3M']);
  assert.deepEqual(r.value.attribution, { utm_source: 'ig' });
});

test('parseRegistration rechaza datos inválidos', () => {
  for (const bad of [{ nombreCompleto: 'A' }, { facturacion: 'x' }, { telefono: '1234' }, { telefono: '+54 11' }]) {
    assert.equal(parseRegistration({ ...body, ...bad }).ok, false);
  }
});

test('customFields guarda facturación y UTM en los campos indicados', () => {
  const f = customFields(parseRegistration(body).value, env);
  assert.deepEqual(f[0], { id: 'REVFIELD', field_value: 'Entre $1.000.000 y $3.000.000' });
  assert.equal(f[1].field_value, 'ig');
});

test('comprobante: firma válida, manipulado y vencido', () => {
  const t = signReceipt('abc123', 'k');
  assert.equal(verifyReceipt(t, 'k'), 'abc123');
  assert.equal(verifyReceipt(t, 'otra'), null);
  assert.equal(verifyReceipt(t + 'x', 'k'), null);
  assert.equal(verifyReceipt(signReceipt('abc123', 'k', Date.now() - 8 * 86400000), 'k'), null);
});

test('registro: upsert por WhatsApp, etiqueta al final y comprobante', async () => {
  const calls = [];
  const call = async (path, b, method = 'POST') => {
    calls.push({ path, b, method });
    if (path === '/contacts/upsert') return { contact: { id: 'C123456789' } };
    if (method === 'GET') return { contact: { customFields: [] } };
    return {};
  };
  const r = res();
  await createDesafioRegisterHandler({ env, call })({ method: 'POST', body }, r);
  assert.equal(r.code, 200);
  assert.equal(verifyReceipt(r.body.token, env.GHL_API_KEY), 'C123456789');
  assert.equal(calls[0].b.phone, '+5491123456789');
  assert.equal(calls[0].b.createNewIfDuplicateAllowed, false);
  const last = calls.at(-1);
  assert.equal(last.path, '/contacts/C123456789/tags');
  assert.deepEqual(last.b.tags, [DESAFIO_REGISTERED_TAG]);
});

test('registro: sin configuración o con datos malos no llama a GHL', async () => {
  let n = 0; const call = async () => { n++; return {}; };
  let r = res(); await createDesafioRegisterHandler({ env: {}, call })({ method: 'POST', body }, r); assert.equal(r.code, 503);
  r = res(); await createDesafioRegisterHandler({ env, call })({ method: 'POST', body: { ...body, telefono: '1' } }, r); assert.equal(r.code, 400);
  r = res(); await createDesafioRegisterHandler({ env, call })({ method: 'GET' }, r); assert.equal(r.code, 405);
  assert.equal(n, 0);
});

test('registro: duplicado y caída de GHL devuelven errores sin detalles internos', async () => {
  const dup = Object.assign(new Error('CRM_400'), { code: 'CRM_DUPLICATE_CONTACT' });
  let r = res(); await createDesafioRegisterHandler({ env, call: async () => { throw dup; } })({ method: 'POST', body }, r); assert.equal(r.code, 409);
  r = res(); await createDesafioRegisterHandler({ env, call: async () => { throw new Error('CRM_500'); } })({ method: 'POST', body }, r);
  assert.equal(r.code, 502); assert.ok(!JSON.stringify(r.body).includes('CRM_500'));
});

test('registro no pisa Primer Origen existente', async () => {
  const calls = [];
  const call = async (path, b, method = 'POST') => {
    calls.push({ path, method });
    if (path === '/contacts/upsert') return { contact: { id: 'C123456789' } };
    if (method === 'GET') return { contact: { customFields: [{ id: 'RiQFFRZIKDl3m282TAiC', value: 'WEBINAR 26/11' }] } };
    return {};
  };
  await createDesafioRegisterHandler({ env, call })({ method: 'POST', body }, res());
  assert.equal(calls.filter(c => c.method === 'PUT').length, 0);
});

test('whatsapp: GET redirige, POST con comprobante etiqueta, comprobante inválido 401', async () => {
  const tags = []; const call = async (path, b) => { tags.push(b.tags[0]); return {}; };
  const h = createDesafioWhatsappHandler({ env, call });
  let r = res(); await h({ method: 'GET' }, r); assert.equal(r.code, 302); assert.equal(r.location, COMMUNITY_INVITE_URL);
  r = res(); await h({ method: 'POST', body: { token: signReceipt('C123456789', env.GHL_API_KEY) } }, r);
  assert.equal(r.body.url, COMMUNITY_INVITE_URL); assert.deepEqual(tags, [DESAFIO_GROUP_CLICK_TAG]);
  r = res(); await h({ method: 'POST', body: { token: 'basura' } }, r); assert.equal(r.code, 401);
  r = res(); await h({ method: 'POST', body: {} }, r); assert.equal(r.body.url, COMMUNITY_INVITE_URL);
});

test('redirect con ID de GHL: etiqueta (asigna asesor) y redirige; ID inválido, ajeno o con falla igual redirige', async () => {
  const calls = [];
  const call = async (path, b, method = 'POST') => { calls.push([method, path, b?.tags]); return method === 'GET' ? { contact: { locationId: 'LOC' } } : {}; };
  const h = createDesafioWhatsappHandler({ env, call });
  let r = res(); await h({ method: 'GET', query: { id: 'AbC123xyz456QWE789ab' } }, r);
  assert.equal(r.code, 302); assert.equal(r.location, COMMUNITY_INVITE_URL);
  assert.deepEqual(calls.at(-1), ['POST', '/contacts/AbC123xyz456QWE789ab/tags', [DESAFIO_REGISTERED_TAG, DESAFIO_GROUP_CLICK_TAG]]);
  calls.length = 0;
  r = res(); await h({ method: 'GET', query: { id: '../x' } }, r); assert.equal(r.code, 302); assert.equal(calls.length, 0);
  const ajeno = createDesafioWhatsappHandler({ env, call: async (p, b, m = 'POST') => { calls.push(m); return m === 'GET' ? { contact: { locationId: 'OTRA' } } : {}; } });
  r = res(); await ajeno({ method: 'GET', query: { id: 'AbC123xyz456QWE789ab' } }, r); assert.equal(r.location, COMMUNITY_INVITE_URL); assert.deepEqual(calls, ['GET']);
  const roto = createDesafioWhatsappHandler({ env, call: async () => { throw new Error('CRM_500'); } });
  r = res(); await roto({ method: 'GET', query: { id: 'AbC123xyz456QWE789ab' } }, r); assert.equal(r.code, 302); assert.equal(r.location, COMMUNITY_INVITE_URL);
});

test('whatsapp: una falla al etiquetar no bloquea el acceso', async () => {
  const h = createDesafioWhatsappHandler({ env, call: async () => { throw new Error('CRM_500'); } });
  const r = res(); await h({ method: 'POST', body: { token: signReceipt('C123456789', env.GHL_API_KEY) } }, r);
  assert.equal(r.code, 200); assert.equal(r.body.url, COMMUNITY_INVITE_URL);
});

test('lookupPhone: el mismo número escrito de distintas formas da el que guarda el registro', () => {
  for (const v of ['+54 9 11 2345-6789', '+54 11 2345 6789', '11 2345 6789', '011 2345 6789', '011 15 2345 6789', '5491123456789', '(11) 2345-6789']) {
    assert.equal(lookupPhone(v), '+5491123456789', v);
  }
  assert.equal(lookupPhone('+598 94 123 456'), '+59894123456');
  for (const bad of ['invalid', '123', '', 'a@b.com', '+54 11']) assert.equal(lookupPhone(bad), '', bad);
});

test('redirect: contacto viejo con «registrado» y sin clic se re-etiqueta una sola vez para re-disparar la rotación', async () => {
  const calls = [];
  const mk = tags => createDesafioWhatsappHandler({ env, pause: async ms => { calls.push(['PAUSE', ms]); }, call: async (p, b, m = 'POST') => { calls.push([m, b?.tags]); return m === 'GET' ? { contact: { locationId: 'LOC', tags } } : {}; } });
  let r = res(); await mk([DESAFIO_REGISTERED_TAG])({ method: 'GET', query: { id: 'AbC123xyz456QWE789ab' } }, r);
  assert.equal(r.location, COMMUNITY_INVITE_URL);
  assert.deepEqual(calls.map(c => c[0]), ['GET', 'DELETE', 'PAUSE', 'POST']);
  calls.length = 0;
  r = res(); await mk([DESAFIO_REGISTERED_TAG, DESAFIO_GROUP_CLICK_TAG])({ method: 'GET', query: { id: 'AbC123xyz456QWE789ab' } }, r);
  assert.deepEqual(calls.map(c => c[0]), ['GET', 'POST']);
});
