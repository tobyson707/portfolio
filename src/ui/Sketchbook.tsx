import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion } from 'framer-motion'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { illustrationGallery, type IllustrationImage } from '../data/worksManifest'
import { getImageDimensions, getResponsiveImage } from '../utils/responsiveImage'
import { useModalLock } from '../hooks/useModalLock'

export type BookCategory = 'paintings' | 'sketches' | 'studies'

/** Per-book wording and cover colour */
/** layout: 'pairs' puts one piece on each page; 'mixed' varies the openings between grids, single pages and spreads */
const BOOKS: Record<BookCategory, { title: string; tagline: string; intro: string; outro: string; cover: string; layout: 'pairs' | 'mixed' }> = {
  paintings: {
    title: 'PAINTINGS',
    tagline: 'some polished stuffs',
    intro: 'Some polished stuffs.',
    outro: 'That’s all the paint for now. Or is it?',
    cover: '#2a1512',
    layout: 'pairs',
  },
  sketches: {
    title: 'SKETCHES',
    tagline: 'the quick ones',
    intro: 'A few rough ideas that made it out of my head.',
    outro: 'Thanks for flipping through.',
    cover: '#19191c',
    layout: 'mixed',
  },
  studies: {
    title: 'STUDIES',
    tagline: 'random studies',
    intro: 'Random studies.',
    outro: 'Still figuring things out. That’s the fun part.',
    cover: '#13221f',
    layout: 'mixed',
  },
}
type BookInfo = (typeof BOOKS)[BookCategory]

/**
 * Paintings, Sketches and Studies as 3D sketchbooks: a closed book floats on a dark desk, opens when clicked,
 * and its pages are turned by dragging, the arrow buttons or the arrow keys.
 *
 * Every opening shows two pieces, one on each page (the intro shares the first opening), or one
 * wide piece across both pages. Leaf i carries
 * page 2i on its front (right-hand side while unturned) and page 2i + 1 on its back (left-hand
 * side once turned), so opening j (0-based) is the back of leaf j plus the front of leaf j + 1.
 * Only the openings near the current one are drawn into textures, so memory stays bounded on phones.
 */

const PAGE_W = 1
// Board-book proportions: a little taller than wide, with big rounded outer corners
const PAGE_H = 1.12
const CORNER_R = 0.1
const LEAF_GAP = 0.0012
const SEGMENTS = 28
const TEX_W = 768
const TEX_H = Math.round(TEX_W * (PAGE_H / PAGE_W))
const PAPER = '#ffffff'
const INK = '#1d1b19'
const ACCENT = '#F15723'
// Openings within this distance of the current one get real textures; beyond KEEP they are freed
const LOAD_RADIUS = 2
const KEEP_RADIUS = 5

type SketchItem = { kind: 'sketch'; image: IllustrationImage; number: number }
type GridItem = { kind: 'grid'; items: SketchItem[] }
type PageItem = { kind: 'intro'; count: number; book: BookInfo } | SketchItem | GridItem | { kind: 'blank' }

/** Every piece on a page item, in reading order */
function piecesOf(item: PageItem): SketchItem[] {
  if (item.kind === 'sketch') return [item]
  if (item.kind === 'grid') return item.items
  return []
}

function piecesOfOpening(o: Opening): SketchItem[] {
  return o.full ? [o.full] : [...piecesOf(o.left), ...piecesOf(o.right)]
}

/** One opening: a piece (or the intro) on each page, or one wide piece across both */
type Opening = { left: PageItem; right: PageItem; full?: SketchItem }

// Pieces at least this much wider than tall take a whole opening
const WIDE_RATIO = 1.3

function isWide(image: IllustrationImage): boolean {
  const dims = image.width && image.height ? { width: image.width, height: image.height } : getImageDimensions(image.src)
  return dims ? dims.width / dims.height >= WIDE_RATIO : false
}

type PageSpec = { kind: 'cover' } | { kind: 'back' } | { kind: 'half'; opening: number; side: 'left' | 'right' }

// The rhythm of a mixed book after its first opening: g = four-piece grid page, s = one piece on the page,
// spread = one piece across both pages
const MIXED_PATTERN: Array<['g' | 's', 'g' | 's'] | 'spread'> = [
  ['s', 's'],
  ['g', 'g'],
  'spread',
  ['g', 's'],
  ['s', 'g'],
  'spread',
  ['g', 'g'],
  ['s', 's'],
]

function buildMixedOpenings(images: IllustrationImage[], book: BookInfo): Opening[] {
  const blank: PageItem = { kind: 'blank' }
  const toItem = (image: IllustrationImage): SketchItem => ({ kind: 'sketch', image, number: 0 })
  // Wide pieces always get a spread; they wait for the next spread in the rhythm
  const wide = images.filter(isWide).map(toItem)
  const queue = images.filter((image) => !isWide(image)).map(toItem)
  const page = (type: 'g' | 's'): PageItem => {
    if (queue.length === 0) return blank
    if (type === 's') return queue.shift() ?? blank
    return { kind: 'grid', items: queue.splice(0, 4) }
  }
  const openings: Opening[] = [{ left: { kind: 'intro', count: images.length, book }, right: page('g') }]
  for (let i = 0; queue.length > 0 || wide.length > 0; i++) {
    const step = MIXED_PATTERN[i % MIXED_PATTERN.length]
    if (step === 'spread') {
      const full = wide.shift() ?? queue.shift()
      if (full) openings.push({ left: blank, right: blank, full })
      continue
    }
    if (queue.length === 0) continue
    openings.push({ left: page(step[0]), right: page(step[1]) })
  }
  return openings
}

/** Number the pieces in the order they appear in the book, which the layout can change */
function renumber(openings: Opening[]): Opening[] {
  let n = 0
  const num = (item: PageItem): PageItem => {
    if (item.kind === 'sketch') return { ...item, number: ++n }
    if (item.kind === 'grid') return { ...item, items: item.items.map((piece) => ({ ...piece, number: ++n })) }
    return item
  }
  return openings.map((o) => {
    if (o.full) return { ...o, full: { ...o.full, number: ++n } }
    const left = num(o.left)
    return { left, right: num(o.right) }
  })
}

function buildOpenings(images: IllustrationImage[], book: BookInfo): Opening[] {
  const blank: PageItem = { kind: 'blank' }
  if (book.layout === 'mixed') return renumber(buildMixedOpenings(images, book))
  const openings: Opening[] = []
  let left: PageItem | null = { kind: 'intro', count: images.length, book }
  // A wide piece that arrives while a page is waiting for its partner is held back one opening,
  // so no page is left empty
  const held: SketchItem[] = []
  const flushHeld = () => {
    while (held.length) {
      const full = held.shift()
      if (full) openings.push({ left: blank, right: blank, full })
    }
  }
  images.forEach((image, i) => {
    const item: SketchItem = { kind: 'sketch', image, number: i + 1 }
    if (isWide(image)) {
      if (left) held.push(item)
      else openings.push({ left: blank, right: blank, full: item })
      return
    }
    if (left) {
      openings.push({ left, right: item })
      left = null
      flushHeld()
    } else {
      left = item
    }
  })
  if (left) openings.push({ left, right: blank })
  flushHeld()
  return renumber(openings)
}

function buildPages(openings: Opening[]): PageSpec[] {
  const pages: PageSpec[] = [{ kind: 'cover' }]
  openings.forEach((_, j) => {
    pages.push({ kind: 'half', opening: j, side: 'left' })
    pages.push({ kind: 'half', opening: j, side: 'right' })
  })
  pages.push({ kind: 'back' })
  return pages
}

/* ---------------------------------------------------------------- textures */

function makeCanvas(w: number, h: number) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  return canvas
}

function paintPaper(ctx: CanvasRenderingContext2D, w: number, h: number, color: string, grain: number) {
  ctx.fillStyle = color
  ctx.fillRect(0, 0, w, h)
  // Light speckle so the paper doesn't read as flat plastic
  for (let i = 0; i < (w * h) / 230; i++) {
    ctx.fillStyle = Math.random() > 0.5 ? `rgba(255,255,255,${grain})` : `rgba(0,0,0,${grain})`
    ctx.fillRect(Math.random() * w, Math.random() * h, 1.5, 1.5)
  }
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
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

/** Front or back cover, one page wide. The back cover sits on a back face, so it is pre-mirrored. */
function drawCover(kind: 'cover' | 'back', book: BookInfo): HTMLCanvasElement {
  const canvas = makeCanvas(TEX_W, TEX_H)
  const ctx = canvas.getContext('2d')
  if (!ctx) return canvas
  if (kind === 'back') {
    ctx.translate(TEX_W, 0)
    ctx.scale(-1, 1)
  }
  paintPaper(ctx, TEX_W, TEX_H, book.cover, 0.035)
  ctx.textAlign = 'center'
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

/** Draw one page's content into the half of an opening canvas that starts at x0 */
function drawItem(ctx: CanvasRenderingContext2D, item: PageItem, x0: number, imgs: OpeningImages) {
  const cx = x0 + TEX_W / 2
  if (item.kind === 'intro') {
    ctx.fillStyle = INK
    ctx.textAlign = 'center'
    ctx.font = '800 72px Poppins, system-ui, sans-serif'
    const title = item.book.title.charAt(0) + item.book.title.slice(1).toLowerCase()
    ctx.fillText(title, cx, TEX_H * 0.42)
    ctx.font = '400 28px Poppins, system-ui, sans-serif'
    ctx.fillStyle = '#4a4642'
    const lines = wrapLines(ctx, item.book.intro, TEX_W * 0.74)
    lines.forEach((line, i) => ctx.fillText(line, cx, TEX_H * 0.42 + 62 + i * 40))
    ctx.fillText(`${item.count} of them. Flip through.`, cx, TEX_H * 0.42 + 62 + lines.length * 40 + 16)
    ctx.fillStyle = ACCENT
    ctx.fillRect(cx - 28, TEX_H * 0.42 + 62 + lines.length * 40 + 56, 56, 5)
    return
  }
  if (item.kind === 'grid') {
    // Two by two, each piece filling its cell
    const margin = TEX_W * 0.05
    const gap = TEX_W * 0.025
    const cellW = (TEX_W - margin * 2 - gap) / 2
    const cellH = (TEX_H - margin * 2 - gap) / 2
    item.items.forEach((piece, k) => {
      const img = imgs.get(piece)
      if (!img) return
      const cx = x0 + margin + (k % 2) * (cellW + gap)
      const cy = margin + Math.floor(k / 2) * (cellH + gap)
      drawFilled(ctx, img, cx, cy, cellW, cellH)
    })
    return
  }
  if (item.kind !== 'sketch') return
  const img = imgs.get(item)
  if (img) drawFilled(ctx, img, x0, 0, TEX_W, TEX_H)
}

// Most pieces are square or 4:5 on a slightly taller page, so filling it trims only a sliver.
// A piece that would lose more than this share of itself is shown whole instead.
const MAX_TRIM = 0.15

/** Fill the box with the image, edge to edge; fall back to showing it whole if that would trim too much */
function drawFilled(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number) {
  if (img.naturalWidth <= 0) return
  const cover = Math.max(w / img.naturalWidth, h / img.naturalHeight)
  const contain = Math.min(w / img.naturalWidth, h / img.naturalHeight)
  const trim = 1 - contain / cover
  const scale = trim <= MAX_TRIM ? cover : contain
  const iw = img.naturalWidth * scale
  const ih = img.naturalHeight * scale
  ctx.save()
  ctx.beginPath()
  ctx.rect(x, y, w, h)
  ctx.clip()
  ctx.drawImage(img, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih)
  ctx.restore()
}

/** One opening, two pages wide: a piece on each page, uncropped */
type OpeningImages = Map<SketchItem, HTMLImageElement>

function drawOpening(opening: Opening, imgs: OpeningImages = new Map()): HTMLCanvasElement {
  const w = TEX_W * 2
  const canvas = makeCanvas(w, TEX_H)
  const ctx = canvas.getContext('2d')
  if (!ctx) return canvas
  paintPaper(ctx, w, TEX_H, PAPER, 0.012)
  if (opening.full) {
    // One wide piece across both pages
    const img = imgs.get(opening.full)
    if (img) drawFilled(ctx, img, 0, 0, w, TEX_H)
  } else {
    drawItem(ctx, opening.left, 0, imgs)
    drawItem(ctx, opening.right, TEX_W, imgs)
  }

  // A faint fold line, as on a board book
  const gutter = ctx.createLinearGradient(w / 2 - 24, 0, w / 2 + 24, 0)
  gutter.addColorStop(0, 'rgba(0,0,0,0)')
  gutter.addColorStop(0.5, 'rgba(0,0,0,0.07)')
  gutter.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = gutter
  ctx.fillRect(w / 2 - 24, 0, 48, TEX_H)
  return canvas
}

/** Cut one page out of an opening. The left page is a back face, so it is pre-mirrored. */
function pageFromOpening(opening: HTMLCanvasElement, side: 'left' | 'right'): HTMLCanvasElement {
  const canvas = makeCanvas(TEX_W, TEX_H)
  const ctx = canvas.getContext('2d')
  if (!ctx) return canvas
  if (side === 'left') {
    ctx.translate(TEX_W, 0)
    ctx.scale(-1, 1)
  }
  ctx.drawImage(opening, side === 'left' ? 0 : TEX_W, 0, TEX_W, TEX_H, 0, 0, TEX_W, TEX_H)
  return canvas
}

/**
 * Pages glow with their own texture (true paper and ink colours whatever the lighting) and keep a
 * little light on top, so a curling page still shades as it bends.
 */
function makePageMaterial(side: THREE.Side, cornerMask: THREE.Texture) {
  return new THREE.MeshStandardMaterial({
    color: '#ffffff',
    emissive: '#ffffff',
    emissiveIntensity: 0.82,
    roughness: 0.95,
    alphaMap: cornerMask,
    alphaTest: 0.5,
    side,
  })
}

/**
 * Rounds the outer corners of every page. It is sampled by UV, and u = 1 is the edge away from the
 * spine on both faces of a leaf, so one mask serves fronts, backs and covers.
 */
function makeCornerMask(): THREE.Texture {
  const canvas = makeCanvas(256, Math.round(256 * (PAGE_H / PAGE_W)))
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const { width: w, height: h } = canvas
    const r = (CORNER_R / PAGE_W) * w
    ctx.fillStyle = '#000'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#fff'
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.lineTo(w - r, 0)
    ctx.quadraticCurveTo(w, 0, w, r)
    ctx.lineTo(w, h - r)
    ctx.quadraticCurveTo(w, h, w - r, h)
    ctx.lineTo(0, h)
    ctx.closePath()
    ctx.fill()
  }
  return new THREE.CanvasTexture(canvas)
}

/** The page block's outline: square at the spine (x = 0), rounded on the outer edge, slightly inset */
function makeBlockShape(): THREE.Shape {
  const inset = 0.006
  const w = PAGE_W - inset
  const h = PAGE_H / 2 - inset
  const r = CORNER_R
  const shape = new THREE.Shape()
  shape.moveTo(0, -h)
  shape.lineTo(w - r, -h)
  shape.quadraticCurveTo(w, -h, w, -h + r)
  shape.lineTo(w, h - r)
  shape.quadraticCurveTo(w, h, w - r, h)
  shape.lineTo(0, h)
  shape.closePath()
  return shape
}

function toTexture(canvas: HTMLCanvasElement, anisotropy: number) {
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = anisotropy
  return tex
}

/* ------------------------------------------------------------------- book */

interface BookState {
  /** Number of turned leaves the book is heading to */
  target: number
  /** Leaf being dragged and its turn amount (0 = right, 1 = left) */
  drag: { leaf: number; t: number } | null
  opened: boolean
  reducedMotion: boolean
  /** The reader's own turn of the closed book (radians), its spin speed, and whether the last press was a drag */
  spin: { x: number; y: number; vx: number; vy: number; dragging: boolean; moved: boolean }
}

function Leaf({
  index,
  leafCount,
  state,
  materials,
}: {
  index: number
  leafCount: number
  state: React.MutableRefObject<BookState>
  materials: { front: THREE.MeshStandardMaterial; back: THREE.MeshStandardMaterial }
}) {
  const group = useRef<THREE.Group>(null)
  const geometry = useMemo(() => {
    const g = new THREE.PlaneGeometry(PAGE_W, PAGE_H, SEGMENTS, 1)
    g.translate(PAGE_W / 2, 0, 0)
    return g
  }, [])
  const baseX = useMemo(() => Float32Array.from(geometry.attributes.position.array as Float32Array), [geometry])
  const turn = useRef(0)
  const dir = useRef(1)
  const bent = useRef(false)

  useEffect(() => () => geometry.dispose(), [geometry])

  useFrame((_, delta) => {
    const g = group.current
    if (!g) return
    const s = state.current
    const goal = s.drag && s.drag.leaf === index ? s.drag.t : index < s.target ? 1 : 0
    const prev = turn.current
    if (s.reducedMotion && !s.drag) turn.current = goal
    else turn.current += (goal - turn.current) * (1 - Math.exp(-delta * (s.drag ? 18 : 7)))
    if (Math.abs(goal - turn.current) < 0.0005) turn.current = goal
    const t = turn.current
    if (t !== prev) dir.current = t > prev ? 1 : -1

    g.rotation.y = -Math.PI * t
    // Stack order: the top leaf of each pile sits highest; the turning leaf rises above both
    const onLeft = t >= 0.5
    const rank = onLeft ? s.target - 1 - index : index - s.target
    g.position.z = -Math.max(0, rank) * LEAF_GAP + Math.sin(Math.PI * t) * 0.01
    g.renderOrder = leafCount - Math.abs(rank)

    // Curl: the free edge lags behind the spine while the leaf turns
    const curl = Math.sin(Math.PI * t) * 0.85 * dir.current
    if (Math.abs(curl) > 0.001 || bent.current) {
      const pos = geometry.attributes.position.array as Float32Array
      for (let v = 0; v < pos.length; v += 3) {
        const x = baseX[v]
        if (Math.abs(curl) < 0.001) {
          pos[v] = x
          pos[v + 2] = 0
        } else {
          const a = (curl * x) / PAGE_W
          const r = PAGE_W / curl
          pos[v] = r * Math.sin(a)
          pos[v + 2] = -r * (1 - Math.cos(a))
        }
      }
      geometry.attributes.position.needsUpdate = true
      geometry.computeVertexNormals()
      bent.current = Math.abs(curl) > 0.001
    }
  })

  return (
    <group ref={group}>
      <mesh geometry={geometry} material={materials.front} />
      <mesh geometry={geometry} material={materials.back} />
    </group>
  )
}

function Book({
  pages,
  state,
  onOpen,
  onTexturesNeeded,
  materials,
}: {
  pages: PageSpec[]
  state: React.MutableRefObject<BookState>
  onOpen: () => void
  onTexturesNeeded: (gl: THREE.WebGLRenderer) => void
  materials: Array<{ front: THREE.MeshStandardMaterial; back: THREE.MeshStandardMaterial }>
}) {
  const leafCount = pages.length / 2
  const book = useRef<THREE.Group>(null)
  const inner = useRef<THREE.Group>(null)
  const rightBlock = useRef<THREE.Mesh>(null)
  const blockGeometry = useMemo(
    () => new THREE.ExtrudeGeometry(makeBlockShape(), { depth: 1, bevelEnabled: false, curveSegments: 10 }),
    []
  )
  useEffect(() => () => blockGeometry.dispose(), [blockGeometry])
  const leftBlock = useRef<THREE.Mesh>(null)
  const { camera, size, gl } = useThree()
  const camDist = useRef(0)

  useEffect(() => onTexturesNeeded(gl), [gl, onTexturesNeeded])

  useFrame((frame, delta) => {
    const s = state.current
    const b = book.current
    if (!b) return
    const k = 1 - Math.exp(-delta * (s.reducedMotion ? 60 : 4))
    const elapsed = frame.clock.elapsedTime

    // Closed: tilted on the desk and drifting gently, plus however the reader has turned it.
    // Open: flat and facing the viewer.
    const spin = s.spin
    if (s.opened) {
      spin.x = 0
      spin.y = 0
      spin.vx = 0
      spin.vy = 0
    } else if (!spin.dragging) {
      // Let a flick keep turning a little, then settle
      spin.y += spin.vy * delta
      spin.x = THREE.MathUtils.clamp(spin.x + spin.vx * delta, -1.3, 1.6)
      const friction = Math.exp(-delta * 3.5)
      spin.vx *= friction
      spin.vy *= friction
    }
    const tiltX = s.opened ? 0 : -0.98 + spin.x + Math.sin(elapsed * 0.6) * 0.025
    const tiltY = s.opened ? 0 : 0.1 + spin.y + Math.sin(elapsed * 0.4) * 0.03
    const tiltZ = s.opened ? 0 : 0.42
    // Follow the pointer closely while the book is held
    const ks = spin.dragging ? 1 - Math.exp(-delta * 18) : k
    b.rotation.x += (tiltX - b.rotation.x) * ks
    b.rotation.y += (tiltY - b.rotation.y) * ks
    b.rotation.z += (tiltZ - b.rotation.z) * k
    const scale = s.opened ? 1 : 0.86
    b.scale.setScalar(b.scale.x + (scale - b.scale.x) * k)

    // Keep whatever is visible centred: the closed front cover, the open spread or the back cover
    const turned = s.target
    const shift = turned === 0 ? -PAGE_W / 2 : turned === leafCount ? PAGE_W / 2 : 0
    // Shifted inside the tilted group, so the closed book tilts around its own centre
    if (inner.current) inner.current.position.x += (shift - inner.current.position.x) * k

    // Page blocks (the edges of the paper stack) under each pile
    const right = leafCount - turned
    const left = turned
    if (rightBlock.current) {
      // Ends just inside the outermost leaves, so the back cover (or front) is never covered by it
      const d = Math.max(right - 2, 0) * LEAF_GAP + 0.0001
      rightBlock.current.scale.z = d
      rightBlock.current.position.z = -d - LEAF_GAP * 0.5
      rightBlock.current.visible = right > 2
    }
    if (leftBlock.current) {
      // Ends just inside the outermost leaves, so the back cover (or front) is never covered by it
      const d = Math.max(left - 2, 0) * LEAF_GAP + 0.0001
      leftBlock.current.scale.z = d
      leftBlock.current.position.z = -d - LEAF_GAP * 0.5
      leftBlock.current.visible = left > 2
    }

    // Fit the camera: the closed book (one page wide) or the open book (two pages wide)
    const cam = camera as THREE.PerspectiveCamera
    const aspect = size.width / size.height
    const halfFov = THREE.MathUtils.degToRad(cam.fov / 2)
    const showingSpread = s.opened && turned > 0 && turned < leafCount
    // Room for the side arrows on wide screens; phones keep the pages as large as possible
    const fitW = (showingSpread ? PAGE_W * 2 : PAGE_W) * (aspect < 0.9 ? 1.08 : 1.24)
    const fitH = PAGE_H * 1.42
    const dist = Math.max(fitH / 2 / Math.tan(halfFov), fitW / 2 / (Math.tan(halfFov) * aspect))
    camDist.current = camDist.current === 0 ? dist : camDist.current + (dist - camDist.current) * k
    cam.position.set(0, 0.02, camDist.current)
    cam.lookAt(0, 0.02, 0)
  })

  return (
    <group
      ref={book}
      onClick={(e) => {
        // A drag that turned the closed book is not a click
        if (state.current.opened || state.current.spin.moved) return
        e.stopPropagation()
        onOpen()
      }}
    >
      <group ref={inner}>
      <mesh ref={rightBlock} geometry={blockGeometry}>
        <meshBasicMaterial color="#d8d8d8" side={THREE.DoubleSide} />
      </mesh>
      <mesh ref={leftBlock} geometry={blockGeometry} scale={[-1, 1, 1]}>
        <meshBasicMaterial color="#d8d8d8" side={THREE.DoubleSide} />
      </mesh>
      {materials.map((m, i) => (
        <Leaf key={i} index={i} leafCount={leafCount} state={state} materials={m} />
      ))}
      </group>
    </group>
  )
}

/* ------------------------------------------------------------------- view */

/** A dark desk with loose brush strokes, drawn once when the book opens */
function makeDeskBackground(): string | null {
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

export default function Sketchbook({ category, onClose }: { category: BookCategory; onClose: () => void }) {
  useModalLock()
  const book = BOOKS[category]
  const images = illustrationGallery[category]
  const openings = useMemo(() => buildOpenings(images, book), [images, book])
  const pages = useMemo(() => buildPages(openings), [openings])
  const leafCount = pages.length / 2
  const reducedMotion =
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

  const [opened, setOpened] = useState(false)
  const [target, setTarget] = useState(0)
  const state = useRef<BookState>({
    target: 0,
    drag: null,
    opened: false,
    reducedMotion,
    spin: { x: 0, y: 0, vx: 0, vy: 0, dragging: false, moved: false },
  })
  state.current.target = target
  state.current.opened = opened

  // One front and one back material per leaf; maps are swapped in as openings load
  const cornerMask = useMemo(() => makeCornerMask(), [])
  const materials = useMemo(
    () =>
      Array.from({ length: leafCount }, () => ({
        front: makePageMaterial(THREE.FrontSide, cornerMask),
        back: makePageMaterial(THREE.BackSide, cornerMask),
      })),
    [leafCount, cornerMask]
  )

  // Texture cache: page index -> texture. Plain paper stands in while a sketch loads.
  const textures = useRef(new Map<number, THREE.Texture>())
  const loading = useRef(new Set<number>())
  const anisotropy = useRef(4)
  const paper = useRef<THREE.Texture | null>(null)
  const [glReady, setGlReady] = useState(false)

  const onTexturesNeeded = useCallback((gl: THREE.WebGLRenderer) => {
    anisotropy.current = Math.min(8, gl.capabilities.getMaxAnisotropy())
    if (!paper.current) {
      const blank = makeCanvas(TEX_W, TEX_H)
      const ctx = blank.getContext('2d')
      if (ctx) paintPaper(ctx, TEX_W, TEX_H, PAPER, 0.012)
      paper.current = toTexture(blank, anisotropy.current)
    }
    setGlReady(true)
  }, [])

  const applyTexture = useCallback(
    (pageIndex: number) => {
      const leaf = materials[Math.floor(pageIndex / 2)]
      if (!leaf) return
      const mat = pageIndex % 2 === 0 ? leaf.front : leaf.back
      const tex = textures.current.get(pageIndex) ?? paper.current
      if (mat.map !== tex) {
        mat.map = tex
        mat.emissiveMap = tex
        mat.needsUpdate = true
      }
    },
    [materials]
  )

  // Covers are drawn once
  useEffect(() => {
    if (!glReady) return
    const last = pages.length - 1
    if (!textures.current.has(0)) textures.current.set(0, toTexture(drawCover('cover', book), anisotropy.current))
    if (!textures.current.has(last)) textures.current.set(last, toTexture(drawCover('back', book), anisotropy.current))
    for (let p = 0; p < pages.length; p++) applyTexture(p)
  }, [glReady, pages.length, applyTexture, book])

  // Load the openings around the current one, free the ones far away
  useEffect(() => {
    if (!glReady) return
    const current = Math.max(0, target - 1)
    const setOpening = (j: number, canvas: HTMLCanvasElement) => {
      const left = 2 * j + 1
      const right = 2 * j + 2
      textures.current.get(left)?.dispose()
      textures.current.get(right)?.dispose()
      textures.current.set(left, toTexture(pageFromOpening(canvas, 'left'), anisotropy.current))
      textures.current.set(right, toTexture(pageFromOpening(canvas, 'right'), anisotropy.current))
      applyTexture(left)
      applyTexture(right)
    }

    openings.forEach((_, j) => {
      if (Math.abs(j - current) <= KEEP_RADIUS) return
      for (const p of [2 * j + 1, 2 * j + 2]) {
        const tex = textures.current.get(p)
        if (!tex) continue
        tex.dispose()
        textures.current.delete(p)
        applyTexture(p)
      }
    })

    for (let j = Math.max(0, current - LOAD_RADIUS); j <= Math.min(openings.length - 1, current + LOAD_RADIUS); j++) {
      const opening = openings[j]
      if (textures.current.has(2 * j + 2) || loading.current.has(j)) continue
      const pieces = piecesOfOpening(opening)
      if (pieces.length === 0) {
        setOpening(j, drawOpening(opening))
        continue
      }
      loading.current.add(j)
      // The pieces of an opening load together; a failed one leaves its spot blank
      const loaded: OpeningImages = new Map()
      // Smaller files when four share a page
      const maxWidth = opening.full ? 1600 : pieces.length > 2 ? 640 : 960
      let pending = pieces.length
      pieces.forEach((piece) => {
        const img = new Image()
        img.decoding = 'async'
        img.src = getResponsiveImage(piece.image.src, { maxWidth, includeOriginal: false }).src
        const done = (ok: boolean) => {
          if (ok) loaded.set(piece, img)
          pending -= 1
          if (pending > 0) return
          loading.current.delete(j)
          // Loads finish after a page turn too: keep them, unless the book has closed
          if (!mounted.current) return
          setOpening(j, drawOpening(opening, loaded))
        }
        img.onload = () => done(true)
        img.onerror = () => done(false)
      })
    }
  }, [target, glReady, openings, applyTexture])

  // Free every GPU resource when the sketchbook closes
  const mounted = useRef(true)
  useEffect(() => {
    const texMap = textures.current
    mounted.current = true
    return () => {
      mounted.current = false
      texMap.forEach((t) => t.dispose())
      texMap.clear()
      paper.current?.dispose()
      materials.forEach((m) => {
        m.front.dispose()
        m.back.dispose()
      })
      cornerMask.dispose()
    }
  }, [materials, cornerMask])

  const open = useCallback(() => {
    setOpened(true)
    setTarget(1)
  }, [])

  const next = useCallback(() => {
    if (!state.current.opened) return open()
    const t = state.current.target
    if (t < leafCount) setTarget(t + 1)
  }, [leafCount, open])

  const prev = useCallback(() => {
    const t = state.current.target
    if (t <= 0) return
    setTarget(t - 1)
    if (t - 1 === 0) setOpened(false)
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') next()
      else if (e.key === 'ArrowLeft') prev()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [next, prev])

  // Drag to turn: the leaf follows the pointer and settles on whichever side it is closer to
  const dragStart = useRef<{ x: number; id: number } | null>(null)
  // Closed: drag to turn the book over and look at it from any side
  const spinPointer = useRef<{ x: number; y: number; t: number; id: number } | null>(null)
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!state.current.opened) {
      spinPointer.current = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId }
      state.current.spin.moved = false
      return
    }
    dragStart.current = { x: e.clientX, id: e.pointerId }
  }
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const sp = spinPointer.current
    if (sp && sp.id === e.pointerId && !state.current.opened) {
      const spin = state.current.spin
      const dx = e.clientX - sp.x
      const dy = e.clientY - sp.y
      if (!spin.moved && Math.hypot(dx, dy) < 6) return
      if (!spin.moved) e.currentTarget.setPointerCapture(e.pointerId)
      spin.moved = true
      spin.dragging = true
      const now = performance.now()
      const dt = Math.max(1, now - sp.t) / 1000
      const perPx = 0.009
      spin.y += dx * perPx
      spin.x = THREE.MathUtils.clamp(spin.x + dy * perPx, -1.3, 1.6)
      spin.vy = (dx * perPx) / dt
      spin.vx = (dy * perPx) / dt
      spinPointer.current = { x: e.clientX, y: e.clientY, t: now, id: e.pointerId }
      return
    }
    const start = dragStart.current
    if (!start || start.id !== e.pointerId) return
    const dx = e.clientX - start.x
    if (!state.current.drag && Math.abs(dx) < 8) return
    if (!state.current.drag) e.currentTarget.setPointerCapture(e.pointerId)
    const t = state.current.target
    const span = Math.min(window.innerWidth, 900) * 0.75
    if (dx < 0 && t < leafCount) {
      state.current.drag = { leaf: t, t: Math.min(1, -dx / span) }
    } else if (dx > 0 && t > 1) {
      state.current.drag = { leaf: t - 1, t: Math.max(0, 1 - dx / span) }
    } else {
      state.current.drag = null
    }
  }
  const endDrag = () => {
    if (spinPointer.current) {
      const spin = state.current.spin
      // A pause before letting go means no flick
      const sinceMove = performance.now() - spinPointer.current.t
      spinPointer.current = null
      if (spin.dragging && sinceMove > 80) {
        spin.vx = 0
        spin.vy = 0
      }
      spin.dragging = false
    }
    const drag = state.current.drag
    dragStart.current = null
    state.current.drag = null
    if (!drag) return
    const t = state.current.target
    if (drag.leaf === t && drag.t > 0.3) setTarget(t + 1)
    else if (drag.leaf === t - 1 && drag.t < 0.7) setTarget(t - 1)
  }

  // Which sketch is showing (opening j is visible when j + 1 leaves are turned)
  const currentOpening = opened && target > 0 && target < leafCount ? openings[target - 1] : null
  const visiblePages = (() => {
    if (!currentOpening) return null
    const nums = piecesOfOpening(currentOpening).map((piece) => piece.number)
    if (nums.length === 0) return null
    return nums.length === 1 ? `${nums[0]}` : `${nums[0]}–${nums[nums.length - 1]}`
  })()

  const sketchCount = images.length
  const atEnd = target === leafCount

  const deskBackground = useMemo(() => makeDeskBackground(), [])

  // Rendered on <body> so it covers the fixed hero frame, logo and sound button
  return createPortal(
    <motion.div
      className="sketchbook-overlay"
      style={deskBackground ? { backgroundImage: `radial-gradient(ellipse at 50% 45%, rgba(255,255,255,0.05), transparent 65%), url(${deskBackground})` } : undefined}
      role="dialog"
      aria-modal="true"
      aria-label={`${book.title} sketchbook`}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
    >
      <header className="sturvs-header-bar sketchbook-header">
        <div className="sturvs-brand-cluster">
          <h2 className="sturvs-brand-name">{book.title}</h2>
          <span className="sturvs-brand-dot" aria-hidden="true">·</span>
          <span className="sturvs-brand-meta">{book.tagline.toUpperCase()}</span>
        </div>
        <button type="button" className="sturvs-return-btn" onClick={onClose} aria-label="Back to Works" title="Back to Works (Esc)">
          <span className="sturvs-return-icon" aria-hidden="true">✕</span>
          <span className="sturvs-return-label">WORKS</span>
        </button>
      </header>

      <div
        className={`sketchbook-stage${opened ? ' is-open' : ''}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        <Canvas
          flat
          dpr={[1, 2]}
          camera={{ fov: 20, near: 0.1, far: 80, position: [0, 0, 6] }}
          gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
        >
          <ambientLight intensity={0.12} />
          <directionalLight position={[-2.5, 3, 4]} intensity={0.35} />
          <Book pages={pages} state={state} onOpen={open} onTexturesNeeded={onTexturesNeeded} materials={materials} />
        </Canvas>
      </div>

      {!opened ? (
        <button type="button" className="sketchbook-open-btn" onClick={open}>
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
            <path d="M3 5.5C5.5 4.5 8.5 4.5 12 6.5c3.5-2 6.5-2 9-1v13c-2.5-1-5.5-1-9 1-3.5-2-6.5-2-9-1z" />
            <path d="M12 6.5v13" />
          </svg>
          Open sketchbook
        </button>
      ) : null}
      {!opened ? (
        <p className="sketchbook-inspect-hint">Drag to turn it around</p>
      ) : (
        <>
          <button type="button" className="sketchbook-nav is-prev" onClick={prev} aria-label="Previous page">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
          </button>
          <button
            type="button"
            className="sketchbook-nav is-next"
            onClick={next}
            aria-label="Next page"
            disabled={atEnd}
          >
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
          </button>
          <div className="sketchbook-footer" aria-live="polite">
            <nav className="sketchbook-dots" aria-label="Pages">
              {openings.map((opening, j) => {
                const first = piecesOfOpening(opening)[0]
                const thumb = first ? getResponsiveImage(first.image.src, { maxWidth: 640, includeOriginal: false }).src : null
                const current = target === j + 1
                return (
                  <button
                    key={j}
                    type="button"
                    className={`sketchbook-dot${current ? ' is-current' : ''}`}
                    aria-label={`Go to page ${j + 1}`}
                    aria-current={current ? 'page' : undefined}
                    onClick={() => setTarget(j + 1)}
                  >
                    {thumb && <img src={thumb} alt="" draggable={false} decoding="async" />}
                  </button>
                )
              })}
              <button
                type="button"
                className={`sketchbook-dot is-end${target === leafCount ? ' is-current' : ''}`}
                aria-label="Go to the end"
                onClick={() => setTarget(leafCount)}
              />
            </nav>
            {visiblePages ? `${visiblePages} / ${sketchCount}` : target === leafCount ? 'The end' : `${sketchCount} ${book.title.toLowerCase()}`}
            <span className="sketchbook-hint">Drag the pages or use ← →</span>
          </div>
        </>
      )}
    </motion.div>,
    document.body
  )
}
