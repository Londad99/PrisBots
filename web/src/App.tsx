import { Container, Group, Stack, Tabs, Text, Title } from '@mantine/core'
import { Activity, Bot, Inbox, ListOrdered, MapPinned, MessagesSquare, Send, Settings } from 'lucide-react'
import { AutopilotBar } from '@/features/autopilot/AutopilotBar'
import { IntakePage } from '@/features/intake/IntakePage'
import { OutboxPage } from '@/features/outbox/OutboxPage'
import { PrioritizationPage } from '@/features/prioritization/PrioritizationPage'
import { ProspectingPage } from '@/features/prospecting/ProspectingPage'
import { RepliesPage } from '@/features/replies/RepliesPage'
import { SettingsPage } from '@/features/settings/SettingsForm'
import { StatusPanel } from '@/features/status/StatusPanel'

export function App() {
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
        <Tabs defaultValue="outbox" keepMounted={false}>
          <Tabs.List mb="lg" style={{ overflowX: 'auto' }}>
            <Tabs.Tab value="prospecting" leftSection={<MapPinned size={16} aria-hidden />}>
              Prospección
            </Tabs.Tab>
            <Tabs.Tab value="intake" leftSection={<Inbox size={16} aria-hidden />}>
              Negocios
            </Tabs.Tab>
            <Tabs.Tab value="prioritization" leftSection={<ListOrdered size={16} aria-hidden />}>
              Priorización
            </Tabs.Tab>
            <Tabs.Tab value="outbox" leftSection={<Send size={16} aria-hidden />}>
              Para enviar
            </Tabs.Tab>
            <Tabs.Tab value="replies" leftSection={<MessagesSquare size={16} aria-hidden />}>
              Respuestas
            </Tabs.Tab>
            <Tabs.Tab value="status" leftSection={<Activity size={16} aria-hidden />}>
              Estado
            </Tabs.Tab>
            <Tabs.Tab value="settings" leftSection={<Settings size={16} aria-hidden />}>
              Ajustes
            </Tabs.Tab>
          </Tabs.List>
          <Tabs.Panel value="prospecting">
            <ProspectingPage />
          </Tabs.Panel>
          <Tabs.Panel value="intake">
            <IntakePage />
          </Tabs.Panel>
          <Tabs.Panel value="prioritization">
            <PrioritizationPage />
          </Tabs.Panel>
          <Tabs.Panel value="outbox">
            <OutboxPage />
          </Tabs.Panel>
          <Tabs.Panel value="replies">
            <RepliesPage />
          </Tabs.Panel>
          <Tabs.Panel value="status">
            <StatusPanel />
          </Tabs.Panel>
          <Tabs.Panel value="settings">
            <SettingsPage />
          </Tabs.Panel>
        </Tabs>
      </Stack>
    </Container>
  )
}
