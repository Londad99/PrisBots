import { Button, type ButtonProps } from '@mantine/core'
import { Check, Copy } from 'lucide-react'
import { useState } from 'react'
import { copyText } from '@/lib/clipboard'

const COPIED_MS = 2_000

/** Botón «Copiar» que también funciona por Tailscale (http); si el navegador no deja, lo dice. */
export function CopyTextButton({ value, label, ...props }: { value: string; label: string } & Omit<ButtonProps, 'children' | 'leftSection' | 'onClick'>) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle')
  const copy = async () => {
    setState((await copyText(value)) ? 'copied' : 'failed')
    setTimeout(() => setState('idle'), COPIED_MS)
  }
  return (
    <Button
      variant={state === 'copied' ? 'light' : 'default'}
      color={state === 'copied' ? 'teal' : state === 'failed' ? 'red' : undefined}
      leftSection={state === 'copied' ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}
      onClick={() => void copy()}
      {...props}
    >
      {state === 'copied' ? 'Copiado' : state === 'failed' ? 'No se pudo: selecciónalo y cópialo' : label}
    </Button>
  )
}
