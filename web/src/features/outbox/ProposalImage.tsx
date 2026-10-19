import { Alert, Button, FileButton, Group, Image, Stack, Text } from '@mantine/core'
import { Check, CircleAlert, Copy, Download, FileText, Globe, ImageUp, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { proposalFileUrl, useFindLogo, useRemoveLogo, useUploadLogo, type ProposalVariant } from './proposalApi'
import type { OutboxDraft } from './types'

const COPIED_MS = 2_000

/** Copia la imagen al portapapeles: se pega con Ctrl+V en el chat de Instagram o WhatsApp Web. */
function CopyImageButton({ url, onError }: { url: string; onError: (message: string | null) => void }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    onError(null)
    try {
      // La promesa va dentro del ClipboardItem: así el navegador no pierde el permiso del clic mientras descarga.
      const png = fetch(url).then((response) => {
        if (!response.ok) throw new Error('imagen')
        return response.blob()
      })
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })])
      setCopied(true)
      setTimeout(() => setCopied(false), COPIED_MS)
    } catch {
      onError('No se pudo copiar la imagen: descárgala y adjúntala.')
    }
  }
  return (
    <Button variant="default" leftSection={copied ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />} onClick={() => void copy()}>
      {copied ? 'Imagen copiada' : 'Copiar imagen'}
    </Button>
  )
}

const TITLES: Record<ProposalVariant, Record<'image' | 'pdf', string>> = {
  REFRESCO: { image: 'Imagen de la propuesta (envíala junto al mensaje)', pdf: 'Propuesta' },
  RESPUESTA: {
    image: 'Imagen de la propuesta con la inversión (envíala junto al mensaje)',
    pdf: 'Propuesta en PDF con la inversión (va adjunta al correo)',
  },
}

/**
 * La propuesta que va con el mensaje: imagen por chat (se descarga y se envía) o PDF por correo
 * (sale adjunto solo). En ambos casos, con el logo del negocio si lo hay.
 */
export function ProposalImage({ draft, variant, format }: { draft: OutboxDraft; variant: ProposalVariant; format: 'image' | 'pdf' }) {
  const [version, setVersion] = useState(0)
  const [readError, setReadError] = useState<string | null>(null)
  const refresh = { onSuccess: () => setVersion((current) => current + 1) }
  const upload = useUploadLogo()
  const find = useFindLogo()
  const remove = useRemoveLogo()
  const error = readError ?? upload.error?.message ?? find.error?.message ?? remove.error?.message
  const url = proposalFileUrl(draft.id, format, variant, version)

  const onFile = (file: File | null) => {
    if (!file) return
    setReadError(null)
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') upload.mutate({ leadId: draft.leadId, dataUrl: reader.result }, refresh)
    }
    reader.onerror = () => setReadError('No se pudo leer la imagen.')
    reader.readAsDataURL(file)
  }

  return (
    <Stack gap="xs" mb="md">
      <Text size="sm" fw={500}>
        {TITLES[variant][format]}
      </Text>
      {format === 'image' && (
        <Image src={url} alt={`Propuesta para ${draft.business}`} maw={320} radius="md" style={{ border: '1px solid var(--mantine-color-gray-3)' }} />
      )}
      <Text size="xs" c="dimmed">
        Si sale con las iniciales del negocio, falta su logo: búscalo en su web o súbelo (PNG o JPG, máximo 2 MB).
      </Text>
      {error && (
        <Alert color="red" icon={<CircleAlert size={16} />}>
          {error}
        </Alert>
      )}
      <Group gap="xs" wrap="wrap">
        {format === 'image' ? (
          <>
            <CopyImageButton url={url} onError={setReadError} />
            <Button component="a" href={url} download variant="default" leftSection={<Download size={16} aria-hidden />}>
              Descargar imagen
            </Button>
          </>
        ) : (
          <Button component="a" href={url} target="_blank" rel="noopener noreferrer" variant="default" leftSection={<FileText size={16} aria-hidden />}>
            Ver PDF
          </Button>
        )}
        <FileButton onChange={onFile} accept="image/png,image/jpeg">
          {(props) => (
            <Button {...props} variant="default" loading={upload.isPending} leftSection={<ImageUp size={16} aria-hidden />}>
              Subir logo
            </Button>
          )}
        </FileButton>
        <Button variant="default" loading={find.isPending} leftSection={<Globe size={16} aria-hidden />} onClick={() => find.mutate(draft.leadId, refresh)}>
          Buscar logo en su web
        </Button>
        <Button variant="subtle" color="gray" loading={remove.isPending} leftSection={<Trash2 size={16} aria-hidden />} onClick={() => remove.mutate(draft.leadId, refresh)}>
          Quitar logo
        </Button>
      </Group>
    </Stack>
  )
}
