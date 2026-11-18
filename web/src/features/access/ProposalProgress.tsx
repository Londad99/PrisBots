import { Badge, Button, Paper, Stepper, Text } from '@mantine/core'
import { CircleAlert, Send } from 'lucide-react'
import { useOperatorSent, type ProposalStep } from './operatorApi'
import { useGoToTab } from './operatorTabs'

/** En qué paso va: registrada → armando boceto y propuesta → lista en «Para enviar» → enviada. */
const ACTIVE_STEP: Record<ProposalStep, number> = { PREPARANDO: 1, REVISAR: 1, LISTA: 2, ENVIADA: 4 }

export const PROPOSAL_BADGE: Record<ProposalStep, { label: string; color: string }> = {
  PREPARANDO: { label: 'Propuesta: armándose', color: 'yellow' },
  LISTA: { label: 'Propuesta: lista para enviar', color: 'teal' },
  ENVIADA: { label: 'Propuesta enviada', color: 'gray' },
  REVISAR: { label: 'Propuesta: hay que revisarla', color: 'red' },
}

/**
 * Después de registrar que quiere la propuesta: Ana no tiene que armar nada ni saber dónde se
 * genera. PrisBots la arma sola y aquí ve en qué va, con el botón para ir a mandarla.
 */
export function ProposalProgressCard({ draftId }: { draftId: number }) {
  const { data } = useOperatorSent()
  const goToTab = useGoToTab()
  const chat = data?.find((item) => item.draftId === draftId)
  const progress = chat?.proposal
  if (!chat || !progress) return null
  const failed = progress.step === 'REVISAR'
  return (
    <Paper withBorder radius="md" p="md">
      <Text size="sm" fw={600} mb="sm">
        La propuesta para {chat.business}
      </Text>
      <Stepper active={ACTIVE_STEP[progress.step]} orientation="vertical" size="sm" color={failed ? 'red' : 'teal'}>
        <Stepper.Step label="Respuesta registrada" description="Listo, no tienes que hacer nada más aquí." />
        <Stepper.Step
          label="PrisBots arma el boceto y la propuesta"
          loading={progress.step === 'PREPARANDO'}
          color={failed ? 'red' : undefined}
          description={
            failed ? (
              <Text size="sm" c="red.8" component="span">
                {progress.detail}
              </Text>
            ) : (
              progress.detail ?? 'Tarda unos minutos. Puedes seguir con otros chats: aquí te avisa.'
            )
          }
        />
        <Stepper.Step
          label={progress.byEmail ? `Prismond la manda por correo a ${progress.byEmail}` : 'Mándala desde «Para enviar»'}
          description={
            progress.byEmail ? (
              progress.detail ?? 'Tú no tienes que enviar nada. Si quieres, avísale por el chat que se la mandamos al correo.'
            ) : progress.step === 'LISTA' ? (
              <>
                <Text size="sm" component="span" display="block">
                  En este orden: 1) el boceto, 2) la propuesta, 3) el mensaje. Luego toca «Ya lo envié».
                </Text>
                <Button size="compact-sm" mt={6} leftSection={<Send size={14} aria-hidden />} onClick={() => goToTab('outbox')}>
                  Ir a «Para enviar»
                </Button>
              </>
            ) : (
              'Las dos imágenes y el mensaje te esperan ahí.'
            )
          }
        />
        <Stepper.Step label="Esperar su respuesta" description="Cuando conteste, regístrala de nuevo aquí." />
      </Stepper>
    </Paper>
  )
}

/** La etiqueta corta para la lista de chats, con el atajo cuando ya está lista. */
export function ProposalBadge({ step, byEmail = null }: { step: ProposalStep; byEmail?: string | null }) {
  const goToTab = useGoToTab()
  const meta = PROPOSAL_BADGE[step]
  if (byEmail && step !== 'REVISAR') {
    return (
      <Badge color={step === 'ENVIADA' ? 'gray' : 'blue'} variant="light">
        {step === 'ENVIADA' ? 'Propuesta enviada por correo' : 'Propuesta: va por correo'}
      </Badge>
    )
  }
  if (step === 'LISTA') {
    return (
      <Button size="compact-sm" color="teal" leftSection={<Send size={14} aria-hidden />} onClick={() => goToTab('outbox')}>
        Enviar propuesta
      </Button>
    )
  }
  return (
    <Badge color={meta.color} variant="light" leftSection={step === 'REVISAR' ? <CircleAlert size={12} aria-hidden /> : undefined}>
      {meta.label}
    </Badge>
  )
}

