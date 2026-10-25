# Tarea: tarjeta con el logo del negocio en el primer mensaje por chat

**Fecha:** 2026-10-25 · **Repositorio:** PrisBots · Lee antes `AGENTS.md` completo.

## 1. La idea

El dueño propuso que el primer mensaje lleve una imagen sencilla y bonita con el logo del negocio que contactamos. Llama la atención y muestra que el mensaje no es masivo. Se acordaron estas condiciones (DISENO.md §17 novodecies):

- **Solo en Instagram y WhatsApp.** **Nunca en el primer correo:** las imágenes empeoran la entrega y lo mandan a spam (DISENO.md §17 ter: correos sin imágenes).
- **Solo cuando hay logo de verdad** (subido a mano o sacado de su web con `proposal/logos.ts`). Con las iniciales pierde el efecto: sin logo, no hay tarjeta y el mensaje va como hoy.
- **Que no parezca el diseño de su web** (DISENO.md §17 sexies: podrían copiarlo o recrearlo con una IA). Es una tarjeta, no una maqueta.
- **No llama a ningún LLM:** el texto de la tarjeta sale de la estrategia que ya se guardó con el mensaje.

## 2. Qué hay que hacer

1. **La tarjeta** (`server/src/proposal/`, reutilizando Satori + resvg como `image.ts`):
   - formato cuadrado de 1080 × 1080, que se ve bien en el chat;
   - arriba, el logo del negocio, grande y centrado;
   - debajo, «Así podría verse **{Nombre}** en internet»;
   - después, 3 beneficios cortos, sacados de «Beneficios» del paquete o del beneficio de la estrategia;
   - abajo, la marca Prismond, pequeña;
   - colores de `proposal/brand.ts`, mucho aire, sin precios.
2. **La ruta** `GET /api/proposal/drafts/{id}/card`: devuelve el PNG, o 404 si no hay logo o el canal es correo.
3. **«Para enviar»:** en los mensajes por chat con tarjeta, mostrar la miniatura y el botón «Copiar imagen» (como `ProposalImage.tsx`), con `aria-label`. Indicar el orden de envío: primero la imagen y después el texto.
4. **Registro:** guardar en el mensaje si llevó tarjeta, para que la fase 7c pueda comparar la tasa de respuesta con tarjeta y sin ella.

## 3. Criterios de aceptación

- [ ] Pruebas:
  - sin logo → sin tarjeta;
  - correo → sin tarjeta;
  - chat con logo → tarjeta;
  - el texto de la tarjeta no lleva cifras ni precios.
- [ ] La tarjeta revisada a ojo con 2 negocios reales que tengan logo. Pega las imágenes, o su ruta, en la entrega.
- [ ] No gasta tokens de Groq.
- [ ] Definición de «terminado» de `AGENTS.md` §10 y entrega en `docs/tareas/ENTREGA-imagen-con-logo.md`.

## 4. Fuera de alcance

- Buscar logos en Instagram o Facebook: no se descarga nada de redes (README, «Seguridad»).
- Enviar la imagen por API: el canal asistido sigue siendo copiar y pegar.
