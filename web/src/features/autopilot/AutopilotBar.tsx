import { Alert, Badge, Button, Card, Group, Loader, Spoiler, Stack, Switch, Text } from '@mantine/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CircleAlert, Play } from 'lucide-react'
import { useUpdateSettings } from '@/features/settings/settingsApi'
import { api, type ApiError } from '@/lib/api'

interface StepLog {
  step: string
  summary: string
  ok: boolean
}

interface AutopilotState {
  enabled: boolean
  intervalMinutes: number
  running: boolean
  current: string | null
  nextRunAt: string | null
  groqPausedUntil: string | null
  lastCycle: { startedAt: string; finishedAt: string | null; steps: StepLog[] } | null
}

const time = (iso: string) => new Date(iso).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' })

/**
 * Piloto automático: con PrisBots encendido, los agentes buscan, investigan, priorizan y
 * redactan solos. Tú solo entras a «Para enviar».
 */
export function AutopilotBar() {
  const queryClient = useQueryClient()
  const { data, error } = useQuery({
    queryKey: ['autopilot'],
    queryFn: () => api.get<AutopilotState>('/autopilot'),
    refetchInterval: (current) => (current.state.data?.running ? 3_000 : 30_000),
  })
  const runNow = useMutation<unknown, ApiError, void>({
    mutationFn: () => api.post('/autopilot/run'),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['autopilot'] }),
  })
  const update = useUpdateSettings()

  if (error) {
    return (
      <Alert color="red" icon={<CircleAlert size={16} />}>
        {error.message}
      </Alert>
    )
  }
  if (!data) return <Loader size="xs" aria-label="Cargando el piloto automático" />

  const toggle = (enabled: boolean) =>
    update.mutate({ autopilotEnabled: enabled }, { onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['autopilot'] }) })

  return (
    <Card withBorder padding="sm">
      <Group justify="space-between" wrap="wrap" gap="xs">
        <Group gap="sm" wrap="nowrap">
          <Switch
            checked={data.enabled}
            onChange={(event) => toggle(event.currentTarget.checked)}
            disabled={update.isPending}
            label="Piloto automático"
            aria-label="Piloto automático"
          />
          <Text size="sm" c="dimmed">
            {status(data)}
          </Text>
        </Group>
        <Button
          size="xs"
          variant="default"
          leftSection={<Play size={14} aria-hidden />}
          loading={runNow.isPending}
          disabled={data.running}
          onClick={() => runNow.mutate()}
        >
          Correr ahora
        </Button>
      </Group>
      {data.groqPausedUntil && (
        <Text size="xs" c="orange.8" mt={6}>
          Groq se quedó sin cupo del día en las keys principales hasta las {time(data.groqPausedUntil)}. Mientras tanto se siguen
          buscando negocios; investigar y redactar se retoman solos.
        </Text>
      )}
      {(runNow.error ?? update.error) && (
        <Text size="xs" c="red" mt={6}>
          {(runNow.error ?? update.error)?.message}
        </Text>
      )}
      {data.lastCycle && <LastCycle cycle={data.lastCycle} />}
    </Card>
  )
}

function status(data: AutopilotState): string {
  if (data.running) return `Trabajando: ${data.current ?? '…'}`
  if (!data.enabled) return 'Apagado: los agentes solo trabajan cuando pulsas sus botones.'
  const next = data.nextRunAt ? `próxima vuelta a las ${time(data.nextRunAt)}` : ''
  return `Encendido, cada ${data.intervalMinutes} min entre las 7:00 y las 21:00 · ${next}`
}

function LastCycle({ cycle }: { cycle: NonNullable<AutopilotState['lastCycle']> }) {
  return (
    <Spoiler maxHeight={0} showLabel={`Última vuelta: ${time(cycle.startedAt)}`} hideLabel="Ocultar" mt={4} styles={{ control: { fontSize: 12 } }}>
      <Stack gap={2} mt={4}>
        {cycle.steps.map((step) => (
          <Group key={step.step} gap={6} wrap="nowrap" align="flex-start">
            <Badge size="xs" variant="light" color={step.ok ? 'teal' : 'red'}>
              {step.ok ? 'ok' : 'falló'}
            </Badge>
            <Text size="xs">
              <b>{step.step}:</b> {step.summary}
            </Text>
          </Group>
        ))}
        {!cycle.finishedAt && (
          <Text size="xs" c="dimmed">
            En curso…
          </Text>
        )}
      </Stack>
    </Spoiler>
  )
}
