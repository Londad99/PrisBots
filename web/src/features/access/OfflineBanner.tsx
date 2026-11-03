import { Alert, Button, List, Text } from '@mantine/core'
import { useQueryClient } from '@tanstack/react-query'
import { CircleAlert, CloudOff, RefreshCw } from 'lucide-react'
import { useEffect } from 'react'
import { clearRejected, flushQueue, useOfflineState } from './offline'

/** Cada cuánto se intenta subir la fila mientras haya cambios guardados. */
const SYNC_MS = 20_000

/** Sube la fila sola: al abrir el panel y cada 20 s mientras quede algo; después refresca sus listas. */
export function useQueueSync(): void {
  const queryClient = useQueryClient()
  const { queue } = useOfflineState()
  const pending = queue.length > 0
  useEffect(() => {
    if (!pending) return
    const sync = () =>
      void flushQueue().then((uploaded) => {
        if (uploaded > 0) void queryClient.invalidateQueries({ queryKey: ['operator'] })
      })
    sync()
    const timer = setInterval(sync, SYNC_MS)
    return () => clearInterval(timer)
  }, [pending, queryClient])
}

const changes = (count: number) => (count === 1 ? '1 cambio' : `${count} cambios`)

/** Le dice a la operadora si está trabajando sin conexión y qué falta por subir. */
export function OfflineBanner() {
  const { offline, queue, rejected, syncing } = useOfflineState()
  return (
    <>
      {offline && (
        <Alert color="yellow" icon={<CloudOff size={16} />} title="Sin conexión con PrisBots">
          <Text size="sm">
            El computador de PrisBots está apagado o suspendido. Sigue trabajando con lo que ya tienes: lo que marques queda guardado y se sube solo cuando vuelva.{' '}
            <b>No recargues ni cierres esta pestaña.</b>
          </Text>
          {queue.length > 0 && (
            <Text size="sm" mt={6}>
              {changes(queue.length)} por subir.
            </Text>
          )}
        </Alert>
      )}
      {!offline && queue.length > 0 && (
        <Alert color="blue" icon={<RefreshCw size={16} />}>
          {syncing ? `Subiendo ${changes(queue.length)}…` : `${changes(queue.length)} por subir: se intenta de nuevo en unos segundos.`}
        </Alert>
      )}
      {rejected.length > 0 && (
        <Alert color="red" icon={<CircleAlert size={16} />} title="PrisBots no aceptó algunos cambios guardados">
          <List size="sm">
            {rejected.map((message) => (
              <List.Item key={message}>{message}</List.Item>
            ))}
          </List>
          <Button size="compact-sm" variant="white" color="red" mt="xs" onClick={clearRejected}>
            Entendido
          </Button>
        </Alert>
      )}
    </>
  )
}
