import { useEffect, useState } from 'react'

/**
 * Imágenes de los mensajes guardadas en memoria mientras la pestaña está abierta: si el PC de
 * PrisBots se suspende, la operadora las sigue viendo, copiando y descargando.
 */

const blobs = new Map<string, Promise<Blob | null>>()
const objectUrls = new Map<string, string>()

export function cachedBlob(url: string): Promise<Blob | null> {
  let blob = blobs.get(url)
  if (!blob) {
    blob = fetch(url)
      .then((response) => (response.ok ? response.blob() : null))
      .catch(() => null)
      .then((result) => {
        // Si falló, se vuelve a intentar la próxima vez.
        if (!result) blobs.delete(url)
        else objectUrls.set(url, URL.createObjectURL(result))
        return result
      })
    blobs.set(url, blob)
  }
  return blob
}

/** La dirección para mostrar la imagen: la copia en memoria cuando ya está, si no la del servidor. */
export function useCachedImageSrc(url: string): string {
  const [src, setSrc] = useState(() => objectUrls.get(url) ?? url)
  useEffect(() => {
    let active = true
    setSrc(objectUrls.get(url) ?? url)
    void cachedBlob(url).then(() => {
      const cached = objectUrls.get(url)
      if (active && cached) setSrc(cached)
    })
    return () => {
      active = false
    }
  }, [url])
  return src
}
