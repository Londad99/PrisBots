import { Badge, Code, Modal, Stack, Table, Text, UnstyledButton } from '@mantine/core'
import { useState } from 'react'
import { EMAIL_KIND_LABEL, LANE_META, OPPORTUNITY_META, type IntakeItem } from './types'

export function IntakeTable({ items }: { items: IntakeItem[] }) {
  const [selected, setSelected] = useState<IntakeItem | null>(null)

  if (items.length === 0) {
    return (
      <Text size="sm" c="dimmed" ta="center" py="lg">
        No hay negocios en este carril.
      </Text>
    )
  }

  return (
    <>
      <div className="table-scroll">
        <Table highlightOnHover verticalSpacing="sm">
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Negocio</Table.Th>
              <Table.Th className="hide-mobile">Rubro</Table.Th>
              <Table.Th className="hide-mobile">Ciudad</Table.Th>
              <Table.Th>Oportunidad</Table.Th>
              <Table.Th className="hide-mobile">Correo</Table.Th>
              <Table.Th>Carril</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {items.map((item) => (
              <Table.Tr key={item.id}>
                <Table.Td>
                  <UnstyledButton onClick={() => setSelected(item)} aria-label={`Ver la ficha de ${item.businessName}`}>
                    <Text size="sm" fw={500} c="brand.7">
                      {item.businessName}
                    </Text>
                  </UnstyledButton>
                </Table.Td>
                <Table.Td className="hide-mobile">{item.category ?? '—'}</Table.Td>
                <Table.Td className="hide-mobile">{item.city ?? '—'}</Table.Td>
                <Table.Td>
                  {item.opportunityLevel ? (
                    <Badge color={OPPORTUNITY_META[item.opportunityLevel].tone} variant="light">
                      {OPPORTUNITY_META[item.opportunityLevel].label}
                    </Badge>
                  ) : (
                    '—'
                  )}
                </Table.Td>
                <Table.Td className="hide-mobile">{item.emailKind ? EMAIL_KIND_LABEL[item.emailKind] : '—'}</Table.Td>
                <Table.Td>
                  <Badge color={LANE_META[item.lane].tone} variant="light">
                    {LANE_META[item.lane].label}
                  </Badge>
                  {item.reasons.length > 0 && (
                    <Text size="xs" c="dimmed" mt={2}>
                      {item.reasons.join(' · ')}
                    </Text>
                  )}
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </div>

      <Modal
        opened={selected !== null}
        onClose={() => setSelected(null)}
        title={selected ? `Ficha: ${selected.businessName}` : ''}
        size="xl"
      >
        {selected && (
          <Stack gap="xs">
            <Text size="sm" c="dimmed">
              Así la leerán los agentes (Markdown). No incluye correo ni teléfonos.
            </Text>
            <Code block style={{ whiteSpace: 'pre-wrap' }}>
              {selected.markdown}
            </Code>
          </Stack>
        )}
      </Modal>
    </>
  )
}
