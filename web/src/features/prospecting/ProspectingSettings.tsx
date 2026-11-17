import { Alert, Button, Card, Group, Loader, NumberInput, SimpleGrid, Stack, Text, Textarea, TextInput } from '@mantine/core'
import { CircleAlert, CircleCheck } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useSettings, useUpdateSettings } from '@/features/settings/settingsApi'
import type { ProspectTerm, SettingsView } from '@/features/settings/types'

/** «Qué buscar»: tipos de negocio, zonas y cupos del bot prospector. Se guarda en los ajustes de PrisBots. */
export function ProspectingSettings() {
  const { data, error, isPending } = useSettings()
  if (isPending) return <Loader size="sm" aria-label="Cargando los ajustes" />
  if (error) {
    return (
      <Alert color="red" icon={<CircleAlert size={16} />}>
        {error.message}
      </Alert>
    )
  }
  return <ProspectingSettingsForm settings={data} />
}

/** «cafeterías | Restaurante» por línea; sin «|», la categoría es «Restaurante». */
export function parseTerms(text: string): ProspectTerm[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [term = '', category = ''] = line.split('|').map((part) => part.trim())
      return { term, category: category || 'Restaurante' }
    })
}

export function formatTerms(terms: ProspectTerm[]): string {
  return terms.map(({ term, category }) => `${term} | ${category}`).join('\n')
}

export function parseLines(text: string): string[] {
  return [...new Set(text.split('\n').map((line) => line.trim()).filter(Boolean))]
}

function ProspectingSettingsForm({ settings }: { settings: SettingsView }) {
  const [terms, setTerms] = useState(formatTerms(settings.prospectTerms))
  const [zones, setZones] = useState(settings.prospectZones.join('\n'))
  const [city, setCity] = useState(settings.prospectCity)
  const [region, setRegion] = useState(settings.prospectRegion)
  const [otherCities, setOtherCities] = useState(settings.prospectOtherCities.join('\n'))
  const [homePercent, setHomePercent] = useState(Math.round(settings.prospectHomeShare * 100))
  const [dailyImports, setDailyImports] = useState(settings.prospectDailyImports)
  const [backlogTarget, setBacklogTarget] = useState(settings.prospectBacklogTarget)
  const [searchesPerRun, setSearchesPerRun] = useState(settings.prospectSearchesPerRun)
  const update = useUpdateSettings()
  const fieldErrors = update.error?.fieldErrors ?? {}
  const termsError = Object.entries(fieldErrors).find(([field]) => field.startsWith('prospectTerms'))?.[1]
  const zonesError = Object.entries(fieldErrors).find(([field]) => field.startsWith('prospectZones'))?.[1]
  const citiesError = Object.entries(fieldErrors).find(([field]) => field.startsWith('prospectOtherCities'))?.[1]

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    update.mutate({
      prospectTerms: parseTerms(terms),
      prospectZones: parseLines(zones),
      prospectCity: city.trim(),
      prospectRegion: region.trim(),
      prospectOtherCities: parseLines(otherCities),
      prospectHomeShare: homePercent / 100,
      prospectDailyImports: dailyImports,
      prospectBacklogTarget: backlogTarget,
      prospectSearchesPerRun: searchesPerRun,
    })
  }

  return (
    <Card withBorder padding="lg">
      <form onSubmit={handleSubmit} noValidate>
        <Stack gap="sm">
          <div>
            <Text fw={600}>Qué buscar</Text>
            <Text size="sm" c="dimmed">
              Cada tipo de negocio se busca en la ciudad entera y en cada zona. Lo ya buscado por el equipo en el último mes
              se salta.
            </Text>
          </div>
          <Textarea
            label="Tipos de negocio"
            description="Uno por línea, como se escribiría en Google Maps, y después de «|» la categoría del CRM con la que se importa."
            autosize
            minRows={4}
            value={terms}
            onChange={(event) => setTerms(event.currentTarget.value)}
            error={termsError}
          />
          <Textarea
            label="Zonas"
            description="Barrios o municipios cercanos, uno por línea. Google trae como mucho 60 negocios por búsqueda: las zonas pequeñas encuentran más."
            autosize
            minRows={4}
            maxRows={10}
            value={zones}
            onChange={(event) => setZones(event.currentTarget.value)}
            error={zonesError}
          />
          <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
            <TextInput label="Ciudad" value={city} onChange={(event) => setCity(event.currentTarget.value)} error={fieldErrors.prospectCity} />
            <TextInput
              label="Departamento"
              value={region}
              onChange={(event) => setRegion(event.currentTarget.value)}
              error={fieldErrors.prospectRegion}
            />
          </SimpleGrid>
          <Textarea
            label="Otras ciudades del país"
            description="Una por línea, «Ciudad, Departamento». En cada tanda se barajan y se mezclan con la ciudad principal; ahí se busca la ciudad entera."
            autosize
            minRows={4}
            maxRows={10}
            value={otherCities}
            onChange={(event) => setOtherCities(event.currentTarget.value)}
            error={citiesError}
          />
          <NumberInput
            label="Parte de las búsquedas en la ciudad principal"
            description="El resto va a las otras ciudades. 30 % = de cada 10 búsquedas, unas 3 en la ciudad principal."
            min={0}
            max={100}
            step={10}
            suffix=" %"
            value={homePercent}
            onChange={(value) => setHomePercent(typeof value === 'number' ? value : 0)}
            error={fieldErrors.prospectHomeShare}
          />
          <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="sm">
            <NumberInput
              label="Importar al día, como mucho"
              min={0}
              max={200}
              value={dailyImports}
              onChange={(next) => setDailyImports(Number(next) || 0)}
              error={fieldErrors.prospectDailyImports}
            />
            <NumberInput
              label="Reserva sin investigar"
              description="Con esta cantidad pendiente, no busca más."
              min={0}
              max={500}
              value={backlogTarget}
              onChange={(next) => setBacklogTarget(Number(next) || 0)}
              error={fieldErrors.prospectBacklogTarget}
            />
            <NumberInput
              label="Búsquedas por tanda"
              description="Cada una gasta cuota de Google Places."
              min={0}
              max={20}
              value={searchesPerRun}
              onChange={(next) => setSearchesPerRun(Number(next) || 0)}
              error={fieldErrors.prospectSearchesPerRun}
            />
          </SimpleGrid>
          {update.error && Object.keys(fieldErrors).length === 0 && (
            <Alert color="red" icon={<CircleAlert size={16} />}>
              {update.error.message}
            </Alert>
          )}
          {update.isSuccess && (
            <Alert color="green" icon={<CircleCheck size={16} />}>
              Guardado.
            </Alert>
          )}
          <Group justify="flex-end">
            <Button type="submit" variant="default" loading={update.isPending}>
              Guardar
            </Button>
          </Group>
        </Stack>
      </form>
    </Card>
  )
}
