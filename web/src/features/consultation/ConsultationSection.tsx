import { Alert, Badge, Button, Card, Group, List, Loader, Modal, Stack, Text, Title } from '@mantine/core'
import { CircleAlert, ClipboardList } from 'lucide-react'
import { useState } from 'react'
import { SimpleMarkdown } from '@/components/SimpleMarkdown'
import { useConsultation, useConsultationCandidates, type ConsultationSummary } from './consultationApi'

/** Quien respondió con interés: «Preparar consulta» abre la guía con lo que ya sabemos. */
export function ConsultationSection() {
  const { data } = useConsultationCandidates()
  const [open, setOpen] = useState<ConsultationSummary | null>(null)
  if (!data || data.length === 0) return null

  return (
    <Card withBorder padding="lg">
      <Title order={3} size="h5" mb={4}>
        Consultas por preparar ({data.length})
      </Title>
      <Text size="sm" c="dimmed" mb="sm">
        Respondieron con interés. Antes de la reunión, abre su guía: qué preguntar, qué pedirles y cómo cerrar.
      </Text>
      {data.map((lead) => (
        <Group key={lead.leadId} justify="space-between" py={6} style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}>
          <Text size="sm" fw={500}>
            {lead.business}
          </Text>
          <Button size="compact-sm" variant="light" leftSection={<ClipboardList size={14} aria-hidden />} onClick={() => setOpen(lead)}>
            Preparar consulta
          </Button>
        </Group>
      ))}
      {open && <ConsultationModal lead={open} onClose={() => setOpen(null)} />}
    </Card>
  )
}

function ConsultationModal({ lead, onClose }: { lead: ConsultationSummary; onClose: () => void }) {
  const { data, error, isPending } = useConsultation(lead.leadId)
  return (
    <Modal opened onClose={onClose} title={`Consulta con ${lead.business}`} size="xl">
      {isPending && <Loader size="sm" aria-label="Cargando la guía" />}
      {error && (
        <Alert color="red" icon={<CircleAlert size={16} />}>
          {error.message}
        </Alert>
      )}
      {data && (
        <Stack gap="md">
          {data.packageName && (
            <Badge variant="light" size="lg">
              {data.packageName}
            </Badge>
          )}
          <Card withBorder padding="md" bg="gray.0">
            <Text fw={600} size="sm" mb={6}>
              Lo que ya sabemos (no se lo preguntes)
            </Text>
            <List size="sm" spacing={4}>
              {data.known.map((fact) => (
                <List.Item key={fact}>{fact}</List.Item>
              ))}
            </List>
          </Card>
          {data.theirMessage && (
            <Alert color="gray" variant="light" title="Lo que nos respondió">
              <Text size="sm" style={{ whiteSpace: 'pre-wrap' }}>
                {data.theirMessage}
              </Text>
            </Alert>
          )}
          <SimpleMarkdown markdown={data.guide} />
        </Stack>
      )}
    </Modal>
  )
}
