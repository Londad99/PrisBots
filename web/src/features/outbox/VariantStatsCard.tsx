import { Card, Table, Text, Title } from '@mantine/core'
import { useVariantStats } from './outboxApi'
import type { VariantResult } from './types'

const percent = (part: number, total: number) => (total === 0 ? '—' : `${Math.round((part / total) * 100)} %`)

/** Prueba de alternativas del primer mensaje: cuál consigue más respuestas. */
export function VariantStatsCard() {
  const stats = useVariantStats()
  const rows = (stats.data ?? []).filter((row: VariantResult) => row.active || row.sent > 0)
  if (rows.length === 0) return null
  return (
    <Card withBorder padding="lg">
      <Title order={3} size="h5">
        Prueba de mensajes
      </Title>
      <Text size="sm" c="dimmed" mb="xs">
        Cada negocio nuevo recibe una alternativa por turnos. Para que cuente, registra todas las respuestas de WhatsApp e Instagram.
      </Text>
      <Table.ScrollContainer minWidth={420}>
        <Table striped>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Alternativa</Table.Th>
              <Table.Th ta="right">Enviados</Table.Th>
              <Table.Th ta="right">Respondieron</Table.Th>
              <Table.Th ta="right">Interesados</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {rows.map((row) => (
              <Table.Tr key={row.id}>
                <Table.Td>
                  <Text size="sm" fw={row.id === 'ANTERIOR' ? 400 : 500} c={row.id === 'ANTERIOR' ? 'dimmed' : undefined}>
                    {row.id === 'ANTERIOR' ? row.label : `${row.id} · ${row.label}`}
                  </Text>
                </Table.Td>
                <Table.Td ta="right">{row.sent}</Table.Td>
                <Table.Td ta="right">
                  {row.replied} ({percent(row.replied, row.sent)})
                </Table.Td>
                <Table.Td ta="right">{row.interested}</Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
    </Card>
  )
}
