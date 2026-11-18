import { ActionIcon, Alert, Anchor, Badge, Box, Button, Card, Collapse, Group, Menu, SimpleGrid, Stack, Text } from '@mantine/core'
import { Check, CircleAlert, ExternalLink, Info, MoreHorizontal, RotateCcw, Send, X } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { CopyTextButton } from '@/components/CopyTextButton'
import { useConfirmRecipient, useDiscardDraft, useMarkSent, useOperatorMarkSent, useRedraft, useScheduleEmail } from './outboxApi'
import { ProposalImage, VisualImage } from './ProposalImage'
import { CHANNEL_META, targetLabel, type OutboxDraft } from './types'

function badgeLabel(draft: OutboxDraft): string | null {
  if (draft.kind === 'RESPUESTA') return 'Respuesta con propuesta'
  if (draft.touch === 0) return draft.strategy?.variant ? `Alternativa ${draft.strategy.variant}` : null
  return draft.touch === 3 ? 'Despedida' : `Seguimiento ${draft.touch}`
}

/** El seguimiento del día 7 por chat va con cómo lo ven hoy en Google. */
const GOOGLE_VIEW_TOUCH = 2

/**
 * Desde el 2026-11-01: la respuesta por chat lleva el boceto de su página y la propuesta (por correo,
 * el PDF); el día 7, cómo lo ven hoy en Google. El primer mensaje y los demás toques van sin imagen.
 */
export function MessageImage({ draft }: { draft: OutboxDraft }) {
  if (draft.kind === 'RESPUESTA') {
    if (draft.channel === 'EMAIL') return <ProposalImage draft={draft} variant="RESPUESTA" format="pdf" />
    return (
      <Stack gap="md">
        <VisualImage draft={draft} kind="sketch" />
        <ProposalImage draft={draft} variant="RESPUESTA" format="image" />
      </Stack>
    )
  }
  if (draft.channel !== 'EMAIL' && draft.touch === GOOGLE_VIEW_TOUCH) return <VisualImage draft={draft} kind="google" />
  return null
}

export const hasImage = (draft: OutboxDraft) => draft.kind === 'RESPUESTA' || (draft.channel !== 'EMAIL' && draft.touch === GOOGLE_VIEW_TOUCH)

/**
 * Un mensaje aprobado: lo abres, lo pegas (con su imagen) y marcas «Ya lo envié».
 * operator: la vista de la operadora, sin «Redactar de nuevo» ni «No contactar».
 */
export function DraftCard({
  draft, dryRun, operator = false, extraActions = null,
}: { draft: OutboxDraft; dryRun: boolean; operator?: boolean; extraActions?: ReactNode }) {
  const adminMarkSent = useMarkSent()
  const operatorMarkSent = useOperatorMarkSent()
  const markSent = operator ? operatorMarkSent : adminMarkSent
  const discard = useDiscardDraft()
  const redraft = useRedraft()
  const schedule = useScheduleEmail()
  const confirmRecipient = useConfirmRecipient()
  const [details, setDetails] = useState(false)
  const fullText = [draft.body, draft.signature].filter(Boolean).join('\n\n')
  const error = markSent.error ?? discard.error ?? redraft.error ?? schedule.error

  return (
    <Card withBorder padding="lg" radius="md">
      <Group justify="space-between" align="flex-start" wrap="nowrap" gap="xs" mb="md">
        <div style={{ minWidth: 0 }}>
          <Group gap={8} wrap="wrap">
            <Text fw={700} size="lg">
              {draft.business}
            </Text>
            <Badge color={CHANNEL_META[draft.channel].tone} variant="light">
              {CHANNEL_META[draft.channel].label}
            </Badge>
            {badgeLabel(draft) && (
              <Badge color={draft.kind === 'RESPUESTA' ? 'teal' : 'blue'} variant="filled">
                {badgeLabel(draft)}
              </Badge>
            )}
          </Group>
          <Text size="sm" c="dimmed">
            Para:{' '}
            {draft.link ? (
              <Anchor href={draft.link} target="_blank" rel="noopener noreferrer" size="sm">
                {targetLabel(draft)}
              </Anchor>
            ) : (
              targetLabel(draft)
            )}
          </Text>
        </div>
        {!operator && <MoreActions draft={draft} details={details} onToggleDetails={() => setDetails((open) => !open)} redraft={() => redraft.mutate(draft.id)} discard={() => discard.mutate(draft.id)} />}
      </Group>

      {draft.theirMessage && (
        <Alert color="gray" variant="light" title="Lo que nos respondió" mb="md">
          <Text size="sm" style={{ whiteSpace: 'pre-wrap' }}>
            {draft.theirMessage}
          </Text>
        </Alert>
      )}

      <SimpleGrid cols={{ base: 1, sm: hasImage(draft) ? 2 : 1 }} spacing="lg" mb="md">
        <Box p="md" bg="gray.0" style={{ borderRadius: 'var(--mantine-radius-md)' }}>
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
        </Box>
        <MessageImage draft={draft} />
      </SimpleGrid>

      <Collapse in={details}>
        <Details draft={draft} />
      </Collapse>
      {draft.channel === 'EMAIL' && dryRun && (
        <Text size="xs" c="dimmed" mb="sm">
          Modo simulación activado: para enviarlo de verdad, desactívalo en Ajustes.
        </Text>
      )}
      {draft.held && draft.held !== draft.error && (
        <Alert color="red" icon={<CircleAlert size={16} />} mb="sm">
          {draft.held}
          {draft.recipientDoubt && !operator && (
            <Group gap="xs" mt="xs">
              {draft.link && (
                <Button component="a" href={draft.link} target="_blank" rel="noopener noreferrer" size="compact-sm" variant="default" leftSection={<ExternalLink size={14} aria-hidden />}>
                  Ver el contacto
                </Button>
              )}
              <Button size="compact-sm" color="green" loading={confirmRecipient.isPending} onClick={() => confirmRecipient.mutate(draft.id)}>
                Sí es su contacto
              </Button>
            </Group>
          )}
        </Alert>
      )}
      {(draft.error || error) && (
        <Alert color={error ? 'red' : 'orange'} icon={<CircleAlert size={16} />} mb="sm">
          {error?.message ?? draft.error}
        </Alert>
      )}

      <Group gap="xs" wrap="wrap">
        <SendActions draft={draft} fullText={fullText} dryRun={dryRun} schedule={() => schedule.mutate(draft.id)} scheduling={schedule.isPending} />
        <Button color="green" leftSection={<Check size={16} aria-hidden />} loading={markSent.isPending} onClick={() => markSent.mutate(draft.id)}>
          {draft.channel === 'EMAIL' ? 'Ya lo envié a mano' : 'Ya lo envié'}
        </Button>
        {extraActions}
      </Group>
    </Card>
  )
}

interface MoreActionsProps {
  draft: OutboxDraft
  details: boolean
  onToggleDetails: () => void
  redraft: () => void
  discard: () => void
}

function MoreActions({ draft, details, onToggleDetails, redraft, discard }: MoreActionsProps) {
  return (
    <Menu position="bottom-end" withinPortal>
      <Menu.Target>
        <ActionIcon variant="subtle" color="gray" size="lg" aria-label={`Más opciones para ${draft.business}`}>
          <MoreHorizontal size={18} aria-hidden />
        </ActionIcon>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Item leftSection={<Info size={14} aria-hidden />} onClick={onToggleDetails}>
          {details ? 'Ocultar detalles' : 'Ver detalles'}
        </Menu.Item>
        <Menu.Item leftSection={<RotateCcw size={14} aria-hidden />} onClick={redraft}>
          Redactar de nuevo
        </Menu.Item>
        <Menu.Item color="red" leftSection={<X size={14} aria-hidden />} onClick={discard}>
          No contactar
        </Menu.Item>
      </Menu.Dropdown>
    </Menu>
  )
}

/** Lo técnico, escondido: el enfoque, la nota del revisor y los intentos. */
function Details({ draft }: { draft: OutboxDraft }) {
  const review = draft.reviews[0]
  return (
    <Stack gap={4} mb="md" p="sm" style={{ border: '1px dashed var(--mantine-color-gray-3)', borderRadius: 'var(--mantine-radius-md)' }}>
      {draft.strategy?.angle && (
        <Text size="xs">
          <b>Enfoque:</b> {draft.strategy.angle}
        </Text>
      )}
      {review && (
        <Text size="xs">
          <b>Revisor:</b> {average(review.scores)}/5
        </Text>
      )}
      <Text size="xs">
        <b>Intentos:</b> {draft.attempts}
      </Text>
    </Stack>
  )
}

interface SendActionsProps {
  draft: OutboxDraft
  fullText: string
  dryRun: boolean
  schedule: () => void
  scheduling: boolean
}

function SendActions({ draft, fullText, dryRun, schedule, scheduling }: SendActionsProps) {
  if (draft.channel === 'EMAIL') {
    return (
      <>
        <Button leftSection={<Send size={16} aria-hidden />} loading={scheduling} disabled={dryRun} onClick={schedule}>
          Programar envío
        </Button>
        {draft.subject && <CopyTextButton value={draft.subject} label="Copiar asunto" />}
        <CopyTextButton value={fullText} label="Copiar mensaje" />
      </>
    )
  }
  return (
    <>
      {draft.link && (
        <Button component="a" href={draft.link} target="_blank" rel="noopener noreferrer" variant="default" leftSection={<ExternalLink size={16} aria-hidden />}>
          {draft.channel === 'WHATSAPP' ? 'Abrir WhatsApp' : 'Abrir Instagram'}
        </Button>
      )}
      <CopyTextButton value={fullText} label="Copiar mensaje" />
    </>
  )
}

function average(scores: number[]): string {
  if (scores.length === 0) return '—'
  return (scores.reduce((sum, score) => sum + score, 0) / scores.length).toFixed(1)
}

/** Lo último que impidió aprobarlo, para entender por qué se aplazó. */
export function PostponedItem({ draft }: { draft: OutboxDraft }) {
  const discard = useDiscardDraft()
  const redraft = useRedraft()
  const last = draft.history[draft.history.length - 1]
  return (
    <Stack gap={4} py="xs" style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}>
      <Group justify="space-between" wrap="wrap">
        <Text size="sm" fw={500}>
          {draft.business}
        </Text>
        <Group gap={6} wrap="wrap" justify="flex-end">
          <Button
            size="compact-xs"
            variant="light"
            leftSection={<RotateCcw size={14} aria-hidden />}
            aria-label={`Redactar de nuevo el mensaje para ${draft.business}`}
            loading={redraft.isPending}
            onClick={() => redraft.mutate(draft.id)}
          >
            Redactar de nuevo
          </Button>
          <Button size="compact-xs" variant="subtle" color="gray" loading={discard.isPending} onClick={() => discard.mutate(draft.id)}>
            No contactar
          </Button>
        </Group>
      </Group>
      {last?.problems.slice(0, 2).map((problem) => (
        <Text key={problem} size="xs" c="dimmed">
          · {problem}
        </Text>
      ))}
    </Stack>
  )
}
