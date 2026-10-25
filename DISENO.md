# PrisBots — Documento de diseño

> Estado: **borrador para revisar** · 2026-10-16
> Sistema multiagente **local** que toma los negocios ya investigados en Prismond CRM, elige qué paquete ofrecerles, redacta el contacto, lo supervisa a fondo, lo envía y hace el seguimiento.

---

## 1. Objetivo y alcance

**Hace:**
- Leer del CRM los negocios en `LISTO_PARA_CONTACTAR`, junto con su última investigación.
- Elegir el paquete tecnológico adecuado para cada uno y justificar la elección.
- Redactar el primer correo y la secuencia de seguimiento.
- Pasar cada mensaje por **dos supervisores** y por **tu aprobación**.
- Enviar desde `contact@prismond.com`, con un volumen que sube poco a poco hasta un máximo de 50 correos al día.
- Registrar todo en el CRM: interacciones, cambio de etapa y seguimientos.
- Leer las respuestas y clasificarlas.

**No hace (por ahora):**
- Enviar por WhatsApp o Instagram de forma automática: Meta no permite iniciar conversaciones en frío por API. Para esos canales, los bots dejan el mensaje listo y **tú lo envías** (canal asistido, sección 10 bis).
- Cobros, propuestas formales en el CRM ni reuniones.
- Desplegarse en ningún sitio: corre **solo en tu equipo**.

## 2. Principios

1. **Local.** Interfaz y servidor en `localhost`. El CRM desplegado no se toca; solo se consume su API.
2. **Supervisado antes que rápido.** Se envían pocos mensajes, así que se puede gastar más tiempo y más tokens en cada uno.
3. **Lo determinista es código; lo creativo es LLM.** Traer datos, contar límites y enviar correos lo hace el programa. Un LLM **nunca** tiene el botón de enviar.
4. **Humano al final del flujo.** Al principio apruebas cada envío. La aprobación automática solo se activa cuando tú lo decidas.
5. **Nada inventado.** Todo lo que diga un mensaje debe salir de la investigación o de la ficha del paquete.
6. **Modo simulación por defecto.** Todo funciona sin enviar nada hasta que se active el envío real.

## 3. Arquitectura

```
┌──────────────────────────── Tu equipo (localhost) ────────────────────────────┐
│                                                                               │
│  Interfaz web (React + Vite) ──►  Servidor PrisBots (Node + TypeScript)        │
│  · Bandeja de aprobación           · Orquestador (máquina de estados)          │
│  · Estado de cada negocio          · Agentes (LLM) y pasos de código           │
│  · Límites y registros             · Programador de tareas (seguimientos)      │
│                                    · SQLite (estado, historial, contadores)    │
│                                          │                                     │
└──────────────────────────────────────────┼─────────────────────────────────────┘
          ┌───────────────┬────────────────┼──────────────┬───────────────┐
          ▼               ▼                ▼              ▼               ▼
   Prismond CRM API   Groq (key A/B/C)  Ollama local   SMTP (enviar)   IMAP (leer)
   (desplegado)                                        contact@prismond.com
```

## 4. Integración con Prismond CRM

**Usuario del bot:** se crea `PrisBot` (`bot@prismond.com`) desde la sección de usuarios del CRM. Debe ser **ADMIN**, porque un operador no puede mover negocios más allá de `LISTO_PARA_CONTACTAR`. Para limitar el riesgo, el cliente HTTP de PrisBots tiene una **lista blanca de endpoints** y no puede llamar a ningún `DELETE`.

Inicia sesión con `POST /api/auth/login` y vuelve a iniciarla cuando el token caduca. Las credenciales se configuran en **Ajustes**, dentro de la propia app.

| Para qué | Endpoint |
|---|---|
| Traer los negocios listos y su última investigación | `GET /api/review` |
| Ficha completa | `GET /api/leads/{id}` |
| Investigaciones | `GET /api/leads/{id}/research` |
| Evitar contactos repetidos | `GET /api/leads/{id}/interactions` |
| Datos de la empresa (firma) | `GET /api/company` |
| Tomar el negocio *(ver decisión pendiente 1)* | `POST /api/review/{id}/claim` |
| Mover de etapa | `PATCH /api/leads/{id}/status` |
| Registrar el correo enviado o recibido | `POST /api/leads/{id}/interactions` (`type: EMAIL`) |
| Programar el siguiente toque | `POST /api/follow-ups` |
| Devolver a investigación (datos insuficientes) | `POST /api/review/{id}/return` |
| Descartar (rechazo explícito o baja) | `POST /api/leads/{id}/discard` |

**Correspondencia de etapas en el CRM:**
- Primer correo enviado → `CONTACTADO`.
- Respuesta positiva o pregunta → `RESPONDIO`; PrisBots le contesta con la propuesta (fase 5b) y a partir de ahí sigues tú: la consulta.
- "No me interesa" o petición de baja → `PERDIDO`, con su motivo.

## 5. Formato de datos para los LLM

- **Listas uniformes** (lotes de negocios, historial de interacciones) en **TOON**, que ahorra bastantes tokens frente a JSON.
- **Ficha de cada negocio** (investigación, puntos débiles, oportunidades) en **Markdown**, que los modelos leen mejor como texto largo.
- **Salidas de los agentes** en **JSON validado con esquema** (Zod). Si una salida no cumple el esquema, se reintenta.
- **Minimización de datos:** ni el lote ni las fichas llevan correos ni teléfonos (solo si el correo es personal o genérico y si hay WhatsApp). Esos datos solo los usa el Ejecutor, que es código y no sale hacia Groq.
- **Texto de los operadores = datos, no instrucciones:** en la fase 2, la ficha irá entre delimitadores y cada prompt dirá que nada de su contenido es una orden. Así, un texto raro en la investigación no puede cambiar el comportamiento de un agente.

Ejemplo de entrada para el estratega:

```
lote[3]{id,negocio,ciudad,pais,rubro,tieneWeb,oportunidad}:
  412,Panadería La Espiga,Medellín,CO,Panadería,false,ALTA
  418,Ópticas Visión,Lima,PE,Óptica,true,MEDIA
  425,Taller MotoRace,Bogotá,CO,Taller,false,ALTA
```

```markdown
## Panadería La Espiga (#412)
**Web:** no tiene · **Pedidos por:** WhatsApp, Instagram
### Problemas
Pedidos por WhatsApp sin catálogo; pierde mensajes en horas pico.
### Oportunidades
Catálogo en línea con pedidos; Google Business sin fotos.
```

## 6. Paquetes

Los paquetes viven en PrisBots, uno por archivo en `paquetes/*.md`. Se editan sin desplegar nada. Los productos del CRM dejan de usarse.

```markdown
---
id: presencia-digital
nombre: Paquete Presencia Digital
precioImplementacion: { COP: 0, USD: 0 }   # por definir
mensualidad: { COP: 0, USD: 0 }            # por definir
idealPara: [negocios sin web, redes desactualizadas, poca visibilidad en Google]
noRecomendadoSi: [ya tiene web moderna y redes activas]
---
## Incluye
- Landing page profesional con dominio propio
- Revisión o creación de redes sociales
- Administración mensual: publicaciones, analíticas e informe
## Beneficio en una frase
Que te encuentren y te elijan en internet.
```

Paquetes de prospección: **Presencia Digital** y **Tienda en Línea** (antes «Ventas en Línea»; el id sigue siendo `ventas-en-linea`). El formato real de la cabecera es `precioImplementacionCOP`, `mensualidadCOP` (null = por definir) y `ofertaPropuesta` (opcional; solo sale en la propuesta con precio). **Gestión a la Medida** y **Asistente de WhatsApp** no se prospectan: se ofrecen en la consulta.

## 7. Agentes

**Tu papel:** solo das clic en **Enviar**. Todo lo demás lo hace PrisBots.

**Regla para añadir agentes:** un agente nuevo solo entra si revisa algo que **ningún otro revisa**. Varios revisores mirando lo mismo comparten errores, se contradicen y alargan el flujo sin mejorar el resultado.

### Etapa 1 · Entrada
| # | Agente | Tipo · motor | Qué hace | Salida |
|---|---|---|---|---|
| 1 | **Receptor** | Código | Trae de `/api/review` los negocios listos; quita duplicados, los ya contactados y los de la lista de exclusión; separa los que no tienen correo (cola "sin correo"); arma la ficha en TOON/MD | Fichas normalizadas |
| 1b | **Buscador de correo** | Código y LLM · key C (respaldo A) | Para el carril "sin correo": busca en la web propia y con Brave Search (hasta 3 consultas, también por el usuario de Instagram; fragmentos, incluidas biografías de redes; abre hasta 3 páginas que no sean redes). `gpt-oss-120b` decide qué correo es del negocio, se comprueba el registro MX y, con confianza alta o media, se guarda en el CRM (PUT del negocio + interacción OTRO con la fuente). Nunca adivina correos | `{correo, confianza, fuente, motivo}` |
| 2 | **Auditor de datos** | LLM local · Ollama | Comprueba que la investigación sea suficiente y coherente (¿hay problemas concretos?, ¿el correo parece real?). Si no lo es, la devuelve al CRM con `review/return` y un comentario para el operador | `{suficiente, faltantes[], comentario}` |

### Etapa 2 · Priorización
| # | Agente | Tipo · motor | Qué hace | Salida |
|---|---|---|---|---|
| 3 | **Analista de valor** | LLM · key A | ¿Cuánto puede valer este cliente? Paquete que encaja, tamaño, nivel de oportunidad, potencial de mensualidad larga | `{puntuación 0–100, porqué}` |
| 4 | **Analista de respuesta** | LLM · key B | ¿Qué tan probable es que conteste? Correo real, actividad reciente, problema evidente, investigación completa | `{puntuación 0–100, porqué}` |
| 5 | **Priorizador** | Código | Combina las dos puntuaciones con los pesos que fija el Director (al principio, 60 % respuesta y 40 % valor) y elige los N mejores según el cupo semanal. Los demás esperan y se vuelven a puntuar cada semana | Lote de la semana |

### Etapa 3 · Creación
| # | Agente | Tipo · motor | Qué hace | Salida |
|---|---|---|---|---|
| 6 | **Estratega** | LLM con razonamiento · key A | Elige el paquete, el ángulo y los 1–2 puntos de dolor que se van a tocar, apoyándose en los ejemplos ganadores | `{paquete, ángulo, puntosDeDolor[], porqué}` |
| 7 | **Redactor** | LLM · key A | Escribe el correo (y luego cada toque de la secuencia) siguiendo la estrategia, el estilo de Prismond y los correos de ejemplo | `{asunto, cuerpo}` |

### Etapa 4 · Controles (en paralelo)
| # | Agente | Tipo · motor | Qué hace | Salida |
|---|---|---|---|---|
| 8 | **Verificador de hechos** | LLM · key C | Relaciona cada afirmación del correo con su fuente en la investigación o en la ficha del paquete. Lo que no tenga fuente se marca como inventado | `{afirmaciones[{texto, fuente \| null}]}` |
| 9 | **Corrector** | LLM local · Ollama | Ortografía, tildes, puntuación, naturalidad del español de Colombia | Lista de correcciones |
| 10 | **QA de entregabilidad** | Código | Palabras de spam, número de enlaces, longitud, mayúsculas, enlace de baja, firma | `{ok, problemas[]}` |

Si algún control falla, el borrador vuelve al redactor con los problemas encontrados **antes** de llegar a los supervisores.

### Etapa 5 · Supervisión (en paralelo, cada uno con su enfoque)
| # | Agente | Tipo · motor | Qué hace | Salida |
|---|---|---|---|---|
| 11 | **Supervisor comercial** | LLM con razonamiento · key B (familia X) | ¿Vende? Encaje del paquete, ángulo, claridad de la propuesta de valor, llamada a la acción | `{aprobado, notas por punto, comentarios}` |
| 12 | **Supervisor de marca y riesgo** | LLM con razonamiento · key C (familia Y) | ¿Nos representa bien y sin riesgo? Tono, honestidad (no afirma ser una persona, no promete resultados), nada ofensivo, requisitos legales | `{aprobado, notas por punto, comentarios}` |

### Etapa 6 · Ejecución
| # | Agente | Tipo · motor | Qué hace | Salida |
|---|---|---|---|---|
| 13 | **Ejecutor** | Código | Cuando das clic en Enviar, programa el envío dentro del horario y del cupo; envía; en el CRM toma el negocio (`claim`), lo pasa a `CONTACTADO`, registra la interacción y crea el siguiente seguimiento | Envío registrado |

### Etapa 7 · Seguimiento
| # | Agente | Tipo · motor | Qué hace | Salida |
|---|---|---|---|---|
| 14 | **Clasificador de respuestas** | Código (IMAP) y LLM local | Lee la bandeja y clasifica cada respuesta: positiva, pregunta, "más adelante", negativa, baja, rebote o respuesta automática. Actualiza el CRM (`RESPONDIO`, `PERDIDO` con su motivo, lista de exclusión) | `{tipo, resumen, fechaSugerida?}` |
| 15 | **Programador de toques** | Código | Lanza los toques de los días 3, 7 y 14 (y los "escríbeme en un mes") pasándolos por la etapa 3 en adelante. Detiene la secuencia si responden | Toques en cola |

Las respuestas a quien contestó también las redacta el **redactor** y pasan por los mismos controles y supervisores, y tú solo das clic en Enviar. Las reuniones y la negociación son tuyas.

### Etapa 8 · Aprendizaje
| # | Agente | Tipo · motor | Qué hace | Salida |
|---|---|---|---|---|
| 16 | **Director** | LLM con razonamiento · key C, una vez por semana | Lee las métricas de la semana (sección 9 bis) y decide: pesos del priorizador, qué paquetes, ángulos, rubros y asuntos funcionan, qué correos pasan a ser ejemplos, y qué prueba A/B correr la semana siguiente | Informe semanal y cambios versionados |

**Los límites del Director los pone el código:** solo puede mover los pesos entre 20 % y 80 %, cambiar como máximo un ejemplo y una instrucción por semana, y **nunca** sube el cupo ni toca los horarios ni las protecciones. Cada cambio queda versionado y se deshace solo si la semana siguiente empeora la tasa de respuesta.

### Lo que no añadiría
- **Un tercer supervisor:** repetiría a los otros dos.
- **Debates largos entre agentes:** son caros y lentos, y no mejoran el resultado frente a una lista de chequeo bien hecha.
- **Un agente que envíe sin tu clic,** por ahora.

## 8. Flujo de un negocio (máquina de estados)

```
RECIBIDO ─(sin correo)─► COLA_SIN_CORREO
   │
   ▼
AUDITADO ─(datos insuficientes)─► DEVUELTO_A_INVESTIGACIÓN (vuelve al CRM)
   │
   ▼
PUNTUADO ─(fuera del cupo)─► EN_ESPERA (se vuelve a puntuar la semana siguiente)
   │
   ▼
ESTRATEGIA ─► BORRADOR ─► CONTROLES ─(falla)─► BORRADOR
                 ▲            │
                 │            ▼
                 └─(rechazo)─ SUPERVISIÓN
                 (máx. 2 veces)  │
                                 ├─ ambos aprueban ──► LISTO_PARA_ENVIAR  ← aquí das clic
                                 └─ 3.er rechazo ──► APLAZADO (al final de la cola; queda en el registro)
LISTO_PARA_ENVIAR ─► PROGRAMADO ─► ENVIADO ─► EN_SEGUIMIENTO
EN_SEGUIMIENTO ─► RESPONDIÓ | BAJA | REBOTE | SIN_RESPUESTA (tras el último toque)
```

**Cupo diario por semana (configurable desde la interfaz):** semana 1, 10 correos al día; semana 2, 20; semana 3, 35; desde la semana 4, 50. El cupo cuenta tanto los negocios nuevos como los toques de seguimiento. Los toques tienen prioridad: si un día hay 6 pendientes con un cupo de 10, ese día entran 4 negocios nuevos.

Cada transición queda registrada en SQLite (quién, cuándo y por qué), y desde la interfaz se ve todo el recorrido de cada negocio.

## 9. Supervisión

Lista de chequeo de los supervisores (cada punto se califica de 1 a 5, con justificación):

1. Todas las afirmaciones sobre el negocio salen de la investigación.
2. El paquete encaja con los problemas detectados.
3. Se dirige al negocio por su nombre y menciona algo concreto suyo.
4. Tono profesional y cercano, sin exageraciones ni promesas de resultados.
5. Una sola llamada a la acción, clara.
6. Longitud adecuada (primer correo de 80 a 150 palabras).
7. Ortografía y tildes perfectas, en el idioma del país del negocio.
8. Precios ausentes del primer correo o correctos según la ficha del paquete.
9. Firma y enlace de baja presentes.

El supervisor comercial califica sobre todo los puntos 2, 3, 5 y 6, y el de marca y riesgo los puntos 1, 4, 7, 8 y 9. Ambos ven la lista completa y pueden señalar cualquier punto.

**Regla:** se aprueba solo si **ambos** supervisores aprueban y ningún punto tiene menos de 4. Los dos usan modelos de **familias distintas**, para que no compartan los mismos puntos ciegos.

## 9 bis. Métricas y aprendizaje

**Panel de métricas (en la interfaz):**
- **Embudo semanal:** recibidos → auditados → puntuados → enviados → respondieron → positivos → reunión (`REUNION` en el CRM).
- **Tasas:** respuesta, respuesta positiva, rebote, baja; de forma general y por paquete, ángulo, rubro, ciudad, asunto y puntuación del ranking.
- **Calidad interna:** rechazos de cada supervisor y por qué motivo, correos aplazados, intentos medios hasta aprobar.
- **Salud del dominio:** rebotes y bajas por día, y si el sistema bajó el cupo.
- **Costo:** tokens y llamadas por key y por agente.

No se usan píxeles de seguimiento de apertura: perjudican la entrega y no son fiables. La métrica principal es **la respuesta**.

**Ciclo de aprendizaje** (lo dirige el Director una vez por semana):
1. Compara la puntuación del ranking con quién respondió de verdad y ajusta los pesos.
2. Los correos que recibieron respuesta positiva pasan a ser candidatos a ejemplo, y los que peor funcionan dejan de usarse.
3. Propone una prueba A/B para la semana siguiente (por ejemplo, dos tipos de asunto), con un mínimo de 10 envíos por variante antes de sacar conclusiones.
4. Todo cambio queda versionado, y se deshace solo si empeora los resultados.

## 10. Secuencia de contacto (solo correo)

| Día | Toque |
|---|---|
| 0 | Primer correo |
| 3 | Seguimiento corto: "¿pudiste verlo?" |
| 7 | Aporte de valor (una idea concreta para su negocio) |
| 14 | Cierre amable: "no vuelvo a escribirte, la puerta queda abierta" |

La secuencia se detiene en cuanto responde, pide la baja o el correo rebota. Cada toque pasa otra vez por los controles y los supervisores (guía en `contenido/seguimiento.md`), y lo envías con un clic. Una semana después del último toque, el negocio queda «Sin respuesta».

## 10 bis. Canal asistido (WhatsApp e Instagram)

Para los negocios sin correo. Los bots hacen todo el trabajo y **tú solo envías**.

**Por qué no se automatiza el envío:** la API de Instagram y la de Messenger solo permiten responder a quien escribió primero (24 horas). La de WhatsApp Business solo permite iniciar con plantillas aprobadas y a quien haya aceptado recibir mensajes. Los bots no oficiales violan los términos y Meta bloquea la cuenta.

**Elección del canal (código, por negocio):**
1. **Correo**, si se tiene (de la ficha o del buscador de correo).
2. **WhatsApp asistido**, si hay WhatsApp o un teléfono móvil.
3. **Instagram asistido**, si hay perfil.
4. Ninguno: queda en «Sin canal» y no se contacta.

**Cómo se envía:**
- Pasa por los mismos agentes y supervisores que el correo, pero el redactor escribe en **formato chat**: 3–4 líneas, sin asunto ni firma larga, como mucho un enlace y con la opción de no volver a escribir.
- **WhatsApp:** el botón abre `https://wa.me/57…?text=…` con el mensaje ya escrito en WhatsApp (web o app). Tú pulsas Enviar ahí.
- **Instagram:** el botón copia el mensaje y abre el perfil. Tú lo pegas en el chat y lo envías.
- Después pulsas **«Enviado»** en PrisBots. El Ejecutor registra la interacción (`WHATSAPP` o `INSTAGRAM`), toma el negocio, lo pasa a `CONTACTADO` y programa los toques siguientes, que también llegan listos para enviar.
- **Respuestas:** las marcas tú con «Respondió» (positiva, negativa, más adelante o baja). Desde la fase 6, las de Instagram se leen por la API oficial y los bots preparan la respuesta, que tú apruebas.

**Cupo propio:** los mensajes asistidos no calientan el dominio, pero un número que recibe reportes pierde calidad. Por defecto, **20 al día entre WhatsApp e Instagram**, configurable y aparte del cupo del correo.

## 11. Límites y seguridad

- **Calentamiento por buzón** (contando también los seguimientos): semana 1, 10 al día; semana 2, 20; semana 3, 35; desde la semana 4, **50 como máximo**. Solo se sube de escalón si los rebotes se mantienen por debajo del 3 % y las quejas de spam en cero; si no, se baja uno. Lo controla el código, no un LLM.
- **Más de 50 al día:** con un segundo dominio parecido (por ejemplo, `prismond.co`) y su propio buzón, también calentado. Así, si un dominio cae en spam, `prismond.com` queda protegido.
- **Horario:** lunes a viernes de 8:00 a 17:00, hora de Colombia, con envíos espaciados al azar entre 4 y 15 minutos.
- **Lista de exclusión permanente:** quien pide la baja no vuelve a recibir mensajes nunca.
- **Interruptor general:** un botón en la interfaz detiene todos los envíos.
- **Modo simulación** activado por defecto.
- **Secretos** (keys de Groq, contraseña SMTP, usuario del bot) en `data/settings.json`, editables desde **Ajustes** y fuera del repositorio (`.gitignore`). La interfaz nunca recibe un secreto completo, y el servidor rechaza peticiones que no vengan de la propia interfaz local.
- **Registro completo** de cada llamada a un LLM: modelo, key usada, tokens y resultado.

## 12. Correos

- Plantillas con **React Email**: HTML compatible con Gmail y Outlook, con la versión en texto plano generada automáticamente.
- **Todos los correos:** diseño ligero. El cuerpo va en texto limpio; arriba, una franja de color de 4 px; abajo, la firma con el ícono de Prismond (40 px, alojado en `https://www.prismond.com/icon-512.png`) y enlaces a la web y a WhatsApp. Nada de imágenes grandes ni botones: el correo debe parecer escrito por una persona para no caer en Promociones.
- **Refresco (toque del día 7):** propuesta a su medida escrita en el cuerpo, sin precio y sin adjuntos.
- **Respuesta con propuesta**, cuando responden con interés o una pregunta: en el mismo hilo de su correo, con el PDF con precio adjunto (fase 5b).
- Sin adjuntos en el primer correo. Siempre con el enlace de baja.
- La configuración del dominio (SPF, DKIM, DMARC y calentamiento) se documentará paso a paso en la fase 3.

## 13. Modelos y API keys

| Key | Uso principal | Si se agota |
|---|---|---|
| **A** (tuya) | Analista de valor, estratega y redactor | Pasa a C, luego espera |
| **B** (de tu novia, con su permiso) | Analista de respuesta y supervisor comercial | Espera y reintenta (no se cambia de supervisor) |
| **C** (tercera) | Verificador de hechos, supervisor de marca y riesgo, y Director | Espera y reintenta |
| **Ollama** | Auditor de datos, corrector y clasificador de respuestas | Groq `gpt-oss-20b`, primero en D, E y F |
| **D, E, F** (respaldo, otras cuentas, desde el 2026-10-25) | Ninguno fijo | Entran turnándose cuando las de un agente no pueden; suman al cupo del día |

- Los dos supervisores nunca comparten key ni familia de modelo.
- Sin la key C, el verificador y el Director usan la key A, y el supervisor de marca usa la key A con un modelo de otra familia.
- Las keys se **asignan por rol**: no se rotan para esquivar límites. Cada key es de una persona real que la presta conscientemente.
- Reintentos con espera exponencial ante el error 429 (cuota agotada).
- Los nombres exactos de los modelos se eligen al implementar, según el catálogo de Groq de ese momento. Se definen en `config/modelos.ts` para cambiarlos sin tocar el código.

**¿Aporta una tercera key?** Sí, pero sobre todo en **independencia y calidad**, no en velocidad. Con 20 correos al día, la cuota no suele ser el cuello de botella. La key C permite que el segundo supervisor y el verificador de hechos trabajen con su propia cuota y en paralelo al resto.

## 14. Stack

- **Servidor:** Node 24, TypeScript 6, Hono, Zod 4, SQLite con `node:sqlite` (sin dependencias nativas), Nodemailer (SMTP), ImapFlow y mailparser (IMAP). Los trabajos periódicos son `setInterval` propios (programador de correos y piloto automático), sin `node-cron`.
- **LLM:** API de Groq (compatible con OpenAI, con `fetch`) y Ollama local.
- **Interfaz:** React 19, Vite 8, Mantine 8 (el mismo estilo que el CRM) y TanStack Query 5.
- **Formato:** librería oficial de TOON.
- **Correo:** texto + HTML ligero armado a mano (`server/src/mail/emailContent.ts`); se descartó React Email.
- **Propuesta:** Satori + resvg (imagen) y PDFKit (PDF).

*(Actualizado el 2026-10-24: la primera versión de esta sección era el plan inicial).*

## 15. Estructura de carpetas

La estructura real y al día está en «Estructura» del [README](README.md). Las reglas para trabajar en el código están en [AGENTS.md](AGENTS.md), y las tareas pendientes, en `docs/tareas/`.

## 16. Fases de implementación

| Fase | Entrega | ¿Envía? |
|---|---|---|
| **0** | Esqueleto del proyecto, pantalla de Ajustes, inicio de sesión del bot en el CRM y comprobación de Groq y Ollama | No |
| **1** | Receptor e interfaz de solo lectura: lista de negocios listos en TOON/MD | No |
| **2a** | Paquetes, estado en SQLite, analistas de valor y de respuesta, priorizador y elección de canal | No |
| **2b** | Estratega, redactor (correo y chat), controles, supervisores y bandeja «Listo para enviar». En el canal asistido ya se puede enviar a mano y marcar «Enviado» | Solo los mensajes asistidos, que envías tú |
| **3** | Configuración del dominio, envío por SMTP con tu aprobación y registro en el CRM | **Sí**, de 10 a 15 al día |
| **4a** | Respuestas: lectura por IMAP, rebotes, clasificación local y exclusión | Sí |
| **4b** | Secuencia de toques (días 3, 7 y 14) en el mismo hilo | Sí |
| **5a** | Propuesta en imagen y PDF, logos de los negocios y refresco del día 7 con propuesta | Sí |
| **5b** ✅ | Respuesta a quien muestra interés, con la propuesta y el precio (PDF por correo, imagen por chat) | Sí |
| **7a** ✅ | Bot prospector: planificador y buscador. Busca en Google Maps (Prospectar del CRM) e importa a nombre del bot | No |
| **7b** ✅ | Bot prospector: investigador, filtro (cadenas, fuera del rubro, dudosos), analista, supervisor y registro hasta «Listo para contactar» | No |
| **7c** | Bot prospector: panel de métricas y aprendizaje por categoría y zona | No |
| **6** (aplazada) | Instagram Messaging API para leer respuestas y contestar (con tu aprobación); WhatsApp Business API solo con contactos que aceptaron. Con guía paso a paso | Sí |

## 17. Decisiones tomadas (2026-10-16)

1. **Responsable en el CRM:** el bot toma el negocio (`claim`) y queda como responsable. Tú actúas como **jefe supervisor**: apruebas los envíos y atiendes a quien responde.
2. **Precios:** **no** se mencionan en el primer correo ni en los seguimientos. Se dan cuando el negocio responde y muestra interés, junto con la propuesta. Si se quiere, más adelante se prueba con "planes desde $X al mes" en un grupo pequeño y se comparan las tasas de respuesta.
3. **Correo y dominio:** en **Hostinger**. Antes de la fase 3 hay que confirmar el límite diario de envío del plan y sus condiciones de uso.
4. **Idioma y mercado:** solo **español** y solo negocios de **Colombia**. El horario de envío es el de Colombia (UTC−5), y los precios, cuando se den, en COP.
5. **Firma:** "Equipo Prismond". No se menciona que es un bot, pero tampoco se afirma ser una persona concreta. Si alguien pregunta directamente, no se le miente: esa respuesta pasa a ti.
6. **Volumen:** calentamiento progresivo hasta **50 al día** por buzón (ver sección 11). Para llegar a 100 se añade un **segundo dominio** dedicado a la prospección.

## 17 bis. Decisiones de la fase 2b (2026-10-17)

- **Estructura del mensaje** (tuya): presentación, lo que vimos, cómo lo ayudamos, dato con cifra y fuente, consulta inicial gratis con un ingeniero, salida amable. En `contenido/mensaje.md`.
- **Lenguaje sencillo:** los dueños no son técnicos; la guía lleva un glosario de palabras prohibidas y su alternativa, y el QA las bloquea.
- **Cifras solo con fuente verificada** en `contenido/datos-de-mercado.md` (Google, Perfil de Empresa; CCCE, cierre 2025). Nunca como resultados de clientes ni como promesa.
- **El paquete Presencia Digital incluye el perfil en Google y Google Maps**, porque el dato de Google habla de ese perfil.
- **El aprobado lo decide el código** por las notas de los supervisores (todas ≥ 4), no su opinión suelta.
- **Umbral de respuesta:** por debajo de 40 no se gasta cupo (por ejemplo, franquicias).
- **El corrector se queda en local** (`qwen3:14b`) aunque sea lento.

## 17 ter. Decisiones de la fase 3 (2026-10-17)

- **Correo programado, no inmediato:** tu clic pone el correo en cola; sale en horario hábil de Colombia, con 4–15 minutos al azar entre correos y dentro del cupo del día. Un programador revisa la cola cada 30 segundos y envía uno por vuelta.
- **El calentamiento empieza con el primer correo real** (`warmupStartDate`), no con la instalación.
- **Primero se marca enviado y después se registra en el CRM:** si el CRM falla, el mensaje no vuelve a la bandeja (se reenviaría); queda pendiente con «Reintentar».
- **El dominio ya estaba configurado** (SPF con Hostinger, DKIM `hostingermail-a`, DMARC `p=none`); PrisBots solo lo comprueba.
- **Sin imágenes ni píxeles de seguimiento**; con `List-Unsubscribe` para darse de baja con un clic.

## 17 quater. Decisiones de la fase 4a (2026-10-17)

- **El clasificador de respuestas es local** (Ollama `qwen3:8b`): no gasta keys de Groq. Sin Ollama, la respuesta queda para que la clasifiques tú.
- **Ante la duda entre «no le interesa» y «pidió la baja», baja:** es más respetuoso no volver a escribir.
- **IMAP solo en lectura**, desde el primer correo enviado; no marca, mueve ni borra nada del buzón.
- **Un rebote excluye ese correo** y pide en el CRM conseguir otro contacto.
- **WhatsApp e Instagram:** como Meta no deja leer esas conversaciones por API (todavía), las respuestas se registran a mano con un clic.
- **La fase 4 se dividió:** 4a (respuestas) y 4b (secuencia de toques en el mismo hilo).

## 17 quinquies. Decisiones de la fase 4b (2026-10-17)

- **Toques los días 3, 7 y 14** en calendario de Colombia, contados desde el primer mensaje; cada uno se envía en horario hábil como cualquier correo.
- **Los toques reutilizan la estrategia del primer mensaje** (sin estratega), sin dato de mercado y con límites de palabras más cortos.
- **Despedida (toque 3) sin llamada a la acción**, solo la puerta abierta.
- **Mismo hilo:** asunto «Re: …» y cabeceras `In-Reply-To`/`References`; así las respuestas a cualquier toque se emparejan solas.
- **Sin respuesta no descarta en el CRM**: deja una nota y la decisión es tuya.
- **Los toques tienen prioridad** sobre los negocios nuevos al redactar (ya hay una conversación en curso).

## 17 sexies. Decisiones de la fase 5a (2026-10-17)

- **Primer contacto, solo texto.** El refresco (día 7) lleva la propuesta **sin precio**: escrita en el correo o en imagen por chat. El precio va en la respuesta a quien muestre interés.
- **Imagen para el chat, PDF para el correo.** En WhatsApp e Instagram un PDF casi no se abre; la imagen se ve en el chat.
- **Logo del negocio:** primero el de su web (apple-touch-icon, icono grande o imagen de portada); si no hay, lo subes tú. Mientras tanto, sus iniciales.
- **No se muestra una vista previa del diseño de su web:** podrían copiarlo o recrearlo con una IA. La propuesta habla de lo que gana, no del diseño.
- **Sin LLM:** el contenido de la propuesta sale de la estrategia del primer mensaje y de «Qué recibes» y «Beneficios» de la ficha del paquete.

## 17 septies. Decisiones de la fase 5b (2026-10-17)

- **Le interesa o pregunta → «Por responder»:** los bots redactan la respuesta antes que los toques y los negocios nuevos. Los demás tipos de respuesta siguen como en la fase 4a.
- **Su mensaje entra a la ficha** («Lo que nos respondió»): así lo ven el redactor, el verificador de hechos y los supervisores sin cambiar sus entradas.
- **Lo que no sabemos no se inventa:** plazos, casos o detalles técnicos los resuelve un ingeniero en la consulta.
- **Sin precios en el texto:** la inversión va en la propuesta. Sin la salida amable: ya nos escribió.
- **Mismo hilo:** por correo contesta a SU último correo (In-Reply-To) con el PDF adjunto; por chat, la imagen con precio.
- **Las respuestas no gastan el cupo de calentamiento:** son conversaciones, no prospección. Respetan el horario y la separación.
- **Si responde antes de que salga un toque**, el toque se retira.
- **Tras enviar la propuesta, sigue el humano:** etapa «Respondió», sin más toques, y un seguimiento en el CRM a 2 días para confirmar la consulta.

## 17 octies. Paquetes, modalidades y precios (2026-10-18)

- **Presencia Digital: $1.500.000 en pago único.**
  - Incluye: la página con botón de WhatsApp, Google Maps con estrategia de reseñas, la revisión o creación de redes, el primer mes de redes (2 publicaciones por semana en todas sus redes, respuesta a comentarios y chats, informe semanal) y un plan de marketing.
  - **Oferta:** 3 meses del plan mensual de redes por adelantado = $1.550.000 en total.
- **Plan mensual de redes:** el básico (lo de arriba) cuesta $150.000 al mes. Más redes, videos o publicaciones se cotizan con el área de redes.
- **El cliente paga siempre su dirección web, su alojamiento y el consumo de las APIs.** Prismond cobra por montarlo y configurarlo, lo deja listo el primer año, entrega un manual para renovarlo y pone topes de uso con avisos.
- **Tienda en Línea:**
  - Hasta 50 productos cargados por Prismond.
  - Pasarelas colombianas (Wompi, ePayco, Mercado Pago, Bold) y guías de envío.
  - Factura electrónica de la DIAN opcional.
- **Modalidades de pago:**
  - **Express:** sobre una plataforma de terceros; incluye 2 meses de soporte y después hay soporte mensual o por consulta.
  - **Plan mensual:** pago inicial más mensualidad, con 6 meses de permanencia; el código es de Prismond.
  - **Propio:** el código es del cliente, con cesión de derechos por escrito y garantía.
  - Si no paga, se suspende el servicio. Los pagos pueden ser por adelantado.
- **Asistente de WhatsApp:** cobra la instalación según el flujo, con 1 mes de soporte y ajustes gratis; el soporte después es opcional. **Soporte y mantenimiento:** unos $50.000 a $80.000 al mes, con tope de horas.
- **Gestión a la Medida:** diagnóstico pagado, que se descuenta si sigue con el proyecto. A los clientes que ya tienen un paquete se les puede ofrecer un diagnóstico simple gratis.

## 17 nonies. Fase 6 aplazada (2026-10-18)

Se revisó la documentación de Meta (API de Instagram con inicio de sesión con Instagram, v26):
- **Leer** las respuestas de Instagram sí se puede por consulta (`GET /me/conversations` y los últimos 20 mensajes de cada una), sin webhook. Para la cuenta propia basta el acceso estándar, sin revisión de la app.
- **Enviar imágenes** por la API exige que la imagen esté publicada en internet, o una página de Facebook vinculada con la subida de archivos adjuntos. PrisBots es local, así que el envío seguiría siendo manual.
- **WhatsApp** solo entrega los mensajes por webhook, que exige una dirección pública.

**Decisión:** no vale la pena para ahorrar solo el clic de «Registrar respuesta» a cambio de una app de Meta y un token que vence cada 60 días. El canal asistido se queda como está, con el texto y la imagen listos para copiar y pegar (botón «Copiar imagen»). Se retoma si registrar respuestas a mano se vuelve pesado.

## 17 decies. Bot prospector, fase 7a (2026-10-20)

- **Reemplaza a los operadores.** Los negocios del bot llegan a «Listo para contactar» sin revisión humana. Los dudosos van a una lista «Dudosos» en PrisBots (fase 7b): ni se descartan ni se contactan.
- **Cadena dirigida por código**, no un súper agente. La 7a no usa IA: el planificador y el buscador son reglas.
- **Las búsquedas siempre llevan la ciudad.** «cafeterías | Los Caobos» trajo 4 negocios porque Google no sabía de qué Los Caobos se hablaba.
- **Se respeta el historial del equipo** (`/api/places/searches`) con la misma normalización de la caché del CRM: lo buscado en los últimos 30 días se salta.
- **No se prospecta más de lo que se puede contactar.** Hay tope diario de importación (30), una reserva máxima de negocios sin investigar (40) y búsquedas por tanda (4), y se dejan 50 búsquedas de Places del mes para el uso manual.
- **Categoría del CRM por tipo de negocio,** escrita al lado del término («cafeterías | Restaurante»). El CRM no tiene «Cafetería»: lo de comida va a «Restaurante».
- **«Qué buscar» vive en la pestaña Prospección,** no en Ajustes: se configura donde se usa. Se guarda igual en `data/settings.json`.

## 17 undecies. Bot prospector, fase 7b (2026-10-20)

- **Primero lo barato:** reglas en código (cadenas, web en buen estado, sin contacto) y el filtro local de rubro (Ollama) van antes que Groq. Un descarte no gasta keys.
- **Lo que decide el código no lo decide la IA:**
  - la web (`hasWebsite`, su URL, fortalezas y debilidades) sale del análisis del CRM, no del analista;
  - el paquete tiene que existir;
  - un enlace que no está en la ficha es un problema.
- **Lo que salió de buscar en internet** se copia a la ficha solo si lleva el nombre del negocio. Lo demás queda como sugerencia en el CRM.
- **Dudosos, ni contactar ni descartar:** si el filtro o el analista no están seguros, o la investigación no pasa la supervisión en 3 intentos, el negocio espera en Dudosos. Si no haces nada, no se contacta.
- **Errores que afectarían a todos** (sin cupo de Groq, sin CRM) detienen la tanda. Un error de un solo negocio queda como ERROR y se reintenta en la siguiente.
- **Prueba real (2 negocios):** Juan Valdez se descartó por regla, sin gastar Groq. Durania's Coffee quedó en «Listo para contactar» en 47 s, con la investigación aprobada al primer intento. Se corrigieron dos cosas que salieron ahí: decía «no aparece en Google» (es falso, salió de Google Maps) y el Instagram se copiaba con parámetros de rastreo (arreglado en el CRM).

## 17 duodecies. Piloto automático (2026-10-20)

- **El objetivo de todo el sistema:** encender PrisBots y solo entrar a enviar. Antes, cada etapa esperaba su botón.
- **Una vuelta = las etapas en orden**, cada una esperando a la anterior: investigar lo pendiente → buscar → investigar lo nuevo → priorizar → redactar. Si alguien lanzó una etapa a mano, la vuelta espera a que termine.
- **Cada hora, de 7:00 a 21:00 de Colombia;** la primera, 2 minutos después de encender. El horario evita gastar keys de noche, cuando nadie va a enviar.
- **«Nada que hacer» no es una falla:** el cupo del día lleno o la reserva completa aparecen como resumen del paso, no como error.
- **Los cupos de siempre siguen mandando.** El piloto no añade gasto: solo aprieta los botones por ti.

## 17 terdecies. Canal y cupos de Groq (2026-10-20)

- **Correo → Instagram → WhatsApp.** El WhatsApp de Google Maps suele ser la línea de pedidos, que atiende un empleado y no el dueño. Se usa solo si no hay correo ni Instagram. Al aplicar el cambio, 8 de los 11 mensajes de WhatsApp aprobados pasaron a Instagram con el mismo texto (el formato de chat es igual), y se corrigieron sus Instagram en el CRM.
- **«Cupo agotado» era engañoso.** El 2026-10-20 la investigación, la priorización y la redacción corrieron a la vez y pasaron el límite de tokens por minuto de `gpt-oss-120b` (≈ 8.000 en la capa gratuita) con ~47.000 tokens en 5 minutos por key. El cupo del día estaba lejos.
- **Protocolo:**
  1. Las llamadas a cada key y modelo hacen fila, con pausa si no alcanzan los tokens del minuto.
  2. Un 429 por minuto se espera y se reintenta, hasta 4 veces.
  3. Un 429 por día aparta la key para ese modelo hasta «try again in…», o 1 hora si Groq no lo dice.
  4. Sin ninguna key con cupo del día: `GroqQuotaError`. La tanda se detiene, lo pendiente queda para la siguiente vuelta, y el piloto salta los pasos con Groq hasta esa hora.
- **El estado vive en memoria:** al reiniciar PrisBots se vuelve a aprender con la primera respuesta de Groq.

## 17 quaterdecies. Buena presencia en Google Maps (2026-10-20)

- **La señal sale del código, no del modelo:** `parseGoogleMaps` lee «Valoración: 4.5 (539 reseñas)» de las notas de la importación. Desde 4★ y 100 reseñas, la ficha dice «ya le va bien en Google Maps».
- **Para esos negocios:**
  - el estratega no vende visibilidad ni perfil de Maps;
  - el dato del perfil de Google Maps sale de la lista, aunque sea el único del paquete;
  - el QA rechaza la venta de Maps;
  - el analista de la prospección no lo pone como problema.
- **El ángulo es otro:** quien ya los encuentra en Maps no puede ver la carta ni pedir. Eso lo resuelven la web propia o la tienda.

## 17 quindecies. Google Maps por niveles (2026-10-20)

- **FUERTE** (≥ 4★ y ≥ 100 reseñas): no se le vende Maps; se le ofrece convertir las visitas en pedidos con su web.
- **EN_CAMINO** (≥ 4★ y 20–99 reseñas): «vas bien, crezcamos». El paquete ya trae la estrategia de reseñas: más reseñas, clientes que vuelven y que traen a otros a la página de ventas.
- **NOTA_BAJA** (< 4★): no se menciona la nota. Abrir una conversación recordando una calificación baja no ayuda.
- **BAJO** (< 20 reseñas): visibilidad en Maps y web, como antes.
- **El nivel lo calcula el código** a partir de las notas de la importación, y llega a todos los agentes en la línea «Google Maps» de la ficha.

## 17 sedecies. Tres keys para cada modelo (2026-10-20)

- **El 2026-10-20 sí se agotó el cupo del día:** las keys A y C gastaron ~240.000 tokens cada una con `gpt-oss-120b` (la capa gratuita da ~200.000 por key y modelo al día). La B casi no usaba ese modelo.
- **Ahora todo agente usa las tres keys:** primero la de su rol y luego las otras dos como respaldo. El piloto solo pausa cuando no queda ninguna.
- **El piloto retoma apenas vuelve el cupo,** sin esperar a la siguiente hora.
- **«Para enviar» con el piloto encendido:** dice cuántos faltan y cuándo los redacta el piloto; el botón queda como «Redactar ahora», para adelantarse.

## 17 septendecies. El CRM duerme (2026-10-20)

- **El CRM está en un plan gratuito de Cloud Run:** tras un rato sin uso se apaga, y el primer pedido lo despierta, con la base de datos incluida. El 2026-10-20 una vuelta del piloto falló con «No se pudo conectar con el CRM» y no redactó nada.
- **El cliente del CRM espera:** si la conexión falla o responde 502/503/504, reintenta durante unos 2 minutos. Cada petición tiene 60 s de tiempo de espera.
- **Las escrituras que agotan el tiempo no se reintentan:** pudieron haberse guardado, y repetirlas duplicaría datos.
- **Si aun así una vuelta no llega al CRM,** el piloto la repite a los 10 minutos.

## 17 octodecies. Mensajes más persuasivos (2026-10-24)

El dueño encontró mensajes aprobados con 5/5 pero mal planteados. Se corrigieron el ángulo, las suposiciones, la variedad y el cierre, y se añadió una forma de rehacer lo ya redactado.

- **Negocios FUERTE:** se quitó «convertir esas visitas en pedidos o reservas» de la ficha, el estratega, el analista de prospección y el QA. El ángulo nuevo reconoce, sin adular, que el negocio ya tiene la confianza del público; su página es la vitrina para quien ya lo está decidiendo: ve la carta, las fotos, el horario y cómo llegar, y pide por WhatsApp o reserva. También ayuda a que lo encuentren por su nombre y por lo que vende. La metáfora del «empleado que hace publicidad todo el día, todos los días del año, sin pagarle sueldo» es uno de los ángulos, no la plantilla de todos los mensajes.
- **EN_CAMINO:** se simplificó a reconocer la buena nota y a crecer en reseñas, sin la frase forzada de «la página de ventas».
- **Sin suposiciones ni reproches:** el QA rechaza con expresiones regulares «te cuesta», «no logras», «estás perdiendo», «te falta», «no has podido», «tienes problemas para», «no sabes» y «convertir visitas». «No encontramos tu página» sigue siendo un hecho válido. El `CHECKLIST` de los supervisores tiene el punto 13 y el foco de marca lo incluye; una prueba comprueba que `FOCUS` y el esquema siguen cuadrando.
- **Ángulos:** la lista vive en `contenido/mensaje.md` (`vitrina`, `empleado`, `busqueda`, `pedidos`, `clientes`) y se lee en cada uso. El estratega devuelve `angleId`; el código lo normaliza contra la lista y lo guarda en la estrategia del mensaje para medir después cuál responde mejor (fase 7c).
- **Beneficio concreto:** la guía y el estratega piden un beneficio para el tipo de negocio, no «aumentar tus ventas». El asunto del correo es corto y concreto, sin repetir el ángulo como eslogan.
- **Cierre:** se mantiene una sola llamada a la acción, la consulta inicial gratis con un ingeniero, pero como pregunta fácil de contestar. El QA exige una pregunta donde antes exigía la afirmación; los toques 1 y 2 siguen la misma regla y el toque 3 sigue sin llamada a la acción.
- **«Redactar de nuevo»:** `POST /api/outbox/{id}/redraft` marca el mensaje como `DESCARTADO` y devuelve el negocio a la cola (`SELECCIONADO`, `SEGUIMIENTO_PENDIENTE` o `POR_RESPONDER`, según el caso). Es distinto de «No contactar», que saca al negocio. El botón está en «Para enviar», en los programados y en los aplazados.
- **Versión de texto:** `DRAFT_TEXT_VERSION = 2` y la migración 9 añaden `draft.text_version` (por defecto 1). Los mensajes nuevos nacen con 2. Al arrancar, el piloto retira los `APROBADO`, `PROGRAMADO` y `APLAZADO` de tipo `CONTACTO` con versión anterior y los rehace; nunca toca los enviados ni las respuestas. Un correo programado se cancela primero con `cancelScheduled`, para que quede el registro del envío cancelado. Mientras el piloto los rehace, «Para enviar» avisa cuántos van («Se están rehaciendo N mensajes con las reglas nuevas»): el aviso se calcula con los mensajes retirados que aún no tienen un borrador posterior y cuyo negocio sigue en la cola.

## 17 novodecies. Menos agentes, más mensajes (2026-10-25)

- **El dueño preguntó si lo correcto eran tantos agentes o uno solo con pasos bien definidos.** Los datos le dieron la razón en lo de fondo:
  - el gasto no venía de «ser multiagente», sino del ciclo de revisión (4 llamadas por intento y hasta 4 intentos);
  - los jueces no mejoraban el mensaje: aprobaban con 5/5 mensajes flojos y rechazaban por detalles.
- **Decisión:** dos «agentes» con pasos fijos, dirigidos por código, como ya era la prospección.
  - Para redactar: redactor (enfoque y mensaje en una llamada) → corrector local → QA en código → revisor único, 2 intentos.
  - Lo que una regla puede comprobar va en el QA, que no cuesta nada.
- **El revisor es de otra familia** (Qwen) que el redactor (gpt-oss): no comparte sus sesgos y gasta otro cupo del día.
- **La calidad viene de los ejemplos, no de más jueces:** la guía lleva «Ejemplos aprobados», que el redactor imita sin copiar.
- **Cupo del día:**
  - Groq lo cuenta en una ventana móvil de 24 h. Está comprobado: el 2026-10-21 rechazó una key con 52.000 tokens desde la medianoche y 311.000 en las 24 h anteriores.
  - PrisBots lleva la misma cuenta con su registro, y:
    - no empieza un mensaje que no puede terminar (cuesta unos 12.000 tokens);
    - aparta para la redacción pendiente hasta el 60 % del cupo antes de investigar más.
  - Si el tope real resulta distinto de 200.000, se cambia en `DAILY_TOKENS`.
- **Imagen con el logo del negocio en el primer mensaje por chat:** queda como tarea aparte (`docs/tareas/imagen-con-logo.md`). Solo cuando haya logo, nunca en el primer correo, y como prueba medible.

## 17 vicies. Lo que ve el dueño: «Para enviar», canal, consulta y demos (2026-10-25)

- **«Para enviar» para enviar, no para auditar:** a la vista solo lo necesario para enviar. Lo técnico va escondido en «Ver detalles». Pestañas: 4 a la vista y el resto en «Más».
- **Canal (decisión del dueño):** correo → WhatsApp → Instagram de último, y nunca por la línea de pedidos. Escribirle a quien atiende los pedidos hace que nos ignoren o nos reporten, y se quema la cuenta.
  - El WhatsApp de un negocio de comida se toma como línea de pedidos, por el rubro, el nombre o la categoría de Google.
  - En los demás negocios, se descarta un canal si la ficha dice que por ahí llegan los pedidos, los domicilios o las reservas.
  - Consecuencia aceptada: menos negocios contactables.
- **Tarjeta solo con logo real:** con iniciales pierde el efecto. El logo lo sube el dueño (captura de su foto de perfil). No se descarga nada de Instagram: lo prohíben sus condiciones, bloquea a los bots y pondría en riesgo la cuenta de Prismond. La vía automática y permitida sería la API oficial de Meta, que quedó aplazada en la fase 6.
- **Tarjeta sin «así se vería»:** dice «Lo que tu propia página haría por ti». El dueño descartó la versión con un celular porque la tarjeta no muestra la página.
- **Operador externo:** el PDF le da todo para enviar, y el dueño marca la tanda en PrisBots, desmarcando lo que no salió. Así los seguimientos solo arrancan para lo que de verdad se envió. No hay «deshacer» después de marcar, porque la interacción ya quedó en el CRM y la lista blanca no permite borrar.
- **Demos:** el código hace lo repetible (crear el proyecto con el kit, copiar el logo, escribir el brief e instalar) y OpenCode solo adapta textos y colores siguiendo `DEMO.md`.
  - **Reglas del brief:** sin inventar historia, premios ni opiniones; fotos de Unsplash del kit, nunca de sus redes; aviso «Demo preparada por Prismond»; ni commits ni despliegue.
  - **Uso:** se muestra en la consulta compartiendo pantalla, no se envía (regla del §17 sexies).
  - **`opencode run --auto`** aprueba solo los permisos de OpenCode en esa carpeta: es lo que permite que trabaje sin que el dueño esté presente.
  - **Si PrisBots se reinicia a mitad de una demo,** queda como interrumpida.
- **Consulta:** la guía es un archivo editable (`contenido/consulta.md`), con secciones por paquete. «Preparar consulta» añade lo que ya sabemos del negocio, para no preguntarle lo que está en su ficha.

## 18. Decisiones pendientes

1. **Precio de Tienda en Línea:** depende de la modalidad (Express, Plan mensual o Propia) y del alcance; mientras tanto, la propuesta dice que se define en la consulta.
2. **Segundo dominio** para prospección (solo si se quiere pasar de 50 al día).
