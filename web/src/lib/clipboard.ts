/**
 * Copia texto al portapapeles. La operadora entra por Tailscale con http (no es un «contexto
 * seguro»), y ahí el navegador no da `navigator.clipboard`: se usa el método antiguo, que sí
 * funciona dentro de un clic.
 */
export async function copyText(text: string): Promise<boolean> {
  if (window.isSecureContext && navigator.clipboard) {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      // Sin permiso: se intenta con el método antiguo.
    }
  }
  const area = document.createElement('textarea')
  area.value = text
  area.setAttribute('readonly', '')
  area.style.position = 'fixed'
  area.style.opacity = '0'
  document.body.appendChild(area)
  area.select()
  area.setSelectionRange(0, text.length)
  try {
    return document.execCommand('copy')
  } catch {
    return false
  } finally {
    area.remove()
  }
}
