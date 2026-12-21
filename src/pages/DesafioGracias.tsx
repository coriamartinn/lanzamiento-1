import { useEffect, useLayoutEffect, useState } from "react";
import Carousel, { type Slide } from "@/components/desafio/Carousel";
import { CasosCards, Footer, Host, Label, WhatsAppIcon } from "@/components/desafio/Shared";
import Reveal from "@/components/Reveal";
import { AGENDA, DESAFIO_START_ISO } from "@/copy/desafio";
import { GRACIAS_ART } from "@/copy/desafioArt";
import { communityUrl } from "@/lib/desafio";
import { trackGroupJoinClick, trackThanksView } from "@/lib/pixel";

const DIAS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const pad = (n: number) => String(n).padStart(2, "0");
const START = new Date(DESAFIO_START_ISO).getTime();

// Agendar: Google Calendar y archivo .ics (iPhone, Outlook). El vivo dura 2 hs desde el inicio.
const END = START + 2 * 3600e3;
const utc = (t: number) => new Date(t).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const EVENTO = {
  titulo: "Desafío en vivo · Club del Costo con Matías Randazzo",
  detalle: "El link para conectarte se comparte en el grupo de WhatsApp del desafío.",
};
const GCAL_URL = "https://calendar.google.com/calendar/render?" + new URLSearchParams({
  action: "TEMPLATE", text: EVENTO.titulo, dates: `${utc(START)}/${utc(END)}`, details: EVENTO.detalle, ctz: "America/Argentina/Buenos_Aires",
}).toString();
const ICS_URL = "data:text/calendar;charset=utf-8," + encodeURIComponent([
  "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Club del Costo//Desafio//ES", "BEGIN:VEVENT",
  `UID:desafio-${utc(START)}@clubdelcosto`, `DTSTAMP:${utc(Date.now())}`, `DTSTART:${utc(START)}`, `DTEND:${utc(END)}`,
  `SUMMARY:${EVENTO.titulo}`, `DESCRIPTION:${EVENTO.detalle.replace(/[,;]/g, "\\$&")}`,
  "BEGIN:VALARM", "TRIGGER:-PT30M", "ACTION:DISPLAY", "DESCRIPTION:Recordatorio", "END:VALARM", "END:VEVENT", "END:VCALENDAR",
].join("\r\n"));

const useCountdown = () => {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);
  const ms = Math.max(0, START - now);
  const t = Math.floor(ms / 1000);
  return { started: START - now <= 0, d: Math.floor(t / 86400), h: pad(Math.floor((t % 86400) / 3600)), m: pad(Math.floor((t % 3600) / 60)), s: pad(t % 60) };
};

const DesafioGracias = () => {
  const [error, setError] = useState("");
  const [opening, setOpening] = useState(false);
  const cd = useCountdown();

  useLayoutEffect(() => { window.scrollTo({ top: 0, left: 0, behavior: "instant" }); }, []);
  useEffect(() => { trackThanksView(); }, []);
  useEffect(() => {
    let meta = document.querySelector<HTMLMetaElement>('meta[name="robots"]');
    if (!meta) { meta = document.createElement("meta"); meta.name = "robots"; document.head.appendChild(meta); }
    meta.content = "noindex, nofollow";
  }, []);

  const onWhatsapp = async (e: React.MouseEvent) => {
    e.preventDefault();
    if (opening) return;
    setOpening(true);
    setError("");
    try {
      const url = await communityUrl();
      trackGroupJoinClick();
      window.location.assign(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Intentá nuevamente.");
    } finally { setOpening(false); }
  };

  const waProps = { href: "/api/desafio-whatsapp", target: "_blank", rel: "noopener noreferrer", "aria-disabled": opening, onClick: onWhatsapp };

  const slides: Slide[] = [
    {
      art: GRACIAS_ART[0], step: "Paso 1", title: "Entrá al grupo de WhatsApp",
      body: (
        <>
          <p>Ahí se comparte todo: los avisos, los videos de cada día y el link del vivo.</p>
          <a className="wa-button" {...waProps}><WhatsAppIcon />Entrar al grupo</a>
        </>
      ),
    },
    { art: GRACIAS_ART[1], step: "Paso 2", title: "Mirá quién es tu asesor", body: <p>Entrá a la descripción del grupo de WhatsApp. Ahí hay un link para ver quién es tu asesor designado.</p> },
    {
      art: GRACIAS_ART[2], step: "Paso 3", title: "Escribile a tu asesor",
      body: (
        <>
          <p>Tu asesor designado es quien te comparte, de forma personalizada, los regalos del desafío. Pedíselos en cada fecha y consultale cualquier duda.</p>
          <div className="asesor"><i>A</i><span>Regalos: sábado 12, lunes 14 y miércoles 16.</span></div>
        </>
      ),
    },
  ];

  // Agenda: marca lo que ya pasó (fecha de hoy en Argentina, UTC-3).
  const hoyARG = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);

  return (
    <div id="top" className="page">
      <header className="topbar topbar--slim topbar--steps">
        <div className="steps-bar">
          <div className="steps-bar__track" aria-hidden="true"><i className="on" /><i className="half" /></div>
          <p>Paso 1 de 2 listo · <span>falta entrar al grupo</span></p>
        </div>
        <a {...waProps} className="wa-button wa-button--small"><WhatsAppIcon />Entrar al grupo de WhatsApp</a>
      </header>

      <main>
        {error && <p role="alert" className="text-center">{error}</p>}
        {opening && <p role="status" className="text-center">Abriendo el grupo…</p>}

        <section className="block block--dark zone zone--ty">
          <div className="zone__part zone__part--hero hero">
            <div className="wrap wrap--narrow text-center">
              <Reveal><p className="ty-alert ty-alert--pill">No cierres esta página</p></Reveal>
              <Reveal>
                <h1 className="hero__title hero__title--sm">Ya tenés tu lugar. <span className="u-blue">Esto es lo que te falta</span></h1>
                <p className="hero__sub">Seguí estos 3 pasos para completar tu ingreso al desafío y recibir <strong>las 3 herramientas de regalo</strong>.</p>
              </Reveal>
            </div>
          </div>
          <div className="zone__part">
            <div className="wrap wrap--narrow text-center">
              <Reveal><Carousel slides={slides} label="Lo que te falta para ingresar" /></Reveal>
              <Reveal>
                <div className="ty-cta"><a {...waProps} className="wa-button"><WhatsAppIcon />Entrar al grupo de WhatsApp</a></div>
                <p className="ty-micro"><strong>Si no entrás al grupo, te perdés el desafío.</strong> El link para conectarte se comparte solo ahí, el mismo jueves.</p>
              </Reveal>
            </div>
          </div>
        </section>

        <section className="block block--light block--tint" id="agendar">
          <div className="wrap wrap--narrow">
            <Reveal>
              <div className="calendar-card">
                <span className="frame-label"><span className="frame-label__dot" aria-hidden="true" />Último paso</span>
                <h2 className="section-title">Agendá el desafío en vivo</h2>
                <p className="section-sub">Jueves 17 de diciembre, 19:00 hs (ARG). Un click y queda guardado con recordatorio.</p>
                <a className="cta-button cta-button--block" href={GCAL_URL} target="_blank" rel="noopener noreferrer">Agregar a Google Calendar</a>
                <p className="cal-alt">¿Usás iPhone u Outlook? <a href={ICS_URL} download="desafio-club-del-costo.ics">Descargá el evento</a></p>
              </div>
            </Reveal>
          </div>
        </section>

        <section className="block block--dark">
          <div className="wrap wrap--narrow">
            <Label>Agenda</Label>
            <Reveal className="section-head">
              <h2 className="section-title section-title--light">Qué pasa de acá al jueves</h2>
              <p className="section-sub">Los regalos se los pedís a tu asesor. Si te sumás después de alguna fecha, igual podés pedirle los anteriores.</p>
            </Reveal>
            <div className="timeline">
              {AGENDA.map((x, i) => {
                const [y, mo, da] = x.f.split("-").map(Number);
                const dia = `${DIAS[new Date(Date.UTC(y, mo - 1, da)).getUTCDay()]} ${da}`;
                const past = i > 0 && x.f < hoyARG;
                const cls = ["timeline__item", past ? "timeline__item--past" : "", x.big ? "timeline__item--big" : ""].join(" ");
                return (
                  <div className={cls} key={x.f}>
                    <span className="timeline__num">{i + 1}</span>
                    <div className="timeline__card">
                      <small>{i === 0 ? "Hoy · ahora" : `${dia} · ${x.h}`}</small>
                      <p><span className="timeline-hl">{x.t}.</span> {x.d}</p>
                      {past
                        ? <span className="timeline__tag timeline__tag--done">{x.g ? "Ya podés pedírselo a tu asesor" : "Ya está en el grupo"}</span>
                        : x.g && <span className="timeline__tag">{x.g}</span>}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        <section className="block block--light">
          <div className="wrap">
            <Label>Casos de éxito</Label>
            <Reveal className="section-head"><h2 className="section-title">Negocios que ya ordenaron sus números</h2></Reveal>
            <CasosCards />
          </div>
        </section>

        <section className="block block--dark">
          <div className="wrap">
            <Label>Tu anfitrión</Label>
            <Reveal><Host dark /></Reveal>
          </div>
        </section>

        <section className="block block--light block--tint">
          <div className="wrap wrap--narrow">
            <Reveal className="section-head"><h2 className="section-title">Preguntas rápidas</h2></Reveal>
            <div className="faq">
              <details><summary>¿Tiene costo?</summary><p>No, el desafío es gratuito. Solo necesitás estar en el grupo de WhatsApp para recibir el link.</p></details>
              <details><summary>¿Queda grabado?</summary><p>No. Es en vivo y no queda grabado, así que agendá el jueves 17 a las 19 hs (hora de Argentina).</p></details>
              <details><summary>Toqué el botón y no pasó nada</summary><p>Abrí esta página desde el celular donde tenés WhatsApp y volvé a tocar “Entrar al grupo de WhatsApp”. Si igual no funciona, escribinos y te ayudamos.</p></details>
              <details><summary>¿Quién es mi asesor?</summary><p>En la descripción del grupo de WhatsApp vas a encontrar un link para ver quién es tu asesor designado. Es quien te comparte los regalos y responde tus dudas.</p></details>
            </div>
          </div>
        </section>

        <section className="block block--blue block--closing">
          <div className="wrap wrap--narrow text-center">
            <Reveal>
              <h2 className="closing__title">{cd.started ? "¡Ya empezó el desafío! El link está en el grupo" : "Faltan para el desafío en vivo · Jueves 17/12, 19 hs"}</h2>
              <div className="cd-boxes" aria-live="off">
                <div><b>{cd.d}</b><span>días</span></div>
                <div><b>{cd.h}</b><span>horas</span></div>
                <div><b>{cd.m}</b><span>min</span></div>
                <div><b>{cd.s}</b><span>seg</span></div>
              </div>
              <div className="closing__cta"><a {...waProps} className="wa-button"><WhatsAppIcon />Entrar al grupo de WhatsApp</a></div>
            </Reveal>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
};

export default DesafioGracias;
