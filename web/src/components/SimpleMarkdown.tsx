import { Checkbox, List, Stack, Text, Title } from '@mantine/core'
import type { ReactNode } from 'react'

/**
 * Lo justo de Markdown para las guías de contenido/: títulos «##», listas «-» y «1.», casillas
 * «- [ ]» (se pueden marcar durante la reunión) y negritas «**…**». Sin dependencias.
 */

function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, index) =>
    part.startsWith('**') && part.endsWith('**') ? <b key={index}>{part.slice(2, -2)}</b> : part,
  )
}

type ListKind = 'list' | 'ordered' | 'checks'
type Block = { kind: 'title' | 'text'; text: string } | { kind: ListKind; items: string[] }

function listKind(line: string): ListKind | null {
  if (line.startsWith('- [ ] ')) return 'checks'
  if (line.startsWith('- ')) return 'list'
  return /^\d+\. /.test(line) ? 'ordered' : null
}

function blocks(markdown: string): Block[] {
  const result: Block[] = []
  for (const line of markdown.split('\n').map((item) => item.trim())) {
    if (!line || line.startsWith('# ')) continue
    const kind = listKind(line)
    const last = result[result.length - 1]
    if (line.startsWith('## ')) result.push({ kind: 'title', text: line.slice(3) })
    else if (kind) {
      const item = line.replace(/^(- \[ \] |- |\d+\. )/, '')
      if (last && 'items' in last && last.kind === kind) last.items.push(item)
      else result.push({ kind, items: [item] })
    } else result.push({ kind: 'text', text: line })
  }
  return result
}

export function SimpleMarkdown({ markdown }: { markdown: string }) {
  return (
    <Stack gap="xs">
      {blocks(markdown).map((block, index) => {
        if (!('items' in block)) {
          return block.kind === 'title' ? (
            <Title key={index} order={4} size="h5" mt="sm">
              {block.text}
            </Title>
          ) : (
            <Text key={index} size="sm">
              {inline(block.text)}
            </Text>
          )
        }
        if (block.kind === 'checks') {
          return (
            <Stack key={index} gap={6}>
              {block.items.map((item) => (
                <Checkbox key={item} size="sm" label={inline(item)} />
              ))}
            </Stack>
          )
        }
        return (
          <List key={index} size="sm" spacing={4} type={block.kind === 'ordered' ? 'ordered' : 'unordered'}>
            {block.items.map((item) => (
              <List.Item key={item}>{inline(item)}</List.Item>
            ))}
          </List>
        )
      })}
    </Stack>
  )
}
