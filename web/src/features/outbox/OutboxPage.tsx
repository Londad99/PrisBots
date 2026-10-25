import { Alert, Badge, Button, Card, Group, Loader, Stack, Text, Title } from '@mantine/core'
import { CircleAlert, Eye, EyeOff, FileDown, ListChecks, PenLine, RotateCcw } from 'lucide-react'
import { useState } from 'react'
import { JobProgress } from '@/components/JobProgress'
import { draftingStatus, useAutopilot } from '@/features/autopilot/autopilotApi'
import { ReplyForm } from '@/features/replies/ReplyForm'
import { BatchSentModal } from './BatchSentModal'
import { DraftCard, PostponedItem } from './DraftCard'
import { OPERATOR_PDF_URL, useCancelScheduled, useOutbox, useRedraft, useRedraftAll, useRetryCrm, useStartComposition } from './outboxApi'
import { CHANNEL_META, CRM_PENDING_PREFIX, formatColombia, type OutboxDraft } from './types'

export function OutboxPage() {
  const { data, error, isPending } = useOutbox()
  const compose = useStartComposition()
  const autopilot = useAutopilot().data
  const auto = autopilot?.enabled ?? false
  const [replyFor, setReplyFor] = useState<OutboxDraft | null>(null)
  const [batchOpen, setBatchOpen] = useState(false)

  if (isPending) return <Loader size="sm" aria-label="Cargando los mensajes" />
  if (error) {
    return (
      <Alert color="red" icon={<CircleAlert size={16} />}>
        {error.message}
      </Alert>
    )
  }

  const chatReady = data.ready.filter((draft) => draft.channel !== 'EMAIL')

  return (
    <Stack gap="lg">
      <Card withBorder padding="lg">
        <Group justify="space-between" align="flex-start" wrap="wrap" gap="sm" mb="md">
          <div style={{ flex: 1, minWidth: 220 }}>
            <Title order={2} size="h4">
              Para enviar · {data.ready.length} {data.ready.length === 1 ? 'listo' : 'listos'}
            </Title>
            <Text size="sm" c="dimmed">
              Abre el chat, pega el mensaje y marca «Ya lo envié». Si lleva imagen, envía primero la imagen.
            </Text>
          </div>
          {/* Con el piloto encendido no hace falta: redacta solo. Queda para adelantar la vuelta. */}
          <Button
            variant={auto ? 'default' : 'filled'}
            leftSection={<PenLine size={16} aria-hidden />}
            loading={compose.isPending}
            disabled={data.job.running || data.pendingToCompose === 0}
            onClick={() => compose.mutate()}
          >
            {auto ? 'Redactar ahora' : 'Redactar mensajes'} ({data.pendingToCompose})
          </Button>
        </Group>
        <Group gap="xs" wrap="wrap" mb="md">
          <Button
            component="a"
            href={OPERATOR_PDF_URL}
            target="_blank"
            rel="noopener noreferrer"
            variant="default"
            leftSection={<FileDown size={16} aria-hidden />}
            disabled={chatReady.length === 0}
          >
            PDF para el operador
          </Button>
          <Button variant="default" leftSection={<ListChecks size={16} aria-hidden />} disabled={chatReady.length === 0} onClick={() => setBatchOpen(true)}>
            Marcar tanda como enviada
          </Button>
          <RedraftAllButton total={data.ready.length + data.postponed.length + data.scheduled.length} />
        </Group>
        {autopilot?.enabled && data.pendingToCompose > 0 && !data.job.running && (
          <Text size="sm" c="dimmed" mb="md">
            {data.pendingToCompose} por redactar. {draftingStatus(autopilot)}
          </Text>
        )}
        {data.dryRun && (
          <Alert color="brand" variant="light" mb="md">
            Modo simulación: los correos programados no salen hasta que lo desactives en Ajustes.
          </Alert>
        )}
        {data.retiredForRedraft > 0 && (
          <Alert color="brand" variant="light" mb="md" icon={<RotateCcw size={16} aria-hidden />}>
            {data.retiredForRedraft === 1
              ? 'Se está rehaciendo 1 mensaje con las reglas nuevas.'
              : `Se están rehaciendo ${data.retiredForRedraft} mensajes con las reglas nuevas.`}
          </Alert>
        )}
        {compose.error && (
          <Alert color="red" icon={<CircleAlert size={16} />} mb="md">
            {compose.error.message}
          </Alert>
        )}
        <JobProgress
          job={data.job}
          activity="Redactando"
          hint="Puede tardar un minuto por negocio: escribe, corrige, pasa las reglas y lo revisa el revisor."
          summary={(job) => `Última redacción: ${job.succeeded} de ${job.total} mensajes aprobados. Los demás quedaron aplazados.`}
        />
        {data.pendingToCompose === 0 && data.ready.length === 0 && !data.job.running && (
          <Text size="sm" c="dimmed">
            {auto
              ? 'Todavía no hay mensajes listos. El piloto automático prioriza y redacta solo: aparecerán aquí.'
              : 'No hay negocios seleccionados para hoy. Ve a «Priorización» y pulsa «Priorizar».'}
          </Text>
        )}
      </Card>

      {data.scheduled.length > 0 && <ScheduledCard drafts={data.scheduled} dryRun={data.dryRun} />}

      {data.ready.map((draft) => (
        <DraftCard key={draft.id} draft={draft} dryRun={data.dryRun} />
      ))}

      {data.postponed.length > 0 && (
        <Card withBorder padding="lg">
          <Title order={3} size="h5">
            Aplazados ({data.postponed.length})
          </Title>
          <Text size="sm" c="dimmed" mb="xs">
            El revisor no aprobó ninguno de los 2 intentos. Vuelven al final de la cola.
          </Text>
          {data.postponed.map((draft) => (
            <PostponedItem key={draft.id} draft={draft} />
          ))}
        </Card>
      )}

      {replyFor && <ReplyForm draftId={replyFor.id} business={replyFor.business} onClose={() => setReplyFor(null)} />}
      {batchOpen && <BatchSentModal drafts={chatReady} onClose={() => setBatchOpen(false)} />}

      {data.sentRecently.length > 0 && (
        <Card withBorder padding="lg">
          <Title order={3} size="h5" mb="xs">
            Enviados recientemente
          </Title>
          {data.sentRecently.map((draft) => (
            <Group key={draft.id} justify="space-between" py={6} wrap="wrap" style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}>
              <div>
                <Text size="sm">{draft.business}</Text>
                {draft.error?.startsWith(CRM_PENDING_PREFIX) && <CrmPending draftId={draft.id} message={draft.error} />}
              </div>
              <Group gap={6} wrap="nowrap">
                <Button size="compact-xs" variant="light" onClick={() => setReplyFor(draft)}>
                  Registrar respuesta
                </Button>
                <Badge color={CHANNEL_META[draft.channel].tone} variant="light">
                  {CHANNEL_META[draft.channel].label}
                </Badge>
                <Text size="xs" c="dimmed">
                  {draft.sentAt && new Date(draft.sentAt).toLocaleString('es-CO')}
                </Text>
              </Group>
            </Group>
          ))}
        </Card>
      )}
    </Stack>
  )
}

function ScheduledCard({ drafts, dryRun }: { drafts: OutboxDraft[]; dryRun: boolean }) {
  const cancel = useCancelScheduled()
  return (
    <Card withBorder padding="lg">
      <Title order={3} size="h5">
        Correos programados ({drafts.length})
      </Title>
      <Text size="sm" c="dimmed" mb="xs">
        {dryRun ? 'En pausa: el modo simulación está activado.' : 'Salen solos a la hora indicada (hora de Colombia).'}
      </Text>
      {cancel.error && (
        <Alert color="red" icon={<CircleAlert size={16} />} mb="xs">
          {cancel.error.message}
        </Alert>
      )}
      {drafts.map((draft) => (
        <ScheduledRow key={draft.id} draft={draft} cancelling={cancel.isPending} onCancel={() => cancel.mutate(draft.id)} />
      ))}
    </Card>
  )
}

/** Un correo programado: cuándo sale y, al abrirlo, el correo tal cual se enviará. */
function ScheduledRow({ draft, cancelling, onCancel }: { draft: OutboxDraft; cancelling: boolean; onCancel: () => void }) {
  const redraft = useRedraft()
  const [open, setOpen] = useState(false)
  return (
    <Stack gap="xs" py={6} style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}>
      <Group justify="space-between" wrap="wrap">
        <div>
          <Text size="sm" fw={500}>
            {draft.business}
          </Text>
          <Text size="xs" c="dimmed">
            Para {draft.recipient} · sale el {draft.sendAfter && formatColombia(draft.sendAfter)}
          </Text>
        </div>
        <Group gap={6} wrap="wrap" justify="flex-end">
          <Button size="compact-sm" variant="default" leftSection={open ? <EyeOff size={14} aria-hidden /> : <Eye size={14} aria-hidden />} onClick={() => setOpen(!open)}>
            {open ? 'Ocultar' : 'Ver correo'}
          </Button>
          <Button
            size="compact-sm"
            variant="light"
            color="blue"
            leftSection={<RotateCcw size={14} aria-hidden />}
            aria-label={`Redactar de nuevo el mensaje para ${draft.business}`}
            loading={redraft.isPending}
            onClick={() => redraft.mutate(draft.id)}
          >
            Redactar de nuevo
          </Button>
          <Button size="compact-sm" variant="subtle" color="gray" loading={cancelling} onClick={onCancel}>
            Cancelar envío
          </Button>
        </Group>
      </Group>
      {open && (
        <Card bg="gray.0" padding="md" radius="md">
          <Text size="sm" mb="xs">
            <b>Asunto:</b> {draft.subject}
          </Text>
          <Text size="sm" style={{ whiteSpace: 'pre-wrap', lineHeight: 1.6 }}>
            {draft.body}
          </Text>
          {draft.signature && (
            <Text size="sm" c="dimmed" mt="sm" style={{ whiteSpace: 'pre-wrap' }}>
              {draft.signature}
            </Text>
          )}
        </Card>
      )}
    </Stack>
  )
}

/** Pide confirmación con un segundo clic: rehacer todo gasta cupo de Groq. */
function RedraftAllButton({ total }: { total: number }) {
  const redraftAll = useRedraftAll()
  const [confirming, setConfirming] = useState(false)
  if (total === 0) return null
  return (
    <Button
      variant={confirming ? 'filled' : 'subtle'}
      color={confirming ? 'orange' : 'gray'}
      leftSection={<RotateCcw size={16} aria-hidden />}
      loading={redraftAll.isPending}
      onBlur={() => setConfirming(false)}
      onClick={() => {
        if (!confirming) return setConfirming(true)
        setConfirming(false)
        redraftAll.mutate()
      }}
    >
      {confirming ? `¿Rehacer los ${total}? Pulsa otra vez` : 'Redactar de nuevo todos'}
    </Button>
  )
}

function CrmPending({ draftId, message }: { draftId: number; message: string }) {
  const retry = useRetryCrm()
  return (
    <Group gap={6} mt={2}>
      <Text size="xs" c="orange.8">
        {message}
      </Text>
      <Button size="compact-xs" variant="light" color="orange" loading={retry.isPending} onClick={() => retry.mutate(draftId)}>
        Reintentar
      </Button>
    </Group>
  )
}
