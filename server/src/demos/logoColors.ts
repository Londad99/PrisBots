import { inflateSync } from 'node:zlib'

/**
 * Colores de marca a partir del logo, para precargarlos en la demo. Solo PNG (es lo que da una
 * captura en Windows); con JPG o un PNG raro devuelve [] y se eligen a mano. Sin dependencias:
 * se lee el PNG con zlib y se cuentan los colores, ignorando el blanco, el negro y lo transparente.
 */

const PNG_SIGNATURE = '89504e470d0a1a0a'
/** Canales por píxel según el tipo de color del PNG: 2 = RGB, 6 = RGBA. */
const CHANNELS: Record<number, number> = { 2: 3, 6: 4 }

interface Pixels {
  width: number
  height: number
  channels: number
  data: Buffer
}

/** PNG de 8 bits, RGB o RGBA, sin entrelazar → píxeles. Null si es otro formato. */
export function decodePng(png: Buffer): Pixels | null {
  if (png.subarray(0, 8).toString('hex') !== PNG_SIGNATURE) return null
  let offset = 8
  let header: { width: number; height: number; bitDepth: number; colorType: number; interlace: number } | null = null
  const idat: Buffer[] = []
  while (offset < png.length) {
    const length = png.readUInt32BE(offset)
    const type = png.toString('ascii', offset + 4, offset + 8)
    const chunk = png.subarray(offset + 8, offset + 8 + length)
    if (type === 'IHDR') {
      header = { width: chunk.readUInt32BE(0), height: chunk.readUInt32BE(4), bitDepth: chunk[8] ?? 0, colorType: chunk[9] ?? 0, interlace: chunk[12] ?? 0 }
    }
    if (type === 'IDAT') idat.push(chunk)
    offset += length + 12
  }
  const channels = header ? CHANNELS[header.colorType] : undefined
  if (!header || !channels || header.bitDepth !== 8 || header.interlace !== 0) return null
  return { width: header.width, height: header.height, channels, data: unfilter(inflateSync(Buffer.concat(idat)), header.width, header.height, channels) }
}

/** Deshace los filtros por fila del PNG (None, Sub, Up, Average, Paeth). */
function unfilter(raw: Buffer, width: number, height: number, channels: number): Buffer {
  const stride = width * channels
  const out = Buffer.alloc(stride * height)
  for (let row = 0; row < height; row++) {
    const filter = raw[row * (stride + 1)] ?? 0
    for (let col = 0; col < stride; col++) {
      const value = raw[row * (stride + 1) + 1 + col] ?? 0
      const left = col >= channels ? (out[row * stride + col - channels] ?? 0) : 0
      const up = row > 0 ? (out[(row - 1) * stride + col] ?? 0) : 0
      const upLeft = row > 0 && col >= channels ? (out[(row - 1) * stride + col - channels] ?? 0) : 0
      out[row * stride + col] = (value + predictor(filter, left, up, upLeft)) & 0xff
    }
  }
  return out
}

function predictor(filter: number, left: number, up: number, upLeft: number): number {
  if (filter === 1) return left
  if (filter === 2) return up
  if (filter === 3) return Math.floor((left + up) / 2)
  if (filter === 4) {
    const estimate = left + up - upLeft
    const [a, b, c] = [Math.abs(estimate - left), Math.abs(estimate - up), Math.abs(estimate - upLeft)]
    return a <= b && a <= c ? left : b <= c ? up : upLeft
  }
  return 0
}

const hex = (value: number) => value.toString(16).padStart(2, '0')

/** Los 2 colores más usados del logo que no son fondo (blanco, negro, gris o transparente). */
export function brandColors(png: Buffer): string[] {
  const pixels = decodePng(png)
  if (!pixels) return []
  const counts = new Map<string, { count: number; rgb: [number, number, number] }>()
  const step = Math.max(1, Math.floor((pixels.width * pixels.height) / 20_000))
  for (let index = 0; index < pixels.width * pixels.height; index += step) {
    const at = index * pixels.channels
    const [r = 0, g = 0, b = 0] = [pixels.data[at], pixels.data[at + 1], pixels.data[at + 2]]
    const alpha = pixels.channels === 4 ? (pixels.data[at + 3] ?? 255) : 255
    const saturation = Math.max(r, g, b) - Math.min(r, g, b)
    if (alpha < 128 || saturation < 40) continue
    // Se agrupan colores parecidos (32 niveles por canal) para que el antialias no cuente aparte.
    const key = `${r >> 3},${g >> 3},${b >> 3}`
    const bucket = counts.get(key) ?? { count: 0, rgb: [r, g, b] as [number, number, number] }
    bucket.count++
    counts.set(key, bucket)
  }
  const ranked = [...counts.values()].sort((first, second) => second.count - first.count)
  // El segundo color debe ocupar una parte real del logo: los bordes suavizados también tienen color.
  const minCount = (ranked[0]?.count ?? 0) * 0.15
  const picked: Array<[number, number, number]> = []
  for (const { rgb, count } of ranked) {
    if (count < minCount) break
    if (picked.every((other) => Math.abs(other[0] - rgb[0]) + Math.abs(other[1] - rgb[1]) + Math.abs(other[2] - rgb[2]) > 120)) picked.push(rgb)
    if (picked.length === 2) break
  }
  return picked.map(([r, g, b]) => `#${hex(r)}${hex(g)}${hex(b)}`)
}
