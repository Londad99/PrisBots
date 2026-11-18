import { Alert, Badge, Button, Checkbox, Group, Modal, Progress, Stack, Text } from '@mantine/core'
import { Check, ExternalLink, Play, SkipForward } from 'lucide-react'
import { useState } from 'react'
import { hasImage, MessageImage } from '@/features/outbox/DraftCard'
import { useOperatorMarkSent } from '@/features/outbox/outboxApi'
import type { OutboxDraft } from '@/features/outbox/types'
import { copyText } from '@/lib/clipboard'
import { OperatorDiscardButton } from './OperatorDiscard'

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

/** Se prepara una vez al día: la sesión de WhatsApp Web e Instagram dura semanas, pero se puede caer. */
const PREPARED_KEY = 'prisbots:ronda:preparada'
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date())

function preparedToday(): boolean {
  try {
    return localStorage.getItem(PREPARED_KEY) === today()
  } catch {
    return false
  }
}

function markPrepared(): void {
  try {
    localStorage.setItem(PREPARED_KEY, today())
  } catch {
    // Sin almacenamiento (ventana privada): se le vuelve a preguntar la próxima vez.
  }
}

export function OperatorRound({ drafts }: { drafts: OutboxDraft[] }) {
  const [round, setRound] = useState<OutboxDraft[] | null>(null)
  const [preparing, setPreparing] = useState(false)
  if (drafts.length === 0) return null
  const start = () => (preparedToday() ? setRound(drafts) : setPreparing(true))
  return (
    <>
      <Button size="md" leftSection={<Play size={18} aria-hidden />} onClick={start}>
        Empezar ronda · {drafts.length}
      </Button>
      {preparing && (
        <PrepareModal
          channels={new Set(drafts.map((draft) => draft.channel))}
          onClose={() => setPreparing(false)}
          onReady={() => {
            markPrepared()
            setPreparing(false)
            setRound(drafts)
          }}
        />
      )}
      {round && <RoundModal drafts={round} onClose={() => setRound(null)} />}
    </>
  )
}

const LOGIN_PAGES = {
  WHATSAPP: {
    label: 'WhatsApp Web',
    url: 'https://web.whatsapp.com/',
    help: 'Si sale un código QR: en tu celular abre WhatsApp → Dispositivos vinculados → Vincular un dispositivo, y escanéalo.',
  },
  INSTAGRAM: {
    label: 'Instagram',
    url: 'https://www.instagram.com/direct/inbox/',
    help: 'Si sale la pantalla de entrar: entra con la cuenta de Prismond y marca que guarde la sesión.',
  },
} as const

/**
 * PrisBots no puede ver si tiene la sesión abierta en WhatsApp o Instagram (el navegador no lo deja):
 * se lo pide revisar antes de empezar, para que el código QR no le salga a mitad de la ronda.
 */
function PrepareModal({ channels, onClose, onReady }: { channels: Set<OutboxDraft['channel']>; onClose: () => void; onReady: () => void }) {
  const needed = (['WHATSAPP', 'INSTAGRAM'] as const).filter((channel) => channels.has(channel))
  const [checked, setChecked] = useState<Set<string>>(new Set())
  const allChecked = needed.every((channel) => checked.has(channel))
  return (
    <Modal opened onClose={onClose} title="Antes de empezar" size="lg" centered>
      <Stack gap="md">
        <Text size="sm">
          Abre cada uno y revisa que veas tus chats, no la pantalla de entrar. Se hace una vez al día.
        </Text>
        {needed.map((channel) => {
          const page = LOGIN_PAGES[channel]
          return (
            <Stack key={channel} gap={6} p="sm" style={{ border: '1px solid var(--mantine-color-gray-3)', borderRadius: 8 }}>
              <Group justify="space-between" wrap="wrap" gap="xs">
                <Button
                  variant="default"
                  leftSection={<ExternalLink size={16} aria-hidden />}
                  onClick={() => window.open(page.url, CHAT_WINDOW)}
                >
                  Abrir {page.label}
                </Button>
                <Checkbox
                  label="Veo mis chats"
                  checked={checked.has(channel)}
                  onChange={(event) => {
                    const isChecked = event.currentTarget.checked
                    setChecked((current) => {
                      const next = new Set(current)
                      if (isChecked) next.add(channel)
                      else next.delete(channel)
                      return next
                    })
                  }}
                />
              </Group>
              <Text size="xs" c="dimmed">
                {page.help}
              </Text>
            </Stack>
          )
        })}
        <Group justify="flex-end">
          <Button variant="subtle" color="gray" onClick={onClose}>
            Ahora no
          </Button>
          <Button leftSection={<Play size={16} aria-hidden />} disabled={!allChecked} onClick={onReady}>
            Empezar ronda
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

function RoundModal({ drafts, onClose }: { drafts: OutboxDraft[]; onClose: () => void }) {
  const markSent = useOperatorMarkSent()
  const [index, setIndex] = useState(0)
  const [opened, setOpened] = useState(false)
  const [sent, setSent] = useState(0)
  const draft = drafts[index]

  const goTo = (next: number, openNext = true) => {
    setIndex(next)
    const nextDraft = drafts[next]
    // El siguiente se abre en el mismo clic, salvo que lleve imagen: primero tiene que verla aquí.
    if (nextDraft && openNext && !hasImage(nextDraft)) {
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
          <Group gap={4}>
            <Button variant="subtle" color="gray" leftSection={<SkipForward size={16} aria-hidden />} onClick={() => goTo(index + 1)}>
              Saltar este
            </Button>
            <OperatorDiscardButton draft={draft} onDiscarded={() => goTo(index + 1, false)} />
          </Group>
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
