# Datos de mercado

Los únicos datos con cifras que los bots pueden usar en un mensaje. Cada dato necesita:
- **id:** un nombre corto en minúsculas y con guiones;
- **dato:** la frase tal como se puede citar;
- **corto:** (opcional) la misma idea en una frase corta y fiel, para WhatsApp e Instagram;
- **fuente:** quién lo publicó y el año;
- **url:** dónde se puede comprobar;
- **paquetes:** a qué paquetes aplica (ids de `paquetes/`).

Solo se añaden datos comprobados en la fuente original. El verificador de hechos rechaza cualquier cifra de un mensaje que no esté aquí.
Nunca se presentan como resultados de clientes de Prismond ni como una promesa para el negocio: son datos del mercado.

```yaml
datos:
  # Comprobado el 2026-10-17 en la página oficial de ayuda de Google (versión en español).
  - id: google-perfil-completo
    dato: "Según Google, los negocios con su perfil completo en Google y Google Maps tienen un 70 % más de posibilidades de que los clientes los visiten y un 50 % más de que consideren comprarles."
    corto: "Según Google, un negocio con su perfil completo en Google Maps tiene un 70 % más de posibilidades de que los clientes lo visiten."
    fuente: "Google, Ayuda de Perfil de Empresa en Google"
    url: "https://support.google.com/business/answer/10515606?hl=es"
    paquetes: [presencia-digital]
  # Comprobado el 2026-10-17 en el PDF del Informe de cierre 2025 de la CCCE.
  - id: ccce-compras-en-linea-2025
    dato: "En 2025 los colombianos hicieron 684,6 millones de compras en línea, un 19,9 % más que en 2024."
    corto: "Según la Cámara Colombiana de Comercio Electrónico, en 2025 las compras en línea crecieron un 19,9 % en Colombia."
    fuente: "Cámara Colombiana de Comercio Electrónico (CCCE), Informe de cierre 2025"
    url: "https://ccce.org.co/wp-content/uploads/2017/06/V2-1-PUBLICO-INFORME-DE-CIERRE-2025.pdf"
    paquetes: [ventas-en-linea]
```
