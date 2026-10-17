# PrisBots

Equipo de agentes **local** de Prismond: toma los negocios investigados en Prismond CRM, elige el paquete, redacta, supervisa, envía y hace el seguimiento. El diseño completo está en [DISENO.md](DISENO.md).

## Estado actual

**Fase 2b terminada:** la pestaña **Para enviar** redacta un mensaje para cada negocio seleccionado hoy y solo muestra los que aprueban los dos supervisores. Cada mensaje pasa por:
- **estratega** (paquete, ángulo, observaciones y dato de mercado) y **redactor** (correo o chat), ambos `openai/gpt-oss-120b` con la key A;
- **corrector** local (Ollama `qwen3:14b`, con `qwen3:8b` de respaldo);
- **QA** en código: longitud, líneas, jerga técnica, «solo», mezcla de tú y ustedes, llamada a la acción, enlaces, precios y salida amable;
- **verificador de hechos** (`qwen/qwen3.8-27b`, key C): lo que se dice del negocio sale de la ficha y las cifras, de `contenido/datos-de-mercado.md`;
- **supervisor comercial** (`gpt-oss-120b`, key B) y **de marca y riesgo** (`qwen3.8-27b`, key C), con 12 puntos: se aprueba si todos tienen 4 o más.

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
| 3 · Dominio y envío real con tu clic | — |
| 4 · Seguimiento (IMAP) | — |
| 5 · Plantillas de correo y PDF | — |
| 6 · WhatsApp | — |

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
  DISENO.md              diseño completo (agentes, flujo, límites, fases)
  paquetes/              un archivo por paquete (cabecera YAML + qué incluye); edítalos sin reiniciar
  contenido/             mensaje.md (guía de los mensajes) y datos-de-mercado.md (cifras con fuente)
  data/settings.json     ajustes y secretos (se crea al guardar; fuera de git)
  server/src/
    settings/            almacén de ajustes
    crm/                 cliente del CRM: login, renovación del token y lista blanca de endpoints
    checks/              comprobación de CRM, Groq y Ollama
    intake/              receptor: lee la cola del CRM, arma la ficha (dossier) y clasifica en carriles
    format/              lote en TOON y ficha en Markdown (sin correos ni teléfonos)
    emailFinder/            buscador de correo: extracción de correos, descarga segura de páginas, verificación y trabajo en segundo plano
    search/              cliente de Brave Search (1 consulta por segundo)
    llm/                 cliente de Groq con JSON validado y cambio de key si una agota su cupo
    config/models.ts     modelo de cada agente
    db/                  SQLite: estado de cada negocio, eventos y llamadas a LLM (migraciones en database.ts)
    packages/            lectura de paquetes/*.md
    agents/analysts.ts   analistas de valor y de respuesta
    prioritization/      reglas (canal, prioridad, cupos) y trabajo en segundo plano
    jobs/                trabajo en segundo plano con progreso (buscador, priorizador y redacción)
    content/             lectura de la guía, los datos de mercado y la firma
    agents/              estratega, redactor, corrector, QA, verificador de hechos y supervisores
    composition/         orquestación de la redacción (hasta 4 intentos) y destinatario de cada mensaje
    execution/           «Ya lo envié»: registro en el CRM y seguimiento del día 3
    routes/              GET /api/status · GET y PUT /api/settings · GET /api/intake · GET /api/email-finder · POST /api/email-finder/run · GET /api/prioritization · POST /api/prioritization/run · GET /api/outbox · POST /api/outbox/compose · POST /api/outbox/{id}/sent · POST /api/outbox/{id}/discard
    localOnly.ts         solo acepta peticiones de la propia interfaz local
    index.ts             servidor Hono, solo en 127.0.0.1
  web/src/
    features/intake/     pestaña Negocios (carriles, fichas y lote TOON)
    features/emailFinder/ tarjeta del buscador de correo
    features/prioritization/ pestaña Priorización
    features/outbox/     pestaña Para enviar
    components/JobProgress.tsx progreso de los trabajos en segundo plano
    features/status/     pantalla de Estado
    features/settings/   pantalla de Ajustes
    lib/api.ts           cliente HTTP del servidor local
    theme.ts             mismos colores que Prismond CRM
```

## Seguridad

- El servidor solo escucha en `127.0.0.1` y rechaza las peticiones que no vengan de la propia interfaz (`localOnly.ts`). Así, una web abierta en el navegador no puede leer ni cambiar los ajustes.
- Los secretos se guardan en `data/settings.json`, en texto plano y solo en este equipo. La interfaz nunca los recibe completos: solo ve si están configurados y los 4 últimos caracteres de cada key.
- El buscador solo usa correos **publicados** (nunca los adivina), no abre páginas de redes sociales y no descarga nada de direcciones de la red local. Lo que encuentra se guarda en `data/email-finder.json`.
- Las fichas y el lote que verán los agentes (y que saldrán hacia Groq) no llevan correos ni teléfonos: solo si el correo es personal o genérico y si hay WhatsApp.
- El bot es ADMIN en el CRM, pero `server/src/crm/allowlist.ts` limita qué puede llamar. Ningún `DELETE`.
