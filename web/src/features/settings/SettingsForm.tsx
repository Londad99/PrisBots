import { Alert, Button, Card, Group, Loader, NumberInput, PasswordInput, SimpleGrid, Stack, Switch, Text, TextInput, Title } from '@mantine/core'
import { CircleAlert, CircleCheck } from 'lucide-react'
import { useState, type FormEvent, type ReactNode } from 'react'
import { useSettings, useUpdateSettings } from './settingsApi'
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
  const [secrets, setSecrets] = useState(emptyDrafts)
  const update = useUpdateSettings()
  const fieldErrors = update.error?.fieldErrors ?? {}

  const setSecret = (field: SecretField, draft: SecretDraft) => setSecrets((current) => ({ ...current, [field]: draft }))

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    const changes: SettingsUpdate = { crmApiUrl: crmApiUrl.trim(), crmBotEmail: crmBotEmail.trim(), ollamaUrl: ollamaUrl.trim(), dryRun,
      emailWarmupSchedule: warmup, assistedDailyLimit, responseWeight, minResponseScore }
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
          description="Cada key tiene un rol fijo (DISENO.md, sección 13). A: análisis de valor, estrategia y redacción · B: análisis de respuesta y supervisor comercial · C: verificador, supervisor de marca y Director."
        >
          <SecretInput label="Key A" {...secretProps('groqKeyA')} />
          <SecretInput label="Key B" {...secretProps('groqKeyB')} />
          <SecretInput label="Key C" {...secretProps('groqKeyC')} />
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
