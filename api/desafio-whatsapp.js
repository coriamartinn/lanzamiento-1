import { crmClient } from '../server/launch-crm.js';
import { verifyReceipt } from '../server/desafio.js';
import { COMMUNITY_INVITE_URL, DESAFIO_GROUP_CLICK_TAG, DESAFIO_REGISTERED_TAG } from '../shared/launch.js';

export const config = { maxDuration: 30 };

/** Devuelve el link de la comunidad. Con comprobante válido, además etiqueta el clic. */
export function createDesafioWhatsappHandler({ env = process.env, call = crmClient(env), pause = ms => new Promise(done => setTimeout(done, ms)) } = {}) {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    // Apertura directa del botón (nueva pestaña o sin JavaScript): va al grupo.
    // Con ?id=<ID de GHL> (link por WhatsApp): avisa a GHL antes de redirigir. La etiqueta de
    // registrado dispara el flujo que asigna asesor; la de clic marca que entró al grupo.
    if (req.method === 'GET') {
      const id = String(req.query?.id || '');
      if (/^[A-Za-z0-9]{15,30}$/.test(id) && env.GHL_API_KEY) {
        try {
          const { contact } = await call(`/contacts/${id}`, undefined, 'GET');
          if (contact && (!env.GHL_LOCATION_ID || contact.locationId === env.GHL_LOCATION_ID)) {
            // Contacto viejo que ya tiene «registrado»: GHL no dispara el flujo al re-agregar una
            // etiqueta presente. Se la quita y se la vuelve a poner, solo en el primer clic de este
            // desafío (sin «clic grupo»), para que pase por la rotación una sola vez.
            const tags = Array.isArray(contact.tags) ? contact.tags : [];
            if (tags.includes(DESAFIO_REGISTERED_TAG) && !tags.includes(DESAFIO_GROUP_CLICK_TAG)) {
              await call(`/contacts/${id}/tags`, { tags: [DESAFIO_REGISTERED_TAG] }, 'DELETE');
              await pause(3000); // sin pausa GHL no registra la etiqueta como nueva y no dispara el flujo
            }
            await call(`/contacts/${id}/tags`, { tags: [DESAFIO_REGISTERED_TAG, DESAFIO_GROUP_CLICK_TAG] });
          }
        } catch (e) { console.warn('Redirect signal failed:', e.message); } // nunca bloquea el acceso al grupo
      }
      return res.redirect(302, COMMUNITY_INVITE_URL);
    }
    if (req.method !== 'POST') return res.status(405).json({ error: 'Método no permitido' });
    const token = req.body?.token;
    let id = null;
    if (token) {
      id = env.GHL_API_KEY ? verifyReceipt(token, env.GHL_API_KEY) : null;
      if (!id) return res.status(401).json({ error: 'Volvé a completar el registro para acceder.' });
    }
    // El etiquetado nunca bloquea el acceso al grupo.
    if (id) {
      try { await call(`/contacts/${encodeURIComponent(id)}/tags`, { tags: [DESAFIO_GROUP_CLICK_TAG] }); }
      catch (e) { console.warn('Group click tag failed:', e.message); }
    }
    return res.status(200).json({ url: COMMUNITY_INVITE_URL });
  };
}
export default createDesafioWhatsappHandler();
