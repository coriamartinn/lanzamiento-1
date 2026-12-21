// API de conversiones de Meta (servidor). Función de Vercel: POST /api/meta-capi
//
// Recibe un evento desde la página (el mismo que dispara el píxel, con el mismo
// event_id para que Meta lo deduplique), le agrega lo que solo el servidor sabe
// (IP, user agent), hashea los datos personales y lo reenvía a Meta.
//
// El token NO está en el código. Se carga en Vercel, en Settings > Environment
// Variables:
//   META_CAPI_TOKEN        (obligatoria) token de acceso de la API de conversiones
//   META_PIXEL_ID          (opcional)    por defecto, el ID del píxel de la landing
//   META_TEST_EVENT_CODE   (opcional)    código de "Probar eventos" del administrador

import { createHash } from "node:crypto";

const DEFAULT_PIXEL_ID = "871683891257529";
const GRAPH_VERSION = "v21.0";
const ALLOWED_EVENTS = new Set([
  "InitiateCheckout",
  "Subscribe",
  "Lead",
  "CompleteRegistration",
  "SubmitApplication",
  "ViewContent",
]);

const sha256 = (value) =>
  createHash("sha256").update(String(value)).digest("hex");

const clean = (value, max = 200) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";

const digits = (value) => clean(value, 40).replace(/\D/g, "");

const sameSite = (req) => {
  const host = req.headers.host;
  const origin = req.headers.origin || req.headers.referer || "";
  if (!origin) return true;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
};

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ ok: false });
  }
  if (!sameSite(req)) return res.status(403).json({ ok: false });

  const token = process.env.META_CAPI_TOKEN;
  if (!token) {
    // Sin token cargado no se envía nada y la página sigue funcionando igual.
    return res.status(200).json({ ok: false, reason: "not_configured" });
  }

  const body = typeof req.body === "string" ? safeParse(req.body) : req.body || {};
  const eventName = clean(body.event_name, 60);
  const eventId = clean(body.event_id, 120);
  if (!ALLOWED_EVENTS.has(eventName) || !eventId) {
    return res.status(400).json({ ok: false });
  }

  const user = body.user || {};
  const email = clean(user.email, 160).toLowerCase();
  const phone = digits(user.phone);
  const firstName = clean(user.name, 120).split(/\s+/)[0]?.toLowerCase() || "";

  const forwarded = clean(req.headers["x-forwarded-for"], 200).split(",")[0].trim();
  const userData = {
    client_ip_address: forwarded || req.socket?.remoteAddress || undefined,
    client_user_agent: clean(req.headers["user-agent"], 400) || undefined,
    fbp: clean(body.fbp, 120) || undefined,
    fbc: clean(body.fbc, 200) || undefined,
    external_id: [sha256(eventId.replace(/^[a-z]+_/, ""))],
  };
  if (email) userData.em = [sha256(email)];
  if (phone) userData.ph = [sha256(phone)];
  if (firstName) userData.fn = [sha256(firstName)];

  const payload = {
    data: [
      {
        event_name: eventName,
        event_time: Math.floor(Date.now() / 1000),
        event_id: eventId,
        event_source_url: clean(body.event_source_url, 500) || undefined,
        action_source: "website",
        user_data: userData,
        custom_data: { lead_quality: clean(body.lead_quality, 30) || undefined },
      },
    ],
    access_token: token,
  };
  if (process.env.META_TEST_EVENT_CODE) {
    payload.test_event_code = process.env.META_TEST_EVENT_CODE;
  }

  const pixelId = process.env.META_PIXEL_ID || DEFAULT_PIXEL_ID;
  try {
    const response = await fetch(
      `https://graph.facebook.com/${GRAPH_VERSION}/${pixelId}/events`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      },
    );
    if (!response.ok) {
      // No se devuelve el detalle: podría incluir datos de la cuenta.
      console.error("Meta CAPI respondió", response.status);
      return res.status(200).json({ ok: false });
    }
    return res.status(200).json({ ok: true });
  } catch (error) {
    console.error("Meta CAPI falló", error?.name);
    return res.status(200).json({ ok: false });
  }
}

function safeParse(text) {
  try {
    return JSON.parse(text);
  } catch {
    return {};
  }
}
