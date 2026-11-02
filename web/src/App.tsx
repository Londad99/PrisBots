import { Alert, Button, Center, Container, Group, Loader, Menu, Stack, Tabs, Text, Title } from '@mantine/core'
import { Activity, CircleAlert, FlaskConical, Package, Bot, ChevronDown, Inbox, ListOrdered, MapPinned, MessagesSquare, Send, Settings, Sparkles } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useAccess } from '@/features/access/accessApi'
import { OperatorApp } from '@/features/access/OperatorApp'
import { AutopilotBar } from '@/features/autopilot/AutopilotBar'
import { DemosPage } from '@/features/demos/DemosPage'
import { IntakePage } from '@/features/intake/IntakePage'
import { LabsPage } from '@/features/labs/LabsPage'
import { OutboxPage } from '@/features/outbox/OutboxPage'
import { PackagesPage } from '@/features/packages/PackagesPage'
import { PrioritizationPage } from '@/features/prioritization/PrioritizationPage'
import { ProspectingPage } from '@/features/prospecting/ProspectingPage'
import { RepliesPage } from '@/features/replies/RepliesPage'
import { SettingsPage } from '@/features/settings/SettingsForm'
import { StatusPanel } from '@/features/status/StatusPanel'

interface Section {
  value: string
  label: string
  icon: ReactNode
  page: ReactNode
}

/** Lo del día a día, siempre a la vista. */
const MAIN: Section[] = [
  { value: 'outbox', label: 'Para enviar', icon: <Send size={16} aria-hidden />, page: <OutboxPage /> },
  { value: 'replies', label: 'Respuestas', icon: <MessagesSquare size={16} aria-hidden />, page: <RepliesPage /> },
  { value: 'demos', label: 'Demos', icon: <Sparkles size={16} aria-hidden />, page: <DemosPage /> },
  { value: 'packages', label: 'Paquetes', icon: <Package size={16} aria-hidden />, page: <PackagesPage editable /> },
  { value: 'labs', label: 'Labs', icon: <FlaskConical size={16} aria-hidden />, page: <LabsPage /> },
  { value: 'prospecting', label: 'Prospección', icon: <MapPinned size={16} aria-hidden />, page: <ProspectingPage /> },
]

/** Lo que hace el piloto por ti: se consulta de vez en cuando. */
const MORE: Section[] = [
  { value: 'intake', label: 'Negocios', icon: <Inbox size={16} aria-hidden />, page: <IntakePage /> },
  { value: 'prioritization', label: 'Priorización', icon: <ListOrdered size={16} aria-hidden />, page: <PrioritizationPage /> },
  { value: 'status', label: 'Estado', icon: <Activity size={16} aria-hidden />, page: <StatusPanel /> },
  { value: 'settings', label: 'Ajustes', icon: <Settings size={16} aria-hidden />, page: <SettingsPage /> },
]

/** Tú, en este equipo, ves todo; la operadora (por Tailscale) solo «Para enviar», con PIN. */
export function App() {
  const { data, error } = useAccess()
  if (error) {
    return (
      <Container size="sm" py="xl" px="md">
        <Alert color="red" icon={<CircleAlert size={16} />}>
          {error.message}
        </Alert>
      </Container>
    )
  }
  if (!data) {
    return (
      <Center py="xl">
        <Loader size="sm" aria-label="Cargando PrisBots" />
      </Center>
    )
  }
  return data.role === 'operator' ? <OperatorApp unlocked={data.unlocked} /> : <AdminApp />
}

function AdminApp() {
  const [tab, setTab] = useState('outbox')
  const moreSection = MORE.find((section) => section.value === tab)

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
              Equipo de agentes de Prismond
            </Text>
          </div>
        </Group>

        <AutopilotBar />
        <Tabs value={tab} onChange={(value) => value && setTab(value)} keepMounted={false}>
          <Tabs.List mb="lg" style={{ overflowX: 'auto', flexWrap: 'nowrap' }}>
            {MAIN.map((section) => (
              <Tabs.Tab key={section.value} value={section.value} leftSection={section.icon}>
                {section.label}
              </Tabs.Tab>
            ))}
            <Menu position="bottom-end" withinPortal>
              <Menu.Target>
                <Button variant="subtle" color={moreSection ? 'brand' : 'gray'} rightSection={<ChevronDown size={14} aria-hidden />} ml="auto">
                  {moreSection ? moreSection.label : 'Más'}
                </Button>
              </Menu.Target>
              <Menu.Dropdown>
                {MORE.map((section) => (
                  <Menu.Item key={section.value} leftSection={section.icon} onClick={() => setTab(section.value)}>
                    {section.label}
                  </Menu.Item>
                ))}
              </Menu.Dropdown>
            </Menu>
          </Tabs.List>
          {[...MAIN, ...MORE].map((section) => (
            <Tabs.Panel key={section.value} value={section.value}>
              {section.page}
            </Tabs.Panel>
          ))}
        </Tabs>
      </Stack>
    </Container>
  )
}
