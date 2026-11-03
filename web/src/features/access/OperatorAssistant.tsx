import { Alert, Button, Card, Code, Group, List, Loader, Paper, Select, Stack, Text, Textarea, Title } from '@mantine/core'
import { CircleAlert, RefreshCw, RotateCcw, SendHorizontal } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { CopyTextButton } from '@/components/CopyTextButton'
import { SimpleMarkdown } from '@/components/SimpleMarkdown'
import { useAskAssistant, useAssistantStatus, useOperatorSent, type AssistantStatus } from './operatorApi'

interface ChatMessage {
  role: 'ana' | 'assistant'
  text: string
}

/**
 * Su asistente: su propio OpenCode, sin herramientas. Le pega lo que respondió un negocio y le dice
 * cómo clasificarlo, qué contestarle y qué sigue. Las instrucciones están en contenido/asistente-ana.md.
 */
export function OperatorAssistant() {
  const { data: status, error, isPending, refetch, isFetching } = useAssistantStatus()
  if (isPending) return <Loader size="sm" aria-label="Buscando tu OpenCode" />
  if (!status) {
    return (
      <Alert color="red" icon={<CircleAlert size={16} />}>
        {error?.message}
      </Alert>
    )
  }
  if (!status.ready) return <SetupCard status={status} onRetry={() => void refetch()} checking={isFetching} />
  return <AssistantChat />
}

/** Cómo abrir su OpenCode para que PrisBots lo encuentre: en su IP de Tailscale, en una carpeta vacía. */
function SetupCard({ status, onRetry, checking }: { status: AssistantStatus; onRetry: () => void; checking: boolean }) {
  const command = `New-Item -ItemType Directory -Force "$HOME\\asistente-prisbots" | Out-Null; Set-Location "$HOME\\asistente-prisbots"; opencode serve --hostname ${status.host} --port ${status.port}`
  return (
    <Card withBorder padding="lg">
      <Stack gap="sm">
        <Title order={2} size="h4">
          Abre tu OpenCode
        </Title>
        <Text size="sm" c="dimmed">
          El asistente usa tu OpenCode y tu cuenta. PrisBots no lo encuentra abierto.
        </Text>
        <List size="sm" type="ordered" spacing={4}>
          <List.Item>Abre PowerShell en tu computador.</List.Item>
          <List.Item>Pega este comando y presiona Enter. Crea una carpeta vacía para el asistente y abre OpenCode ahí.</List.Item>
        </List>
        <Code block>{command}</Code>
        <Group gap="xs">
          <CopyTextButton value={command} label="Copiar comando" size="compact-sm" />
          <Button size="compact-sm" variant="light" leftSection={<RefreshCw size={14} aria-hidden />} loading={checking} onClick={onRetry}>
            Ya lo abrí
          </Button>
        </Group>
        <Text size="xs" c="dimmed">
          Deja esa ventana abierta mientras trabajas. Si Windows pregunta por el firewall, permite solo «redes privadas». El asistente no puede leer ni cambiar nada en tu computador: solo responde.
        </Text>
      </Stack>
    </Card>
  )
}

function AssistantChat() {
  const ask = useAskAssistant()
  const { data: chats } = useOperatorSent()
  const [sessionId, setSessionId] = useState<string | null>(null)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [text, setText] = useState('')
  const [draftId, setDraftId] = useState<string | null>(null)

  const send = (event?: FormEvent) => {
    event?.preventDefault()
    const question = text.trim()
    if (!question || ask.isPending) return
    setMessages((current) => [...current, { role: 'ana', text: question }])
    setText('')
    ask.mutate(
      { sessionId, text: question, draftId: draftId ? Number(draftId) : null },
      {
        onSuccess: (result) => {
          setSessionId(result.sessionId)
          setMessages((current) => [...current, { role: 'assistant', text: result.reply }])
        },
      },
    )
  }
  const restart = () => {
    setSessionId(null)
    setMessages([])
    setDraftId(null)
    ask.reset()
  }

  return (
    <Stack gap="md">
      <Card withBorder padding="lg">
        <Group justify="space-between" align="flex-start" wrap="wrap" gap="sm">
          <div style={{ flex: 1, minWidth: 220 }}>
            <Title order={2} size="h4">
              Asistente
            </Title>
            <Text size="sm" c="dimmed">
              Pega lo que te respondió el negocio. Te dice cómo registrarlo, qué contestarle y qué sigue. Revisa siempre el texto antes de enviarlo.
            </Text>
          </div>
          <Button size="compact-sm" variant="subtle" color="gray" leftSection={<RotateCcw size={14} aria-hidden />} onClick={restart} disabled={messages.length === 0}>
            Nueva conversación
          </Button>
        </Group>
      </Card>

      {messages.map((message, index) => (
        <Paper key={index} withBorder radius="md" p="md" bg={message.role === 'ana' ? 'gray.0' : undefined}>
          <Text size="xs" c="dimmed" mb={4}>
            {message.role === 'ana' ? 'Tú' : 'Asistente'}
          </Text>
          {message.role === 'ana' ? (
            <Text size="sm" style={{ whiteSpace: 'pre-line' }}>
              {message.text}
            </Text>
          ) : (
            <>
              <SimpleMarkdown markdown={message.text} />
              <Group justify="flex-end" mt="xs">
                <CopyTextButton value={message.text} label="Copiar respuesta" size="compact-sm" />
              </Group>
            </>
          )}
        </Paper>
      ))}
      {ask.isPending && (
        <Group gap="xs">
          <Loader size="xs" />
          <Text size="sm" c="dimmed">
            Pensando…
          </Text>
        </Group>
      )}
      {ask.error && (
        <Alert color="red" icon={<CircleAlert size={16} />}>
          {ask.error.message}
        </Alert>
      )}

      <form onSubmit={send}>
        <Stack gap="xs">
          {messages.length === 0 && (
            <Select
              label="¿De qué negocio? (opcional)"
              description="Si lo eliges, el asistente ve el mensaje que le enviamos."
              placeholder="Ninguno"
              searchable
              clearable
              data={(chats ?? []).map((chat) => ({ value: String(chat.draftId), label: chat.business }))}
              value={draftId}
              onChange={setDraftId}
            />
          )}
          <Textarea
            label="Tu mensaje"
            placeholder="Ej.: me respondieron «Buenas tardes» y «Sí». ¿Qué hago?"
            autosize
            minRows={2}
            maxLength={4000}
            value={text}
            onChange={(event) => setText(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) send()
            }}
          />
          <Group justify="flex-end">
            <Button type="submit" leftSection={<SendHorizontal size={16} aria-hidden />} loading={ask.isPending} disabled={!text.trim()}>
              Preguntar
            </Button>
          </Group>
        </Stack>
      </form>
    </Stack>
  )
}
