import { Alert, Badge, Button, Card, Group, List, Loader, SimpleGrid, Stack, Table, Text, Title } from '@mantine/core'
import { CircleAlert, Pencil } from 'lucide-react'
import { useState } from 'react'
import { SimpleMarkdown } from '@/components/SimpleMarkdown'
import { PackageEditModal, TermsEditModal } from './PackageEditModal'
import { OptionsList } from './PackageOptions'
import { priceLabel, usePackages, type CommercialTerms, type ServicePackage } from './packagesApi'

/**
 * Lo que vende Prismond: paquetes, planes mensuales, precios, modalidades y condiciones.
 * editable: tú, en este equipo. La operadora lo ve igual, pero sin botones para editar.
 */
export function PackagesPage({ editable }: { editable: boolean }) {
  const { data, error, isPending } = usePackages()
  const [editing, setEditing] = useState<ServicePackage | null>(null)
  const [editingTerms, setEditingTerms] = useState(false)

  if (isPending) return <Loader size="sm" aria-label="Cargando los paquetes" />
  // Si se cae la conexión, se siguen mostrando los últimos que llegaron.
  if (!data) {
    return (
      <Alert color="red" icon={<CircleAlert size={16} />}>
        {error?.message}
      </Alert>
    )
  }

  return (
    <Stack gap="lg">
      <div>
        <Title order={2} size="h4">
          Paquetes y precios
        </Title>
        <Text size="sm" c="dimmed">
          Precios en pesos colombianos.{' '}
          {editable
            ? 'Lo que cambies aquí lo usan enseguida las propuestas y los agentes.'
            : 'Si un cliente pregunta algo que no está aquí, se define en la consulta.'}
        </Text>
      </div>
      <SimpleGrid cols={{ base: 1, md: 2 }} spacing="lg">
        {data.packages.map((pack) => (
          <PackageCard key={pack.id} pack={pack} onEdit={editable ? () => setEditing(pack) : null} />
        ))}
      </SimpleGrid>
      <TermsCard terms={data.terms} onEdit={editable ? () => setEditingTerms(true) : null} />
      {editing && <PackageEditModal key={editing.id} pack={editing} onClose={() => setEditing(null)} />}
      {editingTerms && <TermsEditModal terms={data.terms} onClose={() => setEditingTerms(false)} />}
    </Stack>
  )
}

function PackageCard({ pack, onEdit }: { pack: ServicePackage; onEdit: (() => void) | null }) {
  return (
    <Card withBorder padding="lg" radius="md">
      <Group justify="space-between" align="flex-start" wrap="nowrap" gap="xs" mb="xs">
        <div style={{ minWidth: 0 }}>
          <Text fw={700} size="lg">
            {pack.name}
          </Text>
          <Group gap={6} mt={4}>
            <Badge variant="light" color={pack.kind === 'plan-mensual' ? 'teal' : 'brand'}>
              {pack.kind === 'plan-mensual' ? 'Plan mensual' : 'Paquete'}
            </Badge>
            {pack.prospect && (
              <Badge variant="light" color="gray">
                Lo ofrecen los agentes
              </Badge>
            )}
            {pack.niche && (
              <Badge variant="light" color="grape">
                Nicho de Labs · {pack.niche.category}
              </Badge>
            )}
          </Group>
        </div>
        {onEdit && (
          <Button size="compact-sm" variant="default" leftSection={<Pencil size={14} aria-hidden />} onClick={onEdit} aria-label={`Editar ${pack.name}`}>
            Editar
          </Button>
        )}
      </Group>

      {pack.options.length === 0 && (
        <Text fw={700} size="lg" c="brand.7">
          {priceLabel(pack)}
        </Text>
      )}
      {(pack.options.length > 0 || pack.extras.length > 0) && <OptionsList options={pack.options} extras={pack.extras} />}
      {pack.priceNote && (
        <Text size="sm" c="dimmed">
          {pack.priceNote}
        </Text>
      )}
      {pack.offer && (
        <Alert color="brand" variant="light" mt="sm" title="Oferta en la propuesta">
          {pack.offer}
        </Alert>
      )}

      <SimpleMarkdown markdown={pack.body} />

      <Title order={4} size="h5" mt="md">
        Ideal para
      </Title>
      <List size="sm" spacing={4}>
        {pack.idealFor.map((item) => (
          <List.Item key={item}>{item}</List.Item>
        ))}
      </List>
      {pack.notRecommendedIf.length > 0 && (
        <>
          <Title order={4} size="h5" mt="sm">
            No se recomienda si
          </Title>
          <List size="sm" spacing={4}>
            {pack.notRecommendedIf.map((item) => (
              <List.Item key={item}>{item}</List.Item>
            ))}
          </List>
        </>
      )}
    </Card>
  )
}

function TermsCard({ terms, onEdit }: { terms: CommercialTerms; onEdit: (() => void) | null }) {
  return (
    <Card withBorder padding="lg" radius="md">
      <Group justify="space-between" align="flex-start" mb="sm">
        <Title order={3} size="h4">
          Modalidades de pago y condiciones
        </Title>
        {onEdit && (
          <Button size="compact-sm" variant="default" leftSection={<Pencil size={14} aria-hidden />} onClick={onEdit}>
            Editar
          </Button>
        )}
      </Group>
      {terms.modalities.length > 0 && (
        <div style={{ overflowX: 'auto' }}>
          <Table verticalSpacing="sm" mb="md">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Modalidad</Table.Th>
                <Table.Th>Qué es</Table.Th>
                <Table.Th>Condiciones</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {terms.modalities.map((modality) => (
                <Table.Tr key={modality.name}>
                  <Table.Td fw={600}>{modality.name}</Table.Td>
                  <Table.Td>{modality.whatItIs}</Table.Td>
                  <Table.Td>{modality.conditions}</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </div>
      )}
      <List size="sm" spacing={6}>
        {terms.conditions.map((condition) => (
          <List.Item key={condition}>{condition}</List.Item>
        ))}
      </List>
    </Card>
  )
}
