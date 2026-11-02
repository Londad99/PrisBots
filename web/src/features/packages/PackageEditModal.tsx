import { ActionIcon, Alert, Button, Group, Modal, NumberInput, SimpleGrid, Stack, Text, Textarea, TextInput } from '@mantine/core'
import { CircleAlert, Plus, Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { ExtrasEditor, OptionsEditor } from './PackageOptions'
import { useSavePackage, useSaveTerms, type CommercialTerms, type PackageExtra, type PackageOption, type PaymentModality, type ServicePackage } from './packagesApi'

const toLines = (text: string) => text.split('\n').map((line) => line.trim()).filter(Boolean)
const toPrice = (value: number | string) => (typeof value === 'number' && value > 0 ? Math.round(value) : null)
const emptyToNull = (text: string) => text.trim() || null

function PriceInput({ label, value, onChange, error }: { label: string; value: number | string; onChange: (value: number | string) => void; error?: string }) {
  return (
    <NumberInput
      label={label}
      description="Vacío: sin precio fijo"
      value={value}
      onChange={onChange}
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

/** Editar un paquete: precios, textos y la oferta. Se guarda en paquetes/<id>.md. */
export function PackageEditModal({ pack, onClose }: { pack: ServicePackage; onClose: () => void }) {
  const save = useSavePackage()
  const [name, setName] = useState(pack.name)
  const [setupPrice, setSetupPrice] = useState<number | string>(pack.setupPriceCop ?? '')
  const [monthlyPrice, setMonthlyPrice] = useState<number | string>(pack.monthlyPriceCop ?? '')
  const [monthlyMax, setMonthlyMax] = useState<number | string>(pack.monthlyPriceMaxCop ?? '')
  const [priceNote, setPriceNote] = useState(pack.priceNote ?? '')
  const [offer, setOffer] = useState(pack.offer ?? '')
  const [options, setOptions] = useState<PackageOption[]>(pack.options)
  const [extras, setExtras] = useState<PackageExtra[]>(pack.extras)
  const [idealFor, setIdealFor] = useState(pack.idealFor.join('\n'))
  const [notRecommendedIf, setNotRecommendedIf] = useState(pack.notRecommendedIf.join('\n'))
  const [body, setBody] = useState(pack.body)
  const fieldErrors = save.error?.fieldErrors ?? {}

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    const changes = {
      name: name.trim(),
      setupPriceCop: toPrice(setupPrice),
      monthlyPriceCop: toPrice(monthlyPrice),
      monthlyPriceMaxCop: toPrice(monthlyMax),
      priceNote: emptyToNull(priceNote),
      offer: emptyToNull(offer),
      options: options.map((option) => ({ ...option, name: option.name.trim(), detail: option.detail.trim() })),
      extras: extras.map((extra) => ({ ...extra, name: extra.name.trim() })),
      idealFor: toLines(idealFor),
      notRecommendedIf: toLines(notRecommendedIf),
      body,
    }
    save.mutate({ id: pack.id, changes }, { onSuccess: onClose })
  }

  return (
    <Modal opened onClose={onClose} title={`Editar ${pack.name}`} size="xl">
      <form onSubmit={handleSubmit} noValidate>
        <Stack gap="md">
          <TextInput label="Nombre" value={name} onChange={(event) => setName(event.currentTarget.value)} error={fieldErrors.name} />
          <SimpleGrid cols={{ base: 1, sm: 3 }}>
            <PriceInput label="Implementación (pago único)" value={setupPrice} onChange={setSetupPrice} error={fieldErrors.setupPriceCop} />
            <PriceInput label="Mensualidad" value={monthlyPrice} onChange={setMonthlyPrice} error={fieldErrors.monthlyPriceCop} />
            <PriceInput label="Mensualidad hasta (si es un rango)" value={monthlyMax} onChange={setMonthlyMax} error={fieldErrors.monthlyPriceMaxCop} />
          </SimpleGrid>
          <Textarea
            label="Cómo se cobra"
            description="Para el equipo: lo que no cabe en el precio (rango, descuentos, qué se cobra aparte)."
            autosize
            minRows={2}
            value={priceNote}
            onChange={(event) => setPriceNote(event.currentTarget.value)}
            error={fieldErrors.priceNote}
          />
          <Textarea
            label="Oferta en la propuesta"
            description="Sale en la imagen y el PDF de la propuesta con precio. Si cambias el precio, revisa que la oferta siga cuadrando."
            autosize
            minRows={2}
            value={offer}
            onChange={(event) => setOffer(event.currentTarget.value)}
            error={fieldErrors.offer}
          />
          <OptionsEditor items={options} onChange={setOptions} fieldErrors={fieldErrors} />
          <ExtrasEditor items={extras} onChange={setExtras} fieldErrors={fieldErrors} />
          <SimpleGrid cols={{ base: 1, sm: 2 }}>
            <Textarea label="Ideal para" description="Uno por línea." autosize minRows={3} value={idealFor} onChange={(event) => setIdealFor(event.currentTarget.value)} error={fieldErrors.idealFor} />
            <Textarea
              label="No se recomienda si"
              description="Uno por línea."
              autosize
              minRows={3}
              value={notRecommendedIf}
              onChange={(event) => setNotRecommendedIf(event.currentTarget.value)}
              error={fieldErrors.notRecommendedIf}
            />
          </SimpleGrid>
          <Textarea
            label="Qué incluye"
            description="Secciones con «## Título» y viñetas con «- ». «Qué recibes» y «Beneficios» salen en la propuesta; si el paquete lo ofrecen los agentes, todo esto lo leen al redactar."
            autosize
            minRows={8}
            maxRows={20}
            styles={{ input: { fontFamily: 'var(--mantine-font-family-monospace)', fontSize: 13 } }}
            value={body}
            onChange={(event) => setBody(event.currentTarget.value)}
            error={fieldErrors.body}
          />
          {save.error && Object.keys(fieldErrors).length === 0 && (
            <Alert color="red" icon={<CircleAlert size={16} />}>
              {save.error.message}
            </Alert>
          )}
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" loading={save.isPending}>
              Guardar
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  )
}

const EMPTY_MODALITY: PaymentModality = { name: '', whatItIs: '', conditions: '' }

/** Editar las modalidades de pago y las condiciones generales (paquetes/condiciones.yaml). */
export function TermsEditModal({ terms, onClose }: { terms: CommercialTerms; onClose: () => void }) {
  const save = useSaveTerms()
  const [modalities, setModalities] = useState<PaymentModality[]>(terms.modalities)
  const [conditions, setConditions] = useState(terms.conditions.join('\n'))
  const fieldErrors = save.error?.fieldErrors ?? {}
  const update = (index: number, changes: Partial<PaymentModality>) =>
    setModalities((current) => current.map((item, position) => (position === index ? { ...item, ...changes } : item)))

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    save.mutate({ modalities, conditions: toLines(conditions) }, { onSuccess: onClose })
  }

  return (
    <Modal opened onClose={onClose} title="Editar modalidades y condiciones" size="xl">
      <form onSubmit={handleSubmit} noValidate>
        <Stack gap="md">
          {modalities.map((modality, index) => (
            <Stack key={index} gap="xs" p="sm" style={{ border: '1px solid var(--mantine-color-gray-3)', borderRadius: 'var(--mantine-radius-md)' }}>
              <Group align="flex-end" wrap="nowrap">
                <TextInput
                  style={{ flex: 1 }}
                  label="Modalidad"
                  value={modality.name}
                  onChange={(event) => update(index, { name: event.currentTarget.value })}
                  error={fieldErrors[`modalities.${index}.name`]}
                />
                <ActionIcon variant="subtle" color="red" size="lg" aria-label={`Quitar la modalidad ${modality.name}`} onClick={() => setModalities((current) => current.filter((_, position) => position !== index))}>
                  <Trash2 size={16} aria-hidden />
                </ActionIcon>
              </Group>
              <Textarea label="Qué es" autosize minRows={2} value={modality.whatItIs} onChange={(event) => update(index, { whatItIs: event.currentTarget.value })} error={fieldErrors[`modalities.${index}.whatItIs`]} />
              <Textarea label="Condiciones" autosize minRows={2} value={modality.conditions} onChange={(event) => update(index, { conditions: event.currentTarget.value })} error={fieldErrors[`modalities.${index}.conditions`]} />
            </Stack>
          ))}
          <Button variant="subtle" leftSection={<Plus size={16} aria-hidden />} onClick={() => setModalities((current) => [...current, EMPTY_MODALITY])} style={{ alignSelf: 'flex-start' }}>
            Agregar modalidad
          </Button>
          <Textarea label="Condiciones generales" description="Una por línea." autosize minRows={4} value={conditions} onChange={(event) => setConditions(event.currentTarget.value)} error={fieldErrors.conditions} />
          {save.error && Object.keys(fieldErrors).length === 0 && (
            <Alert color="red" icon={<CircleAlert size={16} />}>
              {save.error.message}
            </Alert>
          )}
          <Text size="xs" c="dimmed">
            Esto es para el equipo: los agentes no lo leen.
          </Text>
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" loading={save.isPending}>
              Guardar
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  )
}
