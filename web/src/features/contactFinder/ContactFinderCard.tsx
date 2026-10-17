import { Alert, Anchor, Badge, Button, Card, Checkbox, Group, Progress, Stack, Table, Text, Title } from '@mantine/core'
import { CircleAlert, Search } from 'lucide-react'
import { useState } from 'react'
import { useSettings } from '@/features/settings/settingsApi'
import { useContactFinder, useStartContactFinder } from './contactFinderApi'
import { CRM_RESULT_LABEL, FINDER_STATUS_META, type FinderJobState, type FinderRecord } from './types'

/** Agente "Buscador de contacto": busca el correo de los negocios del carril "Sin correo". */
export function ContactFinderCard({ pendingCount }: { pendingCount: number }) {
  const { data } = useContactFinder()
  const start = useStartContactFinder()
  const { data: settings } = useSettings()
  const braveMissing = settings !== undefined && !settings.braveApiKey.configured
  const [retryNotFound, setRetryNotFound] = useState(false)
  const job = data?.job
  const results = data?.results ?? []

  return (
    <Card withBorder padding="lg">
      <Group justify="space-between" align="flex-start" wrap="wrap" gap="sm" mb="md">
        <div style={{ flex: 1, minWidth: 220 }}>
          <Title order={2} size="h5">
            Buscador de contacto
          </Title>
          <Text size="sm" c="dimmed">
            Busca el correo de los {pendingCount} negocios sin correo: primero en su web y después con Brave Search.
            Un modelo verifica que sea del negocio y, si lo es, se guarda en el CRM.
          </Text>
        </div>
        <Stack gap={6} align="flex-end">
          <Button
            leftSection={<Search size={16} aria-hidden />}
            loading={start.isPending}
            disabled={job?.running || pendingCount === 0 || braveMissing}
            onClick={() => start.mutate({ retryNotFound })}
          >
            Buscar correos
          </Button>
          <Checkbox
            size="xs"
            label="Reintentar los no encontrados"
            checked={retryNotFound}
            onChange={(event) => setRetryNotFound(event.currentTarget.checked)}
          />
        </Stack>
      </Group>

      {braveMissing && (
        <Alert color="yellow" icon={<CircleAlert size={16} />} mb="md">
          Falta la API key de Brave Search. Añádela en Ajustes para poder buscar.
        </Alert>
      )}
      {start.error && (
        <Alert color="red" icon={<CircleAlert size={16} />} mb="md">
          {start.error.message}
        </Alert>
      )}
      {job && <JobProgress job={job} />}
      {results.length > 0 && <ResultsTable results={results} />}
    </Card>
  )
}

function JobProgress({ job }: { job: FinderJobState }) {
  if (job.running) {
    const percent = job.total > 0 ? (job.done / job.total) * 100 : 0
    return (
      <Stack gap={4} mb="md">
        <Text size="sm">
          Buscando {job.total > 0 ? `${job.done + 1} de ${job.total}` : ''}: <b>{job.current}</b>
        </Text>
        <Progress value={percent} animated aria-label="Progreso de la búsqueda" />
        <Text size="xs" c="dimmed">
          Puede tardar unos segundos por negocio: abre su web, busca en internet y verifica con un modelo.
        </Text>
      </Stack>
    )
  }
  if (job.error) {
    return (
      <Alert color="red" icon={<CircleAlert size={16} />} mb="md" title="La búsqueda se detuvo">
        {job.error}
      </Alert>
    )
  }
  if (job.finishedAt) {
    return (
      <Alert color={job.found > 0 ? 'green' : 'gray'} mb="md">
        Última búsqueda: {job.found} de {job.total} correos encontrados.
        {job.total === 0 && ' No había negocios pendientes de buscar.'}
      </Alert>
    )
  }
  return null
}

function ResultsTable({ results }: { results: FinderRecord[] }) {
  return (
    <div className="table-scroll">
      <Table verticalSpacing="sm">
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Negocio</Table.Th>
            <Table.Th>Resultado</Table.Th>
            <Table.Th className="hide-mobile">Detalle</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {results.map((record) => (
            <Table.Tr key={record.leadId}>
              <Table.Td>
                <Text size="sm" fw={500}>
                  {record.businessName}
                </Text>
                <Text size="xs" c="dimmed">
                  {new Date(record.searchedAt).toLocaleString('es-CO')}
                </Text>
              </Table.Td>
              <Table.Td>
                <Badge color={FINDER_STATUS_META[record.status].tone} variant="light">
                  {FINDER_STATUS_META[record.status].label}
                </Badge>
                {record.email && (
                  <Text size="sm" mt={4} style={{ overflowWrap: 'anywhere' }}>
                    {record.email}
                    {record.confidence && <Text span size="xs" c="dimmed">{` · confianza ${record.confidence.toLowerCase()}`}</Text>}
                  </Text>
                )}
                {record.crm && (
                  <Text size="xs" c={record.crm === 'NOT_SAVED' ? 'red' : 'dimmed'}>
                    {CRM_RESULT_LABEL[record.crm]}
                  </Text>
                )}
              </Table.Td>
              <Table.Td className="hide-mobile">
                <Text size="xs">{record.reason}</Text>
                {record.sourceUrl && (
                  <Anchor href={record.sourceUrl} target="_blank" rel="noopener noreferrer" size="xs" style={{ overflowWrap: 'anywhere' }}>
                    {record.sourceUrl}
                  </Anchor>
                )}
              </Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </div>
  )
}
