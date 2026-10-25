# Tarea: mensajes más persuasivos y con un mejor ángulo

**Fecha:** 2026-10-24 · **Repositorio:** PrisBots · Lee antes `AGENTS.md` completo, en especial las secciones 6 (presupuesto de Groq) y 7 (reglas de los mensajes).

## 1. El problema (con mensajes reales)

El dueño revisó «Para enviar» y encontró mensajes que los dos supervisores aprobaron con 5/5, pero que están mal planteados.

**VIVANT Restaurant Café** (4,7★, 252 reseñas → nivel FUERTE):
> Vimos que no tienes página web y que en Google Maps tienes 4,7 estrellas con 252 reseñas.
> Con nuestro Paquete Presencia Digital tendrás tu propia página web con botón de WhatsApp, tu negocio bien configurado en Google y tus redes gestionadas, para que conviertas esas visitas en pedidos y reservas.
> Te ofrecemos una consulta inicial gratis con uno de nuestros ingenieros.

**NonnaPan** (4,6★, 106 reseñas → FUERTE), asunto «Convierte las visitas de Google Maps en pedidos y reservas con tu propia página web»:
> Vimos que no tienes página web propia y que en Google Maps tienes 4,6 estrellas con 106 reseñas, pero te cuesta convertir esas visitas en pedidos o reservas.

### Lo que está mal

1. **El ángulo de los negocios FUERTE no tiene sentido.**
   - «Convertir esas visitas en pedidos y reservas» no se entiende: ¿qué visitas?
   - Un negocio con buena nota y muchas reseñas ya recibe clientes. La frase salió de nuestras propias reglas, que la repiten en 4 lugares:
     - `format/markdownDossier.ts` (`MAPS_GUIDANCE.FUERTE`);
     - `agents/strategist.ts` (reglas por nivel);
     - `agents/researchAnalyst.ts`;
     - `agents/deliverabilityQa.ts` (el mensaje del problema del QA).
   - **El ángulo correcto, según el dueño:** facilitar que los encuentren, y que quien los encuentra termine comprando o visitando el local. La página es la vitrina que convence a quien está decidiendo: ve la carta, las fotos, el horario y cómo llegar, y pide o reserva con un clic.
2. **Supone problemas que no sabemos y suena a reproche.**
   - «Te cuesta convertir…» es una suposición: la ficha no lo dice.
   - Además, decirle a un dueño que algo «le cuesta» lo pone a la defensiva.
   - Nada de «te cuesta», «no logras», «estás perdiendo», «te falta», «no has podido», «tienes problemas para». **Solo hechos de la ficha, sin juzgar.**
   - Los supervisores no lo detectaron, porque su lista no lo pide.
3. **Mensajes simplones y con un cierre débil.**
   - Todos terminan igual: «Te ofrecemos una consulta inicial gratis con uno de nuestros ingenieros.» Es una afirmación, no una invitación: no pide nada concreto y no hay nada fácil que responder.
   - Se sienten de plantilla: misma estructura, mismas frases y beneficios genéricos («aumentar tus ventas»).

## 2. Qué hay que hacer

### 2.1 Nuevo ángulo para los negocios FUERTE (y revisar EN_CAMINO)
- **Quitar «convertir esas visitas en pedidos o reservas»** de los 4 archivos de arriba. En su lugar:
  - El negocio ya tiene la confianza del público (su nota lo demuestra): eso se reconoce, sin adular.
  - La página propia hace que, de quienes lo encuentran (en Google, en Instagram o por recomendación), más terminen yendo o pidiendo. Ahí ven la carta, las fotos, el horario y la ubicación, y piden por WhatsApp o reservan en un clic.
  - Que lo encuentren más fácil también fuera de Google Maps: cuando lo buscan por su nombre o por lo que vende.
- **La metáfora que propuso el dueño:** «una página así es como un empleado que te hace publicidad todo el día, todos los días del año, por un costo de mantenimiento bajo». Es buena y concreta. Úsala **con estas condiciones**:
  - **Sin «24/7» ni «365 días»:** «24/7» está en la tabla de palabras prohibidas. Di «a cualquier hora, todos los días».
  - **Sin hablar de precio** («costo mínimo», «barato»): el primer mensaje no lleva precios. A lo sumo, «sin pagarle sueldo».
  - **No en todos los mensajes:** se notaría que es plantilla. Que el estratega la elija como uno de varios ángulos posibles (ver 2.3).
- **EN_CAMINO:** revisar que el texto actual («crecer en reseñas…, clientes que vuelven y traen a otros a la página de ventas») se lea natural. Si suena forzado, simplificarlo con el mismo criterio.
- **Actualizar** la prueba `composition/googleMaps.test.ts`, el mensaje del QA y la línea de la ficha.

### 2.2 Prohibir las suposiciones y los reproches
- **En `contenido/mensaje.md`,** sección «Cómo hablar»: añadir la regla y ejemplos de qué decir en su lugar.
  - Mal: «te cuesta recibir pedidos».
  - Bien: «con tu página, quien te encuentra puede ver la carta y pedirte por WhatsApp».
- **En `agents/deliverabilityQa.ts`:** rechazar con expresión regular las frases que suponen un problema («te cuesta», «no logras», «estás perdiendo», «te falta», «no has podido», «tienes problemas para», «no sabes»…). Ojo con los falsos positivos: «no encontramos tu página» es un hecho y sí vale.
- **En `agents/supervisors.ts`:** añadir un punto a `CHECKLIST`: «No supone problemas ni dificultades que la ficha no muestre, y no reprocha nada al negocio». Asígnalo al foco del supervisor de marca y ajusta `FOCUS` y el largo del esquema.
- **Pruebas** con el texto real de NonnaPan.

### 2.3 Variedad: ángulos, no plantilla
- **El estratega elige el ángulo de una lista corta,** según la ficha, en vez de inventarlo cada vez. Ángulos:
  - **vitrina:** quien te encuentra ve la carta, las fotos y cómo llegar;
  - **empleado que no descansa:** la metáfora de 2.1;
  - **que te encuentren por lo que vendes:** sin web, solo te encuentran por el nombre;
  - **pedidos directos por WhatsApp desde tu página;**
  - **clientes que vuelven:** reseñas, para los EN_CAMINO.
- **La lista vive en `contenido/mensaje.md`,** para que el dueño la edite sin tocar código. Que el estratega devuelva el id del ángulo y que se guarde con el mensaje, para medir después cuál responde mejor (fase 7c).
- **Pedir al redactor** que el beneficio sea concreto para el tipo de negocio. A una panadería: «que te pidan el pan del desayuno por WhatsApp la noche anterior»; no «aumentar tus ventas».
- **El asunto del correo** no repite el ángulo como un eslogan («Convierte las visitas…»). Debe ser corto y concreto: «Tu carta en internet, NonnaPan».

### 2.4 Un cierre que invite a responder
- **Mantener la decisión de fondo:** una sola llamada a la acción, que es la consulta inicial gratis con un ingeniero.
- **Pero como pregunta fácil de contestar,** que pida una respuesta corta. Ejemplos para la guía (que el redactor varíe):
  - «¿Te parece si agendamos 15 minutos esta semana para mostrarte cómo se vería la de NonnaPan? La consulta es gratis.»
  - «¿Te muestro en una llamada corta y sin costo cómo quedaría? Solo respóndeme "sí" y buscamos la hora.»
- **Actualizar** `contenido/mensaje.md` (punto 5 de la estructura), el punto 5 de `CHECKLIST` y, si aplica, `contenido/seguimiento.md` (toques 1 y 2; el toque 3 sigue sin llamada a la acción).
- **El QA ya exige la consulta gratis:** revisa que la nueva redacción la siga detectando.

### 2.5 Redactar de nuevo los mensajes ya hechos
- **Añadir la acción «Redactar de nuevo»** a cada mensaje no enviado de «Para enviar»:
  - endpoint `POST /api/outbox/{id}/redraft`;
  - el mensaje pasa a `DESCARTADO` **y el negocio vuelve a `SELECCIONADO`**, para que el piloto lo redacte otra vez.
  - Hoy «Descartar» saca al negocio del todo (`execution/markSent.ts` → `discardDraft`); esto es distinto.
- **Botón** con icono y `aria-label` en `web/src/features/outbox/`.
- **Con ese botón, el dueño retira lo que quiera.** No retires mensajes en la base de datos a mano.

### 2.6 Que el piloto rehaga solo los mensajes viejos (versión de la redacción)
Los mensajes de «Para enviar» se guardan como texto ya escrito. Si solo se cambian las reglas, los que ya existen **siguen igual**, y el dueño quiere que se rehagan solos.
- **Versión de la redacción.** Añade una constante `COMPOSITION_VERSION` (por ejemplo, en `server/src/composition/`) que se sube a mano cada vez que cambian las reglas de redacción. Súbela en esta tarea.
- **Cada mensaje guarda la versión con que se redactó.**
  - Hace falta una columna nueva en `draft`, con una migración nueva al final de `db/database.ts`.
  - Los mensajes que ya existen quedan con versión 0 (o null).
- **Al empezar cada vuelta del piloto,** antes de «Redactar mensajes» (y también al pulsar «Redactar ahora»), se retiran los mensajes viejos. Un mensaje se retira si cumple todo esto:
  - es de tipo `CONTACTO`, es decir, primer mensaje o toque. Las `RESPUESTA` a quien nos escribió **no se tocan**: ya las está esperando una persona;
  - está en `APROBADO` o `APLAZADO`. `PROGRAMADO` también, si el correo todavía no salió: cancélalo primero con `cancelScheduled`;
  - nunca `ENVIADO` ni `EN_CURSO`;
  - su versión es menor que `COMPOSITION_VERSION`.
- **Retirar** significa:
  - el mensaje pasa a `DESCARTADO`;
  - el negocio vuelve a la etapa desde la que se redactó: `SELECCIONADO` si es el primer mensaje, `SEGUIMIENTO_PENDIENTE` si es un toque. Reutiliza la lógica de `retryStage` de `composeJob.ts`;
  - se registra el evento `REDACTAR_DE_NUEVO` con el motivo «versión vieja».
- **El piloto ya redacta todo lo que esté en esas etapas sin mensaje activo** (`pendingToCompose`), así que los vuelve a escribir solo en la misma vuelta. Respeta el cupo de Groq: si no alcanza, sigue en la vuelta siguiente, como siempre.
- **No gastes cupo de más.** Retirar no llama a Groq. No redactes en esta tarea más de 1 o 2 negocios a mano: el resto lo hace el piloto en su horario.
- **En «Para enviar»,** un aviso cuando haya mensajes retirados por versión, por ejemplo: «Se están rehaciendo 21 mensajes con las reglas nuevas».
- **Pruebas** (funciones puras, sin Groq):
  - qué mensajes se retiran y cuáles no: por estado, por tipo y por versión;
  - a qué etapa vuelve cada negocio.

## 3. Criterios de aceptación

- [ ] Ninguno de los 4 archivos dice ya «convertir esas visitas en pedidos o reservas».
- [ ] Los textos reales de VIVANT y NonnaPan están en pruebas, y el QA rechaza los dos. Los motivos:
  - VIVANT: el ángulo de las visitas, si decides comprobarlo con código, o al menos la frase «conviertas esas visitas».
  - NonnaPan: «te cuesta».
- [ ] Hay una prueba con un mensaje bueno de un negocio FUERTE que **pasa** el QA, para comprobar que no hay falsos positivos.
- [ ] `CHECKLIST` tiene el punto nuevo; `FOCUS` y el esquema siguen cuadrando, con una prueba que lo verifique.
- [ ] La guía tiene la lista de ángulos y el cierre en forma de pregunta; el estratega devuelve el id del ángulo y se guarda.
- [ ] «Redactar de nuevo» funciona y tiene su prueba (cambio de estado del mensaje y del negocio).
- [ ] Con `COMPOSITION_VERSION` subida, los mensajes ya hechos se retiran solos y el piloto los rehace. Las respuestas y los enviados no se tocan.
- [ ] **Prueba real con 1 o 2 negocios FUERTE como mucho** (por ejemplo, VIVANT y NonnaPan, después de «Redactar de nuevo»). Pega los dos mensajes nuevos en la entrega.
- [ ] Definición de «terminado» de `AGENTS.md` §10: pruebas, tipos, lint, README, DISENO y entrega en `docs/tareas/ENTREGA-mensajes-mas-persuasivos.md`.

## 4. Fuera de alcance

- Cambiar precios, paquetes, modelos de los agentes o cupos.
- Tocar el CRM.
- La fase 7c (métricas por ángulo): aquí solo se guarda el id del ángulo.
