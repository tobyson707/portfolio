import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { BRAND_PROJECTS } from '../data/brandIdentityManifest'
import { PRODUCT_CATALOGUE_PROJECTS } from '../data/productDesignManifest'
import { STURVS_ARTWORKS } from '../data/sturvsManifest'
import { getResponsiveImage } from '../utils/responsiveImage'

/**
 * The Designs room as Tobi's desktop: folders for Branding & Identity, Product Design and STURVS sit on a
 * wallpaper with a taskbar. Folders open as draggable windows that preview the work inside; "Open" launches
 * the full page for that category on top of the desktop.
 */

export type DesignFolder = 'branding' | 'product' | 'sturvs'
type WindowId = DesignFolder | 'readme'

interface FileTile {
  key: string
  name: string
  meta?: string
  thumb: string
}

const FOLDERS: Record<DesignFolder, { name: string; blurb: string; files: () => FileTile[] }> = {
  branding: {
    name: 'Branding & Identity',
    blurb: 'Logos, identities and the systems around them.',
    files: () =>
      BRAND_PROJECTS.map((p) => ({
        key: p.id,
        name: p.title,
        meta: [p.category, p.year].filter(Boolean).join(' · '),
        thumb: p.coverImage || p.images[0]?.src || '',
      })),
  },
  product: {
    name: 'Product Design',
    blurb: 'Websites, apps and interfaces.',
    files: () =>
      PRODUCT_CATALOGUE_PROJECTS.map((p) => ({
        key: p.id,
        name: p.title,
        meta: [p.client, p.year].filter(Boolean).join(' · '),
        thumb: p.thumbnail,
      })),
  },
  sturvs: {
    name: 'STURVS',
    blurb: 'A freeform board of concepts, studies and experiments.',
    files: () =>
      STURVS_ARTWORKS.map((a) => ({
        key: a.id,
        name: a.title,
        meta: a.typeLabel || a.category,
        thumb: a.src,
      })),
  },
}
const FOLDER_IDS = Object.keys(FOLDERS) as DesignFolder[]

interface WinState {
  id: WindowId
  x: number
  y: number
  w: number
  h: number
  z: number
  minimized: boolean
  maximized: boolean
}

const TASKBAR_H = 52

function thumb(src: string, maxWidth = 640): string {
  return getResponsiveImage(src, { maxWidth, includeOriginal: false }).src
}

function windowTitle(id: WindowId): string {
  return id === 'readme' ? 'readme.txt' : FOLDERS[id].name
}

function FolderIcon({ open = false }: { open?: boolean }) {
  return (
    <svg viewBox="0 0 64 52" width="100%" height="100%" aria-hidden="true">
      <path d="M4 8a4 4 0 0 1 4-4h16l6 6h26a4 4 0 0 1 4 4v4H4z" fill="#c2431a" />
      <path
        d={open ? 'M2 20a4 4 0 0 1 4-4h54a3 3 0 0 1 3 3.6l-5 25a4 4 0 0 1-4 3.4H8a4 4 0 0 1-4-3.4z' : 'M4 16h56a4 4 0 0 1 4 4v24a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z'}
        fill="#F15723"
      />
      <path d="M8 22h48" stroke="rgba(255,255,255,0.35)" strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}

function TextIcon() {
  return (
    <svg viewBox="0 0 52 64" width="100%" height="100%" aria-hidden="true">
      <path d="M4 4h32l12 12v44H4z" fill="#ece8e2" />
      <path d="M36 4v12h12" fill="#c9c4bd" />
      <path d="M12 26h28M12 34h28M12 42h20" stroke="#8a857f" strokeWidth="3" strokeLinecap="round" />
    </svg>
  )
}

function useClock(): Date {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    // Ticks on the minute so the taskbar clock changes when a real clock would
    const tick = () => setNow(new Date())
    let interval: number | undefined
    const first = window.setTimeout(() => {
      tick()
      interval = window.setInterval(tick, 60_000)
    }, 60_000 - (Date.now() % 60_000))
    return () => {
      window.clearTimeout(first)
      window.clearInterval(interval)
    }
  }, [])
  return now
}

function isNarrow(): boolean {
  return typeof window !== 'undefined' && window.innerWidth < 720
}

/* ------------------------------------------------------------------ window */

function DesktopWindow({
  win,
  active,
  onFocus,
  onMove,
  onClose,
  onMinimize,
  onToggleMax,
  children,
}: {
  win: WinState
  active: boolean
  onFocus: () => void
  onMove: (x: number, y: number) => void
  onClose: () => void
  onMinimize: () => void
  onToggleMax: () => void
  children: ReactNode
}) {
  const reduced = useReducedMotion()
  const drag = useRef<{ dx: number; dy: number; id: number } | null>(null)

  const onTitleDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return
    onFocus()
    if (win.maximized) return
    drag.current = { dx: e.clientX - win.x, dy: e.clientY - win.y, id: e.pointerId }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const onTitleMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    // Keep the title bar reachable: it can't leave the top, and at least 80px stays on screen sideways
    const x = Math.min(window.innerWidth - 80, Math.max(80 - win.w, e.clientX - d.dx))
    const y = Math.min(window.innerHeight - TASKBAR_H - 40, Math.max(0, e.clientY - d.dy))
    onMove(x, y)
  }
  const endDrag = () => {
    drag.current = null
  }

  const style = win.maximized
    ? { left: 0, top: 0, width: '100%', height: `calc(100% - ${TASKBAR_H}px)`, zIndex: win.z }
    : { left: win.x, top: win.y, width: win.w, height: win.h, zIndex: win.z }

  return (
    <motion.section
      className={`dt-window${active ? ' is-active' : ''}${win.maximized ? ' is-max' : ''}`}
      style={{ ...style, display: win.minimized ? 'none' : undefined }}
      aria-label={windowTitle(win.id)}
      onPointerDown={onFocus}
      initial={reduced ? false : { opacity: 0, scale: 0.92, y: 16 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.94, y: 10 }}
      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
    >
      <div
        className="dt-titlebar"
        onPointerDown={onTitleDown}
        onPointerMove={onTitleMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onDoubleClick={(e) => {
          if (!(e.target as HTMLElement).closest('button')) onToggleMax()
        }}
      >
        <span className="dt-titlebar-icon">{win.id === 'readme' ? <TextIcon /> : <FolderIcon open />}</span>
        <span className="dt-titlebar-text">{windowTitle(win.id)}</span>
        <div className="dt-titlebar-btns">
          <button type="button" aria-label="Minimize" onClick={onMinimize}>
            <svg viewBox="0 0 12 12" aria-hidden="true">
              <path d="M2 6h8" />
            </svg>
          </button>
          <button type="button" aria-label={win.maximized ? 'Restore' : 'Maximize'} onClick={onToggleMax} className="dt-btn-max">
            <svg viewBox="0 0 12 12" aria-hidden="true">
              {win.maximized ? <path d="M3.5 4.5h5v5h-5zM5 4.5V3h4.5v4.5H8.5" /> : <path d="M2.5 2.5h7v7h-7z" />}
            </svg>
          </button>
          <button type="button" aria-label="Close" onClick={onClose} className="dt-btn-close">
            <svg viewBox="0 0 12 12" aria-hidden="true">
              <path d="M3 3l6 6M9 3l-6 6" />
            </svg>
          </button>
        </div>
      </div>
      <div className="dt-window-body">{children}</div>
    </motion.section>
  )
}

function FolderView({
  folder,
  onNavigate,
  onLaunch,
}: {
  folder: DesignFolder
  onNavigate: (f: DesignFolder) => void
  onLaunch: (f: DesignFolder) => void
}) {
  const files = useMemo(() => FOLDERS[folder].files(), [folder])
  return (
    <div className="dt-explorer">
      <div className="dt-explorer-bar">
        <span className="dt-path">
          Designs <span aria-hidden="true">›</span> {FOLDERS[folder].name}
        </span>
        <button type="button" className="dt-launch" onClick={() => onLaunch(folder)}>
          Open {FOLDERS[folder].name}
          <span aria-hidden="true"> ↗</span>
        </button>
      </div>
      <div className="dt-explorer-main">
        <nav className="dt-explorer-nav" aria-label="Folders">
          {FOLDER_IDS.map((f) => (
            <button key={f} type="button" className={f === folder ? 'is-current' : ''} onClick={() => onNavigate(f)}>
              <span className="dt-nav-icon">
                <FolderIcon />
              </span>
              {FOLDERS[f].name}
            </button>
          ))}
        </nav>
        <div className="dt-files">
          <p className="dt-files-blurb">{FOLDERS[folder].blurb}</p>
          <ul className="dt-file-grid">
            {files.map((file) => (
              <li key={file.key}>
                <button
                  type="button"
                  className="dt-file"
                  onClick={() => onLaunch(folder)}
                  title={`${file.name}: open ${FOLDERS[folder].name}`}
                >
                  <span className="dt-file-thumb">
                    {file.thumb && <img src={thumb(file.thumb)} alt="" loading="lazy" decoding="async" draggable={false} />}
                  </span>
                  <span className="dt-file-name">{file.name}</span>
                  {file.meta && <span className="dt-file-meta">{file.meta}</span>}
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <div className="dt-statusbar">
        {files.length} {files.length === 1 ? 'item' : 'items'}
      </div>
    </div>
  )
}

function Readme() {
  return (
    <div className="dt-notepad">
      <p>Hey, welcome to my desktop.</p>
      <p>
        Everything I design lives in these folders: brand identities, product design, and STURVS, my freeform board of concepts and
        experiments.
      </p>
      <p>Click a folder to look inside, then click any piece (or Open) for the full thing.</p>
      <p>— Tobi XP</p>
    </div>
  )
}

/* ----------------------------------------------------------------- desktop */

const DESKTOP_ICONS: Array<{ id: WindowId; label: string }> = [
  { id: 'branding', label: 'Branding & Identity' },
  { id: 'product', label: 'Product Design' },
  { id: 'sturvs', label: 'STURVS' },
  { id: 'readme', label: 'readme.txt' },
]

export default function DesignsDesktop({
  covered,
  onLaunch,
  onClose,
}: {
  /** A design page is open on top: the desktop ignores keys meanwhile */
  covered: boolean
  onLaunch: (folder: DesignFolder) => void
  onClose: () => void
}) {
  const reduced = useReducedMotion()
  const now = useClock()
  const [booted, setBooted] = useState(Boolean(reduced))
  const [windows, setWindows] = useState<WinState[]>([])
  const [selectedIcon, setSelectedIcon] = useState<WindowId | null>(null)
  const [startOpen, setStartOpen] = useState(false)
  const zTop = useRef(10)

  const topId = useMemo(() => {
    const visible = windows.filter((w) => !w.minimized)
    return visible.length ? visible.reduce((a, b) => (b.z > a.z ? b : a)).id : null
  }, [windows])

  const focus = useCallback((id: WindowId) => {
    zTop.current += 1
    const z = zTop.current
    setWindows((ws) => ws.map((w) => (w.id === id ? { ...w, z, minimized: false } : w)))
  }, [])

  const openWindow = useCallback(
    (id: WindowId) => {
      setStartOpen(false)
      setWindows((ws) => {
        zTop.current += 1
        const z = zTop.current
        if (ws.some((w) => w.id === id)) return ws.map((w) => (w.id === id ? { ...w, z, minimized: false } : w))
        const vw = window.innerWidth
        const vh = window.innerHeight - TASKBAR_H
        const narrow = isNarrow()
        const readme = id === 'readme'
        const w = readme ? Math.min(380, vw - 32) : Math.min(860, vw - 180)
        const h = readme ? 300 : Math.min(560, vh - 100)
        const n = ws.length
        const x = readme ? vw - w - 48 : Math.max(150, Math.round((vw - w) / 2) - 60 + n * 28)
        const y = readme ? 70 : Math.max(24, Math.round((vh - h) / 2) - 30 + n * 26)
        return [...ws, { id, x, y, w, h, z, minimized: false, maximized: narrow && !readme }]
      })
    },
    []
  )

  const closeWindow = (id: WindowId) => setWindows((ws) => ws.filter((w) => w.id !== id))
  const patch = (id: WindowId, change: Partial<WinState>) => setWindows((ws) => ws.map((w) => (w.id === id ? { ...w, ...change } : w)))

  // A quick boot, then the readme greets the visitor
  useEffect(() => {
    if (booted) return
    const id = window.setTimeout(() => setBooted(true), 900)
    return () => window.clearTimeout(id)
  }, [booted])
  useEffect(() => {
    if (booted) openWindow('readme')
  }, [booted, openWindow])

  useEffect(() => {
    if (covered) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (startOpen) setStartOpen(false)
      else onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [covered, startOpen, onClose])

  // One click opens, as most visitors expect on a website; the icon stays highlighted like a real desktop
  const iconProps = (id: WindowId) => ({
    onClick: () => {
      setSelectedIcon(id)
      openWindow(id)
    },
  })

  const time = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  const date = now.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' })

  return createPortal(
    <motion.div
      className="dt-root"
      role="dialog"
      aria-modal="true"
      aria-label="Designs desktop"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3 }}
    >
      <div className="dt-wallpaper" aria-hidden="true">
        <span className="dt-orb dt-orb--a" />
        <span className="dt-orb dt-orb--b" />
        <span className="dt-orb dt-orb--c" />
        <span className="dt-wallpaper-mark">XP</span>
      </div>

      <AnimatePresence>
        {!booted && (
          <motion.div className="dt-boot" key="boot" exit={{ opacity: 0 }} transition={{ duration: 0.35 }}>
            <span className="dt-boot-logo">XP</span>
            <span className="dt-boot-bar">
              <span />
            </span>
          </motion.div>
        )}
      </AnimatePresence>

      <div
        className="dt-desktop"
        onPointerDown={(e) => {
          if (e.target === e.currentTarget) {
            setSelectedIcon(null)
            setStartOpen(false)
          }
        }}
      >
        <ul className="dt-icons" aria-label="Desktop">
          {DESKTOP_ICONS.map((icon) => (
            <li key={icon.id}>
              <button type="button" className={`dt-icon${selectedIcon === icon.id ? ' is-selected' : ''}`} {...iconProps(icon.id)}>
                <span className="dt-icon-img">{icon.id === 'readme' ? <TextIcon /> : <FolderIcon />}</span>
                <span className="dt-icon-label">{icon.label}</span>
              </button>
            </li>
          ))}
        </ul>

        <AnimatePresence>
          {windows.map((win) => (
            <DesktopWindow
              key={win.id}
              win={win}
              active={topId === win.id}
              onFocus={() => {
                if (topId !== win.id) focus(win.id)
              }}
              onMove={(x, y) => patch(win.id, { x, y })}
              onClose={() => closeWindow(win.id)}
              onMinimize={() => patch(win.id, { minimized: true })}
              onToggleMax={() => patch(win.id, { maximized: !win.maximized })}
            >
              {win.id === 'readme' ? <Readme /> : <FolderView folder={win.id} onNavigate={(f) => openWindow(f)} onLaunch={onLaunch} />}
            </DesktopWindow>
          ))}
        </AnimatePresence>
      </div>

      <AnimatePresence>
        {startOpen && (
          <motion.div
            className="dt-start-menu"
            key="start"
            initial={reduced ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.18 }}
          >
            <div className="dt-start-user">
              <span className="dt-start-avatar">XP</span>
              <span>
                <strong>Tobi XP</strong>
                <small>Illustrator &amp; designer</small>
              </span>
            </div>
            <p className="dt-start-heading">Folders</p>
            {FOLDER_IDS.map((f) => (
              <button key={f} type="button" className="dt-start-item" onClick={() => openWindow(f)}>
                <span className="dt-nav-icon">
                  <FolderIcon />
                </span>
                {FOLDERS[f].name}
              </button>
            ))}
            <button type="button" className="dt-start-item" onClick={() => openWindow('readme')}>
              <span className="dt-nav-icon">
                <TextIcon />
              </span>
              readme.txt
            </button>
            <div className="dt-start-foot">
              <button type="button" className="dt-shutdown" onClick={onClose}>
                <svg viewBox="0 0 16 16" aria-hidden="true">
                  <path d="M8 1.5v6M4.4 3.8a5.5 5.5 0 1 0 7.2 0" />
                </svg>
                Shut down (back to Works)
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <footer className="dt-taskbar">
        <button
          type="button"
          className={`dt-start${startOpen ? ' is-open' : ''}`}
          aria-label="Start"
          aria-expanded={startOpen}
          onClick={() => setStartOpen((o) => !o)}
        >
          XP
        </button>
        <div className="dt-tasks">
          {windows.map((win) => (
            <button
              key={win.id}
              type="button"
              className={`dt-task${topId === win.id ? ' is-active' : ''}${win.minimized ? ' is-min' : ''}`}
              onClick={() => {
                if (topId === win.id) patch(win.id, { minimized: true })
                else focus(win.id)
              }}
            >
              <span className="dt-nav-icon">{win.id === 'readme' ? <TextIcon /> : <FolderIcon />}</span>
              <span className="dt-task-label">{windowTitle(win.id)}</span>
            </button>
          ))}
        </div>
        <button type="button" className="dt-exit" onClick={onClose} aria-label="Back to Works" title="Back to Works (Esc)">
          ✕ <span>WORKS</span>
        </button>
        <div className="dt-clock" aria-label={`${time}, ${date}`}>
          <span>{time}</span>
          <span>{date}</span>
        </div>
      </footer>
    </motion.div>,
    document.body
  )
}
