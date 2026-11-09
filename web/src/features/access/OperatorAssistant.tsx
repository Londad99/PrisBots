import { Alert, Button, Card, Code, Group, List, Loader, Paper, Select, Stack, Text, Textarea, Title } from '@mantine/core'
import { Check, CircleAlert, RefreshCw, RotateCcw, SendHorizontal } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { CopyTextButton } from '@/components/CopyTextButton'
import { SimpleMarkdown } from '@/components/SimpleMarkdown'
import { ReplyForm } from '@/features/replies/ReplyForm'
import { REPLY_CLASS_META, type ReplyClass } from '@/features/replies/types'
import { conversationTitle, emptyConversation, loadConversations, saveConversations, type ChatMessage, type Conversation, type RegisterTarget } from './assistantHistory'
import { NEXT_STEP, wantsProposal } from './OperatorReplies'
import { ProposalProgressCard } from './ProposalProgress'
import { useAskAssistant, useAssistantStatus, useOperatorReply, useOperatorSent, type AssistantStatus } from './operatorApi'

const shortDate = (iso: string) => new Intl.DateTimeFormat('es-CO', { timeZone: 'America/Bogota', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(iso))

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
  const [saved, setSaved] = useState(loadConversations)
  const [text, setText] = useState('')
  const { sessionId, messages, draftId } = saved.current

  useEffect(() => saveConversations(saved), [saved])

  const update = (changes: Partial<Conversation> | ((current: Conversation) => Partial<Conversation>)) =>
    setSaved((all) => {
      const next = typeof changes === 'function' ? changes(all.current) : changes
      return { ...all, current: { ...all.current, ...next, updatedAt: new Date().toISOString() } }
    })
  const setSessionId = (id: string) => update({ sessionId: id })
  const setDraftId = (id: string | null) => update({ draftId: id })
  const setMessages = (change: (current: ChatMessage[]) => ChatMessage[]) => update((current) => ({ messages: change(current.messages) }))
  const markRegistered = (index: number, classification: ReplyClass) =>
    setMessages((current) => current.map((message, position) => (position === index && message.role === 'assistant' ? { ...message, registered: classification } : message)))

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
    // La conversación nueva no sabe lo que Ana contó antes: va todo, en orden, con la pregunta al final.
    const told = messages.slice(0, index).filter((message) => message.role === 'ana').map((message) => message.text)
    const text = told.length > 1 ? `Esto es lo que te he contado de este negocio, en orden:\n\n${told.map((item, position) => `${position + 1}. ${item}`).join('\n\n')}\n\nResponde al último, teniendo en cuenta todo lo anterior.` : question.text
    ask.mutate(
      { sessionId: null, text, draftId: answer.register?.draftId ?? null },
      {
        onSuccess: (result) => {
          setSessionId(result.sessionId)
          setMessages((current) => current.map((message, position) => (position === index ? { ...answer, text: result.reply, suggested: result.suggested } : message)))
        },
      },
    )
  }
  /** La actual pasa a «Conversaciones anteriores» (si tiene algo) y se empieza una vacía. */
  const restart = () => {
    setSaved((all) => ({ current: emptyConversation(), history: all.current.messages.length > 0 ? [all.current, ...all.history] : all.history }))
    ask.reset()
  }
  const reopen = (id: string | null) => {
    if (!id) return
    setSaved((all) => {
      const chosen = all.history.find((conversation) => conversation.id === id)
      if (!chosen) return all
      const rest = all.history.filter((conversation) => conversation.id !== id)
      return { current: chosen, history: all.current.messages.length > 0 ? [all.current, ...rest] : rest }
    })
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
        {saved.history.length > 0 && (
          <Select
            mt="sm"
            size="xs"
            label="Conversaciones anteriores"
            placeholder="Abrir una anterior"
            data={saved.history.map((conversation) => ({ value: conversation.id, label: `${conversationTitle(conversation)} · ${shortDate(conversation.updatedAt)}` }))}
            value={null}
            onChange={reopen}
          />
        )}
      </Card>

      {messages.map((message, index) => (
        // La clave cambia al regenerar o al abrir otra conversación: el botón «Registrar» se recalcula.
        <Paper key={`${saved.current.id}-${index}-${message.text.length}`} withBorder radius="md" p="md" bg={message.role === 'ana' ? 'gray.0' : undefined}>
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
                <RegisterSuggestion suggested={message.suggested} register={message.register} registered={message.registered ?? null} onRegistered={(classification) => markRegistered(index, classification)} />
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
function RegisterSuggestion({
  suggested, register, registered, onRegistered,
}: { suggested: ReplyClass | null; register: RegisterTarget | null; registered: ReplyClass | null; onRegistered: (classification: ReplyClass) => void }) {
  const save = useOperatorReply()
  const [saved, setSaved] = useState<{ classification: ReplyClass; queued: boolean } | null>(registered ? { classification: registered, queued: false } : null)
  const done = (classification: ReplyClass, queued: boolean) => {
    setSaved({ classification, queued })
    onRegistered(classification)
  }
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
        {!saved.queued && wantsProposal(saved.classification) && (
          <div style={{ marginTop: 10 }}>
            <ProposalProgressCard draftId={register.draftId} />
          </div>
        )}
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
                { onSuccess: (result) => done(suggested, result === null) },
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
            done(classification, false)
          }}
        />
      )}
    </Stack>
  )
}
