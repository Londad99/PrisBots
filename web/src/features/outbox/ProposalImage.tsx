import { Alert, Button, FileButton, Group, Image, Stack, Text } from '@mantine/core'
import { CircleAlert, Download, Globe, ImageUp, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { proposalImageUrl, useFindLogo, useRemoveLogo, useUploadLogo } from './proposalApi'
import type { OutboxDraft } from './types'

/** Imagen de la propuesta del refresco por chat: se descarga y se envía junto al mensaje. */
export function ProposalImage({ draft }: { draft: OutboxDraft }) {
  const [version, setVersion] = useState(0)
  const [readError, setReadError] = useState<string | null>(null)
  const refresh = { onSuccess: () => setVersion((current) => current + 1) }
  const upload = useUploadLogo()
  const find = useFindLogo()
  const remove = useRemoveLogo()
  const error = readError ?? upload.error?.message ?? find.error?.message ?? remove.error?.message
  const url = proposalImageUrl(draft.id, version)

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
        Imagen de la propuesta (envíala junto al mensaje)
      </Text>
      <Image src={url} alt={`Propuesta para ${draft.business}`} maw={320} radius="md" style={{ border: '1px solid var(--mantine-color-gray-3)' }} />
      <Text size="xs" c="dimmed">
        Si sale con las iniciales del negocio, falta su logo: búscalo en su web o súbelo (PNG o JPG, máximo 2 MB).
      </Text>
      {error && (
        <Alert color="red" icon={<CircleAlert size={16} />}>
          {error}
        </Alert>
      )}
      <Group gap="xs" wrap="wrap">
        <Button component="a" href={url} download variant="default" leftSection={<Download size={16} aria-hidden />}>
          Descargar imagen
        </Button>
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
