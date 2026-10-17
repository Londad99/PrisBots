import { Alert, Badge, Button, Card, Code, Group, Loader, SegmentedControl, SimpleGrid, Stack, Text, Title } from '@mantine/core'
import { CircleAlert, RefreshCw } from 'lucide-react'
import { useState } from 'react'
import { ContactFinderCard } from '@/features/contactFinder/ContactFinderCard'
import { IntakeTable } from './IntakeTable'
import { useIntake } from './intakeApi'
import { LANE_META, type IntakeLane, type IntakeResponse } from './types'

type LaneFilter = IntakeLane | 'TODOS'

export function IntakePage() {
  const { data, error, isPending, isFetching, refetch } = useIntake()
  const [filter, setFilter] = useState<LaneFilter>('LISTO')

  return (
    <Stack gap="lg">
      <Card withBorder padding="lg">
        <Group justify="space-between" wrap="wrap" gap="sm" mb="md">
          <div>
            <Title order={2} size="h4">
              Receptor
            </Title>
            <Text size="sm" c="dimmed">
              Negocios en «Listo para contactar» del CRM, separados por carril.
              {data && ` Actualizado a las ${new Date(data.fetchedAt).toLocaleTimeString('es-CO')}.`}
            </Text>
          </div>
          <Button
            variant="default"
            size="xs"
            leftSection={<RefreshCw size={14} aria-hidden />}
            loading={isFetching}
            onClick={() => void refetch()}
          >
            Actualizar desde el CRM
          </Button>
        </Group>
        {isPending && <Loader size="sm" aria-label="Leyendo el CRM" />}
        {error && (
          <Alert color="red" icon={<CircleAlert size={16} />} title="No se pudo leer el CRM">
            {error.message}
          </Alert>
        )}
        {data && <LaneCounts counts={data.counts} />}
      </Card>

      {data && (
        <>
          <ContactFinderCard pendingCount={data.counts.SIN_CORREO} />
          <Card withBorder padding="lg">
            <div className="table-scroll">
            <SegmentedControl
              mb="md"
              value={filter}
              onChange={(value) => setFilter(value as LaneFilter)}
              aria-label="Filtrar por carril"
              data={[
                { value: 'LISTO', label: `Listos (${data.counts.LISTO})` },
                { value: 'SIN_CORREO', label: `Sin correo (${data.counts.SIN_CORREO})` },
                { value: 'EXCLUIDO', label: `Excluidos (${data.counts.EXCLUIDO})` },
                { value: 'TODOS', label: `Todos (${data.counts.total})` },
              ]}
            />
            </div>
            <IntakeTable items={data.items.filter((item) => filter === 'TODOS' || item.lane === filter)} />
          </Card>
          <BatchCard batch={data.batch} readyCount={data.counts.LISTO} />
        </>
      )}
    </Stack>
  )
}

function LaneCounts({ counts }: { counts: IntakeResponse['counts'] }) {
  const lanes: IntakeLane[] = ['LISTO', 'SIN_CORREO', 'EXCLUIDO']
  return (
    <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="sm">
      {lanes.map((lane) => (
        <Card key={lane} withBorder padding="sm" radius="md">
          <Group justify="space-between" wrap="nowrap">
            <Badge color={LANE_META[lane].tone} variant="light">
              {LANE_META[lane].label}
            </Badge>
            <Text fw={600} size="xl">
              {counts[lane]}
            </Text>
          </Group>
          <Text size="xs" c="dimmed" mt={4}>
            {LANE_META[lane].description}
          </Text>
        </Card>
      ))}
    </SimpleGrid>
  )
}

function BatchCard({ batch, readyCount }: { batch: IntakeResponse['batch']; readyCount: number }) {
  const saving = batch.jsonTokens > 0 ? Math.round((1 - batch.toonTokens / batch.jsonTokens) * 100) : 0
  return (
    <Card withBorder padding="lg">
      <Title order={2} size="h5">
        Lote para los analizadores (TOON)
      </Title>
      <Text size="sm" c="dimmed" mb="md">
        {readyCount === 0
          ? 'No hay negocios listos todavía.'
          : `~${batch.toonTokens} tokens en TOON frente a ~${batch.jsonTokens} en JSON (${saving} % menos). Sin correos ni teléfonos.`}
      </Text>
      {readyCount > 0 && (
        <Code block style={{ whiteSpace: 'pre', overflowX: 'auto' }}>
          {batch.toon}
        </Code>
      )}
    </Card>
  )
}
