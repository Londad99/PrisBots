import { Alert, Button, Group, Modal, Radio, Stack, Text, Textarea } from '@mantine/core'
import { Ban } from 'lucide-react'
import { useState } from 'react'
import type { OutboxDraft } from '@/features/outbox/types'
import { DISCARD_REASONS, useOperatorDiscard, type DiscardReason } from './operatorApi'

const REASON_KEYS = Object.keys(DISCARD_REASONS) as DiscardReason[]

/** La operadora decide no escribirle a un negocio (contacto equivocado, cerrado…), con el motivo. */
export function OperatorDiscardButton({ draft, onDiscarded, compact = false }: { draft: OutboxDraft; onDiscarded?: () => void; compact?: boolean }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant="subtle" color="red" size={compact ? 'compact-sm' : 'sm'} leftSection={<Ban size={14} aria-hidden />} onClick={() => setOpen(true)}>
        No enviar
      </Button>
      {open && (
        <DiscardModal
          draft={draft}
          onClose={() => setOpen(false)}
          onDiscarded={() => {
            setOpen(false)
            onDiscarded?.()
          }}
        />
      )}
    </>
  )
}

function DiscardModal({ draft, onClose, onDiscarded }: { draft: OutboxDraft; onClose: () => void; onDiscarded: () => void }) {
  const discard = useOperatorDiscard()
  const [reason, setReason] = useState<DiscardReason | null>(null)
  const [note, setNote] = useState('')
  return (
    <Modal opened onClose={onClose} title={`No enviar a ${draft.business}`} centered>
      <Stack gap="sm">
        <Text size="sm">No se le manda este mensaje ni los siguientes. ¿Por qué?</Text>
        <Radio.Group value={reason} onChange={(value) => setReason(REASON_KEYS.find((key) => key === value) ?? null)} label="Motivo" required>
          <Stack gap={6} mt={4}>
            {REASON_KEYS.map((key) => (
              <Radio key={key} value={key} label={DISCARD_REASONS[key]} />
            ))}
          </Stack>
        </Radio.Group>
        <Textarea
          label="Detalle (opcional)"
          placeholder="Ej.: el Instagram es de un negocio de otro país"
          autosize
          minRows={2}
          maxLength={500}
          value={note}
          onChange={(event) => setNote(event.currentTarget.value)}
        />
        {discard.error && (
          <Alert color="red" variant="light">
            {discard.error.message}
          </Alert>
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            color="red"
            disabled={!reason}
            loading={discard.isPending}
            onClick={() => reason && discard.mutate({ draftId: draft.id, reason, note: note.trim() }, { onSuccess: onDiscarded })}
          >
            No enviar
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}
