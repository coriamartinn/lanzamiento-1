# Landing de la clase · Matías Randazzo

Landing de registro y dos thank you para la clase en vivo "Cómo incrementar al menos un 5% la rentabilidad de tu empresa" (miércoles 28/10/2026, 19:00 hs Argentina).

Misma estructura (bloques, orden y pasos) que `clase-b2b` (Signum Scale), con la estética de las páginas de Matías. React + TypeScript + Vite + Tailwind.

Orden de la landing: barra con cuenta regresiva, hero con VSL, botón y chips, registro, regalos, en la clase, el experto, casos de éxito, para quién es y cierre.
Orden de la thank you: confirmación con WhatsApp, video, regalos, agendá la clase y cierre.

## Código y despliegue automático

- Repositorio público: [JoelDamato/lanzamiento](https://github.com/JoelDamato/lanzamiento).
- Proyecto de Vercel: [landing-clase-matias](https://vercel.com/joeldamatos-projects/landing-clase-matias).
- Rama de producción: `main`. Cada push a esta rama dispara el despliegue en [taller.matirandazzook.com](https://taller.matirandazzook.com).
- Para subir cambios directamente, cada colaborador necesita permiso de escritura en el repositorio. Antes de subir, ejecutar `npm run lint`, `npm test` y `npm run build`.
- Las credenciales se configuran en las variables de entorno del proyecto de Vercel. `.env.example` documenta los nombres; los archivos locales con secretos, `reports/`, `outputs/` y `.private/` quedan excluidos de Git y del despliegue.

## Rutas

- `/` redirige a `/1` y conserva los parámetros de la URL (UTMs, ids de anuncio).
- `/1`, `/2` y `/3`: la misma landing con el formulario de registro. Solo cambia el titular del hero (texto en `src/copy/heroVariants.ts`); el subtítulo, el píxel, el CRM y todo lo demás es idéntico. Las tres usan las mismas thank you.
- `vercel.json` reenvía cualquier ruta a `index.html`, para que `/1`, `/2`, `/3` y las thank you funcionen al abrir el link directo.
- `/gracias` thank you para leads calificados (facturan USD 30.000 por mes o más).
- `/gracias-nc` thank you para leads no calificados (menos de USD 30.000).

El formulario decide la ruta según la pregunta "Facturación aproximada mensual de tu empresa" (`src/lib/qualification.ts`). Son 7 tramos: de 30.000 USD por mes para arriba califica, por debajo no.

## Dónde cambiar cada cosa

- Fecha, hora, link de la comunidad de WhatsApp, cifras y videos: `src/config.ts`.
- Píxel y API de conversiones de Meta: el píxel se carga en `index.html`; los eventos y su tabla (qué se dispara y cuándo) están en `src/lib/pixel.ts`; el envío desde el servidor está en `api/meta-capi.js`. Cada evento sale por las dos vías con el mismo identificador, para que Meta lo deduplique.
- Conexión con el CRM (vacía): `src/lib/crm.ts`.
- Calendario (ventana emergente de Google Calendar): `src/lib/calendar.ts`.
- Estilos: `src/index.css`.

## Pendiente de completar

- Link de la comunidad de WhatsApp (`WHATSAPP_COMMUNITY_URL`).
- Las dos VSL: link y duración de cada una (`LANDING_VSL` y `THANKS_VSL`).
- Foto de Matías y los 3 casos de éxito con número (marcados como "Por completar" en la landing).
- API de conversiones: para que funcione en producción hay que cargar el token en Vercel (Settings > Environment Variables) con el nombre `META_CAPI_TOKEN`. Sin esa variable, la página funciona igual y solo envía los eventos del navegador. El token nunca va en el código ni en el repo. Variable opcional para probar: `META_TEST_EVENT_CODE`. Ver `.env.example`.
- CRM: ID del campo y etiqueta de facturación, etiqueta de clic en WhatsApp por webhook, UTMs y parámetros de URL (lo define Tomás y J). No hay ningún token en el código y no debe haberlo.
- Duración del evento de calendario (hoy 90 minutos).

## Comandos

```bash
npm install
npm run dev
npm run build
npm run lint
npm run test
```

## Integración implementada (16/10/2026)

- `POST /api/register`: crea o actualiza por email/teléfono mediante el upsert de GoHighLevel. Guarda la respuesta exacta de facturación en el campo `tcGDB01kHjhZH10dsqzN` y agrega `webinar 28-10-2026 - registrado` sin reemplazar etiquetas anteriores.
- El formulario solo navega a la página de gracias después de confirmar el guardado.
- `POST /api/whatsapp`: valida un comprobante firmado del registro, agrega `GHL_WHATSAPP_TAG` y devuelve el enlace del grupo. El clic no confirma pertenencia real al grupo.
- Variables solo de servidor: `GHL_API_KEY`, `GHL_LOCATION_ID`, `GHL_REVENUE_FIELD_ID`, `WHATSAPP_COMMUNITY_URL`, `GHL_WHATSAPP_TAG`.
- Pendientes: enlace del grupo y definición de la etiqueta; videos originales sin completar; token Meta CAPI sin configurar.
- Pruebas: `node --test tests/crm.test.mjs`; compilación: `npm run build`; tipos: `npx tsc --noEmit -p tsconfig.app.json`.

El registro también consulta `Primer Origen` (`RiQFFRZIKDl3m282TAiC`) después del upsert. Si no tiene valor o contiene solo espacios, carga `WEBINAR 28/10`; cualquier valor existente se conserva. Una consulta fallida no se interpreta como campo vacío.

## Setters editables en la automatización de GHL · Webinar 28/10

La selección del setter y la acción **Agregar seguidor del contacto** se editan en el flujo [Registro | Webinar 28/10](https://app.gohighlevel.com/v2/location/WU2z8kl23Dr3IyBW1hv5/automation/workflow/6c2ff8bd-c0e9-4190-a63c-e4c116f04881/advanced-canvas). El propietario del contacto y los seguidores anteriores se conservan.

El flujo comienza cuando se agrega `webinar 28-10-2026 - registrado`:

1. Un webhook `POST /api/webinar-turn` reserva un turno del 1 al 9 y lo guarda en **Webinar 28/10 - Turno setter** (`contact.webinar_2810__turno_setter`). PostgreSQL mantiene el contador y deduplica por campaña/contacto, incluso con registros simultáneos. Esta operación solamente escribe el campo numérico; no asigna usuarios.
2. Las ramas de GHL evalúan ese campo. Cada rama contiene la acción nativa **Agregar seguidor del contacto**, con el setter elegido en GHL.
3. El webhook de la rama llama `POST /api/webinar-discord` con `customData.setterId`. El servidor verifica que ese usuario pertenece a la cuenta y ya es seguidor del contacto, obtiene su nombre desde GHL y avisa a Discord. Este endpoint no agrega seguidores ni cambia el propietario.

Ambos webhooks requieren `Authorization: Bearer <WEBINAR_ROUTING_SECRET>`, la ubicación esperada y la etiqueta de registro. Aceptan el cuerpo estándar de GHL (`contact_id`, `location.id`) o `contactId`/`locationId`, también dentro de `customData`. No se llaman desde el navegador público.

### Cómo editar el reparto

- Para reemplazar un setter, cambiar el usuario de **Agregar seguidor del contacto** en su rama y el `setterId` del webhook Discord de esa misma rama. El nombre del nodo puede editarse libremente; Discord obtiene el nombre real desde GHL.
- Para modificar el orden, cambiar los setters de las ramas numeradas. La secuencia inicial es Tomás, Ignacio, Fabian, Valentina, Brenda, Agostina, María Eugenia, Sebastián y Edwin.
- Para agregar o quitar participantes, actualizar las ramas consecutivas `1…N` y `customData.totalSetters` del primer webhook. El valor admitido es de 1 a 50; si se omite, usa 9. El contador continúa con el nuevo total, mientras cada contacto que ya tiene turno conserva el suyo.
- Mantener una única acción de agregar seguidor por rama y reentrada desactivada. Un reintento del webhook mantiene el turno original. Editar una rama afecta los registros que lleguen después; no mueve contactos ya procesados.

### Reintentos y configuración del servidor

La campaña nueva es `webinar:2026-10-28:ghl`. Los nombres e IDs de los nueve setters no están en el contador: la relación entre número y persona vive en las ramas de GHL. La entrega de Discord guarda su estado y devuelve 503 mientras siga pendiente, para que GHL reintente. Una entrega ya confirmada no se vuelve a enviar. Si Discord acepta un mensaje y se pierde su respuesta antes de guardarla, podría repetirse el aviso; el turno permanece único.

El cron diario existente, `GET /api/webinar-retry`, atiende la cola nueva y conserva la recuperación de entregas del flujo anterior con un único presupuesto de 55 segundos. `GET /api/webinar-native-retry` permite recuperar solamente la cola nueva; ambos requieren `CRON_SECRET`. Informan cantidades agregadas y responden `503 / degraded` si hay turnos con más de 15 minutos sin callback de la rama; ese caso requiere revisar el historial de ejecución de GHL. No recuperan acciones nativas que GHL todavía no haya ejecutado. El endpoint anterior `/api/webinar-route` se mantiene por compatibilidad y no debe conectarse también al nuevo flujo, porque agregaría seguidores fuera de las ramas.

Las variables están documentadas en `.env.example`; `GHL_WEBINAR_TURN_FIELD_ID=LHQpEfsylYb9gQvmc5OQ`. `WEBINAR_SETTER_IDS` se conserva exclusivamente para la cola anterior. Credenciales, archivos `.env.*.local` y datos privados se excluyen del repositorio y del despliegue.

```bash
# Con DATABASE_URL disponible solo en el entorno del servidor:
node scripts/migrate-webinar-native.mjs

# Pruebas locales sin llamar a GHL ni Discord:
node --test tests/webinar-native.test.mjs tests/webinar-native-store.test.mjs tests/webinar-retry.test.mjs
```

La prueba real de concurrencia se habilita con `NATIVE_ROTATION_TEST_DATABASE_URL`, después de aplicar la migración. Crea y limpia una campaña sintética aislada; no consume turnos de producción ni envía notificaciones.

### Verificación en producción · 16/10/2026

El flujo quedó publicado con las nueve ramas, sus acciones nativas de seguidor y los nueve avisos. Se verificó la selección guardada de cada usuario y la correspondencia del webhook de su rama.

Dos registros técnicos enviados por `/api/register` recorrieron el flujo completo: turno 1 → Tomás; turno 2 → Ignacio. GHL agregó los seguidores, preservó el propietario y Discord confirmó ambas entregas. Repetir los webhooks del primer registro conservó el turno y el identificador del mensaje. Los contactos técnicos quedaron marcados `prueba tecnica - no contactar`, sin la etiqueta de registro del webinar.

Durante la comprobación ingresó un tercer registro y terminó correctamente. Se conservó el contador de producción y los tres historiales; no se reinició la secuencia. Reentrada y múltiples oportunidades permanecen desactivadas.


## Reparto temporal por facturación · 20/10/2026

Producción tiene 8 ramas; la rama 4 corresponde actualmente a Brenda Damato.
`WEBINAR_ROUTING_MODE=priority_setter_4` envía los cuatro rangos desde
«Entre 50.000 y 100.000 USD al mes» en adelante a la rama 4. Los demás rangos,
y los valores ausentes o desconocidos, rotan entre 1, 2, 3, 5, 6, 7 y 8.
La clasificación usa el campo de facturación leído desde GHL, no datos del webhook.
El formulario no distingue exactamente USD 50.000 dentro del rango 50–100 mil.

Los prioritarios no consumen el cursor de rotación del resto. Todos siguen sumando
al contador global de registros y guardan su política en `routing_policy` para auditoría.
Los turnos existentes y reintentos conservan su asignación aunque cambie el modo.
No se modifican seguidores, propietarios ni mensajes desde el contador.

Para volver al reparto de uno por cada setter, cambiar `WEBINAR_ROUTING_MODE` a
`round_robin` en producción y desplegar. No reiniciar el contador ni borrar turnos.
La migración `node scripts/migrate-webinar-priority.mjs` debe aplicarse después de
la migración nativa. Si se vuelve a ejecutar la migración nativa, volver a aplicar
la de prioridad para conservar el cursor compartido entre ambos modos.

Pruebas: `node --test tests/webinar-priority.test.mjs tests/webinar-native.test.mjs`.
La prueba real aislada se habilita con `PRIORITY_TEST_DATABASE_URL`: verifica
concurrencia, reintentos, exclusión de la rama 4 y retorno a una vuelta completa.


### Compensación temporal · 21/10/2026

Con `WEBINAR_ROUTING_MODE=round_robin`, el contador persistente
`webinar_native_campaigns.setter4_skips_remaining` permite omitir la rama 4
un número limitado de veces. Se reduce únicamente al cruzar ese turno en una
reserva nueva, bajo el mismo bloqueo de campaña. Reintentos no consumen omisiones.
Al llegar a cero vuelve automáticamente a incluir la rama 4. La política queda
registrada como `catchup_except_setter_4`, sin alterar turnos anteriores.
Activación solicitada: cinco omisiones. No restablecer este valor al desplegar.

### Pausa temporal de Brenda · 23/10/2026

La campaña `webinar:2026-10-28:ghl` tiene `setter4_paused_until` configurado hasta
`2026-10-23T22:00:00-03:00`. Mientras la pausa está activa, las nuevas reservas
rotan entre los siete turnos restantes, incluso si se solicita prioridad para
el turno 4. La política queda registrada como `paused_except_setter_4`.
Al vencer el horario, la función retoma automáticamente la política habitual,
sin cron ni despliegue adicional. Las reservas anteriores conservan su turno.
La migración de prioridad incorpora el campo sin restablecer su valor.

Aplicado y verificado en producción en una única transacción: distribución
uniforme sin turno 4, deduplicación y reanudación tras el vencimiento, usando
una campaña sintética que se elimina al finalizar (`tests/webinar-pause-check.sql`).

### Reparto activo · 24/10/2026

Pausa solicitada para María Eugenia Soliz (rama 6) y Edwin Mendez (rama 8)
hasta `2026-10-25T22:00:00-03:00`. Los campos `paused_slots` y
`paused_slots_until` permiten excluir varias ramas bajo el bloqueo de campaña
y reincorporarlas automáticamente al vencimiento. Los turnos ya reservados
conservan su asignación. Se confirmó la correspondencia de las ocho ramas
con sus seguidores y el campo Webinar 28/10 Setter en GHL.

Con `WEBINAR_ROUTING_MODE=priority_setter_4` y
`GHL_PRODUCT_ACQUIRED_FIELD_ID=juv4dioQEEaOOELKtWdU`, Brenda recibe los rangos
USD 50.000/mes o superiores solo cuando Producto Adquirido está vacío en la
lectura de GHL previa a reservar. Compradores y rangos restantes rotan entre
los demás disponibles. Una lectura fallida de GHL no reserva turno.
La prioridad continúa después de vencer las pausas; `round_robin` la desactiva.

Pruebas SQL de exclusiones combinadas, prioridad, deduplicación y vencimiento:
`tests/webinar-multiple-pauses-check.sql`. Ejecutarlas en la misma transacción
que la migración, antes de activar la campaña. Activado con autorización explícita: la migración y ambas pruebas SQL pasaron
en una transacción; 89 pruebas locales pasaron (4 integraciones opcionales omitidas).
Producción usa `WEBINAR_ROUTING_MODE=priority_setter_4` y el campo Producto
Adquirido indicado. Despliegue `dpl_2NHkcQJR9qkuQC8fXVVF9JA9FVHz`, promovido
a `taller.matirandazzook.com`; endpoint y pausas verificados después de promover.

### Tolerancia a fallos del campo Producto Adquirido · 24/10/2026

La prioridad de Brenda excluye solamente compras confirmadas (un producto no
vacío). Un valor ilegible, una excepción al interpretar el campo o una
configuración inválida de ese campo permiten la prioridad si se confirma
facturación de USD 50.000/mes o más. Se registra un código técnico sin datos
personales. Campos duplicados con una compra confirmada conservan la exclusión.
Una caída de la consulta completa a GHL mantiene el reintento del webhook:
no se puede confirmar facturación, ubicación ni registro sin esa respuesta.

Verificado con 98 pruebas locales aprobadas (4 integraciones opcionales omitidas),
compilación de producción y comprobación del endpoint sin crear registros.
Despliegue: `dpl_22NbnBXfcgFBm6yK1KsbXxF8ider`.

### Cupo temporal de Nahuel · 26/10/2026

Activado en la base de producción el 26/10 a las 16:20:35 de Argentina:
`boost_slot=9`, `boost_remaining=50`. Cada reserva nueva sin prioridad consume
un lugar; los prioritarios de Brenda (rama 4) y los reintentos no lo consumen.
Al agotarse el cupo vuelve automáticamente al reparto anterior, conservando su
cursor. La pausa individual de Brenda se levantó por pedido del usuario.
Los turnos anteriores conservan su asignación. No reiniciar el cupo al migrar.

La migración de prioridad incluye estos campos y respeta las exclusiones activas.
Si el workflow declara menos setters que el turno del cupo, la reserva falla para
reintentar en lugar de enviar al destino equivocado. La activación y las pruebas
SQL de cupo, prioridad, deduplicación, retorno y pausas pasaron en una transacción.
56 pruebas locales aprobadas; 3 integraciones opcionales omitidas.
Este cambio se aplica directamente a la función SQL usada por producción y no
requiere desplegar la aplicación. El aviso manual «prendido» no fue enviado:
su destino está en GHL y esta cuenta no tiene habilitada la API de definición
de workflows (`WORKFLOW_API_NOT_ENABLED_FOR_LOCATION`).

### Exclusión de Sebastián · 26/10/2026

A pedido del usuario, Sebastián Aman (rama 7, confirmada contra GHL) quedó
excluido de nuevas reservas del webinar sin vencimiento: `paused_slots={7}`,
`paused_slots_until=infinity`. Las exclusiones anteriores estaban vencidas.
La prioridad de Brenda se conserva; el cupo temporal de Nahuel ya estaba agotado.
No se modificaron reservas ni contactos anteriores. Verificada la exclusión,
la prioridad y la deduplicación con una campaña sintética dentro de la misma
transacción de activación. Para reactivarlo se necesita un pedido explícito;
no restablecer estas columnas al migrar.

### Exclusión de Edwin · 27/10/2026

Edwin Mendez (rama 8, confirmada contra tres asignaciones recientes de GHL)
quedó excluido de nuevas reservas sin vencimiento. Estado activo de campaña:
`paused_slots={7,8}`, `paused_slots_until=infinity`. Se conserva la exclusión
de Sebastián y la prioridad de Brenda. No se modificaron contactos ni turnos
anteriores. Exclusión conjunta y prioridad verificadas mediante campaña sintética
en la misma transacción de activación.

### Pausa de Brenda · 27/10/2026

Por pedido del usuario, Brenda (rama 4) queda pausada hasta nueva indicación,
incluidos leads prioritarios. Estado actual: `paused_slots={4,7,8}` y
`paused_slots_until=infinity`; se mantienen excluidos Sebastián y Edwin.
Las nuevas reservas prioritarias pasan a los setters disponibles. Las
asignaciones anteriores se conservan. Exclusión de ambas clases de lead
verificada en una campaña sintética dentro de la transacción de activación.

### Pausa de Ignacio · 27/10/2026

Ignacio Irusta (rama 2, confirmada en GHL) queda pausado para nuevos leads
hasta nueva indicación. Estado activo: `paused_slots={2,4,7,8}` y
`paused_slots_until=infinity`. Se conservan las pausas de Brenda, Sebastián
y Edwin y todas las asignaciones anteriores. Verificadas reservas normales
y prioritarias en campaña sintética dentro de la transacción de activación.

### Reactivación de Edwin · 27/10/2026

Edwin (rama 8) vuelve a recibir nuevas reservas por pedido del usuario.
Se eliminó únicamente el 8 de `paused_slots`; estado verificado: `{2,4,7}`,
con vencimiento `infinity`. Ignacio, Brenda y Sebastián siguen pausados.
Se verificó la reincorporación de la rama 8 y la exclusión de las restantes
pausadas mediante una campaña sintética en la misma transacción.

### Pausa de Tomás · 28/10/2026

Tomás Mórtola (rama 1, confirmada en GHL) queda pausado para nuevos leads
hasta nueva indicación. Estado verificado: `paused_slots={1,2,4,7}` y
`paused_slots_until=infinity`. Se mantienen las pausas de Ignacio, Brenda
y Sebastián; Edwin continúa activo. No se modificaron asignaciones previas.
Exclusión de reservas normales y prioritarias comprobada en campaña sintética
junto con la activación en una transacción.

### Pausa de Agostina · 28/10/2026

Agostina Vigliocco (rama 5) queda pausada para nuevos leads hasta nueva
indicación. Estado verificado: `paused_slots={1,2,4,5,7}` y
`paused_slots_until=infinity`. Se conservan las demás pausas y los contactos
anteriores. Reservas normales y prioritarias verificadas en una campaña
sintética dentro de la transacción de activación.

## Consulta del asesor

`/miasesor` permite ingresar el email del formulario inicial. `POST /api/mi-asesor`
consulta una coincidencia exacta en GHL, verifica la ubicación y devuelve únicamente
el nombre guardado en la asignación original de `webinar:2026-10-28:ghl`.
No cambia contactos, seguidores ni turnos. Distingue asignación pendiente, ausencia
de asignación y errores temporales; las respuestas no se almacenan en caché.
Usa las variables existentes `GHL_API_KEY`, `GHL_LOCATION_ID` y `DATABASE_URL`
(o `POSTGRES_URL`). El email se envía en el cuerpo, no en la URL pública.
La consulta por email no verifica la identidad del visitante; devuelve solamente
el nombre del asesor, sin datos del contacto ni información privada del asesor.
Pruebas: `node --test tests/mi-asesor.test.mjs`.

## Desafío 17/12/2026 (reemplaza al webinar 26/11)

Desafío gratis "Ordená las finanzas de tu negocio de forma simple", jueves 17/12 19 hs ARG, en vivo.

- `/` landing con formulario de 3 datos (nombre y apellido, facturación en pesos, WhatsApp). `/gracias` entrada a la comunidad, agenda de regalos y cuenta regresiva. `/1`, `/2`, `/3` y `/gracias-nc` redirigen a las nuevas conservando las UTM. `/mi-consultor` sigue igual.
- Contenido editable en `src/copy/desafio.ts`; fecha de inicio en `DESAFIO_START_ISO`.
- `POST /api/desafio-register`: upsert en GHL con el WhatsApp como identificador (sin email), guarda el rango en `GHL_REVENUE_FIELD_ID` y las UTM, completa "Primer Origen" si estaba vacío y agrega la etiqueta `desafio 17-12-2026 - registrado`, que dispara el flujo de reparto de setters.
- `/api/desafio-whatsapp`: devuelve el link de la comunidad (`COMMUNITY_INVITE_URL` en `shared/launch.js`); con el comprobante del registro agrega `desafio 17-12-2026 - clic grupo`. Un GET redirige al grupo.
- Reparto: el flujo de GHL (duplicado de "Webinar 26/11 | Asignación calificados", con 6 ramas) llama a `/api/launch-turn` con `totalSetters=6`. La campaña `desafio:2026-12-17:ghl` se crea sola en la primera reserva: no hay migración nueva.
- Setters (IDs de GHL): Tomás Mórtola `RYQkQp4ePHetu333HZA0`, Carola Damato `AlC0z8zwdCBWwj87uuUw`, María Eugenia Soliz `yM3F5Y4rYbuT5tGmqeKl`, Ignacio Joaquín Irusta `JfNbRWZq1Wn6DfYOYbYF`, Nahuel Iasci `BRNLQYAp1Adrg4I24VVM` y Carol Garay `m9luPSzHb2hAo2PlMhcW`.
- Campo de GHL nuevo: "Desafío 17/12 - Facturación mensual" (`uc4d2x5afycmRHoETitL`, texto). Etiquetas nuevas: `desafio 17-12-2026 - registrado` y `... - clic grupo`.
- Pruebas: `node --test tests/desafio.test.mjs`. En `tests/` fallan `communities`, `crm` y `registration-history` también en `main` (no dependen de este cambio).

## Rotacion por menor carga (desafio 17/12)
Opcional. Con LAUNCH_SLOT_BASELINE (carga inicial por slot, ej. 5,5,5,5,5,164) y server/launch-balance-schema.sql aplicado, /api/launch-turn reparte al setter con menos carga y reincorpora solo al que va atras cuando se equipara. Sin la variable no cambia nada.

