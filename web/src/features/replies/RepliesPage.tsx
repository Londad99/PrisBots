import { Alert, Badge, Button, Card, Group, Loader, Select, Stack, Text, Title } from '@mantine/core'
import { CircleAlert, MailSearch } from 'lucide-react'
import { useState } from 'react'
import { ConsultationSection } from '@/features/consultation/ConsultationSection'
import { CHANNEL_META } from '@/features/outbox/types'
import { useCheckInbox, useClassifyReply, useReplies } from './repliesApi'
import { MANUAL_CLASSES, REPLY_CLASS_META, type InboxMessage, type ReplyClass } from './types'

export function RepliesPage() {
  const { data, error, isPending } = useReplies()
  const check = useCheckInbox()

  if (isPending) return <Loader size="sm" aria-label="Cargando respuestas" />
  if (error) {
    return (
      <Alert color="red" icon={<CircleAlert size={16} />}>
        {error.message}
      </Alert>
    )
  }

  const toReview = data.messages.filter((message) => message.status === 'REVISAR' || message.status === 'ERROR')
  const replies = data.messages.filter((message) => message.kind === 'RESPUESTA' && !toReview.includes(message))
  const bounces = data.messages.filter((message) => message.kind === 'REBOTE' && !toReview.includes(message))
  const unrelated = data.messages.filter((message) => message.kind === 'SIN_RELACION').length

  return (
    <Stack gap="lg">
      <Card withBorder padding="lg">
        <Group justify="space-between" align="flex-start" wrap="wrap" gap="sm">
          <div style={{ flex: 1, minWidth: 220 }}>
            <Title order={2} size="h4">
              Respuestas
            </Title>
            <Text size="sm" c="dimmed">
              Cada 5 minutos se lee el buzón de Prismond. Un modelo local clasifica cada respuesta y actualiza el CRM: si le
              interesa, te deja un seguimiento para hoy; si pide la baja, no se le vuelve a escribir. Las de WhatsApp e
              Instagram las registras tú desde «Para enviar».
            </Text>
            <Text size="xs" c="dimmed" mt={4}>
              {data.check.lastCheckAt
                ? `Última revisión: ${new Date(data.check.lastCheckAt).toLocaleString('es-CO')} · ${data.check.lastNew} nuevas`
                : 'El buzón se revisa cuando ya se haya enviado algún correo.'}
            </Text>
          </div>
          <Button
            variant="default"
            leftSection={<MailSearch size={16} aria-hidden />}
            loading={check.isPending || data.check.running}
            onClick={() => check.mutate()}
          >
            Revisar ahora
          </Button>
        </Group>
        {data.check.error && (
          <Alert color="red" icon={<CircleAlert size={16} />} mt="md">
            {data.check.error}
          </Alert>
        )}
      </Card>

      <ConsultationSection />

      {toReview.length > 0 && (
        <Card withBorder padding="lg">
          <Title order={3} size="h5" mb="xs">
            Para revisar ({toReview.length})
          </Title>
          {toReview.map((message) => (
            <ReviewItem key={message.id} message={message} />
          ))}
        </Card>
      )}

      <Card withBorder padding="lg">
        <Title order={3} size="h5" mb="xs">
          Respondieron ({replies.length})
        </Title>
        {replies.length === 0 && (
          <Text size="sm" c="dimmed">
            Todavía no hay respuestas.
          </Text>
        )}
        {replies.map((message) => (
          <MessageRow key={message.id} message={message} />
        ))}
      </Card>

      {(bounces.length > 0 || unrelated > 0) && (
        <Card withBorder padding="lg">
          <Title order={3} size="h5" mb="xs">
            Rebotes ({bounces.length})
          </Title>
          {bounces.map((message) => (
            <MessageRow key={message.id} message={message} />
          ))}
          {unrelated > 0 && (
            <Text size="xs" c="dimmed" mt="xs">
              Además llegaron {unrelated} correos que no responden a ningún envío de PrisBots (se ignoran).
            </Text>
          )}
        </Card>
      )}
    </Stack>
  )
}

function MessageRow({ message }: { message: InboxMessage }) {
  const meta = message.classification ? REPLY_CLASS_META[message.classification] : null
  return (
    <Stack gap={2} py="xs" style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}>
      <Group justify="space-between" wrap="wrap" gap="xs">
        <Text size="sm" fw={500}>
          {message.business ?? message.fromAddress}
        </Text>
        <Group gap={6}>
          <Badge color={CHANNEL_META[message.channel].tone} variant="light">
            {CHANNEL_META[message.channel].label}
          </Badge>
          {meta && (
            <Badge color={meta.tone} variant="light">
              {meta.label}
            </Badge>
          )}
          <Text size="xs" c="dimmed">
            {new Date(message.receivedAt).toLocaleString('es-CO')}
          </Text>
        </Group>
      </Group>
      {message.summary && <Text size="sm">{message.summary}</Text>}
      {message.body && message.body !== message.summary && (
        <Text size="xs" c="dimmed" style={{ whiteSpace: 'pre-wrap' }} lineClamp={4}>
          {message.body}
        </Text>
      )}
    </Stack>
  )
}

const CLASS_OPTIONS = MANUAL_CLASSES.map((value) => ({ value, label: REPLY_CLASS_META[value].label }))

function ReviewItem({ message }: { message: InboxMessage }) {
  const [classification, setClassification] = useState<ReplyClass | null>(message.classification)
  const classify = useClassifyReply()
  return (
    <Stack gap={4} py="xs" style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}>
      <MessageRow message={message} />
      {message.error && (
        <Text size="xs" c="orange.8">
          {message.error}
        </Text>
      )}
      <Group gap="xs" align="flex-end">
        <Select
          size="xs"
          label="¿Qué respondió?"
          data={CLASS_OPTIONS}
          value={classification}
          onChange={(value) => setClassification(value as ReplyClass | null)}
          w={200}
        />
        <Button
          size="xs"
          disabled={!classification}
          loading={classify.isPending}
          onClick={() => classification && classify.mutate({ id: message.id, classification, date: null })}
        >
          Aplicar
        </Button>
      </Group>
      {classify.error && (
        <Text size="xs" c="red">
          {classify.error.message}
        </Text>
      )}
    </Stack>
  )
}
