import { ActionIcon, Alert, Button, Card, Group, Loader, NumberInput, Progress, Select, SimpleGrid, Stack, Text, TextInput, Title } from '@mantine/core'
import { CircleAlert, FlaskConical, Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { NICHE_STATE_META, useAddDeposit, useLabs, useRemoveDeposit, useSetNicheState, VERDICT_META, type NicheReport, type NicheState } from './labsApi'

const COP = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 })
/** Hoy en Colombia, AAAA-MM-DD. */
const todayInColombia = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date())
const STATE_OPTIONS = (Object.keys(NICHE_STATE_META) as NicheState[]).map((state) => ({ value: state, label: NICHE_STATE_META[state].label }))

/**
 * Prismond Labs: cada nicho se ofrece antes de construirlo. Aquí se ve cuántos negocios se
 * contactaron, cuántos respondieron y cuántos dejaron anticipo, y qué dice la regla 100/150.
 */
export function LabsPage() {
  const { data, error, isPending } = useLabs()
  if (isPending) return <Loader size="sm" aria-label="Cargando los nichos" />
  if (error) {
    return (
      <Alert color="red" icon={<CircleAlert size={16} />}>
        {error.message}
      </Alert>
    )
  }
  return (
    <Stack gap="lg">
      <div>
        <Title order={2} size="h4">
          Labs
        </Title>
        <Text size="sm" c="dimmed">
          Un producto para un nicho se ofrece antes de construirlo: 100 negocios contactados; con 3 anticipos o más se construye, sin ninguno se descarta y con 1 o 2 se amplía a 150.
        </Text>
      </div>
      {data.length === 0 ? (
        <Card withBorder padding="xl">
          <Stack align="center" gap="xs">
            <FlaskConical size={32} aria-hidden />
            <Text fw={600}>Todavía no hay nichos</Text>
            <Text size="sm" c="dimmed" ta="center" maw={520}>
              Un nicho es un archivo en la carpeta paquetes/ con la sección «nicho» (categoría del CRM, búsquedas y cupo diario). La plantilla está en docs/plantilla-nicho.md. Cuando lo pases a «Probando», el piloto lo busca, lo prioriza con su propio cupo y le escribe.
            </Text>
          </Stack>
        </Card>
      ) : (
        <SimpleGrid cols={{ base: 1, md: 2 }} spacing="lg">
          {data.map((report) => (
            <NicheCard key={report.id} report={report} />
          ))}
        </SimpleGrid>
      )}
    </Stack>
  )
}

function NicheCard({ report }: { report: NicheReport }) {
  const setState = useSetNicheState()
  const verdict = VERDICT_META[report.verdict]
  const percent = (part: number) => (report.contacted === 0 ? '—' : `${Math.round((part / report.contacted) * 100)} %`)
  return (
    <Card withBorder padding="lg" radius="md">
      <Group justify="space-between" align="flex-start" wrap="wrap" gap="xs">
        <div style={{ minWidth: 0 }}>
          <Text fw={700} size="lg">
            {report.name}
          </Text>
          <Text size="sm" c="dimmed">
            {report.category} · {report.searchTerms.join(', ')} · {report.dailyQuota} al día
          </Text>
        </div>
        <Select
          label="Etapa"
          size="xs"
          w={150}
          data={STATE_OPTIONS}
          value={report.state}
          allowDeselect={false}
          disabled={setState.isPending}
          onChange={(value) => value && setState.mutate({ nicheId: report.id, state: value as NicheState })}
        />
      </Group>
      {setState.error && (
        <Text size="xs" c="red">
          {setState.error.message}
        </Text>
      )}

      <Text size="sm" mt="md" mb={4}>
        {report.contacted} de {report.goal} contactados
      </Text>
      <Progress value={Math.min((report.contacted / report.goal) * 100, 100)} aria-label={`${report.contacted} de ${report.goal} contactados`} />
      <SimpleGrid cols={3} mt="md">
        <Stat label="Respondieron" value={`${report.replied} (${percent(report.replied)})`} />
        <Stat label="Interesados" value={String(report.interested)} />
        <Stat label="Anticipos" value={`${report.deposits.length} de 3`} />
      </SimpleGrid>

      <Alert color={verdict.tone} variant="light" mt="md" title={`La regla dice: ${verdict.label}`}>
        {verdict.detail} {report.state === 'PROBANDO' && report.verdict !== 'SEGUIR' && report.verdict !== 'AMPLIAR' && 'Cambia la etapa cuando lo decidas.'}
      </Alert>

      <Deposits report={report} />
    </Card>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <Text size="xs" c="dimmed">
        {label}
      </Text>
      <Text fw={700}>{value}</Text>
    </div>
  )
}

function Deposits({ report }: { report: NicheReport }) {
  const add = useAddDeposit()
  const remove = useRemoveDeposit()
  const [business, setBusiness] = useState('')
  const [amount, setAmount] = useState<number | string>('')
  const fieldErrors = add.error?.fieldErrors ?? {}

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    const deposit = { business: business.trim(), amountCop: typeof amount === 'number' && amount > 0 ? amount : null, date: todayInColombia() }
    add.mutate({ nicheId: report.id, deposit }, { onSuccess: () => { setBusiness(''); setAmount('') } })
  }

  return (
    <Stack gap="xs" mt="md">
      <Title order={4} size="h6">
        Anticipos
      </Title>
      {report.deposits.length === 0 && (
        <Text size="sm" c="dimmed">
          Ninguno todavía. El cobro va por fuera: aquí solo se anota.
        </Text>
      )}
      {report.deposits.map((deposit) => (
        <Group key={deposit.id} justify="space-between" wrap="nowrap">
          <Text size="sm">
            {deposit.business} · {deposit.amountCop !== null ? COP.format(deposit.amountCop) : 'sin monto'} · {deposit.date}
          </Text>
          <ActionIcon variant="subtle" color="red" aria-label={`Quitar el anticipo de ${deposit.business}`} loading={remove.isPending} onClick={() => remove.mutate({ nicheId: report.id, depositId: deposit.id })}>
            <Trash2 size={16} aria-hidden />
          </ActionIcon>
        </Group>
      ))}
      <form onSubmit={handleSubmit} noValidate>
        <Group align="flex-end" wrap="wrap" gap="xs">
          <TextInput label="Negocio" value={business} onChange={(event) => setBusiness(event.currentTarget.value)} error={fieldErrors.business} style={{ flex: 1, minWidth: 160 }} />
          <NumberInput label="Monto (opcional)" value={amount} onChange={setAmount} error={fieldErrors.amountCop} min={0} step={10_000} thousandSeparator="." decimalSeparator="," prefix="$" allowDecimal={false} w={170} />
          <Button type="submit" loading={add.isPending}>
            Registrar anticipo
          </Button>
        </Group>
      </form>
      {add.error && Object.keys(fieldErrors).length === 0 && (
        <Text size="xs" c="red">
          {add.error.message}
        </Text>
      )}
      {remove.error && (
        <Text size="xs" c="red">
          {remove.error.message}
        </Text>
      )}
    </Stack>
  )
}
