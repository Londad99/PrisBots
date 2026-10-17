/**
 * Trabajo en segundo plano con progreso, para tareas largas (buscar correos, puntuar negocios).
 * Solo uno a la vez por trabajo; la interfaz consulta el estado mientras corre.
 */

export interface JobState {
  running: boolean
  total: number
  done: number
  /** Cuántos salieron bien (correos encontrados, negocios puntuados…). */
  succeeded: number
  current: string | null
  startedAt: string | null
  finishedAt: string | null
  error: string | null
}

export interface JobProgress {
  setTotal(total: number): void
  setCurrent(label: string): void
  step(succeeded: boolean): void
  fail(message: string): void
}

export class BackgroundJob {
  private readonly state: JobState = {
    running: false, total: 0, done: 0, succeeded: 0, current: null, startedAt: null, finishedAt: null, error: null,
  }

  snapshot(): JobState {
    return { ...this.state }
  }

  /** Devuelve false si ya está en marcha. */
  start(task: (progress: JobProgress) => Promise<void>): boolean {
    if (this.state.running) return false
    Object.assign(this.state, {
      running: true, total: 0, done: 0, succeeded: 0, current: 'Leyendo el CRM…',
      startedAt: new Date().toISOString(), finishedAt: null, error: null,
    })
    const progress: JobProgress = {
      setTotal: (total) => (this.state.total = total),
      setCurrent: (label) => (this.state.current = label),
      step: (succeeded) => {
        this.state.done++
        if (succeeded) this.state.succeeded++
      },
      fail: (message) => (this.state.error = message),
    }
    void task(progress)
      .catch((error: unknown) => {
        this.state.error = error instanceof Error ? error.message : 'Error inesperado'
      })
      .finally(() => {
        Object.assign(this.state, { running: false, current: null, finishedAt: new Date().toISOString() })
      })
    return true
  }
}
