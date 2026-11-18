import { Alert, Button, Group, Modal, Select, Stack, Textarea, TextInput } from '@mantine/core'
import { CircleAlert } from 'lucide-react'
import { useState } from 'react'
import { useOperatorReply } from '@/features/access/operatorApi'
import { useManualReply } from './repliesApi'
import { MANUAL_CLASSES, REPLY_CLASS_META, type ReplyClass } from './types'

/** Un correo dentro de lo que dijo («envíanos la propuesta a mercadeo@…»). */
const EMAIL = /[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+/i

const CLASS_OPTIONS = MANUAL_CLASSES.map((value) => ({ value, label: REPLY_CLASS_META[value].label }))

/**
 * Registrar a mano lo que respondió un negocio por WhatsApp o Instagram (Meta no deja leerlo por API).
 * `operator`: lo anota la operadora desde su panel, por su propia ruta. `onSaved` recibe lo que se
 * anotó, para mostrarle después qué contestar.
 */
export function ReplyForm({
  draftId, business, onClose, onSaved, operator = false, initialClassification = 'INTERESADO', initialNote = '',
}: {
  draftId: number
  business: string
  onClose: () => void
  onSaved?: (classification: ReplyClass) => void
  operator?: boolean
  /** Lo que sugirió el asistente y lo que pegó la operadora, para que solo lo confirme. */
  initialClassification?: ReplyClass
  initialNote?: string
}) {
  const [classification, setClassification] = useState<ReplyClass>(initialClassification)
  const [note, setNote] = useState(initialNote)
  const [date, setDate] = useState('')
  const [replyTo, setReplyTo] = useState('')
  const wantsProposal = classification === 'INTERESADO' || classification === 'PREGUNTA'
  const detectedEmail = note.match(EMAIL)?.[0] ?? null
  const ownerSave = useManualReply()
  const operatorSave = useOperatorReply()
  const save = operator ? operatorSave : ownerSave

  return (
    <Modal opened onClose={onClose} title={`Respuesta de ${business}`}>
      <Stack gap="sm">
        <Select
          label="¿Qué respondió?"
          data={CLASS_OPTIONS}
          value={classification}
          onChange={(value) => value && setClassification(value as ReplyClass)}
          allowDeselect={false}
        />
        <Textarea
          label="Lo que dijo (opcional)"
          description="Pégalo tal cual: se guarda en el CRM y, si le interesa o pregunta algo, los bots lo usan para redactar la respuesta con la propuesta."
          autosize
          minRows={2}
          maxLength={2000}
          value={note}
          onChange={(event) => setNote(event.currentTarget.value)}
        />
        {wantsProposal && (
          <TextInput
            label="¿Pidió que le mandemos la propuesta a un correo?"
            description={
              detectedEmail && !replyTo
                ? `Vimos un correo en lo que dijo: se la mandamos a ${detectedEmail}. Escribe otro solo si es distinto.`
                : 'Si lo dejas vacío, la propuesta va por el mismo chat. Con correo, la manda Prismond por correo.'
            }
            type="email"
            placeholder={detectedEmail ?? 'correo@negocio.com'}
            value={replyTo}
            onChange={(event) => setReplyTo(event.currentTarget.value)}
          />
        )}
        {classification === 'MAS_ADELANTE' && (
          <TextInput
            label="¿Cuándo volver a escribirle?"
            description="Si lo dejas vacío, en 30 días."
            type="date"
            value={date}
            onChange={(event) => setDate(event.currentTarget.value)}
          />
        )}
        {save.error && (
          <Alert color="red" icon={<CircleAlert size={16} />}>
            {save.error.message}
          </Alert>
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            loading={save.isPending}
            onClick={() =>
              save.mutate(
                {
                  draftId, classification, note: note.trim(), date: classification === 'MAS_ADELANTE' && date ? date : null,
                  replyTo: wantsProposal && replyTo.trim() ? replyTo.trim() : null,
                },
                { onSuccess: () => (onSaved ? onSaved(classification) : onClose()) },
              )
            }
          >
            Guardar respuesta
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}
