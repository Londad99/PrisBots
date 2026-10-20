import { Alert, Badge, Button, Card, Group, Loader, SimpleGrid, Stack, Table, Text, Title } from '@mantine/core'
import { CircleAlert, MapPinned } from 'lucide-react'
import { JobProgress } from '@/components/JobProgress'
import { useProspecting, useStartProspecting } from './prospectingApi'
import { InvestigationSection } from './InvestigationSection'
import { ProspectingSettings } from './ProspectingSettings'
import { SKIP_LABEL, type ProspectPreview, type ProspectSearchLog } from './types'

/** Fase 7a: el bot busca negocios en Google Maps (Prospectar del CRM) y los importa a su nombre. */
export function ProspectingPage() {
  const { data, error, isPending } = useProspecting()
  const start = useStartProspecting()

  if (isPending) return <Loader size="sm" aria-label="Cargando la prospección" />
  if (error) {
    return (
      <Alert color="red" icon={<CircleAlert size={16} />}>
        {error.message}
      </Alert>
    )
  }

  const blocked = data.preview?.allowance.reason ?? null
  return (
    <Stack gap="lg">
      <Card withBorder padding="lg">
        <Group justify="space-between" align="flex-start" wrap="wrap" gap="sm" mb="md">
          <div style={{ flex: 1, minWidth: 220 }}>
            <Title order={2} size="h4">
              Prospección
            </Title>
            <Text size="sm" c="dimmed">
              El bot busca en Google Maps los tipos de negocio y las zonas de «Qué buscar», salta lo ya buscado en el último mes
              y lo que ya está en el CRM, e importa los negocios nuevos a su nombre.
            </Text>
          </div>
          <Button
            leftSection={<MapPinned size={16} aria-hidden />}
            loading={start.isPending}
            disabled={data.job.running || blocked !== null || data.preview === null}
            onClick={() => start.mutate()}
          >
            Buscar negocios
          </Button>
        </Group>

        {data.previewError && (
          <Alert color="red" icon={<CircleAlert size={16} />} mb="md" title="No se pudo leer el CRM">
            {data.previewError}
          </Alert>
        )}
        {start.error && (
          <Alert color="red" icon={<CircleAlert size={16} />} mb="md">
            {start.error.message}
          </Alert>
        )}
        {blocked && !data.job.running && (
          <Alert color="blue" icon={<CircleAlert size={16} />} mb="md">
            {blocked}
          </Alert>
        )}
        <JobProgress
          job={data.job}
          activity="Buscando"
          hint="Cada búsqueda nueva gasta una unidad de la cuota de Google Places; las que salen de caché, no."
          summary={(job) => `Última búsqueda: ${job.succeeded} negocios importados.`}
        />
        {data.preview && <Overview preview={data.preview} />}
      </Card>

      <InvestigationSection investigation={data.investigation} backlog={data.preview?.backlog ?? null} />
      {data.preview && data.preview.next.length > 0 && <NextSearches preview={data.preview} />}
      <RecentSearches recent={data.recent} />
      <ProspectingSettings />
    </Stack>
  )
}

function Overview({ preview }: { preview: ProspectPreview }) {
  const stats = [
    { label: 'Importados hoy', value: preview.importedToday },
    { label: 'Sin investigar', value: preview.backlog },
    { label: 'Cupo de esta tanda', value: preview.allowance.imports },
    { label: 'Google Places este mes', value: `${preview.placesUsed} / ${preview.placesLimit}` },
  ]
  return (
    <SimpleGrid cols={{ base: 2, sm: 4 }} mt="md">
      {stats.map((stat) => (
        <div key={stat.label}>
          <Text size="xs" c="dimmed">
            {stat.label}
          </Text>
          <Text fw={600}>{stat.value}</Text>
        </div>
      ))}
    </SimpleGrid>
  )
}

function NextSearches({ preview }: { preview: ProspectPreview }) {
  return (
    <Card withBorder padding="lg">
      <Text fw={600} mb={4}>
        Próximas búsquedas
      </Text>
      <Text size="sm" c="dimmed" mb="sm">
        Quedan {preview.pendingSearches} combinaciones de tipo de negocio y zona sin buscar en el último mes.
      </Text>
      <Stack gap={4}>
        {preview.next.map((search) => (
          <Text key={`${search.term}|${search.area}`} size="sm">
            {search.term} <Text span c="dimmed">en {search.area}</Text>
          </Text>
        ))}
      </Stack>
    </Card>
  )
}

function RecentSearches({ recent }: { recent: ProspectSearchLog[] }) {
  if (recent.length === 0) {
    return (
      <Card withBorder padding="lg">
        <Text size="sm" c="dimmed" ta="center" py="md">
          El bot todavía no ha buscado negocios.
        </Text>
      </Card>
    )
  }
  return (
    <Card withBorder padding="lg">
      <Text fw={600} mb="sm">
        Búsquedas del bot
      </Text>
      <Table.ScrollContainer minWidth={520}>
        <Table verticalSpacing="xs" fz="sm">
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Búsqueda</Table.Th>
              <Table.Th>Encontrados</Table.Th>
              <Table.Th>Importados</Table.Th>
              <Table.Th>Saltados</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {recent.map((entry) => (
              <Table.Tr key={entry.id}>
                <Table.Td>
                  {entry.term} <Text span c="dimmed">en {entry.area}</Text>
                  {entry.page > 0 && <Text span c="dimmed"> · pág. {entry.page + 1}</Text>}
                  {entry.fromCache && (
                    <Badge ml={6} size="xs" variant="light" color="gray">
                      caché
                    </Badge>
                  )}
                  {entry.error && (
                    <Text size="xs" c="red">
                      {entry.error}
                    </Text>
                  )}
                </Table.Td>
                <Table.Td>{entry.results}</Table.Td>
                <Table.Td>{entry.imported}</Table.Td>
                <Table.Td>
                  <Text size="xs" c="dimmed">
                    {Object.entries(entry.skipped)
                      .map(([reason, count]) => `${count} ${SKIP_LABEL[reason] ?? reason}`)
                      .join(' · ') || '—'}
                  </Text>
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
    </Card>
  )
}
