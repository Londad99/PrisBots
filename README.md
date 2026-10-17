# PrisBots

Equipo de agentes **local** de Prismond: toma los negocios investigados en Prismond CRM, elige el paquete, redacta, supervisa, envía y hace el seguimiento. El diseño completo está en [DISENO.md](DISENO.md).

## Estado actual

**Fase 1 terminada:** el **receptor** lee del CRM todos los negocios en «Listo para contactar», arma la ficha de cada uno y los separa en tres carriles: **Listo** (Colombia, con investigación y correo válido), **Sin correo** y **Excluido** (fuera de Colombia, sin investigación o ya contactado). La pestaña **Negocios** muestra los carriles, la ficha en Markdown de cada negocio y el lote en TOON que recibirán los analizadores, con su ahorro frente a JSON.

Fase 0: pantalla de **Ajustes** (CRM, keys de Groq, Ollama y modo simulación), inicio de sesión del bot con lista blanca de endpoints y pantalla de **Estado**.

| Fase | Estado |
|---|---|
| 0 · Esqueleto, ajustes y conexiones | ✅ |
| 1 · Receptor y vista de solo lectura (TOON/MD) | ✅ |
| 2 · Paquetes, agentes y supervisión (simulación) | ⏳ |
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
- **Ollama:** la URL (por defecto `http://127.0.0.1:11434`).
- **Modo simulación:** déjalo activado hasta la fase 3.

Después, en **Estado**, cada conexión debe aparecer como «Conectado».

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
  data/settings.json     ajustes y secretos (se crea al guardar; fuera de git)
  server/src/
    settings/            almacén de ajustes
    crm/                 cliente del CRM: login, renovación del token y lista blanca de endpoints
    checks/              comprobación de CRM, Groq y Ollama
    intake/              receptor: lee la cola del CRM, arma la ficha (dossier) y clasifica en carriles
    format/              lote en TOON y ficha en Markdown (sin correos ni teléfonos)
    routes/              GET /api/status · GET y PUT /api/settings · GET /api/intake
    localOnly.ts         solo acepta peticiones de la propia interfaz local
    index.ts             servidor Hono, solo en 127.0.0.1
  web/src/
    features/intake/     pestaña Negocios (carriles, fichas y lote TOON)
    features/status/     pantalla de Estado
    features/settings/   pantalla de Ajustes
    lib/api.ts           cliente HTTP del servidor local
    theme.ts             mismos colores que Prismond CRM
```

## Seguridad

- El servidor solo escucha en `127.0.0.1` y rechaza las peticiones que no vengan de la propia interfaz (`localOnly.ts`). Así, una web abierta en el navegador no puede leer ni cambiar los ajustes.
- Los secretos se guardan en `data/settings.json`, en texto plano y solo en este equipo. La interfaz nunca los recibe completos: solo ve si están configurados y los 4 últimos caracteres de cada key.
- Las fichas y el lote que verán los agentes (y que saldrán hacia Groq) no llevan correos ni teléfonos: solo si el correo es personal o genérico y si hay WhatsApp.
- El bot es ADMIN en el CRM, pero `server/src/crm/allowlist.ts` limita qué puede llamar. Ningún `DELETE`.
