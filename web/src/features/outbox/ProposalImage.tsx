import { Alert, Button, Group, Image, Stack, Text } from '@mantine/core'
import { useQueryClient } from '@tanstack/react-query'
import { CircleAlert, Download, FileText } from 'lucide-react'
import { useState } from 'react'
import { CopyImageButton, LogoButtons } from './LogoControls'
import { cardUrl, proposalFileUrl, type ProposalVariant } from './proposalApi'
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

  return (
    <Stack gap="xs">
      <Text size="sm" fw={600}>
        {TITLES[variant][format]}
      </Text>
      {format === 'image' && (
        <Image src={url} alt={`Propuesta para ${draft.business}`} maw={280} radius="md" style={{ border: '1px solid var(--mantine-color-gray-3)' }} />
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
            <Button component="a" href={url} download variant="default" leftSection={<Download size={16} aria-hidden />}>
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

/** Tarjeta del primer mensaje por chat: con logo, se ve y se copia; sin logo, se pide subirlo. */
export function BusinessCardImage({ draft }: { draft: OutboxDraft }) {
  const [version, refresh] = useLogoRefresh()
  const [error, setError] = useState<string | null>(null)
  const url = cardUrl(draft.id, version)

  return (
    <Stack gap="xs">
      <Text size="sm" fw={600}>
        {draft.hasLogo ? 'Tarjeta (envíala antes del mensaje)' : 'Tarjeta con su logo'}
      </Text>
      {draft.hasLogo ? (
        <Image src={url} alt={`Tarjeta para ${draft.business}`} maw={280} radius="md" style={{ border: '1px solid var(--mantine-color-gray-3)' }} />
      ) : (
        <Text size="sm" c="dimmed">
          Sube su logo (por ejemplo, una captura de su foto de perfil) y aquí aparece la tarjeta lista para copiar. Sin logo, el mensaje va solo.
        </Text>
      )}
      {error && (
        <Alert color="red" icon={<CircleAlert size={16} />}>
          {error}
        </Alert>
      )}
      <Group gap="xs" wrap="wrap">
        {draft.hasLogo && <CopyImageButton url={url} onError={setError} />}
        <LogoButtons leadId={draft.leadId} hasLogo={draft.hasLogo} onChange={refresh} onError={setError} />
      </Group>
    </Stack>
  )
}
