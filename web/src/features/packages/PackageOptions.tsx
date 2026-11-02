import { ActionIcon, Button, Group, NumberInput, SimpleGrid, Stack, Table, Text, Textarea, TextInput, Title } from '@mantine/core'
import { Plus, Trash2 } from 'lucide-react'
import { formatCop, optionPriceLabel, type PackageExtra, type PackageOption } from './packagesApi'

/** Formas de pago (pago único o mensualidad) o niveles (Básico, Activo, Pro) de un paquete, y sus extras. */
export function OptionsList({ options, extras }: { options: PackageOption[]; extras: PackageExtra[] }) {
  return (
    <>
      <Stack gap="xs" mt="xs">
        {options.map((option) => (
          <div key={option.name}>
            <Text fw={700} c="brand.7">
              {option.name}: {optionPriceLabel(option)}
            </Text>
            <Text size="sm" c="dimmed">
              {option.detail}
            </Text>
          </div>
        ))}
      </Stack>
      {extras.length > 0 && (
        <>
          <Title order={4} size="h6" mt="sm">
            Extras
          </Title>
          <Table.ScrollContainer minWidth={280}>
            <Table verticalSpacing={4}>
              <Table.Tbody>
                {extras.map((extra) => (
                  <Table.Tr key={extra.name}>
                    <Table.Td>{extra.name}</Table.Td>
                    <Table.Td ta="right">{formatCop(extra.priceCop)}</Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        </>
      )}
    </>
  )
}

const toNumber = (value: number | string) => (typeof value === 'number' && value > 0 ? Math.round(value) : null)
const EMPTY_OPTION: PackageOption = { name: '', setupPriceCop: null, monthlyPriceCop: null, minMonths: null, detail: '' }
const EMPTY_EXTRA: PackageExtra = { name: '', priceCop: 0 }
const boxStyle = { border: '1px solid var(--mantine-color-gray-3)', borderRadius: 'var(--mantine-radius-md)' }

function Money({ label, value, onChange, error }: { label: string; value: number | null; onChange: (value: number | null) => void; error?: string }) {
  return (
    <NumberInput
      label={label}
      value={value ?? ''}
      onChange={(next) => onChange(toNumber(next))}
      error={error}
      min={0}
      step={10_000}
      thousandSeparator="."
      decimalSeparator=","
      prefix="$"
      allowDecimal={false}
    />
  )
}

interface EditorProps<T> {
  items: T[]
  onChange: (items: T[]) => void
  fieldErrors: Record<string, string>
}

function replaceAt<T>(items: T[], index: number, changes: Partial<T>): T[] {
  return items.map((item, position) => (position === index ? { ...item, ...changes } : item))
}

export function OptionsEditor({ items, onChange, fieldErrors }: EditorProps<PackageOption>) {
  const error = (index: number, field: keyof PackageOption) => fieldErrors[`options.${index}.${field}`] ?? (field === 'name' ? fieldErrors[`options.${index}`] : undefined)
  return (
    <Stack gap="xs">
      <Text fw={500} size="sm">
        Formas de pago o niveles
      </Text>
      <Text size="xs" c="dimmed">
        Si hay opciones, la propuesta las muestra todas y el cliente elige.
      </Text>
      {items.map((option, index) => (
        <Stack key={index} gap="xs" p="sm" style={boxStyle}>
          <Group align="flex-end" wrap="nowrap">
            <TextInput style={{ flex: 1 }} label="Opción" value={option.name} onChange={(event) => onChange(replaceAt(items, index, { name: event.currentTarget.value }))} error={error(index, 'name')} />
            <ActionIcon variant="subtle" color="red" size="lg" aria-label={`Quitar la opción ${option.name}`} onClick={() => onChange(items.filter((_, position) => position !== index))}>
              <Trash2 size={16} aria-hidden />
            </ActionIcon>
          </Group>
          <SimpleGrid cols={{ base: 1, sm: 3 }}>
            <Money label="Pago inicial" value={option.setupPriceCop} onChange={(value) => onChange(replaceAt(items, index, { setupPriceCop: value }))} error={error(index, 'setupPriceCop')} />
            <Money label="Mensualidad" value={option.monthlyPriceCop} onChange={(value) => onChange(replaceAt(items, index, { monthlyPriceCop: value }))} error={error(index, 'monthlyPriceCop')} />
            <NumberInput
              label="Meses mínimos"
              value={option.minMonths ?? ''}
              onChange={(value) => onChange(replaceAt(items, index, { minMonths: toNumber(value) }))}
              error={error(index, 'minMonths')}
              min={0}
              allowDecimal={false}
            />
          </SimpleGrid>
          <Textarea label="Qué incluye" autosize minRows={2} value={option.detail} onChange={(event) => onChange(replaceAt(items, index, { detail: event.currentTarget.value }))} error={error(index, 'detail')} />
        </Stack>
      ))}
      <Button variant="subtle" leftSection={<Plus size={16} aria-hidden />} onClick={() => onChange([...items, EMPTY_OPTION])} style={{ alignSelf: 'flex-start' }}>
        Agregar opción
      </Button>
    </Stack>
  )
}

export function ExtrasEditor({ items, onChange, fieldErrors }: EditorProps<PackageExtra>) {
  return (
    <Stack gap="xs">
      <Text fw={500} size="sm">
        Extras
      </Text>
      {items.map((extra, index) => (
        <Group key={index} align="flex-end" wrap="nowrap">
          <TextInput style={{ flex: 1 }} label="Extra" value={extra.name} onChange={(event) => onChange(replaceAt(items, index, { name: event.currentTarget.value }))} error={fieldErrors[`extras.${index}.name`]} />
          <Money label="Precio" value={extra.priceCop || null} onChange={(value) => onChange(replaceAt(items, index, { priceCop: value ?? 0 }))} error={fieldErrors[`extras.${index}.priceCop`]} />
          <ActionIcon variant="subtle" color="red" size="lg" aria-label={`Quitar el extra ${extra.name}`} onClick={() => onChange(items.filter((_, position) => position !== index))}>
            <Trash2 size={16} aria-hidden />
          </ActionIcon>
        </Group>
      ))}
      <Button variant="subtle" leftSection={<Plus size={16} aria-hidden />} onClick={() => onChange([...items, EMPTY_EXTRA])} style={{ alignSelf: 'flex-start' }}>
        Agregar extra
      </Button>
    </Stack>
  )
}
