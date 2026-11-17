import { Alert, Badge, Button, Group, Modal, Progress, Stack, Text } from '@mantine/core'
import { Check, ExternalLink, Play, SkipForward } from 'lucide-react'
import { useState } from 'react'
import { hasImage, MessageImage } from '@/features/outbox/DraftCard'
import { useOperatorMarkSent } from '@/features/outbox/outboxApi'
import type { OutboxDraft } from '@/features/outbox/types'
import { copyText } from '@/lib/clipboard'

/**
 * La ronda de la operadora: PrisBots abre cada chat con el mensaje listo y ella solo toca «Enviar»
 * en WhatsApp o Instagram, y luego «Ya lo envié → siguiente» aquí, que abre el próximo.
 * Todo pasa dentro de su clic (los navegadores no dejan abrir pestañas ni copiar sin uno), y los
 * chats se abren siempre en la misma pestaña para no llenarle el navegador.
 */

const CHAT_WINDOW = 'prisbots-chat'

const fullText = (draft: OutboxDraft) => [draft.body, draft.signature].filter(Boolean).join('\n\n')

/** WhatsApp Web directo (sin la página intermedia de wa.me) e Instagram en la conversación. */
function chatUrl(draft: OutboxDraft): string | null {
  if (draft.channel === 'WHATSAPP') return `https://web.whatsapp.com/send?phone=${encodeURIComponent(draft.recipient)}&text=${encodeURIComponent(fullText(draft))}`
  if (draft.channel === 'INSTAGRAM') return `https://ig.me/m/${encodeURIComponent(draft.recipient.replace(/^@/, ''))}`
  return null
}

/** Copia el mensaje y abre su chat. Va siempre dentro de un clic. */
function openChat(draft: OutboxDraft): void {
  void copyText(fullText(draft))
  const url = chatUrl(draft)
  if (url) window.open(url, CHAT_WINDOW)
}

export function OperatorRound({ drafts }: { drafts: OutboxDraft[] }) {
  const [round, setRound] = useState<OutboxDraft[] | null>(null)
  if (drafts.length === 0) return null
  return (
    <>
      <Button size="md" leftSection={<Play size={18} aria-hidden />} onClick={() => setRound(drafts)}>
        Empezar ronda · {drafts.length}
      </Button>
      {round && <RoundModal drafts={round} onClose={() => setRound(null)} />}
    </>
  )
}

function RoundModal({ drafts, onClose }: { drafts: OutboxDraft[]; onClose: () => void }) {
  const markSent = useOperatorMarkSent()
  const [index, setIndex] = useState(0)
  const [opened, setOpened] = useState(false)
  const [sent, setSent] = useState(0)
  const draft = drafts[index]

  const goTo = (next: number) => {
    setIndex(next)
    const nextDraft = drafts[next]
    // El siguiente se abre en el mismo clic, salvo que lleve imagen: primero tiene que verla aquí.
    if (nextDraft && !hasImage(nextDraft)) {
      openChat(nextDraft)
      setOpened(true)
    } else {
      setOpened(false)
    }
  }

  if (!draft) {
    return (
      <Modal opened onClose={onClose} title="Ronda terminada" centered>
        <Stack gap="md">
          <Text size="sm">
            Enviaste {sent} de {drafts.length}. Los que saltaste siguen en «Para enviar».
          </Text>
          <Group justify="flex-end">
            <Button onClick={onClose}>Listo</Button>
          </Group>
        </Stack>
      </Modal>
    )
  }

  const isInstagram = draft.channel === 'INSTAGRAM'
  const withImage = hasImage(draft)
  return (
    <Modal opened onClose={onClose} title={`Ronda · ${index + 1} de ${drafts.length}`} size="lg" closeOnClickOutside={false}>
      <Stack gap="md">
        <Progress value={(index / drafts.length) * 100} size="sm" aria-label="Avance de la ronda" />
        <Group gap="xs" wrap="wrap">
          <Text fw={700} size="lg">
            {draft.business}
          </Text>
          <Badge variant="light" color={isInstagram ? 'grape' : 'green'}>
            {isInstagram ? 'Instagram' : 'WhatsApp'}
          </Badge>
          {draft.kind === 'RESPUESTA' && (
            <Badge variant="filled" color="teal">
              Propuesta
            </Badge>
          )}
        </Group>

        {withImage && (
          <Alert color="blue" variant="light" title="Este lleva imágenes">
            Abre el chat y arrastra cada imagen de aquí abajo al chat (o descárgala y adjúntala), en el orden en que salen. Después manda el mensaje.
          </Alert>
        )}
        {withImage && <MessageImage draft={draft} />}

        <Button size="md" variant={opened ? 'default' : 'filled'} leftSection={<ExternalLink size={18} aria-hidden />} onClick={() => { openChat(draft); setOpened(true) }}>
          {opened ? 'Volver a abrir el chat' : 'Abrir el chat con el mensaje'}
        </Button>

        {opened && (
          <Alert color="green" variant="light">
            {isInstagram
              ? 'Se abrió su Instagram y el mensaje ya está copiado: haz clic en el cuadro de escribir, pega con Ctrl + V y toca Enviar.'
              : 'Se abrió su WhatsApp con el mensaje ya escrito: solo toca Enviar. Si WhatsApp Web pide escanear el código, hazlo una vez y vuelve a abrir el chat.'}
          </Alert>
        )}

        {markSent.error && (
          <Text size="sm" c="red">
            {markSent.error.message}
          </Text>
        )}

        <Group justify="space-between" wrap="wrap" gap="xs">
          <Button variant="subtle" color="gray" leftSection={<SkipForward size={16} aria-hidden />} onClick={() => goTo(index + 1)}>
            Saltar este
          </Button>
          <Button
            color="green"
            size="md"
            leftSection={<Check size={18} aria-hidden />}
            disabled={!opened}
            loading={markSent.isPending}
            onClick={() => {
              // Se abre el siguiente ya (dentro del clic) y «Ya lo envié» se guarda en paralelo (sin conexión, queda en la fila).
              markSent.mutate(draft.id)
              setSent((count) => count + 1)
              goTo(index + 1)
            }}
          >
            {index + 1 < drafts.length ? 'Ya lo envié → siguiente' : 'Ya lo envié → terminar'}
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}
