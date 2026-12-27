import type { BookInfo } from './layout'

/* Canvas drawing shared by the 3D sketchbook and the Illustrations room: paper, covers and the desk */

export const PAGE_W = 1
export const PAGE_H = 1.12
export const TEX_W = 768
export const TEX_H = Math.round(TEX_W * (PAGE_H / PAGE_W))
export const ACCENT = '#F15723'

export function makeCanvas(w: number, h: number) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  return canvas
}

export function paintPaper(ctx: CanvasRenderingContext2D, w: number, h: number, color: string, grain: number) {
  ctx.fillStyle = color
  ctx.fillRect(0, 0, w, h)
  // Light speckle so the paper doesn't read as flat plastic
  for (let i = 0; i < (w * h) / 230; i++) {
    ctx.fillStyle = Math.random() > 0.5 ? `rgba(255,255,255,${grain})` : `rgba(0,0,0,${grain})`
    ctx.fillRect(Math.random() * w, Math.random() * h, 1.5, 1.5)
  }
}

export function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = []
  let line = ''
  for (const word of text.split(' ')) {
    const tryLine = line ? `${line} ${word}` : word
    if (line && ctx.measureText(tryLine).width > maxWidth) {
      lines.push(line)
      line = word
    } else line = tryLine
  }
  if (line) lines.push(line)
  return lines
}

export function drawCover(kind: 'cover' | 'back', book: BookInfo, coverImg?: HTMLImageElement): HTMLCanvasElement {
  const canvas = makeCanvas(TEX_W, TEX_H)
  const ctx = canvas.getContext('2d')
  if (!ctx) return canvas
  if (kind === 'back') {
    ctx.translate(TEX_W, 0)
    ctx.scale(-1, 1)
  }
  paintPaper(ctx, TEX_W, TEX_H, book.cover, 0.035)
  ctx.textAlign = 'center'
  if (kind === 'cover' && coverImg && coverImg.naturalWidth > 0) {
    // A piece fills the cover; the cover colour shades its lower part so the title stays readable
    const scale = Math.max(TEX_W / coverImg.naturalWidth, TEX_H / coverImg.naturalHeight)
    const iw = coverImg.naturalWidth * scale
    const ih = coverImg.naturalHeight * scale
    ctx.drawImage(coverImg, (TEX_W - iw) / 2, (TEX_H - ih) / 2, iw, ih)
    const shade = ctx.createLinearGradient(0, TEX_H * 0.25, 0, TEX_H)
    shade.addColorStop(0, 'rgba(0,0,0,0)')
    shade.addColorStop(0.45, `${book.cover}d9`)
    shade.addColorStop(1, book.cover)
    ctx.fillStyle = shade
    ctx.fillRect(0, 0, TEX_W, TEX_H)
    ctx.fillStyle = '#f4f1ec'
    ctx.font = '800 96px Poppins, system-ui, sans-serif'
    const fit = Math.min(1, (TEX_W * 0.82) / ctx.measureText(book.title).width)
    ctx.font = `800 ${Math.floor(96 * fit)}px Poppins, system-ui, sans-serif`
    ctx.fillText(book.title, TEX_W / 2, TEX_H * 0.7)
    ctx.font = '500 32px Poppins, system-ui, sans-serif'
    ctx.fillStyle = '#d6d1ca'
    ctx.fillText(book.tagline, TEX_W / 2, TEX_H * 0.7 + 56)
    ctx.fillStyle = '#f4f1ec'
    ctx.font = '700 30px Poppins, system-ui, sans-serif'
    ctx.fillText('TOBI XP', TEX_W / 2, TEX_H * 0.92)
    return canvas
  }
  if (kind === 'cover') {
    ctx.fillStyle = '#f4f1ec'
    ctx.font = '800 108px Poppins, system-ui, sans-serif'
    // Long titles shrink to fit inside the cover margins
    const fit = Math.min(1, (TEX_W * 0.82) / ctx.measureText(book.title).width)
    ctx.font = `800 ${Math.floor(108 * fit)}px Poppins, system-ui, sans-serif`
    ctx.fillText(book.title, TEX_W / 2, TEX_H * 0.44)
    ctx.font = '500 34px Poppins, system-ui, sans-serif'
    ctx.fillStyle = '#a19d97'
    ctx.fillText(book.tagline, TEX_W / 2, TEX_H * 0.44 + 62)
    ctx.fillStyle = ACCENT
    ctx.fillRect(TEX_W / 2 - 28, TEX_H * 0.44 + 104, 56, 5)
    ctx.fillStyle = '#f4f1ec'
    ctx.font = '700 30px Poppins, system-ui, sans-serif'
    ctx.fillText('TOBI XP', TEX_W / 2, TEX_H * 0.9)
  } else {
    ctx.fillStyle = '#f4f1ec'
    ctx.font = '700 44px Poppins, system-ui, sans-serif'
    ctx.fillText('The end.', TEX_W / 2, TEX_H * 0.47)
    ctx.font = '400 28px Poppins, system-ui, sans-serif'
    ctx.fillStyle = '#a19d97'
    wrapLines(ctx, book.outro, TEX_W * 0.78).forEach((line, i) => ctx.fillText(line, TEX_W / 2, TEX_H * 0.47 + 52 + i * 40))
    ctx.fillStyle = ACCENT
    ctx.font = '700 30px Poppins, system-ui, sans-serif'
    ctx.fillText('TOBI XP', TEX_W / 2, TEX_H * 0.9)
  }
  return canvas
}

export function makeDeskBackground(): string | null {
  if (typeof document === 'undefined') return null
  const canvas = makeCanvas(1400, 900)
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.fillStyle = '#0d0d0f'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.lineCap = 'round'
  for (let i = 0; i < 170; i++) {
    const x = Math.random() * canvas.width
    const y = Math.random() * canvas.height
    const len = 30 + Math.random() * 190
    const angle = (-58 + (Math.random() - 0.5) * 14) * (Math.PI / 180)
    ctx.strokeStyle = Math.random() > 0.35 ? `rgba(0,0,0,${0.35 + Math.random() * 0.4})` : `rgba(255,255,255,${0.015 + Math.random() * 0.025})`
    ctx.lineWidth = 2 + Math.random() * 12
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + Math.cos(angle) * len, y + Math.sin(angle) * len)
    ctx.stroke()
  }
  return canvas.toDataURL('image/jpeg', 0.85)
}
