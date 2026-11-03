import { Alert, Button, Card, Code, Group, List, Loader, Paper, Select, Stack, Text, Textarea, Title } from '@mantine/core'
import { Check, CircleAlert, RefreshCw, RotateCcw, SendHorizontal } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { CopyTextButton } from '@/components/CopyTextButton'
import { SimpleMarkdown } from '@/components/SimpleMarkdown'
import { ReplyForm } from '@/features/replies/ReplyForm'
import { REPLY_CLASS_META, type ReplyClass } from '@/features/replies/types'
import { NEXT_STEP } from './OperatorReplies'
import { useAskAssistant, useAssistantStatus, useOperatorReply, useOperatorSent, type AssistantStatus } from './operatorApi'

/** Con qué negocio y qué pegó Ana: para registrar su respuesta con un botón. */
interface RegisterTarget {
  draftId: number
  business: string
  note: string
}

type ChatMessage = { role: 'ana'; text: string } | { role: 'assistant'; text: string; suggested: ReplyClass | null; register: RegisterTarget | null }

/**
 * Su asistente: su propio OpenCode, con los comandos prohibidos. Le pega lo que respondió un negocio y le dice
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

/**
 * Cómo abrir su OpenCode para que PrisBots lo encuentre: en su IP de Tailscale, en su carpeta y con
 * los comandos prohibidos. El comando lo arma el servidor.
 */
function SetupCard({ status, onRetry, checking }: { status: AssistantStatus; onRetry: () => void; checking: boolean }) {
  const { command } = status
  return (
    <Card withBorder padding="lg">
      <Stack gap="sm">
        <Title order={2} size="h4">
          Abre tu OpenCode
        </Title>
        <Text size="sm" c="dimmed">
          {status.version && !status.locked
            ? 'Tu OpenCode está abierto, pero sin los permisos del asistente. Ciérralo (Ctrl + C en esa ventana) y ábrelo con este comando.'
            : 'El asistente usa tu OpenCode y tu cuenta. PrisBots no lo encuentra abierto.'}
        </Text>
        <List size="sm" type="ordered" spacing={4}>
          <List.Item>Abre PowerShell en tu computador.</List.Item>
          <List.Item>Pega este comando y presiona Enter. Crea una carpeta para el asistente, le prohíbe ejecutar comandos o tocar tus archivos, y abre OpenCode ahí.</List.Item>
        </List>
        <Code block>{command}</Code>
        <Group gap="xs">
          <CopyTextButton value={command} label="Copiar comando" size="compact-sm" />
          <Button size="compact-sm" variant="light" leftSection={<RefreshCw size={14} aria-hidden />} loading={checking} onClick={onRetry}>
            Ya lo abrí
          </Button>
        </Group>
        <Text size="xs" c="dimmed">
          Deja esa ventana abierta mientras trabajas. Si la cierras, vuelve a pegar el mismo comando. Si Windows pregunta por el firewall, permite solo «redes privadas».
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
    const chat = (chats ?? []).find((item) => String(item.draftId) === draftId)
    const register = chat ? { draftId: chat.draftId, business: chat.business, note: question } : null
    ask.mutate(
      { sessionId, text: question, draftId: chat?.draftId ?? null },
      {
        onSuccess: (result) => {
          setSessionId(result.sessionId)
          setMessages((current) => [...current, { role: 'assistant', text: result.reply, suggested: result.suggested, register }])
        },
      },
    )
  }
  /**
   * Vuelve a preguntar lo mismo en una conversación nueva: así toma las instrucciones de hoy y no se
   * queda con la respuesta anterior. Reemplaza esa respuesta; lo que sigue sale de la nueva conversación.
   */
  const regenerate = (index: number) => {
    const question = messages[index - 1]
    const answer = messages[index]
    if (ask.isPending || question?.role !== 'ana' || answer?.role !== 'assistant') return
    ask.mutate(
      { sessionId: null, text: question.text, draftId: answer.register?.draftId ?? null },
      {
        onSuccess: (result) => {
          setSessionId(result.sessionId)
          setMessages((current) => current.map((message, position) => (position === index ? { ...answer, text: result.reply, suggested: result.suggested } : message)))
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
        // La clave cambia al regenerar: el botón «Registrar» vuelve a empezar con la sugerencia nueva.
        <Paper key={`${index}-${message.text.length}`} withBorder radius="md" p="md" bg={message.role === 'ana' ? 'gray.0' : undefined}>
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
              <Group justify="space-between" align="flex-start" wrap="wrap" gap="xs" mt="sm">
                <RegisterSuggestion suggested={message.suggested} register={message.register} />
                <Group gap="xs">
                  <Button size="compact-sm" variant="default" leftSection={<RefreshCw size={14} aria-hidden />} loading={ask.isPending} onClick={() => regenerate(index)}>
                    Regenerar
                  </Button>
                  <CopyTextButton value={message.text} label="Copiar respuesta" size="compact-sm" />
                </Group>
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
          <Select
            label="¿De qué negocio?"
            description="El asistente ve lo que le enviamos y si ya había respondido, y te deja registrar su respuesta con un botón."
            placeholder="Elige el negocio"
            searchable
            clearable
            data={(chats ?? []).map((chat) => ({ value: String(chat.draftId), label: chat.business }))}
            value={draftId}
            onChange={setDraftId}
          />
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

/**
 * Registrar con un toque lo que sugirió el asistente, o corregirlo en el formulario ya lleno. Nunca se
 * registra solo: una mala clasificación tiene efectos («Pidió la baja» no le vuelve a escribir).
 */
function RegisterSuggestion({ suggested, register }: { suggested: ReplyClass | null; register: RegisterTarget | null }) {
  const save = useOperatorReply()
  const [saved, setSaved] = useState<{ classification: ReplyClass; queued: boolean } | null>(null)
  const [editing, setEditing] = useState(false)
  if (!register) {
    return (
      <Text size="xs" c="dimmed" style={{ flex: 1, minWidth: 200 }}>
        Elige el negocio arriba para registrar su respuesta desde aquí.
      </Text>
    )
  }
  if (saved) {
    return (
      <Alert color="teal" icon={<Check size={16} />} style={{ flex: 1, minWidth: 240 }} title={`Registrada como «${REPLY_CLASS_META[saved.classification].label}»`}>
        <Text size="sm">{NEXT_STEP[saved.classification]}</Text>
        {saved.queued && (
          <Text size="sm" mt={4}>
            Sin conexión con PrisBots: quedó guardada y se sube sola cuando vuelva.
          </Text>
        )}
      </Alert>
    )
  }
  return (
    <Stack gap={6} style={{ flex: 1, minWidth: 240 }}>
      <Group gap="xs">
        {suggested && (
          <Button
            size="compact-sm"
            leftSection={<Check size={14} aria-hidden />}
            loading={save.isPending}
            onClick={() =>
              save.mutate(
                { draftId: register.draftId, classification: suggested, note: register.note, date: null },
                { onSuccess: (result) => setSaved({ classification: suggested, queued: result === null }) },
              )
            }
          >
            Registrar como «{REPLY_CLASS_META[suggested].label}»
          </Button>
        )}
        <Button size="compact-sm" variant={suggested ? 'subtle' : 'light'} onClick={() => setEditing(true)}>
          {suggested ? 'Otra clasificación' : 'Registrar respuesta'}
        </Button>
      </Group>
      {save.error && (
        <Text size="xs" c="red">
          {save.error.message}
        </Text>
      )}
      {editing && (
        <ReplyForm
          draftId={register.draftId}
          business={register.business}
          operator
          initialClassification={suggested ?? 'INTERESADO'}
          initialNote={register.note}
          onClose={() => setEditing(false)}
          onSaved={(classification) => {
            setEditing(false)
            setSaved({ classification, queued: false })
          }}
        />
      )}
    </Stack>
  )
}
