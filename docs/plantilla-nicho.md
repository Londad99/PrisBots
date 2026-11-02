# Plantilla de un nicho de Prismond Labs

Copia el bloque de abajo a un archivo nuevo en `paquetes/` (por ejemplo `paquetes/pedidos-panaderias.md`), cambia lo que está en <...> y deja `estado: BORRADOR` mientras lo preparas. Desde la pestaña «Labs» lo pasas a «Probando» cuando quieras empezar.

Antes de empezar, crea en el CRM la categoría del nicho (Categorías) y el servicio del catálogo con el producto: el CRM no cambia, solo se usan esas dos cosas.

Qué hace PrisBots con un nicho en «Probando»:
- **Prospección:** busca primero sus búsquedas en Google Maps e importa los negocios con su categoría.
- **Priorización:** sus negocios (por la categoría) tienen su propio cupo diario y no gastan el de los paquetes de siempre. Un correo sigue respetando el calentamiento.
- **Redacción:** a esos negocios solo se les ofrece este producto, con la sección «Primer mensaje del nicho» sumada a la guía general (las alternativas A, B y C siguen igual).
- **Labs:** cuenta contactados, respuestas e interesados; los anticipos los registras tú.

```markdown
---
id: <id-en-minusculas-con-guiones>
nombre: <Nombre del producto para el cliente>
orden: 20
prospectar: false
precioImplementacionCOP: <precio o null>
mensualidadCOP: <precio o null>
idealPara:
  - <qué negocio del nicho>
nicho:
  categoria: <Categoría exacta del CRM>
  busquedas:
    - <lo que se busca en Google Maps>
    - <otra búsqueda>
  estado: BORRADOR
  cupoDiario: 10
---
## Incluye
- <qué recibe>

## Qué recibes
- <en palabras del cliente>

## Beneficios
- <qué gana>

## Primer mensaje del nicho
<De qué hablarle a este rubro: el problema concreto que vimos y la pregunta que lo abre. Ej.: «Pregunta si los pedidos para el desayuno le llegan por WhatsApp la noche anterior».>
```
