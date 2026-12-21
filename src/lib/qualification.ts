// Pregunta filtro del formulario y regla de calificación.
// Califica quien factura USD 30.000 por mes o más.

export const REVENUE_QUESTION = "Facturación aproximada mensual de tu empresa";

export const REVENUE_OPTIONS: { value: string; qualified: boolean }[] = [
  { value: "Más de 500.000 USD al mes", qualified: true },
  { value: "Entre 200.000 y 500.000 USD al mes", qualified: true },
  { value: "Entre 100.000 y 200.000 USD al mes", qualified: true },
  { value: "Entre 50.000 y 100.000 USD al mes", qualified: true },
  { value: "Entre 30.000 y 50.000 USD al mes", qualified: true },
  { value: "Entre 10.000 y 30.000 USD al mes", qualified: false },
  { value: "Menos de 10.000 USD al mes", qualified: false },
];

export const isQualified = (revenue: string): boolean =>
  REVENUE_OPTIONS.some((o) => o.value === revenue && o.qualified);

// La calificación comercial se conserva; Meta excluye el rango superior
// de los eventos utilizados para optimizar la captación del lanzamiento.
export const isMetaQualified = (revenue: string): boolean =>
  isQualified(revenue) && revenue !== 'Más de 500.000 USD al mes';

// Rutas de la thank you page según calificación.
export const ROUTE_QUALIFIED = "/gracias";
export const ROUTE_NOT_QUALIFIED = "/gracias-nc";

// Desafío 17/12: rangos de facturación (valores de RANGOS en src/copy/desafio.ts) que cuentan
// como "calificado" para SubmitApplication, el evento por el que se optimiza la campaña.
// Según Walter: de $5.000.000 a $50.000.000 por mes. "Más de $50M" y "Prefiero no decirlo" no entran.
const DESAFIO_META_QUALIFIED = ["5M-10M", "10M-30M", "30M-50M"];
export const isDesafioMetaQualified = (rango: string): boolean => DESAFIO_META_QUALIFIED.includes(rango);
