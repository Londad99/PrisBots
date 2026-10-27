import { Alert, Badge, Button, Card, Group, Loader, Stack, Text, Title } from '@mantine/core'
import { CircleAlert, RefreshCw } from 'lucide-react'
import { useStatus } from './statusApi'
import { CHECK_STATE_META, DNS_RECORD_LABEL, type CheckResult } from './types'

export function StatusPanel() {
  const { data, error, isPending, isFetching, refetch } = useStatus()

  return (
    <Card withBorder padding="lg">
      <Group justify="space-between" mb="md" wrap="wrap" gap="sm">
        <Title order={2} size="h4">
          Estado del sistema
        </Title>
        <Button
          variant="default"
          size="xs"
          leftSection={<RefreshCw size={14} aria-hidden />}
          loading={isFetching}
          onClick={() => void refetch()}
        >
          Comprobar de nuevo
        </Button>
      </Group>

      {isPending && <Loader size="sm" aria-label="Comprobando" />}
      {error && (
        <Alert color="red" icon={<CircleAlert size={16} />} title="Sin conexión con PrisBots">
          {error.message}
        </Alert>
      )}
      {data && (
        <Stack gap="md">
          <Group gap="xs">
            <Text size="sm" fw={500}>
              Modo:
            </Text>
            {data.dryRun ? (
              <Badge color="brand" variant="light">
                Simulación: no se envía nada
              </Badge>
            ) : (
              <Badge color="red" variant="filled">
                Envío real activado
              </Badge>
            )}
          </Group>

          <Stack gap={0}>
            <CheckRow label="Prismond CRM" check={data.crm} />
            <CheckRow label="Groq · key A" check={data.groq.A} />
            <CheckRow label="Groq · key B" check={data.groq.B} />
            <CheckRow label="Groq · key C" check={data.groq.C} />
            {data.groqBackups.map(({ role, check }) => (
              <CheckRow key={role} label={`Groq · key ${role} (respaldo)`} check={check} />
            ))}
            <CheckRow label="Brave Search" check={data.brave} />
            <CheckRow label="Ollama (modelos locales)" check={data.ollama} />
            <CheckRow label="Correo saliente (SMTP)" check={data.smtp} />
            {data.dns?.checks.map((check) => (
              <CheckRow
                key={check.record}
                label={`${DNS_RECORD_LABEL[check.record]} de ${data.dns?.domain}`}
                check={{ state: check.state === 'ok' ? 'ok' : check.state === 'missing' ? 'missing' : 'error', detail: check.detail }}
              />
            ))}
          </Stack>

          {data.dns && (
            <Alert color={data.dns.ready ? 'green' : 'orange'} icon={<CircleAlert size={16} />} title={data.dns.ready ? `${data.dns.domain}: listo para correos en frío` : `${data.dns.domain}: todavía no está listo para correos en frío`}>
              {data.dns.ready
                ? 'Nada lo frena. Igual sube el volumen poco a poco (el calentamiento lo hace solo).'
                : 'Revisa las filas en rojo o amarillo de arriba antes de enviar en frío: un dominio que falla aquí termina en spam.'}
            </Alert>
          )}
          {data.crm.state === 'ok' && !data.crm.roleOk && (
            <Alert color="yellow" icon={<CircleAlert size={16} />} title="El bot no es administrador">
              El usuario del bot tiene rol {data.crm.user?.role}. Debe ser ADMIN para tomar negocios y moverlos más
              allá de «Listo para contactar». Cámbialo en Usuarios, dentro del CRM.
            </Alert>
          )}
        </Stack>
      )}
    </Card>
  )
}

function CheckRow({ label, check }: { label: string; check: CheckResult }) {
  const meta = CHECK_STATE_META[check.state]
  return (
    <Group
      justify="space-between"
      align="flex-start"
      wrap="nowrap"
      gap="md"
      py="sm"
      style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}
    >
      <div style={{ minWidth: 0 }}>
        <Text size="sm" fw={500}>
          {label}
        </Text>
        <Text size="xs" c="dimmed" style={{ overflowWrap: 'anywhere' }}>
          {check.detail}
        </Text>
      </div>
      <Badge color={meta.tone} variant="light" style={{ flexShrink: 0 }}>
        {meta.label}
      </Badge>
    </Group>
  )
}
