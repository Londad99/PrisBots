import { Alert, Badge, Button, Card, Group, Loader, Modal, Paper, Stack, Text, Title } from '@mantine/core'
import { CircleAlert, MessageSquarePlus } from 'lucide-react'
import { useState } from 'react'
import { CopyTextButton } from '@/components/CopyTextButton'
import { ReplyForm } from '@/features/replies/ReplyForm'
import { REPLY_CLASS_META, type ReplyClass } from '@/features/replies/types'
import { useOfflineState, type QueuedChange } from './offline'
import { useOperatorSent, useQuickReplies, type OperatorSentChat, type QuickReply } from './operatorApi'
import { ProposalBadge, ProposalProgressCard } from './ProposalProgress'

const CHANNEL_LABEL: Record<OperatorSentChat['channel'], string> = { EMAIL: 'Correo', WHATSAPP: 'WhatsApp', INSTAGRAM: 'Instagram' }
const shortDate = (iso: string) => new Intl.DateTimeFormat('es-CO', { timeZone: 'America/Bogota', day: 'numeric', month: 'short' }).format(new Date(iso))

/** Qué pasa después de anotar cada tipo de respuesta (server/src/replies/applyReply.ts). */
export const NEXT_STEP: Record<ReplyClass, string> = {
  INTERESADO: 'No tienes que armar nada: PrisBots ya está preparando el boceto y la propuesta. Mientras, dile que en unos minutos se los mandas.',
  PREGUNTA: 'No tienes que armar nada: PrisBots ya está preparando el boceto y la propuesta. Mientras, contéstale lo que preguntó y dile que en unos minutos se los mandas.',
  MAS_ADELANTE: 'PrisBots le vuelve a escribir en la fecha que pusiste (o en 30 días). Despídete con el texto de abajo.',
  NO_INTERESADO: 'No se le vuelve a escribir. Despídete con el texto de abajo.',
  BAJA: 'Queda en la lista de no contactar: no se le escribe más por ningún canal.',
  AUTOMATICA: 'No cambia nada: los seguimientos siguen.',
  OTRO: 'Queda en «Respuestas» para que la revisen. Si no sabes qué contestar, espera.',
}

/** Las respuestas que llevan boceto y propuesta (server/src/replies/proposalProgress.ts). */
export const wantsProposal = (classification: ReplyClass) => classification === 'INTERESADO' || classification === 'PREGUNTA'

/** Las respuestas rápidas que la guía dice registrar con esa clasificación. */
export function quickRepliesFor(classification: ReplyClass, replies: QuickReply[]): QuickReply[] {
  const label = REPLY_CLASS_META[classification].label.toLowerCase()
  return replies.filter((item) => item.registerAs?.toLowerCase() === label)
}

/** Lo anotado sin conexión se ve enseguida en la lista, marcado «por subir». */
function withQueuedReplies(chats: OperatorSentChat[], queue: QueuedChange[]): Array<OperatorSentChat & { queued: boolean }> {
  return chats.map((chat) => {
    const queued = queue.filter((change) => change.kind === 'reply' && change.draftId === chat.draftId).at(-1)
    if (!queued || queued.kind !== 'reply') return { ...chat, queued: false }
    return { ...chat, queued: true, reply: { classification: queued.reply.classification, receivedAt: queued.at } }
  })
}

/** Los chats que ya envió: cuando un negocio responde, lo anota aquí y ve qué contestarle. */
export function OperatorSentChats() {
  const { data: loaded, error, isPending } = useOperatorSent()
  const { queue } = useOfflineState()
  const [replying, setReplying] = useState<OperatorSentChat | null>(null)
  const [saved, setSaved] = useState<{ draftId: number; business: string; classification: ReplyClass } | null>(null)
  if (isPending) return <Loader size="sm" aria-label="Cargando los chats enviados" />
  // Sin conexión se sigue con lo último que llegó: el aviso de arriba lo explica.
  if (!loaded) {
    return (
      <Alert color="red" icon={<CircleAlert size={16} />}>
        {error?.message}
      </Alert>
    )
  }
  const data = withQueuedReplies(loaded, queue)
  const pending = data.filter((chat) => chat.reply === null)
  return (
    <Stack gap="lg">
      <Card withBorder padding="lg">
        <Title order={2} size="h4">
          Respuestas · {data.length} {data.length === 1 ? 'chat enviado' : 'chats enviados'}
        </Title>
        <Text size="sm" c="dimmed">
          Cuando un negocio te responda, búscalo aquí y toca «Registrar respuesta»: enseguida te muestra qué contestarle. Si quiere la propuesta, PrisBots la arma sola en unos minutos y aquí te sale el botón «Enviar propuesta».
        </Text>
        {data.length === 0 && (
          <Text size="sm" c="dimmed" mt="md">
            Todavía no hay chats enviados en el último mes.
          </Text>
        )}
      </Card>
      {data.length > 0 && (
        <Card withBorder padding={0}>
          {[...pending, ...data.filter((chat) => chat.reply !== null)].map((chat) => (
            <Group key={chat.draftId} justify="space-between" wrap="wrap" gap="sm" px="lg" py="sm" style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}>
              <div style={{ minWidth: 0, flex: 1 }}>
                <Text size="sm" fw={500} truncate>
                  {chat.business}
                </Text>
                <Text size="xs" c="dimmed">
                  {CHANNEL_LABEL[chat.channel]} · {chat.recipient}
                  {chat.sentAt && ` · enviado el ${shortDate(chat.sentAt)}`}
                </Text>
              </div>
              <Group gap="xs" wrap="wrap" justify="flex-end">
                {chat.proposal && !chat.queued && <ProposalBadge step={chat.proposal.step} byEmail={chat.proposal.byEmail} />}
                {chat.reply && (
                  <Badge color={chat.reply.classification ? REPLY_CLASS_META[chat.reply.classification].tone : 'gray'} variant="light">
                    {chat.reply.classification ? REPLY_CLASS_META[chat.reply.classification].label : 'Por clasificar'}
                    {chat.queued && ' · por subir'}
                  </Badge>
                )}
                <Button size="compact-sm" variant={chat.reply ? 'subtle' : 'light'} leftSection={<MessageSquarePlus size={14} aria-hidden />} onClick={() => setReplying(chat)}>
                  {chat.reply ? 'Otra respuesta' : 'Registrar respuesta'}
                </Button>
              </Group>
            </Group>
          ))}
        </Card>
      )}
      {replying && (
        <ReplyForm
          key={replying.draftId}
          draftId={replying.draftId}
          business={replying.business}
          operator
          onClose={() => setReplying(null)}
          onSaved={(classification) => {
            setSaved({ draftId: replying.draftId, business: replying.business, classification })
            setReplying(null)
          }}
        />
      )}
      {saved && <WhatToAnswer key={`${saved.business}-${saved.classification}`} {...saved} onClose={() => setSaved(null)} />}
    </Stack>
  )
}

/** Justo después de anotar: qué pasa ahora y los textos de la guía para esa respuesta. */
function WhatToAnswer({ draftId, business, classification, onClose }: { draftId: number; business: string; classification: ReplyClass; onClose: () => void }) {
  const { data } = useQuickReplies()
  const { offline } = useOfflineState()
  const suggestions = quickRepliesFor(classification, data ?? [])
  return (
    <Modal opened onClose={onClose} title={`Anotado: ${business}`} size="lg">
      <Stack gap="md">
        <Group gap="xs">
          <Badge color={REPLY_CLASS_META[classification].tone} variant="light">
            {REPLY_CLASS_META[classification].label}
          </Badge>
        </Group>
        <Text size="sm">{NEXT_STEP[classification]}</Text>
        {!offline && wantsProposal(classification) && <ProposalProgressCard draftId={draftId} />}
        {offline && (
          <Text size="sm" c="orange.8">
            Ahora no hay conexión con PrisBots: la respuesta quedó guardada y se sube sola cuando vuelva. La propuesta llega después de eso.
          </Text>
        )}
        {suggestions.map((item) => (
          <QuickReplyText key={item.title} item={item} />
        ))}
        {suggestions.length === 0 && classification !== 'BAJA' && (
          <Text size="sm" c="dimmed">
            No hay un texto para este caso en «Qué responder».
          </Text>
        )}
        <Group justify="flex-end">
          <Button onClick={onClose}>Listo</Button>
        </Group>
      </Stack>
    </Modal>
  )
}

function QuickReplyText({ item }: { item: QuickReply }) {
  return (
    <div>
      <Text size="sm" fw={600}>
        {item.title}
      </Text>
      <Paper withBorder radius="md" p="sm" mt={6} bg="gray.0">
        <Text size="sm" style={{ whiteSpace: 'pre-line' }}>
          {item.reply}
        </Text>
      </Paper>
      <Group justify="space-between" align="flex-start" wrap="wrap" gap="xs" mt="xs">
        <Text size="xs" c="dimmed" style={{ flex: 1, minWidth: 200 }}>
          {item.note}
        </Text>
        <CopyTextButton value={item.reply} label="Copiar texto" size="compact-sm" />
      </Group>
    </div>
  )
}

/** Textos listos para lo que más preguntan, con cómo anotar cada respuesta. Se editan en contenido/respuestas-rapidas.md. */
export function QuickRepliesGuide() {
  const { data, error, isPending } = useQuickReplies()
  if (isPending) return <Loader size="sm" aria-label="Cargando la guía" />
  if (!data) {
    return (
      <Alert color="red" icon={<CircleAlert size={16} />}>
        {error?.message}
      </Alert>
    )
  }
  return (
    <Stack gap="md">
      <Card withBorder padding="lg">
        <Title order={2} size="h4">
          Qué responder
        </Title>
        <Text size="sm" c="dimmed">
          Copia el texto, ajústalo si hace falta y no prometas nada que no esté aquí. Después anota la respuesta en «Respuestas» como dice cada bloque.
        </Text>
      </Card>
      {data.length === 0 && (
        <Text size="sm" c="dimmed">
          Todavía no hay respuestas rápidas.
        </Text>
      )}
      {data.map((item) => (
        <Card key={item.title} withBorder padding="lg">
          <Group justify="flex-end" mb={-8}>
            {item.registerAs && <Badge variant="light">Regístrala como: {item.registerAs}</Badge>}
          </Group>
          <QuickReplyText item={item} />
        </Card>
      ))}
    </Stack>
  )
}
