import { Badge, Button, Card, Group, SegmentedControl, Stack, Text, Title } from '@mantine/core'
import { Eye, EyeOff } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useMarkNotSeen } from './outboxApi'
import { CHANNEL_META, CRM_PENDING_PREFIX, formatColombia, type OutboxDraft } from './types'

/** El mensaje tal cual salió o saldrá: asunto, cuerpo y firma. */
export function MessagePreview({ draft }: { draft: OutboxDraft }) {
  return (
    <Card bg="gray.0" padding="md" radius="md">
      {draft.subject && (
        <Text size="sm" mb="xs">
          <b>Asunto:</b> {draft.subject}
        </Text>
      )}
      <Text size="sm" style={{ whiteSpace: 'pre-wrap', lineHeight: 1.6 }}>
        {draft.body}
      </Text>
      {draft.signature && (
        <Text size="sm" c="dimmed" mt="sm" style={{ whiteSpace: 'pre-wrap' }}>
          {draft.signature}
        </Text>
      )}
    </Card>
  )
}

/** Botón «Ver» que abre y cierra el mensaje debajo de la fila. */
export function useMessageToggle(label: string): { open: boolean; button: ReactNode } {
  const [open, setOpen] = useState(false)
  const button = (
    <Button size="compact-sm" variant="default" leftSection={open ? <EyeOff size={14} aria-hidden /> : <Eye size={14} aria-hidden />} onClick={() => setOpen(!open)}>
      {open ? 'Ocultar' : label}
    </Button>
  )
  return { open, button }
}

type Filter = 'TODOS' | 'EMAIL' | 'CHAT'

const FILTERS = [
  { value: 'TODOS', label: 'Todos' },
  { value: 'EMAIL', label: 'Correos' },
  { value: 'CHAT', label: 'WhatsApp e Instagram' },
]

/** Lo que ya salió: a quién, por dónde, cuándo y el mensaje exacto. */
export function SentCard({ drafts, onReply, crmPending }: { drafts: OutboxDraft[]; onReply: (draft: OutboxDraft) => void; crmPending: (draft: OutboxDraft) => ReactNode }) {
  const [filter, setFilter] = useState<Filter>('TODOS')
  const shown = drafts.filter((draft) => filter === 'TODOS' || (filter === 'EMAIL' ? draft.channel === 'EMAIL' : draft.channel !== 'EMAIL'))
  return (
    <Card withBorder padding="lg">
      <Group justify="space-between" mb="xs" wrap="wrap">
        <div>
          <Title order={3} size="h5">
            Enviados ({drafts.length})
          </Title>
          <Text size="sm" c="dimmed">
            Los últimos {drafts.length}, del más reciente al más antiguo (hora de Colombia).
          </Text>
        </div>
        <SegmentedControl size="xs" value={filter} onChange={(value) => setFilter(value as Filter)} data={FILTERS} aria-label="Filtrar enviados por canal" />
      </Group>
      {shown.length === 0 && (
        <Text size="sm" c="dimmed" py="xs">
          Nada enviado por este canal todavía.
        </Text>
      )}
      {shown.map((draft) => (
        <SentRow key={draft.id} draft={draft} onReply={() => onReply(draft)} crmPending={crmPending(draft)} />
      ))}
    </Card>
  )
}

function SentRow({ draft, onReply, crmPending }: { draft: OutboxDraft; onReply: () => void; crmPending: ReactNode }) {
  const { open, button } = useMessageToggle('Ver mensaje')
  const notSeen = useMarkNotSeen()
  return (
    <Stack gap="xs" py={6} style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}>
      <Group justify="space-between" wrap="wrap">
        <div>
          <Group gap={6}>
            <Text size="sm" fw={500}>
              {draft.business}
            </Text>
            <Badge size="sm" color={CHANNEL_META[draft.channel].tone} variant="light">
              {CHANNEL_META[draft.channel].label}
            </Badge>
          </Group>
          <Text size="xs" c="dimmed">
            Para {draft.recipient} · {draft.sentAt && formatColombia(draft.sentAt)}
            {draft.subject && ` · ${draft.subject}`}
          </Text>
          {draft.error?.startsWith(CRM_PENDING_PREFIX) && crmPending}
        </div>
        <Group gap={6} wrap="wrap" justify="flex-end">
          {button}
          {draft.canMarkNotSeen && (
            <Button size="compact-sm" variant="default" loading={notSeen.isPending} onClick={() => notSeen.mutate(draft.id)}>
              No lo ha visto
            </Button>
          )}
          <Button size="compact-sm" variant="light" onClick={onReply}>
            Registrar respuesta
          </Button>
        </Group>
      </Group>
      {notSeen.error && (
        <Text size="xs" c="red">
          {notSeen.error.message}
        </Text>
      )}
      {open && <MessagePreview draft={draft} />}
    </Stack>
  )
}
