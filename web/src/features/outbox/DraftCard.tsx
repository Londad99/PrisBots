import { Alert, Badge, Button, Card, CopyButton, Group, Stack, Text } from '@mantine/core'
import { Check, CircleAlert, Copy, ExternalLink, RotateCcw, Send, X } from 'lucide-react'
import { useDiscardDraft, useMarkSent, useRedraft, useScheduleEmail } from './outboxApi'
import { ProposalImage } from './ProposalImage'
import { CHANNEL_META, type OutboxDraft } from './types'

/** El refresco (toque 2) por WhatsApp o Instagram va con la imagen de la propuesta. */
const PROPOSAL_TOUCH = 2

function badgeLabel(draft: OutboxDraft): string | null {
  if (draft.kind === 'RESPUESTA') return 'Respuesta con propuesta'
  if (draft.touch === 0) return null
  return draft.touch === 3 ? 'Despedida (toque 3)' : `Seguimiento ${draft.touch}`
}

/** Un mensaje aprobado por los dos supervisores: tú lo envías y marcas «Ya lo envié». */
export function DraftCard({ draft, dryRun }: { draft: OutboxDraft; dryRun: boolean }) {
  const markSent = useMarkSent()
  const discard = useDiscardDraft()
  const redraft = useRedraft()
  const schedule = useScheduleEmail()
  const fullText = [draft.body, draft.signature].filter(Boolean).join('\n\n')
  const error = markSent.error ?? discard.error ?? redraft.error ?? schedule.error

  return (
    <Card withBorder padding="lg">
      <Group justify="space-between" align="flex-start" wrap="wrap" gap="xs" mb="sm">
        <div>
          <Text fw={600}>{draft.business}</Text>
          <Text size="xs" c="dimmed">
            {draft.strategy?.angle}
          </Text>
        </div>
        <Group gap={6}>
          <Badge color={CHANNEL_META[draft.channel].tone} variant="light">
            {CHANNEL_META[draft.channel].label}
          </Badge>
          {badgeLabel(draft) && (
            <Badge color={draft.kind === 'RESPUESTA' ? 'teal' : 'blue'} variant="filled">
              {badgeLabel(draft)}
            </Badge>
          )}
          {draft.reviews.map((review) => (
            <Badge key={review.supervisor} color="green" variant="dot">
              Supervisor {review.supervisor}: {average(review.scores)}/5
            </Badge>
          ))}
          <Badge color="gray" variant="light">
            {draft.attempts === 1 ? 'Aprobado al primer intento' : `Aprobado en el intento ${draft.attempts}`}
          </Badge>
        </Group>
      </Group>

      {draft.theirMessage && (
        <Alert color="gray" variant="light" title="Lo que nos respondió" mb="sm">
          <Text size="sm" style={{ whiteSpace: 'pre-wrap' }}>
            {draft.theirMessage}
          </Text>
        </Alert>
      )}
      {draft.subject && (
        <Text size="sm" mb={4}>
          <b>Asunto:</b> {draft.subject}
        </Text>
      )}
      <Text size="sm" style={{ whiteSpace: 'pre-wrap' }} mb={draft.signature ? 'xs' : 'md'}>
        {draft.body}
      </Text>
      {draft.signature && (
        <Text size="sm" c="dimmed" style={{ whiteSpace: 'pre-wrap' }} mb="md">
          {draft.signature}
        </Text>
      )}

      {draft.kind === 'RESPUESTA' ? (
        <ProposalImage draft={draft} variant="RESPUESTA" format={draft.channel === 'EMAIL' ? 'pdf' : 'image'} />
      ) : (
        draft.channel !== 'EMAIL' && draft.touch === PROPOSAL_TOUCH && <ProposalImage draft={draft} variant="REFRESCO" format="image" />
      )}
      {draft.channel === 'EMAIL' && (
        <Text size="xs" c="dimmed" mb="sm">
          Para: {draft.recipient}.{' '}
          {dryRun
            ? 'Modo simulación activado: para enviarlo de verdad, desactívalo en Ajustes.'
            : 'Al programarlo, sale solo en horario hábil, respetando el cupo del día y la separación entre correos.'}
        </Text>
      )}
      {draft.error && (
        <Alert color="orange" icon={<CircleAlert size={16} />} mb="sm">
          {draft.error}
        </Alert>
      )}
      {error && (
        <Alert color="red" icon={<CircleAlert size={16} />} mb="sm">
          {error.message}
        </Alert>
      )}

      <Group gap="xs" wrap="wrap">
        {draft.channel === 'EMAIL' && (
          <Button
            leftSection={<Send size={16} aria-hidden />}
            loading={schedule.isPending}
            disabled={dryRun}
            onClick={() => schedule.mutate(draft.id)}
          >
            Programar envío
          </Button>
        )}
        <SendActions draft={draft} fullText={fullText} />
        <Button
          variant={draft.channel === 'EMAIL' ? 'default' : 'filled'}
          leftSection={<Check size={16} aria-hidden />}
          loading={markSent.isPending}
          onClick={() => markSent.mutate(draft.id)}
        >
          {draft.channel === 'EMAIL' ? 'Ya lo envié a mano' : 'Ya lo envié'}
        </Button>
        <Button
          variant="light"
          color="blue"
          leftSection={<RotateCcw size={16} aria-hidden />}
          aria-label={`Redactar de nuevo el mensaje para ${draft.business}`}
          loading={redraft.isPending}
          onClick={() => redraft.mutate(draft.id)}
        >
          Redactar de nuevo
        </Button>
        <Button
          variant="subtle"
          color="gray"
          leftSection={<X size={16} aria-hidden />}
          loading={discard.isPending}
          onClick={() => discard.mutate(draft.id)}
        >
          No contactar
        </Button>
      </Group>
    </Card>
  )
}

function SendActions({ draft, fullText }: { draft: OutboxDraft; fullText: string }) {
  if (draft.channel === 'WHATSAPP' && draft.link) {
    return (
      <Button component="a" href={draft.link} target="_blank" rel="noopener noreferrer" color="teal" leftSection={<Send size={16} aria-hidden />}>
        Abrir WhatsApp con el mensaje
      </Button>
    )
  }
  return (
    <>
      {draft.subject && <CopyTextButton value={draft.subject} label="Copiar asunto" />}
      <CopyTextButton value={fullText} label="Copiar mensaje" />
      {draft.channel === 'INSTAGRAM' && draft.link && (
        <Button component="a" href={draft.link} target="_blank" rel="noopener noreferrer" variant="default" leftSection={<ExternalLink size={16} aria-hidden />}>
          Abrir su Instagram
        </Button>
      )}
    </>
  )
}

function CopyTextButton({ value, label }: { value: string; label: string }) {
  return (
    <CopyButton value={value}>
      {({ copied, copy }) => (
        <Button variant="default" leftSection={copied ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />} onClick={copy}>
          {copied ? 'Copiado' : label}
        </Button>
      )}
    </CopyButton>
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
            color="blue"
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
      {last?.problems.slice(0, 3).map((problem) => (
        <Text key={problem} size="xs" c="dimmed">
          · {problem}
        </Text>
      ))}
    </Stack>
  )
}
