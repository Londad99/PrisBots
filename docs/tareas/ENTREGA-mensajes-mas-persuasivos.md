# Entrega: mensajes más persuasivos y con un mejor ángulo

**Fecha:** 2026-10-24 · **Tarea:** `docs/tareas/mensajes-mas-persuasivos.md` · **Repositorio:** PrisBots

## 1. Qué se hizo

### 2.1 Nuevo ángulo para los negocios FUERTE

- Se quitó «convertir esas visitas en pedidos o reservas» de los cuatro lugares que lo repetían:
  - `server/src/format/markdownDossier.ts` (`MAPS_GUIDANCE.FUERTE`);
  - `server/src/agents/strategist.ts` (reglas por nivel y prompt);
  - `server/src/agents/researchAnalyst.ts`;
  - `server/src/agents/deliverabilityQa.ts` (mensaje del problema y expresión regular).
- El ángulo nuevo reconoce, sin adular, que el negocio ya tiene la confianza del público. Su página es la vitrina para quien ya lo está decidiendo: ve la carta, las fotos, el horario y cómo llegar, y pide por WhatsApp o reserva. También ayuda a que lo encuentren por su nombre y por lo que vende.
- La metáfora del «empleado que hace publicidad todo el día, todos los días del año, sin pagarle sueldo» quedó como uno de los ángulos (`empleado`), no como plantilla de todos los mensajes.
- `EN_CAMINO` se simplificó a reconocer la buena nota y a crecer en reseñas, sin la frase forzada de «la página de ventas».
- Se actualizaron la ficha, el mensaje del QA y la prueba `composition/googleMaps.test.ts`.

### 2.2 Prohibir suposiciones y reproches

- `contenido/mensaje.md` tiene la regla y el ejemplo bueno/malo en «Cómo hablar».
- `server/src/agents/deliverabilityQa.ts` rechaza con expresión regular:
  - «te cuesta», «te falta»;
  - «no logras», «no has podido», «no has logrado», «no sabes»;
  - «estás perdiendo», «están perdiendo»;
  - «tienes problemas para», «tienes dificultades para».
- «No encontramos tu página» sigue siendo un hecho válido y no se rechaza.
- `CHECKLIST` tiene el punto 13: «No supone problemas ni dificultades que la ficha no muestre, y no reprocha nada al negocio». El foco de marca lo incluye y el esquema sigue cuadrando; hay una prueba para ambos.
- Los textos reales de NonnaPan y VIVANT quedaron en `composition/googleMaps.test.ts`.

### 2.3 Variedad: ángulos, no plantilla

- La lista vive en `contenido/mensaje.md`:
  - `vitrina`, `empleado`, `busqueda`, `pedidos`, `clientes`.
- `server/src/content/content.ts` los lee en cada uso con `parseAngleIds`; si la lista se borra, usa `DEFAULT_ANGLE_IDS`.
- El estratega devuelve `angleId`; el código lo normaliza contra la lista y lo guarda en `strategy.angleId` con el mensaje. Queda listo para medir por ángulo en la fase 7c.
- La guía y el estratega piden un beneficio concreto para el tipo de negocio, no «aumentar tus ventas».
- El asunto del correo es corto y concreto, sin repetir el ángulo como eslogan.

### 2.4 Un cierre que invite a responder

- Se mantiene una sola llamada a la acción: la consulta inicial gratis con un ingeniero.
- Ahora se pide como pregunta fácil de contestar. La guía tiene ejemplos y pide variarla.
- El QA exige una pregunta (`¿...?`) en los mensajes que llevan llamada a la acción. Los toques 1 y 2 siguen la misma regla; el toque 3 sigue sin llamada a la acción.
- Se actualizaron `contenido/mensaje.md`, `contenido/seguimiento.md`, el punto 5 de `CHECKLIST` y las pruebas que usaban un cierre afirmativo.

### 2.5 «Redactar de nuevo»

- `POST /api/outbox/{id}/redraft` en `server/src/routes/outbox.ts`.
- `redraftDraft` en `server/src/execution/markSent.ts`:
  - marca el mensaje como `DESCARTADO`;
  - devuelve el negocio a `SELECCIONADO` (primer mensaje), `SEGUIMIENTO_PENDIENTE` (toque o hilo ya enviado) o `POR_RESPONDER` (respuesta);
  - deja el evento `REDACTAR_DE_NUEVO`.
- Es distinto de «No contactar» (`discardDraft`), que sí saca al negocio.
- Botón con icono `RotateCcw` y `aria-label` en:
  - `web/src/features/outbox/DraftCard.tsx` (mensajes listos);
  - `web/src/features/outbox/OutboxPage.tsx` (correos programados);
  - `PostponedItem` (aplazados).
- Hook `useRedraft` en `outboxApi.ts`.

### 2.6 Versión de texto

- `DRAFT_TEXT_VERSION = 2` en `server/src/db/drafts.ts`.
- Migración 9 en `server/src/db/database.ts`: `draft.text_version INTEGER NOT NULL DEFAULT 1`.
- Los mensajes nuevos nacen con 2.
- `server/src/composition/staleDrafts.ts` retira los `APROBADO`, `PROGRAMADO` y `APLAZADO` de tipo `CONTACTO` con versión anterior. Nunca toca enviados ni respuestas. Un programado se cancela antes con `cancelScheduled`.
- El piloto ejecuta «Actualizar mensajes anteriores» antes de redactar. Así rehace los mensajes de contacto que aún no se han enviado, sin borrar conversaciones.
- `retiredPendingCount()` en `db/drafts.ts` cuenta los retirados que todavía esperan su mensaje nuevo (el negocio sigue en la cola y no hay borrador posterior). «Para enviar» lo muestra en un aviso: «Se están rehaciendo N mensajes con las reglas nuevas».
- El dueño también puede rehacer cualquier mensaje con el botón, sin tocar la base de datos a mano.

## 2. Decisiones y porqué

- **El nivel FUERTE no se toca con código nuevo para el ángulo:** el nivel ya lo calcula `mapsLevel`; lo que cambió es el texto que reciben los agentes y la expresión regular que impide volver a vender visitas. La regla de redacción vive en `contenido/mensaje.md` y en los prompts; la de bloqueo, en el QA.
- **La lista de ángulos se lee de `contenido/mensaje.md`:** el dueño puede editarla sin tocar código. El código solo normaliza el id y guarda el que devolvió el estratega.
- **El cierre se exige con pregunta en el QA:** es una regla comprobable con código, no solo una recomendación del prompt. Se aplica también a toques 1 y 2, porque la tarea lo pedía; el toque 3 se queda como despedida.
- **«Redactar de nuevo» no reutiliza `discardDraft`:** descartar saca al negocio; rehacer lo devuelve a la cola. Son dos acciones distintas y debían tener estados distintos.
- **La versión de texto solo retira `CONTACTO` sin enviar:** una respuesta o un mensaje ya enviado son parte de una conversación; rehacerlos borraría contexto. Los `APLAZADO` sí se retiran: fallaron el QA con la guía anterior y el piloto los vuelve a intentar con la nueva; si vuelven a fallar, quedan aplazados con la versión actual y no se reintentan en bucle.
- **El aviso se calcula, no se guarda:** no hacía falta otra columna. Se cuentan los `DESCARTADO` con el motivo de versión que no tienen un borrador posterior y cuyo negocio sigue en la cola; al redactarse el mensaje nuevo, el número baja solo.
- **La migración 9 es nueva y no edita anteriores:** sigue la regla de `database.ts`.
- **Ajustes menores de 375 px:** al revisar la interfaz, los grupos de acciones de programados y aplazados no envolvían y la barra del piloto y las pestañas podían desbordar. Se cambiaron a `wrap` y la lista de pestañas a desplazamiento horizontal. Son cambios de una línea, sin tocar la lógica.

## 3. Verificaciones

| Verificación | Resultado |
|---|---|
| `npm test` | **118 pruebas, 118 pasan, 0 fallan** |
| `npm run typecheck` | Sin errores (servidor e interfaz) |
| `npm run lint` | Sin errores ni advertencias |
| Interfaz a 375 px | Revisada en Chrome con viewport real de 375 px (`Emulation.setDeviceMetricsOverride`): `innerWidth = 375` y `scrollWidth = 375`, sin desbordamiento. El botón «Redactar de nuevo» se ve y se envuelve bien en listos, programados y aplazados; el aviso de mensajes que se están rehaciendo se ve completo. |
| Interfaz de escritorio | Revisada en el navegador de la sesión (1000 px): el botón aparece con su `aria-label` en cada mensaje. |

Pruebas nuevas o actualizadas relevantes:

- `composition/googleMaps.test.ts`: rechazo de VIVANT y NonnaPan, y un mensaje bueno de FUERTE que pasa.
- `composition/redraft.test.ts`: cambio de estado del mensaje y del negocio; retiro por versión de aprobados, programados y aplazados (sin tocar respuestas ni enviados); y el conteo del aviso, que baja al aparecer el mensaje nuevo o al descartar el negocio.
- `composition/composition.test.ts`: punto 13, `FOCUS`, longitud del esquema y lectura de los ids de ángulos.
- `sequence.test.ts`, `composition.test.ts` y `proposal.test.ts`: cierres con pregunta para no romper las pruebas existentes.

## 4. Documentación

- **README.md:** entrada nueva al principio de «Estado actual», con la fecha. Se actualizaron las líneas viejas de EN_CAMINO, FUERTE y QA, la lista de pasos del piloto, los 13 puntos de supervisión, el árbol de `composition/` y la lista de rutas (`POST /api/outbox/{id}/redraft`).
- **DISENO.md:** se completó la sección que estaba pendiente, `17 octodecies`, ahora «Mensajes más persuasivos (2026-10-24)», antes de `18. Decisiones pendientes`. No se añadió una sección duplicada porque esa era la entrada de la tarea.

## 5. Prueba real (2 negocios FUERTE)

**Entorno:** para no tocar la base de datos real, se hizo una copia consistente de `data/prisbots.db` con `VACUUM INTO` en una carpeta temporal y se enlazó como `data/` del worktree. En la copia se puso `dryRun: true`, `autopilotEnabled: false` y se vaciaron las credenciales SMTP para que no se conectara al IMAP real. El servidor del worktree escuchó en `127.0.0.1:4501`. **No se envió ningún correo ni mensaje, no se escribió en el CRM y no se tocó `data/` del repositorio principal.**

Se usaron exactamente los dos negocios que pedía la tarea, después de pulsar «Redactar de nuevo» (endpoint `POST /api/outbox/{id}/redraft`) y lanzar `POST /api/outbox/compose`:

### VIVANT Restaurant Café (4,7★, 252 reseñas · Instagram)

- Mensaje id 78, `text_version: 2`, `angleId: vitrina`, aprobado en el intento 4.
- Intentos 1 a 3 rechazados por mezclar «tú» con «ustedes»; el intento 1 además por una afirmación no respaldada sobre pedidos/reservas. El intento 4 pasó los controles y los dos supervisores.

> Hola, equipo de VIVANT Restaurant Café, somos el Equipo Prismond y ayudamos a negocios de Colombia a vender más por internet.
> Vimos que no tienes página web y que en Google Maps cuentas con 4.7 estrellas y 252 reseñas.
> Con el Paquete Presencia Digital tu propia página será una vitrina donde tus clientes podrán ver la carta, fotos y horarios, y pedir o reservar con un clic en WhatsApp.
> ¿Te parece si agendamos una llamada corta esta semana para mostrarte cómo quedaría? La consulta inicial es gratis y la hace uno de nuestros ingenieros.
> Si prefieres que no te escribamos más, avísanos.

### NonnaPan (4,6★, 106 reseñas · WhatsApp)

- Mensaje id 77, `text_version: 2`, `angleId: vitrina`, aprobado en el intento 2.
- El intento 1 se rechazó por no nombrar al negocio en el saludo o la observación.

> Hola NonnaPan, somos el Equipo Prismond y ayudamos a negocios de Colombia a vender más por internet.
> Vimos que no tienes una página web propia y que en Google Maps tienes 4.6 estrellas y 106 reseñas, lo que muestra la confianza del público.
> Con el Paquete Presencia Digital tendrás tu propia página que muestra tu carta, fotos, horarios y permite reservar o pedir con un clic, como una vitrina que atrae más pedidos y visitas al local.
> ¿Te parece si agendamos una llamada corta esta semana para mostrarte cómo quedaría? La consulta inicial es gratis y la hace uno de nuestros ingenieros.
> Si prefieres que no te escribamos más, avísanos.

### Consumo de Groq

- **27 llamadas** registradas en `llm_call` durante la prueba (incluye reintentos con 429).
- **48.080 tokens de entrada + 12.646 de salida ≈ 60.726 tokens** en total.
- La key A agotó su cupo diario de `openai/gpt-oss-120b` durante la prueba; el cliente siguió con la key C. Hubo 429 por minuto en `qwen3.8-27b` (se esperaron y reintentaron) y un 429 de cupo diario.
- Ollama no respondió o no tenía el modelo en este equipo, así que el corrector local se saltó en todos los intentos (`correctorSkipped`). Los controles de código, el verificador y los supervisores sí corrieron.

## 6. Pendientes y dudas

- **Beneficio concreto en NonnaPan:** el mensaje aprobado sigue teniendo una frase algo genérica («una vitrina que atrae más pedidos y visitas al local»). Es mejor que el anterior, pero no llega al ejemplo de la guía («que te pidan el pan del desayuno por WhatsApp la noche anterior»). El redactor recibió la instrucción y el estratega el beneficio; se puede afinar más en una próxima pasada si el dueño quiere.
- **VIVANT necesitó 4 intentos:** los tres primeros se cayeron por mezclar «tú» con «ustedes» al hablarle al «equipo de…». El QA lo detectó correctamente. Si esto se repite con negocios cuyo nombre lleva «equipo», conviene añadir un ejemplo explícito a `contenido/mensaje.md` («no tienen» → «no tienes»).
- **Solo se ejercitó el ángulo `vitrina` en la prueba real:** los otros cuatro ángulos están implementados y probados en la lectura de la lista, pero no se generaron mensajes reales con ellos para no gastar más cupo.
- **El `reasoning` del estratega** todavía usa la palabra «conversión» internamente (p. ej. «facilitando la conversión de esas visitas…»). No llega al mensaje final y el QA bloquea «convertir visitas» si el redactor lo copia; aun así, se puede limpiar el prompt si se quiere evitar del todo.
- **No se hizo commit ni push**, como pide `AGENTS.md` salvo petición expresa del dueño.
