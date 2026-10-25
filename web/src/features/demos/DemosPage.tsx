import { Alert, Badge, Button, Card, Code, ColorInput, CopyButton, Group, Loader, Select, Stack, Text, Title } from '@mantine/core'
import { Check, CircleAlert, Copy, Sparkles } from 'lucide-react'
import { useEffect, useState } from 'react'
import { DEMO_STATUS_META, useDemos, useLogoColors, useStartDemo, type Demo } from './demosApi'

/**
 * Demos con prismond-kit: eliges el negocio y sus colores, PrisBots crea la landing y OpenCode la
 * adapta solo. Al terminar, la mini-guía dice dónde quedó y cómo abrirla.
 */
export function DemosPage() {
  const { data, error, isPending } = useDemos()
  if (isPending) return <Loader size="sm" aria-label="Cargando las demos" />
  if (error) {
    return (
      <Alert color="red" icon={<CircleAlert size={16} />}>
        {error.message}
      </Alert>
    )
  }
  return (
    <Stack gap="lg">
      <NewDemoCard candidates={data.candidates} />
      {data.demos.map((demo) => (
        <DemoCard key={demo.id} demo={demo} />
      ))}
    </Stack>
  )
}

function NewDemoCard({ candidates }: { candidates: Array<{ leadId: number; business: string; replied: boolean }> }) {
  const [leadId, setLeadId] = useState<number | null>(null)
  const [colors, setColors] = useState<[string, string]>(['', ''])
  const logo = useLogoColors(leadId)
  const start = useStartDemo()

  // Al elegir el negocio se precargan los colores de su logo (si hay); se pueden cambiar.
  useEffect(() => {
    if (logo.data) setColors([logo.data.colors[0] ?? '', logo.data.colors[1] ?? ''])
  }, [logo.data])

  return (
    <Card withBorder padding="lg">
      <Title order={2} size="h4">
        Demos
      </Title>
      <Text size="sm" c="dimmed" mb="md">
        PrisBots crea la página con prismond-kit y OpenCode la adapta al negocio, solo y gratis (tarda de 5 a 15 minutos). Es para mostrarla
        en la consulta compartiendo pantalla, no para enviarla.
      </Text>
      <Stack gap="sm" maw={420}>
        <Select
          label="Negocio"
          placeholder="Elige el negocio"
          searchable
          data={candidates.map((lead) => ({ value: String(lead.leadId), label: lead.replied ? `${lead.business} · respondió` : lead.business }))}
          value={leadId === null ? null : String(leadId)}
          onChange={(value) => setLeadId(value ? Number(value) : null)}
          nothingFoundMessage="Sin negocios"
        />
        {logo.data && (
          <Text size="xs" c="dimmed">
            {!logo.data.hasLogo
              ? 'No tiene logo: súbelo en «Para enviar» y los colores se precargan solos.'
              : logo.data.colors.length > 0
                ? 'Colores sacados de su logo. Puedes cambiarlos.'
                : 'No se pudieron leer colores de su logo (debe ser PNG): elígelos a mano.'}
          </Text>
        )}
        <Group grow>
          <ColorInput label="Color principal" placeholder="#RRGGBB" value={colors[0]} onChange={(value) => setColors([value, colors[1]])} />
          <ColorInput label="Color secundario" placeholder="#RRGGBB" value={colors[1]} onChange={(value) => setColors([colors[0], value])} />
        </Group>
        {start.error && (
          <Alert color="red" icon={<CircleAlert size={16} />}>
            {start.error.message}
          </Alert>
        )}
        <Group>
          <Button
            leftSection={<Sparkles size={16} aria-hidden />}
            disabled={leadId === null}
            loading={start.isPending}
            onClick={() => leadId !== null && start.mutate({ leadId, colors: colors.filter((color) => /^#[0-9a-fA-F]{6}$/.test(color)) })}
          >
            Generar demo
          </Button>
        </Group>
      </Stack>
    </Card>
  )
}

function CopyLine({ value }: { value: string }) {
  return (
    <Group gap={6} wrap="nowrap">
      <Code style={{ overflowX: 'auto', whiteSpace: 'nowrap', flex: 1 }}>{value}</Code>
      <CopyButton value={value}>
        {({ copied, copy }) => (
          <Button size="compact-xs" variant="default" onClick={copy} aria-label={`Copiar ${value}`} leftSection={copied ? <Check size={12} aria-hidden /> : <Copy size={12} aria-hidden />}>
            {copied ? 'Copiado' : 'Copiar'}
          </Button>
        )}
      </CopyButton>
    </Group>
  )
}

/** La mini-guía de cada demo: dónde quedó, cómo abrirla y qué revisar. */
function DemoCard({ demo }: { demo: Demo }) {
  const meta = DEMO_STATUS_META[demo.status]
  return (
    <Card withBorder padding="lg">
      <Group justify="space-between" mb="xs" wrap="wrap">
        <Text fw={700}>{demo.business}</Text>
        <Badge color={meta.tone} variant="light" leftSection={demo.status !== 'LISTA' && demo.status !== 'ERROR' ? <Loader size={10} /> : undefined}>
          {meta.label}
        </Badge>
      </Group>
      {demo.status === 'ERROR' && (
        <Alert color="red" icon={<CircleAlert size={16} />} mb="sm">
          {demo.error}
        </Alert>
      )}
      <Stack gap={6}>
        <Text size="sm" fw={600}>
          Dónde quedó
        </Text>
        <CopyLine value={demo.dir} />
        {demo.status === 'LISTA' && (
          <>
            <Text size="sm" fw={600} mt="xs">
              Cómo verla (en una terminal)
            </Text>
            <CopyLine value={`cd "${demo.dir}"; npm run dev`} />
            <Text size="sm">
              Abre <b>http://localhost:4321</b>. Para la versión en inglés, <b>/en/</b>.
            </Text>
            <Text size="sm" fw={600} mt="xs">
              Qué revisar antes de mostrarla
            </Text>
            <Text size="sm">
              · <b>DEMO-LISTA.md</b>: lo que cambió OpenCode y lo que quedó de ejemplo.
            </Text>
            <Text size="sm">· Textos y colores: si quieres ajustar algo, pídeselo a OpenCode en esa carpeta.</Text>
            <Text size="sm">· Si algo falló, el detalle está en <b>demo-log.txt</b>.</Text>
          </>
        )}
      </Stack>
    </Card>
  )
}
