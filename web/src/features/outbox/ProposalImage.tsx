import { Alert, Button, Group, Image, Stack, Text } from '@mantine/core'
import { useQueryClient } from '@tanstack/react-query'
import { CircleAlert, Download, FileText } from 'lucide-react'
import { useState } from 'react'
import { useCachedImageSrc } from '@/lib/imageCache'
import { CopyImageButton, LogoButtons } from './LogoControls'
import { proposalFileUrl, visualUrl, type ProposalVariant, type VisualKind } from './proposalApi'
import type { OutboxDraft } from './types'

const TITLES: Record<ProposalVariant, Record<'image' | 'pdf', string>> = {
  REFRESCO: { image: 'Imagen de la propuesta (envíala antes del mensaje)', pdf: 'Propuesta' },
  RESPUESTA: {
    image: 'Imagen de la propuesta con la inversión (envíala antes del mensaje)',
    pdf: 'Propuesta en PDF con la inversión (va adjunta al correo)',
  },
}

/** Al cambiar el logo se recarga la imagen y «Para enviar» (que sabe si hay logo). */
function useLogoRefresh(): [number, () => void] {
  const queryClient = useQueryClient()
  const [version, setVersion] = useState(0)
  return [version, () => {
    setVersion((current) => current + 1)
    void queryClient.invalidateQueries({ queryKey: ['outbox'] })
    void queryClient.invalidateQueries({ queryKey: ['operator'] })
  }]
}

/**
 * La propuesta que va con el refresco o la respuesta: imagen por chat o PDF por correo
 * (sale adjunto solo). En ambos casos, con el logo del negocio si lo hay.
 */
export function ProposalImage({ draft, variant, format }: { draft: OutboxDraft; variant: ProposalVariant; format: 'image' | 'pdf' }) {
  const [version, refresh] = useLogoRefresh()
  const [error, setError] = useState<string | null>(null)
  const url = proposalFileUrl(draft.id, format, variant, version)
  const src = useCachedImageSrc(url)

  return (
    <Stack gap="xs">
      <Text size="sm" fw={600}>
        {TITLES[variant][format]}
      </Text>
      {format === 'image' && (
        <Image src={src} alt={`Propuesta para ${draft.business}`} maw={280} radius="md" style={{ border: '1px solid var(--mantine-color-gray-3)' }} />
      )}
      {error && (
        <Alert color="red" icon={<CircleAlert size={16} />}>
          {error}
        </Alert>
      )}
      <Group gap="xs" wrap="wrap">
        {format === 'image' ? (
          <>
            <CopyImageButton url={url} onError={setError} />
            <Button component="a" href={src} download="propuesta.png" variant="default" leftSection={<Download size={16} aria-hidden />}>
              Descargar
            </Button>
          </>
        ) : (
          <Button component="a" href={url} target="_blank" rel="noopener noreferrer" variant="default" leftSection={<FileText size={16} aria-hidden />}>
            Ver PDF
          </Button>
        )}
        <LogoButtons leadId={draft.leadId} hasLogo={draft.hasLogo} onChange={refresh} onError={setError} />
      </Group>
    </Stack>
  )
}

const VISUAL_TEXT: Record<VisualKind, { title: string; alt: string; unavailable: string }> = {
  sketch: {
    title: 'Boceto de su página (envíalo primero)',
    alt: 'Boceto de la página de',
    unavailable: 'No se pudo armar el boceto: el mensaje va sin él.',
  },
  google: {
    title: 'Cómo lo ven hoy en Google (envíala antes del mensaje)',
    alt: 'Cómo ven hoy en Google a',
    unavailable: 'Ya tiene página propia: este seguimiento va sin imagen.',
  },
}

/**
 * Boceto de su página (respuesta) o cómo lo ven hoy en Google (día 7). El boceto usa su logo y sus
 * colores: con logo queda mucho mejor, por eso se ofrece subirlo.
 */
export function VisualImage({ draft, kind }: { draft: OutboxDraft; kind: VisualKind }) {
  const [version, refresh] = useLogoRefresh()
  const [error, setError] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  const url = visualUrl(draft.id, kind, version)
  const src = useCachedImageSrc(url)
  const copy = VISUAL_TEXT[kind]

  return (
    <Stack gap="xs">
      <Text size="sm" fw={600}>
        {copy.title}
      </Text>
      {failed ? (
        <Text size="sm" c="dimmed">
          {copy.unavailable}
        </Text>
      ) : (
        <Image src={src} alt={`${copy.alt} ${draft.business}`} maw={280} radius="md" style={{ border: '1px solid var(--mantine-color-gray-3)' }} onError={() => setFailed(true)} />
      )}
      {error && (
        <Alert color="red" icon={<CircleAlert size={16} />}>
          {error}
        </Alert>
      )}
      <Group gap="xs" wrap="wrap">
        {!failed && <CopyImageButton url={url} onError={setError} />}
        {kind === 'sketch' && <LogoButtons leadId={draft.leadId} hasLogo={draft.hasLogo} onChange={() => { setFailed(false); refresh() }} onError={setError} />}
      </Group>
    </Stack>
  )
}
