# PrisBots

Equipo de agentes **local** de Prismond: toma los negocios investigados en Prismond CRM, elige el paquete, redacta, supervisa, envía y hace el seguimiento. El diseño completo está en [DISENO.md](DISENO.md).

## Estado actual

**«Mándenme la propuesta al correo» y «No enviar» para la operadora (2026-11-18):** si un negocio contesta por chat pero pide la propuesta por correo, Ana lo registra como «Le interesa» con el correo (o PrisBots lo saca de lo que pegó) y la respuesta se redacta como correo a esa dirección, con el PDF (`server/src/replies/replyContact.ts`); su panel le dice que la manda Prismond. Registrar la misma respuesta varias veces seguidas ya no la duplica. En «Para enviar» y en la ronda, Ana tiene «No enviar» con el motivo (contacto equivocado, cerrado, no encaja, otro); con «no es de ese negocio», el contacto queda excluido para todos.

**Ronda de envío, ciudades del país y revisión de contactos (2026-11-17):** en «Para enviar», Ana toca «Empezar ronda» y PrisBots abre cada chat (WhatsApp Web con el mensaje escrito; Instagram en la conversación, con el mensaje copiado): ella solo toca Enviar y luego «Ya lo envié → siguiente», que abre el próximo (`web/src/features/access/OperatorRound.tsx`). Prospectar ya no busca solo en Cúcuta: Ajustes → Prospección tiene «Otras ciudades del país» y qué parte va a la ciudad principal (30 % por defecto); cada tanda baraja las ciudades y cada negocio se importa con su ciudad. Antes de enviar, un Gmail/Hotmail o un Instagram que no lleva nada propio del nombre del negocio (o solo un nombre de pila, como «Gladys») se retiene hasta que se toque «Sí es su contacto» (`server/src/sending/recipientCheck.ts`).

**La propuesta se arma sola al registrar «Le interesa» (2026-11-09):** al anotar que un negocio quiere la propuesta (o pregunta algo), PrisBots empieza en ese momento a redactar la respuesta con el boceto y la propuesta, sin esperar la vuelta del piloto (`server/src/replies/proposalProgress.ts`). En el panel de Ana, una tarjeta muestra el avance (registrada → armándose → lista en «Para enviar» → esperar respuesta) y en «Respuestas» sale el botón «Enviar propuesta» cuando está lista. El asistente ya no contesta como si el boceto fuera adjunto: dice que se lo mandas en unos minutos.

**Panel de la operadora: respuestas, sin conexión y asistente (2026-11-03):**
- **Respuestas:** sus chats enviados del último mes; registra lo que contestaron (`POST /api/operator/drafts/:id/reply`, la misma lógica que «Respuestas» del dueño) y enseguida ve qué pasa después y los textos de la guía para ese tipo.
- **Qué responder:** textos para copiar de `contenido/respuestas-rapidas.md` (se lee en cada uso), en «tú» y con cómo registrar cada uno.
- **Copiar por Tailscale:** la página llega por `http`, donde el navegador no da el portapapeles moderno: el texto se copia con el método antiguo y las imágenes se descargan.
- **Sin conexión:** si este PC se suspende, el panel se queda con lo cargado (imágenes en memoria incluidas); «Ya lo envié» y las respuestas quedan en una fila del navegador y se suben solas al volver. No se puede recargar la pestaña mientras tanto.
- **Asistente:** su propio OpenCode (`opencode serve` en su IP de Tailscale, puerto `PRISBOTS_ASSISTANT_PORT`, 4096 por defecto). PrisBots le habla de servidor a servidor, porque el navegador bloquea que una página por `http` llame a programas locales. El comando de la pestaña lo abre en `~/asistente-prisbots` con datos propios (`XDG_DATA_HOME`, para no chocar con la base de su app de OpenCode) y un `opencode.json` que prohíbe todo menos mirar esa carpeta; PrisBots revisa esos permisos (`GET /config`) antes de cada mensaje. No se apagan las herramientas por mensaje: con eso el servicio gratis de OpenCode responde «límite de uso». Cada mensaje lleva `contenido/asistente-ana.md`, la guía y los paquetes como instrucciones, y si un modelo gratis llega al límite pasa al siguiente.

**Menos rechazos al redactar (2026-10-28):**
- **Revisor:** enfoque, beneficio, tono y cierre aprueban con 3 (antes 4, y la instrucción bajaba a 3 todo lo que «sonara a plantilla»); no inventar, no reprochar y sin precios siguen pidiendo 4. Máximo 3 comentarios por rechazo.
- **Nombre del negocio:** vale lo propio del nombre sin el rubro ni la sede («La Terraza del Portón» por «Restaurante la Terraza del Porton»).
- **Llamada a la acción:** consulta o llamada + gratis (o «sin costo», «gratuita») + ingeniero, en cualquier orden.
- **Cierre:** la consulta es para conocer el negocio y decirle qué le conviene; no promete mostrarle su página ni «cómo quedaría» (guía en `contenido/mensaje.md` y regla `promisesToShowThePage`).
- **Groq 413** (petición más grande que el cupo por minuto): el redactor reintenta sin la versión anterior y con menos correcciones; nunca pasan más de 8.

**Pestaña «Paquetes» (2026-10-27):**
- Los 6 de Prismond: Presencia Digital, Tienda en Línea, Gestión a la Medida, Asistente de WhatsApp, Plan mensual de redes (Community Manager) y Soporte y mantenimiento, con precio, cómo se cobra, oferta, qué incluye y para quién. Debajo, las modalidades de pago (Express, Plan mensual, Propio) y las condiciones generales.
- Tú editas desde ahí (`PUT /api/packages/{id}`, `PUT /api/packages/terms`): se guarda en `paquetes/*.md` y `paquetes/condiciones.yaml` conservando los comentarios, y las propuestas lo usan enseguida. La operadora la ve sin poder editar.
- Los agentes siguen ofreciendo solo los que llevan `prospectar: true` (Presencia Digital y Tienda en Línea): `loadPackages()` filtra; `loadAllPackages()` trae todos.

**Operadora por Tailscale e ideas de Harvey (2026-10-26):**
- **Operadora:** abre `http://<IP de Tailscale de este equipo>:5180` (Ajustes → «Operadora (Tailscale)» muestra la dirección) y entra con un PIN de 4 números. Solo ve los WhatsApp e Instagram listos: sube logos, copia imagen y mensaje, descarga el archivo y marca «Ya lo envié». Ajustes, correos y lo demás le responden 403. Vite escucha en todas las interfaces pero solo atiende a este equipo y a la red de Tailscale (100.64.0.0/10); la API sigue en 127.0.0.1.
- **Revisión final sin IA** (`sending/presendGate.ts`): antes de programar o enviar un correo, y antes de pasarle un chat a la operadora, retiene el mensaje si lleva un enlace o un correo de otro dominio, copia instrucciones de las guías (no los ejemplos) o quedó una plantilla sin llenar.
- **Freno por rebotes** (`sending/bounceGuard.ts`): si rebotan 3 de los últimos 100 correos en frío, se pausan hasta que pulses «Ya lo revisé: reanudar» en «Para enviar». Las respuestas siguen saliendo.
- **Dominio** (Estado): además de SPF, DKIM y DMARC, revisa Spamhaus DBL y SURBL y la antigüedad (RDAP, vía IANA), y dice si está listo para correos en frío.

**Keys de respaldo y menos gasto de Groq (2026-10-25):**
- **Keys D, E y F** (Ajustes → «Groq · keys de respaldo», de otras cuentas): entran repartidas cuando A, B y C no pueden, y suman al cupo del día y a la barra de uso.
- **Sin Ollama:** clasificar respuestas, filtrar cadenas y corregir usan `openai/gpt-oss-20b` en Groq (primero las keys de respaldo).
- **Revisor:** lo que trae el paquete (horario, reservas, carta…) ya no cuenta como «inventado».
- **Priorizar:** si solo cambia el canal, el valor del negocio no se vuelve a pedir a Groq; solo la respuesta.
- **Piloto:** redacta lo ya investigado antes de investigar; los correos atrasados por un apagado se reprograman sin salir en ráfaga.
- **Archivo para el operador** (`execution/operatorFile.ts`): reemplaza al PDF, del que no se podían copiar las imágenes. Es un `.html` con todo adentro que se abre en el navegador: «Abrir el chat», «Copiar imagen», «Copiar mensaje» y «Enviado» por negocio.
- **Correos:** cada uno se guarda también en «Enviados» del buzón (IMAP), y nunca se le escribe dos veces a la misma dirección aunque el CRM tenga el negocio duplicado.

**«Para enviar» más simple, tarjeta con logo, PDF para el operador, consulta y demos (2026-10-25):**
- **Pestañas:** a la vista solo Para enviar, Respuestas, Demos y Prospección; Negocios, Priorización, Estado y Ajustes van en «Más».
- **«Para enviar»:** cada mensaje es una tarjeta limpia con a quién va, el mensaje, la imagen y tres botones: abrir el chat, copiar el mensaje y «Ya lo envié». Lo técnico (enfoque, nota del revisor, intentos) está en «⋯ → Ver detalles», junto con «Redactar de nuevo» y «No contactar».
- **Tarjeta con logo** en el primer mensaje por chat: se sube el logo ahí mismo y la tarjeta aparece lista para copiar (`proposal/card.ts` y `cardForDraft.ts`). Sin logo no hay tarjeta. Los beneficios salen del ángulo del mensaje (sin IA) y la nota de Google Maps solo sale si no es baja.
- **«Redactar de nuevo todos»:** retira lo aprobado, lo programado y lo aplazado, y el piloto lo rehace. Pide un segundo clic, porque gasta cupo de Groq.
- **PDF para el operador** (`execution/operatorPdf.ts`): instrucciones y, por negocio, a quién escribir (con enlace), la imagen y el mensaje bien espaciado, con una casilla «Enviado». Lleva teléfonos: se comparte solo con ese operador.
- **«Marcar tanda como enviada»:** todos vienen marcados; se desmarcan los que el operador no envió.
- **Canal:** correo → WhatsApp → Instagram de último, y **nunca la línea de pedidos**. A un negocio de comida no se le escribe al WhatsApp (casi siempre es la línea de pedidos), ni a ningún negocio por un canal que su ficha diga que es para pedidos (`prioritization/rules.ts`, `isOrderLine`).
- **Consulta inicial:** `contenido/consulta.md` (qué preguntar, qué pedir y cómo cerrar, por paquete). En Respuestas, «Preparar consulta» la muestra con lo que ya sabemos del negocio.
- **Demos:** en la pestaña Demos se elige el negocio y sus colores (precargados desde el logo, si es PNG). PrisBots:
  1. crea la landing con prismond-kit (`new-project`, versión restaurante u hotel según el rubro);
  2. le copia el logo y escribe `DEMO.md` con los datos del negocio y las reglas;
  3. instala las dependencias y lanza OpenCode solo (`opencode run --auto`).

  Al terminar, la mini-guía dice dónde quedó y cómo verla (`npm run dev` → http://localhost:4321). Queda en `../clientes/demo-<negocio>/`.

**Redacción más barata y cupo repartido (2026-10-25):**
- **El problema, medido el 2026-10-24:** las tres keys gastaron unos 670.000 tokens del modelo grande y salieron unos 10 mensajes. Cada mensaje necesitaba en promedio 2,5 intentos, y cada intento hacía 4 llamadas. En total, unos 35.000 tokens por mensaje aprobado.
- **Ahora, 2 llamadas por intento y 2 intentos como máximo:**
  1. **El redactor decide el enfoque y escribe en una sola llamada** (`agents/firstMessage.ts`).
  2. Lo pule el corrector local, que es gratis.
  3. Pasa el QA en código, también gratis.
  4. **Un solo revisor** (`agents/reviewer.ts`, otra familia de modelo y otro cupo) juzga lo que una regla no ve: si inventa, si supone problemas, si el enfoque tiene sentido para ese negocio, si el beneficio es concreto y si el cierre invita a responder.
  - Se retiraron el estratega, el verificador de hechos y los dos supervisores.
  - Estimado: unos 12.000 tokens por mensaje, de 3 a 4 veces más mensajes con el mismo cupo.
- **Cupo del día** (`llm/dailyBudget.ts`): se cuenta con el registro de llamadas, en una ventana móvil de 24 h, como lo cuenta Groq. Así:
  - no se empieza un mensaje que no se pueda terminar;
  - la investigación se detiene si lo que queda hace falta para redactar lo pendiente;
  - el piloto espera y retoma solo cuando vuelve el cupo.
- **El analista de prospección fallaba el 39 % de las veces por forma, no por fondo** (viñetas como lista, «medio» en minúscula, un canal inventado). Ahora el esquema lo tolera, y si un JSON no cumple, el reintento le dice al modelo qué falló. La investigación también baja a 2 intentos.
- **Ejemplos en la guía:** `contenido/mensaje.md` tiene la sección «Ejemplos aprobados» con 3 mensajes para imitar. Son un punto de partida: el dueño los cambiará por los suyos.

**Mensajes más persuasivos y con ángulo propio (2026-10-24):** el dueño encontró mensajes aprobados con 5/5 pero mal planteados.
- **Negocios FUERTE:** ya no se les dice «convertir esas visitas en pedidos o reservas». Se reconoce su buena nota y se muestra que su página es la vitrina para quien ya lo está decidiendo: ve la carta, las fotos, el horario y cómo llegar, y pide o reserva. También ayuda a que lo encuentren por su nombre y por lo que vende.
- **Sin suposiciones ni reproches:** el QA rechaza «te cuesta», «no logras», «estás perdiendo», «te falta», «no has podido», «tienes problemas para», «no sabes» y «convertir visitas». El supervisor de marca tiene un punto nuevo (13) para lo mismo.
- **Ángulos:** el estratega elige uno de `vitrina`, `empleado`, `busqueda`, `pedidos` y `clientes`, definidos en `contenido/mensaje.md`; el id se guarda con el mensaje para medir después cuál responde mejor.
- **Cierre:** la consulta inicial gratis se pide como pregunta fácil de contestar («¿Te parece si agendamos una llamada corta?»), no como una afirmación.
- **«Redactar de nuevo»:** en «Para enviar» (y en programados y aplazados) retira el mensaje y devuelve el negocio a la cola para que el piloto lo rehaga; `POST /api/outbox/{id}/redraft`. Es distinto de «No contactar», que saca al negocio.
- **Versión de texto 2:** al arrancar, el piloto retira los mensajes sin enviar (en «Para enviar», programados y aplazados) redactados con la guía anterior y los rehace. No toca los enviados ni las respuestas. Mientras los rehace, «Para enviar» avisa cuántos van; los que ya estaban se pueden rehacer a mano con el botón.

**Esperar a que el CRM despierte (2026-10-20):** el CRM está en un plan gratuito y, tras un rato sin uso, tarda en arrancar.
- **Cliente del CRM:** si la conexión falla o responde 502/503/504, reintenta durante unos 2 minutos (5, 10, 20, 30 y 45 s). El tiempo de espera de cada petición sube a 60 s. Si una lectura agota el tiempo, se reintenta; si es una escritura, no, porque pudo haberse guardado.
- **Piloto:** si aun así una vuelta no alcanza el CRM, vuelve a intentarlo a los 10 minutos, sin esperar la hora.

**Google Maps por niveles (2026-10-20):** el mensaje cambia según la nota y las reseñas de Google Maps.
- **Le va bien** (4★ o más y 100 reseñas o más): ver abajo.
- **Bien encaminado** (4★ o más y entre 20 y 99 reseñas): se le reconoce la buena nota y se le ofrece crecer en reseñas; esos clientes contentos vuelven y traen a otros.
- **Nota baja** (menos de 4★): no se menciona la calificación; el QA lo controla.
- **Le falta** (menos de 20 reseñas): visibilidad en Maps, como antes.

Se retiraron 7 mensajes de negocios bien encaminados para redactarlos de nuevo.

**A quien ya le va bien en Google Maps no se le vende Google Maps (2026-10-20):** con 4 estrellas o más y 100 reseñas o más (lo que escribe la importación de Google Maps en las notas), la ficha lo dice.
- **Estratega:** el ángulo pasa a ser que su página haga que quien lo encuentra vea la carta, las fotos, el horario y cómo llegar, y termine yendo o pidiendo.
- **Datos de mercado:** no se cita el del perfil de Google Maps.
- **QA:** rechaza el mensaje si igual le ofrece su perfil de Google Maps o «visible en Google».
- **Ya redactados:** se retiraron 4 (La Dolce Vita, Moka, Sexto Sentido y Frida Bistro) para redactarlos de nuevo. El caso salió de La Dolce Vita: el mensaje le decía «tienes 4,5 con 539 reseñas» y le ofrecía «tu negocio bien configurado en Google Maps».

**Canal y cupos de Groq (2026-10-20):**
- **Canal:** correo → **Instagram** → WhatsApp. El WhatsApp de Google Maps suele ser la línea de pedidos, que atiende un empleado; va de último. Las cuentas de Meta (`instagram.com/whatsapp`…) ya no cuentan como el Instagram de un negocio.
- **Groq:**
  - Las llamadas a una misma key y modelo hacen **fila**, y antes de cada una se mira cuántos tokens quedan en el minuto (Groq lo informa en cada respuesta).
  - Un **429 por minuto** se espera y se reintenta.
  - Un **429 por día** aparta esa key para ese modelo hasta la hora que da Groq.
  - Si no queda ninguna, el piloto automático pone en pausa los pasos que usan Groq y sigue buscando negocios; la barra muestra hasta qué hora. Lo que quedó a medias se reintenta en la siguiente vuelta.

**Piloto automático (2026-10-20):** con PrisBots encendido (`npm run dev`), los agentes trabajan solos.
- **Cuándo:** la primera vuelta es 2 minutos después de encender y luego una cada hora, entre las 7:00 y las 21:00 de Colombia.
- **Qué hace cada vuelta:**
  1. investiga los negocios pendientes;
  2. busca negocios nuevos si hace falta reserva, y los investiga;
  3. prioriza;
  4. retira los mensajes sin enviar redactados con una versión anterior de la guía;
  5. redacta los mensajes del día, incluidos los toques con propuesta y las respuestas con precio.
- **Tú** solo entras a **«Para enviar»**, que ahora es la pestaña que abre la app.
- **Barra de arriba:** tiene el interruptor, «Correr ahora» (también fuera de horario) y el resultado de cada paso de la última vuelta.
- **Límites:** los cupos de siempre (importación diaria, correos por calentamiento, mensajes asistidos) siguen mandando, así que no se gasta más de lo configurado. Si apagas el piloto, cada etapa vuelve a esperar su botón.

**Fase 7b terminada (bot prospector: investigar, filtrar y clasificar):** en Prospección, «Investigar» procesa los negocios que importó el bot, de 10 en 10 por defecto:
1. **Investigador:** analiza su enlace con «Investigar» del CRM (Drive, Linktree, redes, plataformas y búsqueda de redes en internet) y copia a la ficha los datos encontrados. Nunca pisa lo que ya tiene; de lo que salió de buscar en internet, solo copia lo que lleva el nombre del negocio.
2. **Filtro:**
   - Con reglas, descarta en el CRM con su motivo: cadenas y franquicias (Juan Valdez, Tostao…), webs propias en buen estado y negocios sin ningún contacto.
   - Con el modelo local (Ollama, sin keys), decide si es del rubro. Si no está seguro, el negocio va a **Dudosos**.
3. **Analista** (Groq, key A): escribe la investigación como un operador, solo con hechos de la ficha. **Supervisor** (otra familia, key B) más controles en código: nada de enlaces inventados, de «no aparece en Google» (salió de Google Maps), de «solo» ni de una web que no existe. Hasta 3 intentos; si no pasa, va a Dudosos.
4. **Registro:** guarda la investigación y pasa el negocio a **«Listo para contactar»**, de donde lo toma el flujo de siempre.

**Dudosos:** si no haces nada, no se contactan. Puedes «Seguir de todos modos» (se investiga sin el filtro) o «Descartar». Cada decisión queda en `prospect_lead` (migración 8) con sus pasos.

**Fase 7a terminada (bot prospector: buscar e importar):** la pestaña **Prospección** busca negocios en Google Maps con Prospectar del CRM y los importa a nombre del bot, como hacía un operador.
- **Qué busca:** los tipos de negocio y las zonas de «Qué buscar». Por defecto, cafeterías, panaderías, restaurantes, heladerías y comidas rápidas en Cúcuta y 18 barrios y municipios cercanos. Cada tipo se busca en la ciudad entera y en cada zona, siempre con la ciudad y el departamento («Los Caobos, Cúcuta, Norte de Santander»).
- **Qué salta:** lo que el equipo buscó en el último mes (según el historial del CRM), lo que ya está en el CRM, lo marcado «no interesa» y los negocios cerrados. Lo agotado vuelve a la cola pasados 30 días.
- **Cupos:** importa como mucho 30 al día y hace 4 búsquedas por tanda. Las de caché no gastan cuota, y se dejan 50 de la cuota mensual de Places para buscar a mano. No busca si el bot ya tiene 40 negocios sin investigar: no conviene prospectar más de lo que se puede contactar.
- **Registro:** cada página buscada queda en `prospect_search` (migración 7) con lo importado y lo saltado por motivo.
- **Siguiente fase (7b):** investigar, filtrar (cadenas, fuera del rubro, dudosos), clasificar con IA y dejar en «Listo para contactar».

**Correo con marca y copiar imagen (2026-10-18):**
- Los correos llevan una franja violeta arriba y una firma con el ícono de Prismond y enlaces a la web y a WhatsApp; el cuerpo sigue en texto limpio. La prueba llegó a la bandeja principal de Hotmail.
- En «Para enviar», la imagen de la propuesta tiene **«Copiar imagen»**, para pegarla con Ctrl+V en el chat de Instagram o WhatsApp Web.
- **La fase 6 (APIs de Meta) queda aplazada:** el canal asistido ya deja el texto y la imagen listos para copiar y pegar.

**Paquetes y precios (2026-10-18):** **Presencia Digital** cuesta **$1.500.000 en pago único**. Incluye la página con botón de WhatsApp, Google Maps con estrategia de reseñas, el primer mes de redes, el plan de marketing y la dirección web y el alojamiento listos para el primer año (los paga el cliente). La oferta: con 3 meses del plan mensual de redes por adelantado, todo queda en $1.550.000; después, el plan cuesta $150.000 al mes. **Ventas en Línea** pasa a llamarse **Tienda en Línea** (mismo id) y suma la carga de hasta 50 productos, las pasarelas colombianas y la factura electrónica opcional; su precio se define en la consulta. La propuesta con precio muestra «Pago único» y la oferta del paquete (campo `ofertaPropuesta`, que nunca llega a los agentes).

**Fase 5b terminada:** cuando un negocio responde **con interés o con una pregunta** (lo clasifica el modelo local en el correo o lo registras tú en el chat), queda **«Por responder»** y «Redactar mensajes» le escribe la respuesta antes que nada:
- responde lo que preguntó con lo que sabemos (la ficha y el paquete); lo demás lo resuelve un ingeniero en la consulta;
- presenta la **propuesta con la inversión**: por correo va el **PDF adjunto**, en el mismo hilo de su respuesta; por WhatsApp e Instagram, la **imagen**, que descargas y envías junto al mensaje;
- invita a agendar la consulta inicial gratis, sin escribir precios en el texto y sin la salida amable (ya nos escribió).

La guía está en `contenido/respuesta.md` y pasa por los mismos controles y supervisores. En «Para enviar» se ve lo que nos respondió. Las respuestas por correo no gastan el cupo de calentamiento. Si responde antes de que salga un toque, ese toque se retira. Al enviarla, en el CRM queda la interacción y un seguimiento a 2 días para confirmar la consulta. A partir de ahí la conversación es tuya: no hay más toques.

**Fase 5a terminada:** el **toque del día 7** pasa a ser una **propuesta a su medida, sin precio**:
- por correo, la propuesta va escrita en el cuerpo, sin adjuntos;
- por WhatsApp e Instagram, el mensaje va con una **imagen de la propuesta** (1080×1350) que se ve y se descarga en «Para enviar». La imagen lleva el logo de Prismond, lo que vimos en su negocio, el paquete con sus beneficios, el dato de mercado con su fuente y la consulta inicial gratis. Lleva también el **logo del negocio**: se busca en su web («Buscar logo en su web») o lo subes tú (PNG o JPG); si no hay, quedan sus iniciales.

La imagen y el **PDF** de la propuesta (A4, con «Qué recibes» y la inversión) se arman en código con la estrategia del primer mensaje y el paquete, sin gastar keys. El precio sale de la ficha del paquete; mientras no esté definido, dice «La inversión se define contigo en la consulta inicial gratis». El PDF con precio se usará en la fase 5b, al responder a quien muestre interés. Los logos se guardan en `data/logos/`.

**Fase 4b terminada:** si un negocio no responde, PrisBots le escribe **3 toques más**: el **día 3** (recordatorio breve), el **día 7** (una idea concreta para su negocio) y el **día 14** (despedida amable). Los días cuentan en calendario de Colombia desde el primer mensaje. Cada 30 minutos se mira a quién le toca, y «Redactar mensajes» escribe primero esos toques, con la guía `contenido/seguimiento.md`:
- reutilizan la estrategia y el paquete del primer mensaje, así que no se gasta el estratega;
- pasan por los mismos controles y supervisores, con límites de palabras más cortos; la despedida no lleva llamada a la acción;
- por correo, van **en el mismo hilo** («Re: …», con `In-Reply-To` y `References`); por WhatsApp e Instagram, en el mismo chat;
- en el CRM, cada toque queda como interacción.
La secuencia se detiene en cuanto responde, pide la baja o el correo rebota. Una semana después del toque 3 sin respuesta, el negocio queda «Sin respuesta» y en el CRM se deja una nota; descartarlo lo decides tú.

**Fase 4a:** cada 5 minutos (y con «Revisar ahora») se lee el buzón de Prismond por **IMAP**, solo en lectura y solo desde el primer correo enviado. Cada correo nuevo se empareja con el envío al que responde (por el hilo o por el remitente):
- **Rebotes:** el correo no existe. Se excluye, el negocio queda «Correo rebotó» y en el CRM se deja una nota y un seguimiento para conseguir otro contacto.
- **Respuestas automáticas** (fuera de oficina): se ignoran y la secuencia sigue.
- **Respuestas reales:** se quita el texto citado y las clasifica un **modelo local** (Ollama `qwen3:8b`; no gasta keys de Groq) como le interesa, pregunta, más adelante, no le interesa, pidió la baja u otra cosa:
  - *le interesa* o *pregunta*: el CRM pasa a **Respondió** con un seguimiento para **hoy**;
  - *más adelante*: un seguimiento en la fecha que dijo (o en 30 días);
  - *no le interesa*: se descarta en el CRM con la nota;
  - *pidió la baja*: además entra en la **lista de exclusión** y nunca se le vuelve a escribir.
Lo que el modelo no pueda clasificar queda en «Para revisar». Las respuestas de WhatsApp e Instagram las registras tú con **«Registrar respuesta»** en «Para enviar». El receptor excluye siempre a quien está en la lista de exclusión.

**Fase 3:** envío real de correos por el SMTP de Hostinger. En «Para enviar», **«Programar envío»** pone el correo en cola y sale solo en el próximo hueco válido: **lunes a viernes de 8:00 a 17:00 (Colombia)**, con **4–15 minutos al azar** entre correos y sin pasar el **cupo del día**, que sigue el calendario de calentamiento desde el primer correo real. Se puede cancelar mientras está programado. El correo es HTML ligero con versión de texto: el cuerpo en texto limpio, una franja de color y una firma con el ícono de Prismond (alojado en prismond.com, no adjunto) y enlaces a la web y a WhatsApp. Sin píxeles de seguimiento y con la cabecera `List-Unsubscribe`. Al salir, el bot lo registra en el CRM como en el canal asistido; si el CRM falla, el mensaje queda enviado y pendiente de registro (con «Reintentar»), nunca vuelve a la bandeja. **Estado** comprueba el buzón (sin enviar nada) y el SPF, DKIM y DMARC del dominio, y **Ajustes** permite enviarte un correo de prueba. En **modo simulación** no sale ningún correo.

**Fase 2b:** la pestaña **Para enviar** redacta un mensaje para cada negocio seleccionado hoy y solo muestra los que aprueban los dos supervisores. Cada mensaje pasa por:
- **estratega** (paquete, ángulo, observaciones y dato de mercado) y **redactor** (correo o chat), ambos `openai/gpt-oss-120b` con la key A;
- **corrector** local (Ollama `qwen3:14b`, con `qwen3:8b` de respaldo);
- **QA** en código: longitud, líneas, jerga técnica, «solo», mezcla de tú y ustedes, llamada a la acción, enlaces, precios y salida amable;
- **verificador de hechos** (`qwen/qwen3.8-27b`, key C): lo que se dice del negocio sale de la ficha y las cifras, de `contenido/datos-de-mercado.md`;
- **supervisor comercial** (`gpt-oss-120b`, key B) y **de marca y riesgo** (`qwen3.8-27b`, key C), con 13 puntos: se aprueba si todos tienen 4 o más.

Hay hasta 4 intentos; el redactor recibe todos los errores anteriores. Si no se aprueba, el negocio queda **aplazado** al final de la cola. En WhatsApp, «Abrir WhatsApp con el mensaje» abre el chat con el texto escrito; en Instagram y en el correo, se copia. Al pulsar **«Ya lo envié»**, el bot toma el negocio en el CRM, lo pasa a Contactado, guarda el mensaje como interacción y crea el seguimiento del día 3. La guía de los mensajes (`contenido/mensaje.md`) y los datos con fuente (`contenido/datos-de-mercado.md`) se editan sin reiniciar. El priorizador no selecciona negocios con probabilidad de respuesta por debajo de 40 (configurable).

**Fase 2a:** la pestaña **Priorización** elige el canal de cada negocio (correo si lo tiene; si no, WhatsApp asistido si hay un móvil; si no, Instagram asistido) y lo puntúan dos analistas de familias distintas: el de **valor** (`openai/gpt-oss-120b`, key A) y el de **respuesta** (`qwen/qwen3.8-27b`, key B). La prioridad pondera ambas (60 % respuesta por defecto) y entran hoy los mejores hasta llenar dos cupos: correos según la semana de calentamiento y mensajes asistidos al día. Las puntuaciones se reutilizan 7 días si la ficha no cambia. Los paquetes viven en `paquetes/*.md` y el estado de cada negocio, el registro de eventos y cada llamada a un LLM (tokens incluidos), en `data/prisbots.db` (SQLite de Node).

**Fase 1.5:** el **buscador de correo** busca el correo de los negocios del carril «Sin correo»: primero en su web (página de inicio y de contacto), y si no, con **Brave Search** (hasta 3 búsquedas: por nombre y ciudad, y por el usuario de Instagram), leyendo los fragmentos de los resultados (incluidas las biografías de redes sociales) y abriendo hasta 3 páginas que no sean redes. Un modelo de Groq (`openai/gpt-oss-120b`) decide qué correo es de verdad del negocio, se comprueba que su dominio reciba correo (registro MX) y, si la confianza es alta o media, se guarda en el CRM con una interacción que deja la fuente. Funciona en segundo plano desde la pestaña Negocios y recuerda cada resultado para no gastar búsquedas repetidas.

**Fase 1:** el **receptor** lee del CRM todos los negocios en «Listo para contactar», arma la ficha de cada uno y los separa en tres carriles: **Listo** (Colombia, con investigación y correo válido), **Sin correo** y **Excluido** (fuera de Colombia, sin investigación o ya contactado). La pestaña **Negocios** muestra los carriles, la ficha en Markdown de cada negocio y el lote en TOON que recibirán los analizadores, con su ahorro frente a JSON.

Fase 0: pantalla de **Ajustes** (CRM, keys de Groq, Ollama y modo simulación), inicio de sesión del bot con lista blanca de endpoints y pantalla de **Estado**.

| Fase | Estado |
|---|---|
| 0 · Esqueleto, ajustes y conexiones | ✅ |
| 1 · Receptor y vista de solo lectura (TOON/MD) | ✅ |
| 1.5 · Buscador de correo (web propia + Brave Search) | ✅ |
| 2a · Paquetes, analistas, priorizador y canal | ✅ |
| 2b · Estratega, redactor, controles, supervisores y bandeja (correo + asistido) | ✅ |
| 3 · Dominio y envío real con tu clic | ✅ |
| 4a · Respuestas: IMAP, rebotes, clasificación local y exclusión | ✅ |
| 4b · Secuencia de toques (días 3, 7 y 14) en el mismo hilo | ✅ |
| 5a · Propuesta: imagen, PDF, logos y refresco del día 7 | ✅ |
| 5b · Respuesta con propuesta y precio (PDF o imagen) | ✅ |
| 6 · APIs de Meta (Instagram y WhatsApp) | Aplazada |
| 7a · Bot prospector: buscar e importar | ✅ |
| 7b · Bot prospector: investigar, filtrar y clasificar | ✅ |
| 7c · Bot prospector: panel y aprendizaje | — |

## Puesta en marcha

### 1. Crear el usuario del bot en el CRM
El bot entra al CRM como un usuario más, para que en el CRM se vea qué negocios lleva él. En Prismond CRM → **Usuarios** → **Nuevo usuario**:
- Nombre: `PrisBot`
- Correo: `bot@prismond.com` (no tiene que existir como buzón; solo se usa para iniciar sesión)
- Rol: **Administrador**
- Contraseña: una larga y única, que solo use el bot

### 2. Arrancar
```bash
npm install
npm run dev
```
Abre http://127.0.0.1:5180.

### 3. Configurar en **Ajustes**
- **Prismond CRM:** URL de la **API** (`https://prismond-crm-675530218344.us-east1.run.app`, no la de Vercel), correo y contraseña del bot.
- **Groq:** las keys A, B y C.
- **Brave Search:** la API key (ver «Cómo sacar la key de Brave Search» abajo).
- **Ollama:** la URL (por defecto `http://127.0.0.1:11434`).
- **Cupos y prioridad:** correos al día por semana de calentamiento, mensajes asistidos al día y peso de la respuesta.
- **Modo simulación:** déjalo activado hasta la fase 3.

Después, en **Estado**, cada conexión debe aparecer como «Conectado».

## Configurar el correo de Prismond (Hostinger)

El dominio **prismond.com ya está bien configurado** (comprobado el 2026-10-17): SPF incluye a Hostinger, DKIM está activo (`hostingermail-a`) y hay DMARC (`p=none`). Solo falta conectar el buzón:

1. Entra en **hPanel** de Hostinger → **Correos** → **Cuentas de correo** → `contact@prismond.com`. Si no recuerdas la contraseña, cámbiala ahí.
2. En PrisBots → **Ajustes** → **Correo de Prismond (Hostinger)**:
   - Servidor SMTP: `smtp.hostinger.com` · Puerto: `465`
   - Correo remitente: `contact@prismond.com`
   - Contraseña del buzón: la del paso 1
   - Nombre del remitente: `Equipo Prismond`
   - Servidor IMAP: `imap.hostinger.com` (puerto 993; mismo buzón y contraseña), para leer las respuestas
   Pulsa **Guardar ajustes**.
3. En **Estado**, «Correo saliente (SMTP)» debe salir «Conectado», y SPF, DKIM y DMARC también.
4. En **Ajustes**, usa **«Enviar prueba»** con un Gmail u Outlook tuyo. Comprueba que llega a la **bandeja de entrada** y no a spam ni a Promociones. Para una nota de 0 a 10 de la entrega, envía la prueba a la dirección que te da https://www.mail-tester.com.
5. Pon el número de WhatsApp de Prismond en el CRM (**Configuración → Empresa → Teléfono**): sale en la firma de los correos.
6. Cuando todo esté bien, desactiva el **modo simulación** en Ajustes y programa los primeros correos.

**Calentamiento:** la primera semana sale como mucho el cupo de la semana 1 (10 al día por defecto), y sube por semanas según Ajustes. Si ves rebotes o quejas, baja el cupo.
**Más adelante (2–4 semanas sin problemas):** en el DNS de Hostinger, cambia el DMARC de `p=none` a `p=quarantine`; eso protege el dominio de suplantaciones.
**Límite del plan:** revisa en hPanel cuántos correos al día permite tu plan de Hostinger; el cupo de PrisBots debe quedar por debajo.

## Cómo sacar la key de Brave Search

1. Entra en https://api-dashboard.search.brave.com y crea una cuenta (correo y contraseña).
2. Ve a **Plans** (Planes) y elige el plan gratuito de **Search** (unas 2.000 consultas al mes, 1 por segundo). Brave puede pedir una tarjeta para verificar la cuenta aunque el plan sea gratis; no cobra mientras no cambies de plan.
3. Ve a **API Keys** → **Add API key**, ponle un nombre (por ejemplo, `PrisBots`) y elige la suscripción gratuita.
4. Copia la key.
5. En PrisBots → **Ajustes** → **Brave Search**, pégala y pulsa **Guardar ajustes**.
6. En **Estado**, «Brave Search» debe salir «Conectado» (esa comprobación gasta 1 consulta y se repite como mucho cada 10 minutos).

Cada negocio sin web propia gasta hasta 3 consultas: con 2.000 al mes alcanza para unos 600 negocios.

## Comandos

| Comando | Qué hace |
|---|---|
| `npm run dev` | Servidor (http://127.0.0.1:4500) e interfaz (http://127.0.0.1:5180) con recarga automática |
| `npm run typecheck` | Comprobación de tipos de servidor e interfaz |
| `npm run lint` | oxlint |
| `npm test` | Pruebas del servidor (`node:test`) |
| `npm run build` | Compila ambos |

El puerto del servidor se puede cambiar con la variable `PRISBOTS_PORT` (y el proxy en `web/vite.config.ts`).

## Estructura

```
PrisBots/
  AGENTS.md              reglas para los agentes de código (OpenCode, Claude Code): léelo antes de tocar nada
  DISENO.md              diseño completo (agentes, flujo, límites, fases) y todas las decisiones con fecha
  docs/tareas/           tareas pendientes (una por archivo) y sus entregas (ENTREGA-*.md)
  paquetes/              un archivo por paquete (cabecera YAML + qué incluye) y condiciones.yaml; se editan en la pestaña «Paquetes» o a mano, sin reiniciar
  contenido/marca/       logo de Prismond para la imagen y el PDF
  contenido/             mensaje.md (primer mensaje), seguimiento.md (toques), respuesta.md (respuesta con propuesta) , datos-de-mercado.md (cifras con fuente) y consulta.md (guía de la consulta inicial)
  data/settings.json     ajustes y secretos (se crea al guardar; fuera de git)
  server/src/
    settings/            almacén de ajustes
    crm/                 cliente del CRM: login, renovación del token y lista blanca de endpoints
    checks/              comprobación de CRM, Groq y Ollama
    intake/              receptor: lee la cola del CRM, arma la ficha (dossier) y clasifica en carriles
    format/              lote en TOON y ficha en Markdown (sin correos ni teléfonos)
    emailFinder/            buscador de correo: extracción de correos, descarga segura de páginas, verificación y trabajo en segundo plano
    search/              cliente de Brave Search (1 consulta por segundo)
    llm/                 cliente de Groq con JSON validado; groqLimits.ts: fila por key y modelo, ritmo por minuto y keys sin cupo del día
    config/models.ts     modelo de cada agente
    db/                  SQLite: estado de cada negocio, eventos y llamadas a LLM (migraciones en database.ts)
    packages/            lectura y edición de paquetes/*.md y de las condiciones
    agents/analysts.ts   analistas de valor y de respuesta
    prioritization/      reglas (canal, prioridad, cupos) y trabajo en segundo plano
    jobs/                trabajo en segundo plano con progreso (buscador, priorizador y redacción)
    content/             lectura de la guía, los datos de mercado y la firma
    agents/              redactor (primer mensaje con su enfoque, toques y respuestas), corrector local, QA en código y revisor
    composition/         orquestación de la redacción (hasta 2 intentos), retiro por versión de la guía y destinatario de cada mensaje
    execution/           «Ya lo envié»: registro en el CRM y seguimiento del día 3 (con reintento si el CRM falla)
    mail/                SMTP (Nodemailer), correo en texto + HTML ligero y comprobación de SPF/DKIM/DMARC
    sending/             reglas de envío (horario, separación, cupo, calentamiento) y programador de correos
    replies/             lector IMAP, rebotes, respuestas automáticas, clasificador local y acciones en el CRM
    sequence/            secuencia de toques (días 3, 7 y 14) y cierre sin respuesta
    proposal/            propuesta: contenido, imagen (Satori + resvg), PDF (PDFKit), logos de los negocios y tarjeta del primer mensaje (card.ts)
    consultation/        «Preparar consulta»: la guía de contenido/consulta.md para su paquete, con lo que ya sabemos
    demos/               demos con prismond-kit + OpenCode: brief (DEMO.md), colores del logo y trabajo en segundo plano
    autopilot/           piloto automático: encadena prospección, investigación, priorización y redacción cada hora
    prospecting/         bot prospector: planificador y búsqueda en Prospectar (7a); investigación, filtro, ficha para la IA, controles y registro (7b)
    routes/              GET /api/packages · PUT /api/packages/{id} · PUT /api/packages/terms · GET /api/access · POST /api/access/unlock · POST /api/access/lock · GET /api/operator/drafts · POST /api/operator/drafts/{id}/sent · POST /api/outbox/resume-cold-emails · GET /api/outbox/operator.html · POST /api/outbox/redraft-all · POST /api/outbox/sent-batch · GET /api/proposal/drafts/{id}/card · GET /api/consultation · GET /api/consultation/{leadId} · GET y POST /api/demos · GET /api/demos/colors/{leadId} · GET /api/status · GET y PUT /api/settings · GET /api/intake · GET /api/email-finder · POST /api/email-finder/run · GET /api/prioritization · POST /api/prioritization/run · GET /api/outbox · POST /api/outbox/compose · POST /api/outbox/{id}/sent · POST /api/outbox/{id}/send · POST /api/outbox/{id}/cancel · POST /api/outbox/{id}/crm-retry · POST /api/outbox/{id}/redraft · POST /api/outbox/{id}/discard · POST /api/mail/test · GET /api/replies · POST /api/replies/check · POST /api/replies/manual · POST /api/replies/{id}/classify · GET /api/proposal/drafts/{id}/image · GET /api/proposal/drafts/{id}/pdf · GET y POST /api/proposal/logos/{leadId} · POST /api/proposal/logos/{leadId}/auto · POST /api/proposal/logos/{leadId}/remove · GET /api/prospecting · POST /api/prospecting/run · POST /api/prospecting/investigate · POST /api/prospecting/doubts/{leadId}/continue · POST /api/prospecting/doubts/{leadId}/discard · GET /api/autopilot · POST /api/autopilot/run
    localOnly.ts         solo acepta peticiones de la propia interfaz local
    index.ts             servidor Hono, solo en 127.0.0.1 (la operadora llega por Vite)
    access/              red permitida (este equipo y Tailscale) y PIN de la operadora
  web/src/
    features/autopilot/  barra del piloto automático (interruptor, «Correr ahora», última vuelta)
    features/prospecting/ pestaña Prospección (qué buscar, registro, investigación y Dudosos)
    features/intake/     pestaña Negocios (carriles, fichas y lote TOON)
    features/emailFinder/ tarjeta del buscador de correo
    features/prioritization/ pestaña Priorización
    features/outbox/     pestaña Para enviar (tarjeta, logo, tanda enviada y PDF del operador)
    features/consultation/ «Preparar consulta» en Respuestas
    features/demos/      pestaña Demos
    components/SimpleMarkdown.tsx lo justo de Markdown para mostrar las guías de contenido/
    features/replies/    pestaña Respuestas y formulario para registrar respuestas a mano
    components/JobProgress.tsx progreso de los trabajos en segundo plano
    features/status/     pantalla de Estado
    features/settings/   pantalla de Ajustes
    lib/api.ts           cliente HTTP del servidor local
    theme.ts             mismos colores que Prismond CRM
```

## Seguridad

- El servidor solo escucha en `127.0.0.1` y rechaza las peticiones que no vengan de la propia interfaz (`localOnly.ts`). Así, una web abierta en el navegador no puede leer ni cambiar los ajustes.
- La interfaz (Vite) también atiende por Tailscale, solo a IPs 100.64.0.0/10: le escribe a la API la IP real de quien pide (`x-prisbots-client`, pisando la del navegador). Desde Tailscale solo se llega a lo de la operadora y con PIN; la cookie (HttpOnly, SameSite=Strict, 30 días) cambia si cambias el PIN, y 5 fallos bloquean esa IP 15 minutos.
- Los secretos se guardan en `data/settings.json`, en texto plano y solo en este equipo. La interfaz nunca los recibe completos: solo ve si están configurados y los 4 últimos caracteres de cada key.
- El buscador solo usa correos **publicados** (nunca los adivina), no abre páginas de redes sociales y no descarga nada de direcciones de la red local. Lo que encuentra se guarda en `data/email-finder.json`.
- Las fichas y el lote que verán los agentes (y que saldrán hacia Groq) no llevan correos ni teléfonos: solo si el correo es personal o genérico y si hay WhatsApp.
- El bot es ADMIN en el CRM, pero `server/src/crm/allowlist.ts` limita qué puede llamar. Ningún `DELETE`.
