import { Alert, Button, Card, Group, Loader, NumberInput, PasswordInput, SimpleGrid, Stack, Switch, Text, TextInput, Title } from '@mantine/core'
import { CircleAlert, CircleCheck } from 'lucide-react'
import { useState, type FormEvent, type ReactNode } from 'react'
import { useAccess } from '@/features/access/accessApi'
import { useSendTestEmail, useSettings, useUpdateSettings } from './settingsApi'
import { SECRET_FIELDS, type SecretField, type SecretView, type SettingsUpdate, type SettingsView } from './types'

export function SettingsPage() {
  const { data, error, isPending } = useSettings()
  if (isPending) return <Loader size="sm" aria-label="Cargando ajustes" />
  if (error) {
    return (
      <Alert color="red" icon={<CircleAlert size={16} />} title="No se pudieron cargar los ajustes">
        {error.message}
      </Alert>
    )
  }
  return <SettingsForm settings={data} />
}

/** Lo escrito en cada secreto: texto nuevo o la orden de quitarlo. */
type SecretDraft = { value: string; remove: boolean }
const EMPTY_DRAFT: SecretDraft = { value: '', remove: false }
const emptyDrafts = (): Record<SecretField, SecretDraft> =>
  Object.fromEntries(SECRET_FIELDS.map((field) => [field, EMPTY_DRAFT])) as Record<SecretField, SecretDraft>

function SettingsForm({ settings }: { settings: SettingsView }) {
  const [crmApiUrl, setCrmApiUrl] = useState(settings.crmApiUrl)
  const [crmBotEmail, setCrmBotEmail] = useState(settings.crmBotEmail)
  const [ollamaUrl, setOllamaUrl] = useState(settings.ollamaUrl)
  const [dryRun, setDryRun] = useState(settings.dryRun)
  const [warmup, setWarmup] = useState<number[]>(settings.emailWarmupSchedule)
  const [assistedDailyLimit, setAssistedDailyLimit] = useState(settings.assistedDailyLimit)
  const [responseWeight, setResponseWeight] = useState(settings.responseWeight)
  const [minResponseScore, setMinResponseScore] = useState(settings.minResponseScore)
  const [smtpHost, setSmtpHost] = useState(settings.smtpHost)
  const [smtpPort, setSmtpPort] = useState(settings.smtpPort)
  const [smtpUser, setSmtpUser] = useState(settings.smtpUser)
  const [senderName, setSenderName] = useState(settings.senderName)
  const [imapHost, setImapHost] = useState(settings.imapHost)
  const [secrets, setSecrets] = useState(emptyDrafts)
  const update = useUpdateSettings()
  const fieldErrors = update.error?.fieldErrors ?? {}

  const setSecret = (field: SecretField, draft: SecretDraft) => setSecrets((current) => ({ ...current, [field]: draft }))

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    const changes: SettingsUpdate = { crmApiUrl: crmApiUrl.trim(), crmBotEmail: crmBotEmail.trim(), ollamaUrl: ollamaUrl.trim(), dryRun,
      emailWarmupSchedule: warmup, assistedDailyLimit, responseWeight, minResponseScore,
      smtpHost: smtpHost.trim(), smtpPort, smtpUser: smtpUser.trim(), senderName: senderName.trim(), imapHost: imapHost.trim() }
    for (const field of SECRET_FIELDS) {
      const draft = secrets[field]
      if (draft.remove) changes[field] = null
      else if (draft.value.trim()) changes[field] = draft.value.trim()
    }
    update.mutate(changes, { onSuccess: () => setSecrets(emptyDrafts()) })
  }

  const secretProps = (field: SecretField) => ({
    view: settings[field],
    draft: secrets[field],
    error: fieldErrors[field],
    onChange: (draft: SecretDraft) => setSecret(field, draft),
  })

  return (
    <form onSubmit={handleSubmit} noValidate>
      <Stack gap="lg">
        <Section
          title="Prismond CRM"
          description="El bot inicia sesión en la API desplegada con un usuario propio del CRM, con rol Administrador."
        >
          <TextInput
            label="URL de la API"
            placeholder="https://prismond-api-xxxx.run.app"
            value={crmApiUrl}
            onChange={(event) => setCrmApiUrl(event.currentTarget.value)}
            error={fieldErrors.crmApiUrl}
          />
          <TextInput
            label="Correo del bot"
            placeholder="bot@prismond.com"
            value={crmBotEmail}
            onChange={(event) => setCrmBotEmail(event.currentTarget.value)}
            error={fieldErrors.crmBotEmail}
          />
          <SecretInput label="Contraseña del bot" {...secretProps('crmBotPassword')} />
        </Section>

        <Section
          title="Groq"
          description="Cada key tiene un rol fijo (DISENO.md, sección 13). A: análisis de valor, investigación y redacción · B: análisis de respuesta · C: revisor. Cada agente usa las otras dos como respaldo si la suya se queda sin cupo."
        >
          <SecretInput label="Key A" {...secretProps('groqKeyA')} />
          <SecretInput label="Key B" {...secretProps('groqKeyB')} />
          <SecretInput label="Key C" {...secretProps('groqKeyC')} />
        </Section>

        <Section
          title="Groq · keys de respaldo"
          description="Opcionales, de otras cuentas de Groq. Se usan repartidas cuando A, B y C se quedan sin cupo del día, y hacen el trabajo de Ollama (clasificar respuestas, filtrar cadenas y corregir) cuando está apagado."
        >
          <SecretInput label="Key D" {...secretProps('groqKeyD')} />
          <SecretInput label="Key E" {...secretProps('groqKeyE')} />
          <SecretInput label="Key F" {...secretProps('groqKeyF')} />
        </Section>

        <Section
          title="Brave Search"
          description="La usa el buscador de correo para encontrar el correo de los negocios que no lo tienen. Cada búsqueda gasta una consulta de tu plan."
        >
          <SecretInput label="API key de Brave Search" {...secretProps('braveApiKey')} />
        </Section>

        <Section title="Modelos locales" description="Ollama debe estar instalado y abierto en este equipo.">
          <TextInput
            label="URL de Ollama"
            value={ollamaUrl}
            onChange={(event) => setOllamaUrl(event.currentTarget.value)}
            error={fieldErrors.ollamaUrl}
          />
        </Section>

        <Section
          title="Cupos y prioridad"
          description="Cuántos negocios entran cada día y cómo se ordenan. El correo sube por semanas para calentar el dominio."
        >
          <SimpleGrid cols={{ base: 2, sm: 4 }} spacing="sm">
            {warmup.map((value, index) => (
              <NumberInput
                key={index}
                label={index < 3 ? `Correos/día · semana ${index + 1}` : 'Desde la semana 4'}
                min={0}
                max={200}
                value={value}
                onChange={(next) => setWarmup((current) => current.map((item, i) => (i === index ? Number(next) || 0 : item)))}
                error={index === 0 ? (fieldErrors.emailWarmupSchedule ?? fieldErrors['emailWarmupSchedule.0']) : fieldErrors[`emailWarmupSchedule.${index}`]}
              />
            ))}
          </SimpleGrid>
          <NumberInput
            label="Mensajes asistidos al día (WhatsApp + Instagram)"
            min={0}
            max={100}
            value={assistedDailyLimit}
            onChange={(next) => setAssistedDailyLimit(Number(next) || 0)}
            error={fieldErrors.assistedDailyLimit}
          />
          <NumberInput
            label="Peso de la probabilidad de respuesta (%)"
            description="El resto lo pone el valor del cliente. Entre 20 y 80."
            min={20}
            max={80}
            suffix=" %"
            value={responseWeight}
            onChange={(next) => setResponseWeight(Number(next) || 0)}
            error={fieldErrors.responseWeight}
          />
          <NumberInput
            label="Probabilidad de respuesta mínima"
            description="Por debajo de esto no se contacta hoy (por ejemplo, franquicias que no deciden desde el local)."
            min={0}
            max={100}
            value={minResponseScore}
            onChange={(next) => setMinResponseScore(Number(next) || 0)}
            error={fieldErrors.minResponseScore}
          />
        </Section>

        <Section
          title="Correo de Prismond (Hostinger)"
          description="Desde aquí salen los correos. La contraseña es la del buzón en Hostinger (Correos → Cuentas de correo)."
        >
          <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
            <TextInput label="Servidor SMTP" value={smtpHost} onChange={(event) => setSmtpHost(event.currentTarget.value)} error={fieldErrors.smtpHost} />
            <NumberInput
              label="Puerto"
              description="465 (SSL), el recomendado por Hostinger"
              value={smtpPort}
              onChange={(next) => setSmtpPort(Number(next) || 465)}
              error={fieldErrors.smtpPort}
            />
          </SimpleGrid>
          <TextInput
            label="Correo remitente"
            placeholder="contact@prismond.com"
            value={smtpUser}
            onChange={(event) => setSmtpUser(event.currentTarget.value)}
            error={fieldErrors.smtpUser}
          />
          <SecretInput label="Contraseña del buzón" {...secretProps('smtpPassword')} />
          <TextInput
            label="Servidor IMAP (para leer las respuestas)"
            description="Puerto 993 (SSL). Usa el mismo buzón y la misma contraseña."
            value={imapHost}
            onChange={(event) => setImapHost(event.currentTarget.value)}
            error={fieldErrors.imapHost}
          />
          <TextInput
            label="Nombre del remitente"
            value={senderName}
            onChange={(event) => setSenderName(event.currentTarget.value)}
            error={fieldErrors.senderName}
          />
          <TestEmail defaultTo={settings.smtpUser} canSend={settings.smtpPassword.configured && Boolean(settings.smtpUser)} />
          {settings.warmupStartDate && (
            <Text size="xs" c="dimmed">
              Calentamiento iniciado el {settings.warmupStartDate}.
            </Text>
          )}
        </Section>

        <Section
          title="Operadora (Tailscale)"
          description="Tu operadora abre PrisBots desde su equipo por Tailscale y solo ve «Para enviar»: sube logos, copia los mensajes, descarga el archivo y marca lo enviado. Entra con este PIN; sin PIN no puede entrar."
        >
          <SecretInput label="PIN de 4 números" {...secretProps('operatorPin')} />
          <OperatorAddress />
        </Section>

        <Section title="Envío" description="En simulación todo el flujo funciona, pero no sale ningún correo.">
          <Switch
            label="Modo simulación"
            checked={dryRun}
            onChange={(event) => setDryRun(event.currentTarget.checked)}
          />
        </Section>

        {update.error && Object.keys(fieldErrors).length === 0 && (
          <Alert color="red" icon={<CircleAlert size={16} />}>
            {update.error.message}
          </Alert>
        )}
        {update.isSuccess && (
          <Alert color="green" icon={<CircleCheck size={16} />}>
            Ajustes guardados.
          </Alert>
        )}
        <Group justify="flex-end">
          <Button type="submit" loading={update.isPending}>
            Guardar ajustes
          </Button>
        </Group>
      </Stack>
    </form>
  )
}

/** La dirección que le das a la operadora: la IP de Tailscale de este equipo. */
function OperatorAddress() {
  const access = useAccess().data
  if (access?.role !== 'admin') return null
  return (
    <Text size="sm" c="dimmed">
      {access.operatorUrl ? (
        <>
          Dirección para ella: <b>{access.operatorUrl}</b> (PrisBots tiene que estar abierto en este equipo).
        </>
      ) : (
        'No se encontró Tailscale en este equipo: ábrelo y vuelve a esta página.'
      )}
    </Text>
  )
}

function Section({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <Card withBorder padding="lg">
      <Title order={2} size="h5">
        {title}
      </Title>
      <Text size="sm" c="dimmed" mb="md">
        {description}
      </Text>
      <Stack gap="sm">{children}</Stack>
    </Card>
  )
}

interface SecretInputProps {
  label: string
  view: SecretView
  draft: SecretDraft
  error: string | undefined
  onChange: (draft: SecretDraft) => void
}

function SecretInput({ label, view, draft, error, onChange }: SecretInputProps) {
  const status = draft.remove
    ? 'Se quitará al guardar.'
    : view.configured
      ? `Configurada${view.hint ? ` (termina en …${view.hint})` : ''}. Escribe una nueva para reemplazarla.`
      : 'Sin configurar.'

  return (
    <Group align="flex-end" gap="xs" wrap="nowrap">
      <PasswordInput
        style={{ flex: 1, minWidth: 0 }}
        label={label}
        description={status}
        value={draft.value}
        disabled={draft.remove}
        autoComplete="off"
        onChange={(event) => onChange({ value: event.currentTarget.value, remove: false })}
        error={error}
      />
      {view.configured && (
        <Button
          variant="subtle"
          color={draft.remove ? 'gray' : 'red'}
          onClick={() => onChange(draft.remove ? EMPTY_DRAFT : { value: '', remove: true })}
        >
          {draft.remove ? 'Deshacer' : 'Quitar'}
        </Button>
      )}
    </Group>
  )
}

/** Envía un correo de prueba a la dirección que escribas (por ejemplo, tu Gmail personal). */
function TestEmail({ defaultTo, canSend }: { defaultTo: string; canSend: boolean }) {
  const [to, setTo] = useState(defaultTo)
  const send = useSendTestEmail()
  return (
    <Stack gap={6}>
      <Group align="flex-end" gap="xs" wrap="nowrap">
        <TextInput
          style={{ flex: 1, minWidth: 0 }}
          label="Enviar un correo de prueba a"
          description={canSend ? 'Mejor a un Gmail u Outlook tuyo: así ves si llega a la bandeja de entrada o a spam.' : 'Guarda primero el correo y la contraseña del buzón.'}
          value={to}
          onChange={(event) => setTo(event.currentTarget.value)}
          error={send.error?.fieldErrors.to}
        />
        <Button variant="default" disabled={!canSend || !to.trim()} loading={send.isPending} onClick={() => send.mutate(to.trim())}>
          Enviar prueba
        </Button>
      </Group>
      {send.isSuccess && (
        <Alert color="green" icon={<CircleCheck size={16} />}>
          {send.data.message}
        </Alert>
      )}
      {send.error && !send.error.fieldErrors.to && (
        <Alert color="red" icon={<CircleAlert size={16} />}>
          {send.error.message}
        </Alert>
      )}
    </Stack>
  )
}
