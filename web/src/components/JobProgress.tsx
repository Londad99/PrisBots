import { Alert, Progress, Stack, Text } from '@mantine/core'
import { CircleAlert } from 'lucide-react'

/** Espejo de server/src/jobs/backgroundJob.ts. */
export interface JobState {
  running: boolean
  total: number
  done: number
  succeeded: number
  current: string | null
  startedAt: string | null
  finishedAt: string | null
  error: string | null
}

interface JobProgressProps {
  job: JobState
  /** Verbo en gerundio: "Buscando", "Puntuando". */
  activity: string
  hint: string
  /** Resumen al terminar, p. ej. "3 de 9 correos encontrados". */
  summary: (job: JobState) => string
}

export function JobProgress({ job, activity, hint, summary }: JobProgressProps) {
  if (job.running) {
    const percent = job.total > 0 ? (job.done / job.total) * 100 : 0
    return (
      <Stack gap={4} mb="md">
        <Text size="sm">
          {activity} {job.total > 0 ? `${Math.min(job.done + 1, job.total)} de ${job.total}` : ''}: <b>{job.current}</b>
        </Text>
        <Progress value={percent} animated aria-label={`Progreso: ${activity.toLowerCase()}`} />
        <Text size="xs" c="dimmed">
          {hint}
        </Text>
      </Stack>
    )
  }
  if (job.error) {
    return (
      <Alert color="red" icon={<CircleAlert size={16} />} mb="md" title="Se detuvo">
        {job.error}
      </Alert>
    )
  }
  if (job.finishedAt) {
    return (
      <Alert color={job.succeeded > 0 ? 'green' : 'gray'} mb="md">
        {summary(job)}
      </Alert>
    )
  }
  return null
}
