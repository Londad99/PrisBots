import { Alert, Badge, Button, Card, Checkbox, Group, Loader, Modal, SimpleGrid, Stack, Table, Text, Title, UnstyledButton } from '@mantine/core'
import { CircleAlert, ListOrdered } from 'lucide-react'
import { useState } from 'react'
import { JobProgress } from '@/components/JobProgress'
import { usePrioritization, useStartPrioritization } from './prioritizationApi'
import { CHANNEL_META, STAGE_META, type LeadState, type PrioritizationResponse } from './types'

export function PrioritizationPage() {
  const { data, error, isPending } = usePrioritization()
  const start = useStartPrioritization()
  const [forceRescore, setForceRescore] = useState(false)
  const [selected, setSelected] = useState<LeadState | null>(null)

  if (isPending) return <Loader size="sm" aria-label="Cargando la priorización" />
  if (error) {
    return (
      <Alert color="red" icon={<CircleAlert size={16} />}>
        {error.message}
      </Alert>
    )
  }

  const forToday = data.leads.filter((lead) => lead.stage === 'SELECCIONADO')
  return (
    <Stack gap="lg">
      <Card withBorder padding="lg">
        <Group justify="space-between" align="flex-start" wrap="wrap" gap="sm" mb="md">
          <div style={{ flex: 1, minWidth: 220 }}>
            <Title order={2} size="h4">
              Priorización
            </Title>
            <Text size="sm" c="dimmed">
              Elige el canal de cada negocio, lo puntúan el analista de valor y el de respuesta, y entran hoy los de mayor
              prioridad hasta llenar los cupos.
            </Text>
          </div>
          <Stack gap={6} align="flex-end">
            <Button
              leftSection={<ListOrdered size={16} aria-hidden />}
              loading={start.isPending}
              disabled={data.job.running || data.packagesError !== null}
              onClick={() => start.mutate({ forceRescore })}
            >
              Priorizar
            </Button>
            <Checkbox
              size="xs"
              label="Volver a puntuar todos"
              checked={forceRescore}
              onChange={(event) => setForceRescore(event.currentTarget.checked)}
            />
          </Stack>
        </Group>

        {data.packagesError && (
          <Alert color="red" icon={<CircleAlert size={16} />} mb="md" title="Revisa los paquetes">
            {data.packagesError}
          </Alert>
        )}
        {start.error && (
          <Alert color="red" icon={<CircleAlert size={16} />} mb="md">
            {start.error.message}
          </Alert>
        )}
        <JobProgress
          job={data.job}
          activity="Puntuando"
          hint="Cada negocio pasa por dos modelos de Groq; los que ya tienen puntuación reciente se reutilizan."
          summary={(job) => `Última priorización: ${job.succeeded} de ${job.total} negocios procesados.`}
        />
        <Quotas quotas={data.quotas} forToday={forToday} />
      </Card>

      <Card withBorder padding="lg">
        {data.leads.length === 0 ? (
          <Text size="sm" c="dimmed" ta="center" py="lg">
            Todavía no se ha priorizado ningún negocio.
          </Text>
        ) : (
          <LeadsTable leads={data.leads} packages={data.packages} onSelect={setSelected} />
        )}
      </Card>

      <Modal opened={selected !== null} onClose={() => setSelected(null)} title={selected?.businessName ?? ''} size="lg">
        {selected && <LeadDetail lead={selected} packages={data.packages} />}
      </Modal>
    </Stack>
  )
}

function Quotas({ quotas, forToday }: { quotas: PrioritizationResponse['quotas']; forToday: LeadState[] }) {
  const emailToday = forToday.filter((lead) => lead.channel === 'EMAIL').length
  const assistedToday = forToday.length - emailToday
  return (
    <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="sm">
      <QuotaCard label="Correos para hoy" used={emailToday} quota={quotas.email} note="Semana 1 de calentamiento" />
      <QuotaCard label="Mensajes asistidos para hoy" used={assistedToday} quota={quotas.assisted} note="WhatsApp e Instagram, los envías tú" />
    </SimpleGrid>
  )
}

function QuotaCard({ label, used, quota, note }: { label: string; used: number; quota: number; note: string }) {
  return (
    <Card withBorder padding="sm">
      <Group justify="space-between" wrap="nowrap">
        <Text size="sm" fw={500}>
          {label}
        </Text>
        <Text fw={600} size="xl">
          {used} / {quota}
        </Text>
      </Group>
      <Text size="xs" c="dimmed">
        {note}
      </Text>
    </Card>
  )
}

interface LeadsTableProps {
  leads: LeadState[]
  packages: Record<string, string>
  onSelect: (lead: LeadState) => void
}

function LeadsTable({ leads, packages, onSelect }: LeadsTableProps) {
  return (
    <div className="table-scroll">
      <Table highlightOnHover verticalSpacing="sm">
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Negocio</Table.Th>
            <Table.Th>Canal</Table.Th>
            <Table.Th className="hide-mobile">Valor</Table.Th>
            <Table.Th className="hide-mobile">Respuesta</Table.Th>
            <Table.Th>Prioridad</Table.Th>
            <Table.Th>Estado</Table.Th>
            <Table.Th className="hide-mobile">Paquete probable</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {leads.map((lead) => (
            <Table.Tr key={lead.leadId}>
              <Table.Td>
                <UnstyledButton onClick={() => onSelect(lead)} aria-label={`Ver por qué: ${lead.businessName}`}>
                  <Text size="sm" fw={500} c="brand.7">
                    {lead.businessName}
                  </Text>
                </UnstyledButton>
              </Table.Td>
              <Table.Td>
                <Badge color={CHANNEL_META[lead.channel].tone} variant="light">
                  {CHANNEL_META[lead.channel].label}
                </Badge>
              </Table.Td>
              <Table.Td className="hide-mobile">{lead.valueScore ?? '—'}</Table.Td>
              <Table.Td className="hide-mobile">{lead.responseScore ?? '—'}</Table.Td>
              <Table.Td>
                <Text size="sm" fw={600}>
                  {lead.priorityScore ?? '—'}
                </Text>
              </Table.Td>
              <Table.Td>
                <Badge color={STAGE_META[lead.stage].tone} variant="light">
                  {STAGE_META[lead.stage].label}
                </Badge>
              </Table.Td>
              <Table.Td className="hide-mobile">{lead.likelyPackage ? (packages[lead.likelyPackage] ?? lead.likelyPackage) : '—'}</Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </div>
  )
}

function LeadDetail({ lead, packages }: { lead: LeadState; packages: Record<string, string> }) {
  if (lead.channel === 'NONE') {
    return <Text size="sm">No tiene correo, WhatsApp ni Instagram registrados: no hay por dónde contactarlo.</Text>
  }
  return (
    <Stack gap="md">
      <div>
        <Text size="sm" fw={600}>
          Valor: {lead.valueScore ?? '—'} / 100
          {lead.likelyPackage && ` · ${packages[lead.likelyPackage] ?? lead.likelyPackage}`}
        </Text>
        <Text size="sm">{lead.valueReason ?? 'Sin puntuar todavía.'}</Text>
      </div>
      <div>
        <Text size="sm" fw={600}>
          Respuesta por {CHANNEL_META[lead.channel].label.toLowerCase()}: {lead.responseScore ?? '—'} / 100
        </Text>
        <Text size="sm">{lead.responseReason ?? 'Sin puntuar todavía.'}</Text>
      </div>
      {lead.scoredAt && (
        <Text size="xs" c="dimmed">
          Puntuado el {new Date(lead.scoredAt).toLocaleString('es-CO')}
        </Text>
      )}
    </Stack>
  )
}
