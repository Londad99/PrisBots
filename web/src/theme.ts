import { createTheme, type MantineColorsTuple } from '@mantine/core'

/** Mismos colores que Prismond CRM (frontend/src/theme.ts). */
const brand: MantineColorsTuple = [
  '#f1f0fe', '#e4e2fd', '#cdc9fb', '#aca5f8', '#8b7ff4',
  '#6d5ff0', '#5a47e5', '#4a38c9', '#3d30a3', '#352d81',
]

const slate: MantineColorsTuple = [
  '#f8fafc', '#f1f5f9', '#e2e8f0', '#cbd5e1', '#94a3b8',
  '#64748b', '#475569', '#334155', '#1e293b', '#0f172a',
]

const ink: MantineColorsTuple = [
  '#eef0f7', '#dcdfeb', '#b6bcd4', '#8e97bc', '#6d78a8',
  '#57639c', '#4a5897', '#3a4784', '#252a4d', '#0f1330',
]

export const theme = createTheme({
  primaryColor: 'brand',
  primaryShade: 6,
  colors: { brand, slate, ink, gray: slate },
  defaultRadius: 'md',
  fontFamily: 'Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
  headings: { fontWeight: '600' },
})
