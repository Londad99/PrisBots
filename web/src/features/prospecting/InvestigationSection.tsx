import { Alert, Badge, Button, Card, Group, NumberInput, Spoiler, Stack, Text, Title } from '@mantine/core'
import { CircleAlert, SearchCheck } from 'lucide-react'
import { useState } from 'react'
import { JobProgress } from '@/components/JobProgress'
import { useContinueDoubt, useDiscardDoubt, useStartInvestigation } from './prospectingApi'
import { OUTCOME_META, type ProspectingResponse, type ProspectLead } from './types'

const LEVEL_LABEL: Record<string, string> = { BAJO: 'baja', MEDIO: 'media', ALTO: 'alta' }

interface Props {
  investigation: ProspectingResponse['investigation']
  /** Negocios del bot sin investigar (null si no se pudo leer el CRM). */
  backlog: number | null
}

/** Fase 7b: el bot investiga, filtra y clasifica lo que importó, y lo deja listo para contactar. */
export function InvestigationSection({ investigation, backlog }: Props) {
  const [limit, setLimit] = useState(10)
  const start = useStartInvestigation()
  const running = investigation.job.running
  return (
    <>
      <Card withBorder padding="lg">
        <Group justify="space-between" align="flex-start" wrap="wrap" gap="sm" mb="md">
          <div style={{ flex: 1, minWidth: 220 }}>
            <Title order={2} size="h4">
              Investigación del bot
            </Title>
            <Text size="sm" c="dimmed">
              Analiza el enlace de cada negocio importado, descarta cadenas, webs en buen estado y lo que no es del rubro,
              escribe la investigación (con un supervisor que la revisa) y lo deja en «Listo para contactar».
              {backlog !== null && ` Hay ${backlog} sin investigar.`}
            </Text>
          </div>
          <Group gap="xs" align="flex-end">
            <NumberInput
              label="Negocios"
              aria-label="Negocios por tanda"
              w={90}
              min={1}
              max={50}
              value={limit}
              onChange={(next) => setLimit(Number(next) || 1)}
            />
            <Button
              leftSection={<SearchCheck size={16} aria-hidden />}
              loading={start.isPending}
              disabled={running || backlog === 0}
              onClick={() => start.mutate(limit)}
            >
              Investigar
            </Button>
          </Group>
        </Group>
        {start.error && (
          <Alert color="red" icon={<CircleAlert size={16} />} mb="md">
            {start.error.message}
          </Alert>
        )}
        <JobProgress
          job={investigation.job}
          activity="Investigando"
          hint="Cada negocio usa el análisis del CRM, el modelo local y 2 a 6 llamadas a Groq."
          summary={(job) => `Última tanda: ${job.succeeded} de ${job.total} quedaron listos para contactar.`}
        />
        {investigation.results.length > 0 && <Results results={investigation.results} />}
      </Card>
      {investigation.doubts.length > 0 && <Doubts doubts={investigation.doubts} disabled={running} />}
    </>
  )
}

function Results({ results }: { results: ProspectLead[] }) {
  return (
    <Stack gap={6} mt="md">
      {results.map((lead) => (
        <LeadLine key={lead.leadId} lead={lead} />
      ))}
    </Stack>
  )
}

function LeadLine({ lead }: { lead: ProspectLead }) {
  const meta = OUTCOME_META[lead.outcome]
  return (
    <div style={{ borderTop: '1px solid var(--mantine-color-gray-2)', paddingTop: 6 }}>
      <Group gap={6} wrap="wrap">
        <Text size="sm" fw={500}>
          {lead.business}
        </Text>
        <Badge size="sm" variant="light" color={meta.tone}>
          {meta.label}
        </Badge>
        {lead.level && (
          <Badge size="sm" variant="outline" color="gray">
            Oportunidad {LEVEL_LABEL[lead.level] ?? lead.level.toLowerCase()}
          </Badge>
        )}
      </Group>
      <Text size="xs" c="dimmed">
        {lead.reason}
      </Text>
      {lead.detail.length > 0 && (
        <Spoiler maxHeight={0} showLabel="Ver pasos" hideLabel="Ocultar" styles={{ control: { fontSize: 12 } }}>
          {lead.detail.map((step) => (
            <Text key={step} size="xs" c="dimmed">
              · {step}
            </Text>
          ))}
        </Spoiler>
      )}
    </div>
  )
}

/** Lo que el bot no se atrevió a decidir. No hace falta mirarlo: si no haces nada, no se contacta. */
function Doubts({ doubts, disabled }: { doubts: ProspectLead[]; disabled: boolean }) {
  const continueDoubt = useContinueDoubt()
  const discard = useDiscardDoubt()
  const error = continueDoubt.error ?? discard.error
  return (
    <Card withBorder padding="lg">
      <Text fw={600}>Dudosos ({doubts.length})</Text>
      <Text size="sm" c="dimmed" mb="sm">
        El bot no estuvo seguro de que califiquen. Si no haces nada, no se contactan; si quieres, sigue con alguno o
        descártalo.
      </Text>
      {error && (
        <Alert color="red" icon={<CircleAlert size={16} />} mb="sm">
          {error.message}
        </Alert>
      )}
      <Stack gap="xs">
        {doubts.map((lead) => (
          <Group key={lead.leadId} justify="space-between" wrap="wrap" gap="xs" align="flex-start">
            <div style={{ flex: 1, minWidth: 200 }}>
              <LeadLine lead={lead} />
            </div>
            <Group gap={6}>
              <Button size="xs" variant="default" disabled={disabled} loading={continueDoubt.isPending && continueDoubt.variables === lead.leadId} onClick={() => continueDoubt.mutate(lead.leadId)}>
                Seguir de todos modos
              </Button>
              <Button size="xs" variant="subtle" color="gray" loading={discard.isPending && discard.variables === lead.leadId} onClick={() => discard.mutate(lead.leadId)}>
                Descartar
              </Button>
            </Group>
          </Group>
        ))}
      </Stack>
    </Card>
  )
}
