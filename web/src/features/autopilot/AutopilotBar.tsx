import { Alert, Badge, Button, Card, Group, Loader, Progress, Spoiler, Stack, Switch, Text, Tooltip } from '@mantine/core'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { CircleAlert, Play } from 'lucide-react'
import { useUpdateSettings } from '@/features/settings/settingsApi'
import { api, type ApiError } from '@/lib/api'
import { clockTime as time, useAutopilot, type AutopilotState, type KeyUsage } from './autopilotApi'

/**
 * Piloto automático: con PrisBots encendido, los agentes buscan, investigan, priorizan y
 * redactan solos. Tú solo entras a «Para enviar».
 */
export function AutopilotBar() {
  const queryClient = useQueryClient()
  const { data, error } = useAutopilot()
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
        <Group gap="sm" wrap="wrap">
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
        <Group gap="md" wrap="wrap">
          <GroqUsage usage={data.groqUsage} />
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
      </Group>
      {data.groqPausedUntil && (
        <Text size="xs" c="orange.8" mt={6}>
          Groq se quedó sin cupo del día en las tres keys; vuelve a las {time(data.groqPausedUntil)} y ahí el piloto retoma solo
          la investigación y la redacción. Mientras tanto solo puede buscar negocios nuevos, si queda cupo de importación del día.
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

const thousands = (tokens: number) => `${Math.round(tokens / 1000)}k`

/** Cuánto lleva gastado cada key de Groq en las últimas 24 h; Groq libera el cupo a medida que pasan las horas. */
function GroqUsage({ usage }: { usage: KeyUsage[] }) {
  return (
    <Group gap="sm" wrap="nowrap" aria-label="Uso de Groq en las últimas 24 horas">
      <Text size="xs" c="dimmed">
        Groq 24 h
      </Text>
      {usage.map((key) => {
        const percent = key.exhausted ? 100 : Math.min(100, Math.round((key.used / Math.max(key.limit, 1)) * 100))
        const color = key.exhausted || percent >= 90 ? 'red' : percent >= 70 ? 'orange' : 'teal'
        return (
          <Tooltip
            key={key.key}
            multiline
            w={240}
            label={`Key ${key.key}: ${thousands(key.used)} de ${thousands(key.limit)} del modelo principal${key.exhausted ? ' (Groq dice que se agotó)' : ''}. Revisor: ${thousands(key.reviewerUsed)}.`}
          >
            <Stack gap={2} w={46}>
              <Text size="xs" fw={600} ta="center">
                {key.key} · {percent}%
              </Text>
              <Progress value={percent} color={color} size="sm" aria-label={`Key ${key.key}: ${percent}% usado`} />
            </Stack>
          </Tooltip>
        )
      })}
    </Group>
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
