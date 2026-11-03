import { Button, FileButton } from '@mantine/core'
import { Check, Copy, Download, Globe, ImageUp, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { cachedBlob, useCachedImageSrc } from '@/lib/imageCache'
import { useFindLogo, useRemoveLogo, useUploadLogo } from './proposalApi'

const COPIED_MS = 2_000

/**
 * Copia la imagen al portapapeles: se pega con Ctrl+V en el chat de Instagram o WhatsApp Web.
 * Por Tailscale (http) el navegador no deja copiar imágenes: ahí el botón la descarga.
 */
export function CopyImageButton({ url, onError, primary = false }: { url: string; onError: (message: string | null) => void; primary?: boolean }) {
  const [copied, setCopied] = useState(false)
  const src = useCachedImageSrc(url)
  if (!window.isSecureContext || typeof ClipboardItem === 'undefined') {
    return (
      <Button component="a" href={src} download="imagen.png" variant={primary ? 'filled' : 'default'} leftSection={<Download size={16} aria-hidden />}>
        Descargar imagen
      </Button>
    )
  }
  const copy = async () => {
    onError(null)
    try {
      // La promesa va dentro del ClipboardItem: así el navegador no pierde el permiso del clic mientras descarga.
      const png = cachedBlob(url).then((blob) => {
        if (!blob) throw new Error('imagen')
        return blob
      })
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })])
      setCopied(true)
      setTimeout(() => setCopied(false), COPIED_MS)
    } catch {
      onError('No se pudo copiar la imagen: descárgala y adjúntala.')
    }
  }
  return (
    <Button variant={primary ? 'filled' : 'default'} leftSection={copied ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />} onClick={() => void copy()}>
      {copied ? 'Imagen copiada' : 'Copiar imagen'}
    </Button>
  )
}

interface LogoButtonsProps {
  leadId: number
  hasLogo: boolean
  /** Se llama al cambiar el logo: la imagen se vuelve a pedir. */
  onChange: () => void
  onError: (message: string | null) => void
}

/** Subir, buscar en su web o quitar el logo del negocio. */
export function LogoButtons({ leadId, hasLogo, onChange, onError }: LogoButtonsProps) {
  const upload = useUploadLogo()
  const find = useFindLogo()
  const remove = useRemoveLogo()
  const done = { onSuccess: onChange, onError: (error: Error) => onError(error.message) }

  const onFile = (file: File | null) => {
    if (!file) return
    onError(null)
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') upload.mutate({ leadId, dataUrl: reader.result }, done)
    }
    reader.onerror = () => onError('No se pudo leer la imagen.')
    reader.readAsDataURL(file)
  }

  return (
    <>
      <FileButton onChange={onFile} accept="image/png,image/jpeg">
        {(props) => (
          <Button {...props} variant={hasLogo ? 'default' : 'filled'} loading={upload.isPending} leftSection={<ImageUp size={16} aria-hidden />}>
            {hasLogo ? 'Cambiar logo' : 'Subir logo'}
          </Button>
        )}
      </FileButton>
      {!hasLogo && (
        <Button variant="default" loading={find.isPending} leftSection={<Globe size={16} aria-hidden />} onClick={() => find.mutate(leadId, done)}>
          Buscar en su web
        </Button>
      )}
      {hasLogo && (
        <Button variant="subtle" color="gray" loading={remove.isPending} leftSection={<Trash2 size={16} aria-hidden />} onClick={() => remove.mutate(leadId, done)}>
          Quitar logo
        </Button>
      )}
    </>
  )
}
