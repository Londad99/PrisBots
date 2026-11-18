import { Alert, Button, Card, Container, Group, Loader, PinInput, Stack, Tabs, Text, Title } from '@mantine/core'
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { BookOpen, Bot, CircleAlert, FileDown, LogOut, MessageSquareReply, Package, Send, Sparkles } from 'lucide-react'
import { DraftCard } from '@/features/outbox/DraftCard'
import { OPERATOR_FILE_URL, useOperatorDrafts } from '@/features/outbox/outboxApi'
import { PackagesPage } from '@/features/packages/PackagesPage'
import { useLock, useUnlock } from './accessApi'
import { OfflineBanner, useQueueSync } from './OfflineBanner'
import { OperatorAssistant } from './OperatorAssistant'
import { OperatorDiscardButton } from './OperatorDiscard'
import { OperatorRound } from './OperatorRound'
import { useOfflineState } from './offline'
import { OperatorSentChats, QuickRepliesGuide } from './OperatorReplies'
import { isOperatorTab, OperatorTabContext, type OperatorTab } from './operatorTabs'

/** Lo que ve la operadora cuando entra por Tailscale: el PIN y, después, sus pestañas. */
export function OperatorApp({ unlocked }: { unlocked: boolean }) {
  return (
    <Container size="md" py="xl" px="md">
      <Stack gap="lg">
        <Group gap="sm">
          <Bot size={28} color="var(--mantine-color-brand-6)" aria-hidden />
          <div>
            <Title order={1} size="h3">
              PrisBots
            </Title>
            <Text size="sm" c="dimmed">
              Mensajes por WhatsApp e Instagram, respuestas, asistente y paquetes
            </Text>
          </div>
        </Group>
        {unlocked ? <OperatorTabs /> : <PinScreen />}
      </Stack>
    </Container>
  )
}

/**
 * Lo suyo: los mensajes por enviar, los enviados para anotar lo que respondieron, qué contestar, su
 * asistente y, para responder dudas de clientes, los paquetes (sin editar).
 */
function OperatorTabs() {
  useQueueSync()
  const [tab, setTab] = useState<OperatorTab>('outbox')
  return (
    <OperatorTabContext.Provider value={setTab}>
    <Stack gap="md">
      <OfflineBanner />
      <Tabs value={tab} onChange={(value) => isOperatorTab(value) && setTab(value)} keepMounted={false}>
        <Tabs.List mb="lg">
          <Tabs.Tab value="outbox" leftSection={<Send size={16} aria-hidden />}>
            Para enviar
          </Tabs.Tab>
          <Tabs.Tab value="replies" leftSection={<MessageSquareReply size={16} aria-hidden />}>
            Respuestas
          </Tabs.Tab>
          <Tabs.Tab value="guide" leftSection={<BookOpen size={16} aria-hidden />}>
            Qué responder
          </Tabs.Tab>
          <Tabs.Tab value="assistant" leftSection={<Sparkles size={16} aria-hidden />}>
            Asistente
          </Tabs.Tab>
          <Tabs.Tab value="packages" leftSection={<Package size={16} aria-hidden />}>
            Paquetes
          </Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="outbox">
          <OperatorOutbox />
        </Tabs.Panel>
        <Tabs.Panel value="replies">
          <OperatorSentChats />
        </Tabs.Panel>
        <Tabs.Panel value="guide">
          <QuickRepliesGuide />
        </Tabs.Panel>
        <Tabs.Panel value="assistant">
          <OperatorAssistant />
        </Tabs.Panel>
        <Tabs.Panel value="packages">
          <PackagesPage editable={false} />
        </Tabs.Panel>
      </Tabs>
    </Stack>
    </OperatorTabContext.Provider>
  )
}

function PinScreen() {
  const unlock = useUnlock()
  return (
    <Card withBorder padding="xl" maw={360}>
      <Stack gap="md">
        <div>
          <Title order={2} size="h4">
            Escribe el PIN
          </Title>
          <Text size="sm" c="dimmed">
            Son 4 números. En este navegador se recuerda por 30 días.
          </Text>
        </div>
        <PinInput
          length={4}
          type="number"
          mask
          oneTimeCode
          autoFocus
          aria-label="PIN de la operadora"
          disabled={unlock.isPending}
          error={Boolean(unlock.error)}
          onComplete={(pin) => unlock.mutate(pin)}
        />
        {unlock.error && (
          <Alert color="red" icon={<CircleAlert size={16} />}>
            {unlock.error.message}
          </Alert>
        )}
      </Stack>
    </Card>
  )
}

function OperatorOutbox() {
  const { data: loaded, error, isPending } = useOperatorDrafts()
  const { queue } = useOfflineState()
  const lock = useLock()
  const queryClient = useQueryClient()

  if (isPending) return <Loader size="sm" aria-label="Cargando los mensajes" />
  // Sin conexión se sigue con lo último que llegó: el aviso de arriba lo explica.
  if (!loaded) {
    return (
      <Alert color="red" icon={<CircleAlert size={16} />}>
        {error?.message}{' '}
        {error?.status === 401 && (
          <Button size="compact-sm" variant="white" onClick={() => void queryClient.invalidateQueries({ queryKey: ['access'] })}>
            Volver a entrar
          </Button>
        )}
      </Alert>
    )
  }
  const queuedSent = new Set(queue.filter((change) => change.kind === 'sent').map((change) => change.draftId))
  const data = loaded.filter((draft) => !queuedSent.has(draft.id))
  // Las respuestas con propuesta van arriba: quien dijo que sí no debe esperar entre decenas de primeros mensajes.
  const proposals = data.filter((draft) => draft.kind === 'RESPUESTA')
  const firstMessages = data.filter((draft) => draft.kind !== 'RESPUESTA')

  return (
    <Stack gap="lg">
      <Card withBorder padding="lg">
        <Group justify="space-between" align="flex-start" wrap="wrap" gap="sm">
          <div style={{ flex: 1, minWidth: 220 }}>
            <Title order={2} size="h4">
              Para enviar · {data.length} {data.length === 1 ? 'listo' : 'listos'}
            </Title>
            <Text size="sm" c="dimmed">
              Toca «Empezar ronda»: PrisBots abre cada chat con el mensaje listo y tú solo tocas Enviar. Si lleva imágenes, primero arrástralas al chat.
            </Text>
          </div>
          <Button variant="subtle" color="gray" leftSection={<LogOut size={16} aria-hidden />} loading={lock.isPending} onClick={() => lock.mutate()}>
            Salir
          </Button>
        </Group>
        <Group gap="xs" mt="md">
          <OperatorRound drafts={[...proposals, ...firstMessages]} />
          <Button component="a" href={OPERATOR_FILE_URL} download variant="default" leftSection={<FileDown size={16} aria-hidden />} disabled={data.length === 0}>
            Descargar archivo (para el celular)
          </Button>
        </Group>
        {data.length === 0 && (
          <Text size="sm" c="dimmed" mt="md">
            No hay mensajes por enviar ahora. La lista se actualiza sola cada minuto.
          </Text>
        )}
      </Card>
      {proposals.length > 0 && (
        <Alert color="teal" variant="light" icon={<Package size={18} />} title={`Propuestas para enviar primero · ${proposals.length}`}>
          Son de negocios que dijeron que sí. En su chat manda, en este orden: 1) el boceto, 2) la propuesta, 3) el mensaje (con «Copiar mensaje»). Después toca «Ya lo envié».
        </Alert>
      )}
      {proposals.map((draft) => (
        <DraftCard key={draft.id} draft={draft} dryRun={false} operator extraActions={<OperatorDiscardButton draft={draft} />} />
      ))}
      {proposals.length > 0 && firstMessages.length > 0 && (
        <Title order={3} size="h5" mt="md">
          Primeros mensajes · {firstMessages.length}
        </Title>
      )}
      {firstMessages.map((draft) => (
        <DraftCard key={draft.id} draft={draft} dryRun={false} operator extraActions={<OperatorDiscardButton draft={draft} />} />
      ))}
    </Stack>
  )
}
