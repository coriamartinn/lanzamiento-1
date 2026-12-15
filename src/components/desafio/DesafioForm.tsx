import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { PAISES, RANGOS, telE164 } from "@/copy/desafio";
import { submitDesafio } from "@/lib/desafio";
import { captureAttribution } from "@/lib/attribution";
import { trackCheckoutStart, trackDesafioLead } from "@/lib/pixel";
import { isDesafioMetaQualified } from "@/lib/qualification";

const DESTINO = "/gracias";

/** Formulario del Desafío: nombre completo, facturación y WhatsApp (3 datos). */
const DesafioForm = () => {
  const navigate = useNavigate();
  const [nombre, setNombre] = useState("");
  const [fact, setFact] = useState("");
  const [paisIdx, setPaisIdx] = useState(0);
  const [tel, setTel] = useState("");
  const [bad, setBad] = useState({ nom: false, fact: false, tel: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pais = PAISES[paisIdx];

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    trackCheckoutStart();
    const nom = nombre.trim().replace(/\s+/g, " ");
    const nomOk = nom.length >= 3 && /[a-záéíóúñü]/i.test(nom);
    const e164 = telE164(pais, tel);
    setBad({ nom: !nomOk, fact: !fact, tel: !e164 });
    if (!nomOk || !fact || !e164) return;

    setBusy(true);
    setError("");
    try {
      await submitDesafio({
        nombreCompleto: nom,
        facturacion: fact,
        facturacionTexto: RANGOS.find((r) => r.v === fact)?.t ?? fact,
        telefono: e164,
        pais: pais.c ? "+" + pais.c : "otro",
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "No pudimos guardar tu registro.");
      setBusy(false);
      return;
    }
    // Meta: Lead sale para todos; SubmitApplication solo si factura entre $5M y $50M (ver qualification.ts).
    trackDesafioLead(isDesafioMetaQualified(fact), { name: nom, email: "", phone: e164 });
    // Se conservan las UTM en la página de gracias.
    const qs = new URLSearchParams(captureAttribution());
    navigate(qs.toString() ? `${DESTINO}?${qs}` : DESTINO);
  };

  return (
    <div className="form-card">
      <div className="form-card__head">
        <span className="frame-label"><span className="frame-label__dot" aria-hidden="true" />Registro</span>
        <h2 className="form-card__title">Reservá tu lugar</h2>
      </div>
      <form className="form-card__form" onSubmit={onSubmit} onFocusCapture={trackCheckoutStart} noValidate aria-busy={busy}>
        <p className="form-note">Son 3 datos y te lleva 20 segundos.</p>

        <div className={bad.nom ? "bad" : ""}>
          <label htmlFor="nom" className="field-label">Nombre y apellido</label>
          <input id="nom" type="text" className="field-input" placeholder="Ej.: Laura Gómez" autoComplete="name" autoCapitalize="words"
            value={nombre} onChange={(e) => { setNombre(e.target.value); setBad((b) => ({ ...b, nom: false })); }} />
          <p className="err">Escribí tu nombre y apellido.</p>
        </div>

        <fieldset className={`fact-group ${bad.fact ? "bad" : ""}`}>
          <legend className="field-label">¿Cuánto factura tu negocio por mes?</legend>
          <div className="opts">
            {RANGOS.map((r) => (
              <label className="opt" key={r.v}>
                <input type="radio" name="fact" value={r.v} checked={fact === r.v}
                  onChange={() => { setFact(r.v); setBad((b) => ({ ...b, fact: false })); }} />
                <span>{r.t}</span>
              </label>
            ))}
          </div>
          <p className="err">Elegí una opción para seguir.</p>
        </fieldset>

        <div className={bad.tel ? "bad" : ""}>
          <label htmlFor="tel" className="field-label">Tu WhatsApp</label>
          <div className="phone-group">
            <select className="country-select" aria-label="Código de país" value={paisIdx} onChange={(e) => setPaisIdx(+e.target.value)}>
              {PAISES.map((p, i) => <option key={p.n} value={i}>{p.n}{p.c ? " +" + p.c : ""}</option>)}
            </select>
            <input id="tel" type="tel" className="field-input" inputMode="tel" autoComplete="tel-national" placeholder={pais.p}
              value={tel} onChange={(e) => { setTel(e.target.value); setBad((b) => ({ ...b, tel: false })); }} />
          </div>
          <p className="field-hint">{pais.h || "Sin espacios ni guiones, como prefieras."}</p>
          <p className="err">Revisá el número: faltan dígitos.</p>
        </div>

        <button type="submit" className="cta-button cta-button--block" disabled={busy}>
          {busy ? "Guardando tu lugar…" : "Quiero reservar mi lugar →"}
        </button>
        {error && <p role="alert" className="advisor-error">{error}</p>}
        <p className="form-note">En el siguiente paso entrás al grupo de WhatsApp. No compartimos tus datos.</p>
      </form>
    </div>
  );
};

export default DesafioForm;
