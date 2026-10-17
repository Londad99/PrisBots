import { Alert, Badge, Button, Card, Group, Loader, Stack, Text, Title } from '@mantine/core'
import { CircleAlert, PenLine } from 'lucide-react'
import { JobProgress } from '@/components/JobProgress'
import { DraftCard, PostponedItem } from './DraftCard'
import { useOutbox, useStartComposition } from './outboxApi'
import { CHANNEL_META } from './types'

export function OutboxPage() {
  const { data, error, isPending } = useOutbox()
  const compose = useStartComposition()

  if (isPending) return <Loader size="sm" aria-label="Cargando los mensajes" />
  if (error) {
    return (
      <Alert color="red" icon={<CircleAlert size={16} />}>
        {error.message}
      </Alert>
    )
  }

  return (
    <Stack gap="lg">
      <Card withBorder padding="lg">
        <Group justify="space-between" align="flex-start" wrap="wrap" gap="sm" mb="md">
          <div style={{ flex: 1, minWidth: 220 }}>
            <Title order={2} size="h4">
              Para enviar
            </Title>
            <Text size="sm" c="dimmed">
              Los bots escriben un mensaje para cada negocio seleccionado hoy. Cada uno pasa por estratega, redactor, corrector,
              verificador de hechos y dos supervisores. Aquí solo llegan los aprobados: tú los envías.
            </Text>
          </div>
          <Button
            leftSection={<PenLine size={16} aria-hidden />}
            loading={compose.isPending}
            disabled={data.job.running || data.pendingToCompose === 0}
            onClick={() => compose.mutate()}
          >
            Redactar mensajes ({data.pendingToCompose})
          </Button>
        </Group>
        {compose.error && (
          <Alert color="red" icon={<CircleAlert size={16} />} mb="md">
            {compose.error.message}
          </Alert>
        )}
        <JobProgress
          job={data.job}
          activity="Redactando"
          hint="Puede tardar uno o dos minutos por negocio: escribe, corrige, verifica y lo revisan dos supervisores."
          summary={(job) => `Última redacción: ${job.succeeded} de ${job.total} mensajes aprobados. Los demás quedaron aplazados.`}
        />
        {data.pendingToCompose === 0 && data.ready.length === 0 && !data.job.running && (
          <Text size="sm" c="dimmed">
            No hay negocios seleccionados para hoy. Ve a «Priorización» y pulsa «Priorizar».
          </Text>
        )}
      </Card>

      {data.ready.map((draft) => (
        <DraftCard key={draft.id} draft={draft} />
      ))}

      {data.postponed.length > 0 && (
        <Card withBorder padding="lg">
          <Title order={3} size="h5">
            Aplazados ({data.postponed.length})
          </Title>
          <Text size="sm" c="dimmed" mb="xs">
            Los supervisores no aprobaron ninguno de los 4 intentos. Vuelven al final de la cola.
          </Text>
          {data.postponed.map((draft) => (
            <PostponedItem key={draft.id} draft={draft} />
          ))}
        </Card>
      )}

      {data.sentRecently.length > 0 && (
        <Card withBorder padding="lg">
          <Title order={3} size="h5" mb="xs">
            Enviados recientemente
          </Title>
          {data.sentRecently.map((draft) => (
            <Group key={draft.id} justify="space-between" py={6} wrap="nowrap" style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}>
              <Text size="sm">{draft.business}</Text>
              <Group gap={6} wrap="nowrap">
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
