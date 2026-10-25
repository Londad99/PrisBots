import { Alert, Button, Checkbox, Group, Modal, Stack, Text } from '@mantine/core'
import { CircleAlert } from 'lucide-react'
import { useState } from 'react'
import { useMarkSentBatch } from './outboxApi'
import { CHANNEL_META, targetLabel, type OutboxDraft } from './types'

/**
 * «Marcar tanda como enviada»: todos vienen marcados; desmarcas los que el operador no envió.
 * Solo los marcados quedan como enviados (en PrisBots y en el CRM) y arrancan sus seguimientos.
 */
export function BatchSentModal({ drafts, onClose }: { drafts: OutboxDraft[]; onClose: () => void }) {
  const [selected, setSelected] = useState<Set<number>>(() => new Set(drafts.map((draft) => draft.id)))
  const batch = useMarkSentBatch()
  const toggle = (id: number) =>
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  return (
    <Modal opened onClose={onClose} title="Marcar tanda como enviada" size="lg">
      <Stack gap="sm">
        <Text size="sm" c="dimmed">
          Desmarca los que no se enviaron: esos se quedan en «Para enviar».
        </Text>
        {drafts.map((draft) => (
          <Checkbox
            key={draft.id}
            checked={selected.has(draft.id)}
            onChange={() => toggle(draft.id)}
            label={`${draft.business} · ${CHANNEL_META[draft.channel].label} ${targetLabel(draft)}`}
          />
        ))}
        {batch.error && (
          <Alert color="red" icon={<CircleAlert size={16} />}>
            {batch.error.message}
          </Alert>
        )}
        {batch.data && batch.data.failed.length > 0 && (
          <Alert color="orange" icon={<CircleAlert size={16} />} title={`${batch.data.sent} marcados; estos no:`}>
            {batch.data.failed.map((item) => (
              <Text key={item} size="sm">
                {item}
              </Text>
            ))}
          </Alert>
        )}
        <Group justify="flex-end" mt="sm">
          <Button variant="default" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            color="green"
            disabled={selected.size === 0}
            loading={batch.isPending}
            onClick={() =>
              batch.mutate([...selected], {
                onSuccess: (result) => {
                  if (result.failed.length === 0) onClose()
                },
              })
            }
          >
            Marcar {selected.size} como enviados
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}
