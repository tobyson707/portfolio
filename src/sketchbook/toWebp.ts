import { MAX_UPLOAD_BYTES } from './bookConfig'

/**
 * Turns a picture from the owner's device into a WebP of at most 200 KB, in the browser, before it is uploaded.
 * Starts large and sharp, lowers the quality, then the size, until it fits.
 * Browsers that can't write WebP themselves (older Safari) use a WebAssembly encoder, loaded only then.
 */

/** Longest side to start from; the sketchbook never shows a piece larger than this */
const START_SIDE = 2400
const MIN_SIDE = 480
const QUALITIES = [0.86, 0.78, 0.7, 0.62, 0.54]

export interface WebpResult {
  blob: Blob
  width: number
  height: number
}

async function decode(file: File): Promise<ImageBitmap | HTMLImageElement> {
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch (bitmapError) {
    // Some formats only decode through an <img>
    const url = URL.createObjectURL(file)
    try {
      const img = new Image()
      img.src = url
      await img.decode()
      return img
    } catch {
      throw new Error(`Can't read ${file.name}. Try a JPG, PNG or WebP.`, { cause: bitmapError })
    } finally {
      URL.revokeObjectURL(url)
    }
  }
}

function canvasToBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', quality))
}

let wasmEncode: ((data: ImageData, options: { quality: number }) => Promise<ArrayBuffer>) | null = null

async function encode(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D, quality: number): Promise<Blob> {
  if (!wasmEncode) {
    const native = await canvasToBlob(canvas, quality)
    // A browser that can't write WebP hands back a PNG instead
    if (native && native.type === 'image/webp') return native
    const mod = await import('@jsquash/webp/encode')
    wasmEncode = (data, options) => mod.default(data, options)
  }
  const buffer = await wasmEncode(ctx.getImageData(0, 0, canvas.width, canvas.height), { quality: Math.round(quality * 100) })
  return new Blob([buffer], { type: 'image/webp' })
}

export async function toWebp(file: File, maxBytes = MAX_UPLOAD_BYTES): Promise<WebpResult> {
  const source = await decode(file)
  const srcW = source.width
  const srcH = source.height
  if (!srcW || !srcH) throw new Error(`Can't read ${file.name}.`)
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('This browser can’t prepare pictures for upload.')

  try {
    let side = Math.min(START_SIDE, Math.max(srcW, srcH))
    for (;;) {
      const scale = side / Math.max(srcW, srcH)
      canvas.width = Math.max(1, Math.round(srcW * scale))
      canvas.height = Math.max(1, Math.round(srcH * scale))
      // Transparent areas become white, like the sketchbook paper
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(source, 0, 0, canvas.width, canvas.height)
      let smallest = Infinity
      for (const quality of QUALITIES) {
        const blob = await encode(canvas, ctx, quality)
        if (blob.size <= maxBytes) return { blob, width: canvas.width, height: canvas.height }
        smallest = blob.size
      }
      if (side <= MIN_SIDE) throw new Error(`${file.name} won’t fit in 200 KB.`)
      // File size follows the pixel count: jump close to the size that fits instead of creeping down
      const shrink = Math.min(0.85, Math.sqrt(maxBytes / smallest) * 0.95)
      side = Math.max(MIN_SIDE, Math.round(side * shrink))
    }
  } finally {
    if ('close' in source) source.close()
    canvas.width = 0
    canvas.height = 0
  }
}

/** A readable title from a file name: "my_new-piece.png" -> "My New Piece" */
export function titleFromFile(name: string): string {
  const words = name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim().split(/\s+/).filter(Boolean)
  const title = words.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')
  return title.slice(0, 80) || 'Untitled'
}
