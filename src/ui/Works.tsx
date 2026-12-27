import { useEffect, useRef, useState, useCallback, type Ref } from 'react'
import { motion, AnimatePresence, useScroll, useTransform, useMotionValueEvent } from 'framer-motion'
import { WORKS, assetUrl, type WorkListItem, type WorkSection, type WorksLang } from '../data/works'
import {
  getCategoryImages,
  allIllustrationImages,
  illustrationGallery,
  reportMissingImage,
  type IllustrationImage,
} from '../data/worksManifest'
import ImageViewer from './ImageViewer'
import ResponsiveImg from './ResponsiveImg'
import ErrorBoundary from './ErrorBoundary'
import Contact from './Contact'
import BrandingGallery from './BrandingGallery'
import ProductDesignView from './ProductDesignView'
import SturvsCanvas from './SturvsCanvas'
import Sketchbook, { type BookCategory } from './Sketchbook'
import IllustrationsRoom from './IllustrationsRoom'
import DesignsDesktop, { type DesignFolder } from './DesignsDesktop'
import { CategoryList, CategoryRow, FloatingCategoryCard } from './CategoryList'
import {
  type CategoryPersonality,
  getCategoryPersonality,
} from '../data/categoryPersonality'
import { SITE_CONTENT } from '../data/siteContent'
import { scrollToContact, scrollToWorks } from '../utils/scroll'
import { useContentStore } from '../services/contentStore'
import { trackWorkView } from '../services/analytics'
import { isMobileDevice } from '../utils/device'
import { useStore } from '../store'
import { useModalLock } from '../hooks/useModalLock'


// Grid tiles use small pre-generated thumbnails (scripts/generate-thumbs.mjs);
// the full-resolution file is only loaded in the ImageViewer.
function toThumbSrc(src: string): string {
  if (!src.startsWith('/images/works/')) return src
  return src.replace('/images/works/', '/images/works-thumbs/').replace(/\.(png|jpe?g|avif|webp)$/i, '.webp')
}

const EASE = [0.22, 1, 0.36, 1]

// Overlays opened on top of a Works detail; Escape must close these before the detail itself
// (the sketchbook editor counts: Esc there must not throw away unsaved edits)
const NESTED_OVERLAY_SELECTOR = '.wk-viewer-root, .product-detail-modal-root, .sturvs-artwork-viewer, .sb-editor'

// 一张全高板块卡：左侧分类信息，右侧配图，下方紧跟作品清单
type Room = 'illustrations' | 'designs'

/** Full experience: each half of Works is one big door into its room */
function SectionDoor({ section, onEnter, innerRef }: { section: WorkSection; onEnter: (room: Room) => void; innerRef?: Ref<HTMLDivElement> }) {
  const room: Room = section.id === 'ad' || section.no === '01' || section.title?.toUpperCase().includes('ILLUSTRATION') ? 'illustrations' : 'designs'
  const cover = room === 'illustrations' ? '/images/works/Illustrations/Illustrations.webp' : '/images/works/Illustrations/designs.webp'
  const [coverError, setCoverError] = useState(false)
  const contents = (section.items ?? []).map((item) => item.name)
  return (
    <div className="wk-card wk-door-card" ref={innerRef}>
      <button
        type="button"
        className={`wk-door wk-door--${room}`}
        onClick={() => onEnter(room)}
        aria-label={room === 'illustrations' ? 'Open the illustrations sketchbooks' : 'Open the designs desktop'}
      >
        <span className="wk-door-head">
          <span className="wk-card-no">{section.no}</span>
          <span className="wk-door-title">{section.title}</span>
          <span className="wk-card-tagline">{section.tagline}</span>
        </span>
        <span className="wk-door-media">
          {!coverError && (
            <ResponsiveImg
              src={cover}
              sizes="(max-width: 900px) 90vw, 45vw"
              maxWidth={isMobileDevice() ? 960 : 1600}
              alt=""
              loading="lazy"
              decoding="async"
              draggable={false}
              onError={() => setCoverError(true)}
            />
          )}
          <span className="wk-door-cta">
            {room === 'illustrations' ? 'Open the sketchbooks' : 'Boot up the desktop'}
            <span aria-hidden="true">→</span>
          </span>
        </span>
        {contents.length > 0 && (
          <span className="wk-door-contents">
            {contents.map((name) => (
              <span key={name}>{name}</span>
            ))}
          </span>
        )}
      </button>
    </div>
  )
}

function SectionCard({
  section,
  data,
  onOpen,
  onHoverItem,
  innerRef,
}: {
  section: WorkSection
  data: WorksLang
  onOpen: (item: WorkListItem) => void
  onHoverItem: (item: WorkListItem | null) => void
  innerRef?: Ref<HTMLDivElement>
}) {
  const isIllustrations =
    section.id === 'ad' ||
    section.no === '01' ||
    section.title?.toUpperCase().includes('ILLUSTRATION')

  const isDesigns =
    section.id === 'maker' ||
    section.no === '02' ||
    section.title?.toUpperCase().includes('DESIGN')

  const [coverError, setCoverError] = useState(false)
  const cover = isIllustrations
    ? '/images/works/Illustrations/Illustrations.webp'
    : isDesigns
    ? '/images/works/Illustrations/designs.webp'
    : section.cover
    ? assetUrl(section.cover)
    : undefined
  const altText = isIllustrations ? 'Illustration portfolio preview' : `${section.title} cover`

  return (
    <div className="wk-card" ref={innerRef}>
      <div className="wk-card-header">
        <div className="wk-card-head">
          <span className="wk-card-no">{section.no}</span>
          <h3 className="wk-card-title">{section.title}</h3>
          <span className="wk-card-tagline">{section.tagline}</span>
        </div>
        <div
          className="wk-card-cover"
          onClick={() => {
            if (isIllustrations) {
              onOpen({
                name: 'All Illustrations',
                slug: 'all',
                meta: `${allIllustrationImages.length} works`,
                categoryId: 'ad',
              } as WorkListItem)
            } else if (section.items && section.items.length > 0) {
              onOpen(section.items[0])
            }
          }}
          role="button"
          tabIndex={0}
          style={{ cursor: 'pointer' }}
          aria-label={`Explore ${section.title}`}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              if (isIllustrations) {
                onOpen({
                  name: 'All Illustrations',
                  slug: 'all',
                  meta: `${allIllustrationImages.length} works`,
                  categoryId: 'ad',
                } as WorkListItem)
              } else if (section.items && section.items.length > 0) {
                onOpen(section.items[0])
              }
            }
          }}
        >
          {cover && !coverError ? (
            <ResponsiveImg
              src={cover}
              sizes="(max-width: 1150px) 26vw, 300px"
              maxWidth={isMobileDevice() ? 640 : 960}
              alt={altText}
              loading="lazy"
              decoding="async"
              draggable={false}
              onError={() => setCoverError(true)}
            />
          ) : (
            <div className="wk-card-cover-ph" aria-hidden="true">
              {!isDesigns && <span className="wk-card-cover-no">{section.no}</span>}
            </div>
          )}
        </div>
      </div>
      <SectionWorks
        section={section}
        data={data}
        onOpen={onOpen}
        onHoverItem={onHoverItem}
      />
    </div>
  )
}

// 板块内的作品清单（items 扁平 / groups 分组 / awards · footer 底部小字）
function SectionWorks({
  section,
  data,
  onOpen,
  onHoverItem,
}: {
  section: WorkSection
  data: WorksLang
  onOpen: (item: WorkListItem) => void
  onHoverItem: (item: WorkListItem | null) => void
}) {
  const isComingSoon = section.isComingSoon || (!section.items?.length && !section.groups?.length)
  const isIllustrations =
    section.id === 'ad' ||
    section.no === '01' ||
    (section.title ? section.title.toUpperCase().includes('ILLUSTRATION') : false)
  const isDesigns = section.id === 'maker' || (section.title ? section.title.toUpperCase().includes('DESIGN') : false)

  if (isComingSoon || (isDesigns && (!section.items || section.items.length === 0))) {
    const rawMsg = section.comingSoonMessage || 'PATIENCE!\nSTILL WORKING ON THIS SECTION...'
    return (
      <div className="wk-card-body">
        <div className="wk-coming-soon">
          <p className="wk-coming-soon-text">
            {rawMsg}
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="wk-card-body">
      {section.items && (
        <CategoryList
          items={section.items}
          onOpen={onOpen}
          onHover={onHoverItem}
        />
      )}

      {section.groups &&
        section.groups.map((g, gi) => (
          <div key={gi} className="wk-sub">
            <div className="wk-sub-head">{g.heading}</div>
            <ul className="wk-cat-list" role="list">
              {g.items.map((it, i) => (
                <CategoryRow
                  key={i}
                  item={{ name: it }}
                  onOpen={onOpen}
                  onHover={onHoverItem}
                />
              ))}
            </ul>
          </div>
        ))}

      {((section.awards?.length ?? 0) > 0 ||
        (!isIllustrations && (section.tools?.length ?? 0) > 0) ||
        Boolean(section.footer)) && (
        <div className="wk-foot">
          {section.awards && section.awards.length > 0 && (
            <p className="wk-foot-line">
              <span className="wk-foot-label">{data.awardsLabel}</span>
              <span className="wk-foot-val accent">{section.awards.join('  ·  ')}</span>
            </p>
          )}
          {!isIllustrations && section.tools && section.tools.length > 0 && (
            <p className="wk-foot-line">
              <span className="wk-foot-label">TOOLS</span>
              <span className="wk-foot-val accent">{section.tools.join('  ·  ')}</span>
            </p>
          )}
          {section.footer && <p className="wk-foot-line">{section.footer}</p>}
        </div>
      )}
    </div>
  )
}

const SUBCATEGORY_CLOSING_NOTES: Record<string, string> = {
  paintings: 'That’s all the paint for now. Or is it?',
  sketches: 'A few rough ideas made it out of my head.',
  studies: 'Still figuring things out. That’s the fun part.',
}

function WorkDetail({
  item,
  data,
  onClose,
}: {
  item: WorkListItem
  data: WorksLang
  onClose: () => void
}) {
  const [selectedImageIndex, setSelectedImageIndex] = useState<number | null>(null)

  const isIllustrationSection =
    ['paintings', 'sketches', 'studies', 'illustrations', 'all', 'all illustrations', 'all works'].includes(
      (item.slug || item.name || '').toLowerCase().trim()
    ) ||
    item.categoryId === 'ad' ||
    (item as any).workGroupId === 'wg-paint' ||
    (item as any).workGroupId === 'wg-sketch' ||
    (item as any).workGroupId === 'wg-studies'

  const initialCat = (() => {
    const norm = (item.slug || item.name || '').toLowerCase().trim()
    if (norm === 'paintings' || norm === 'painting') return 'paintings'
    if (norm === 'sketches' || norm === 'sketch') return 'sketches'
    if (norm === 'studies' || norm === 'study') return 'studies'
    return 'all'
  })()

  const [activeCategory, setActiveCategory] = useState<string>(initialCat)

  useEffect(() => {
    const catName =
      activeCategory === 'sketches'
        ? 'SKETCHES'
        : activeCategory === 'studies'
        ? 'STUDIES'
        : 'PAINTINGS'
    useStore.getState().setSelectedCategory(catName)
  }, [activeCategory])

  const CATEGORY_TABS = [
    { id: 'all', label: 'All', count: allIllustrationImages.length },
    { id: 'paintings', label: 'Paintings', count: illustrationGallery.paintings.length },
    { id: 'sketches', label: 'Sketches', count: illustrationGallery.sketches.length },
    { id: 'studies', label: 'Studies', count: illustrationGallery.studies.length },
  ]

  const fallbackImages: IllustrationImage[] = (item.gallery || []).map((g, idx) => ({
    id: `${item.slug || 'work'}-${idx}`,
    src: g.image,
    title: g.title,
    category: (item.name as any) || 'Paintings',
  }))

  const manifestImages = isIllustrationSection
    ? getCategoryImages(activeCategory)
    : getCategoryImages(item.name || item.slug || '')

  const images: IllustrationImage[] =
    manifestImages.length > 0
      ? manifestImages
      : isIllustrationSection && activeCategory === 'studies'
      ? []
      : fallbackImages

  const isViewerOpen = selectedImageIndex !== null
  const closingNote = isIllustrationSection ? SUBCATEGORY_CLOSING_NOTES[activeCategory] || null : null

  // On memory-constrained mobile devices, progressively load images in batches of 24 to prevent WebKit memory exhaustion
  const isMobile = isMobileDevice()
  const [visibleCount, setVisibleCount] = useState(() => (isMobile ? 24 : 1000))

  useEffect(() => {
    setVisibleCount(isMobile ? 24 : 1000)
  }, [activeCategory, isMobile])

  const displayedImages = isMobile ? images.slice(0, visibleCount) : images
  const hasMoreImages = isMobile && visibleCount < images.length

  return (
    <>
      <motion.div
        className="wk-detail-backdrop"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.3 }}
        onClick={onClose}
      />
      <motion.div
        className="wk-detail"
        role="dialog"
        aria-modal="true"
        aria-labelledby="wk-detail-title"
        initial={{ opacity: 0, scale: 0.985, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.99, y: 6 }}
        transition={{ duration: 0.42, ease: EASE }}
      >
        <button className="wk-detail-close" onClick={onClose} aria-label={data.closeLabel}>
          ✕
        </button>

        <article className="wk-detail-article">
          <header className="wk-detail-head">
            <h3 id="wk-detail-title" className="wk-detail-title">
              {isIllustrationSection
                ? activeCategory === 'all'
                  ? 'All Illustrations'
                  : activeCategory.charAt(0).toUpperCase() + activeCategory.slice(1)
                : item.name}
            </h3>
            {!isIllustrationSection && item.meta && (
              <div className="wk-detail-sub">{item.meta}</div>
            )}

            {isIllustrationSection && (
              <div className="wk-detail-filter-bar" role="tablist" aria-label="Illustration Categories">
                {CATEGORY_TABS.map((tab) => {
                  const isActive = activeCategory === tab.id
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      className={`wk-detail-filter-btn ${isActive ? 'is-active' : ''}`}
                      onClick={() => {
                        setActiveCategory(tab.id)
                        setSelectedImageIndex(null)
                      }}
                    >
                      <span className="wk-filter-name">{tab.label}</span>
                    </button>
                  )
                })}
              </div>
            )}
          </header>

          {/* Pinterest-style dynamic masonry gallery */}
          {displayedImages.length > 0 ? (
            <>
              <div className="wk-masonry-gallery">
                {displayedImages.map((image, idx) => (
                  <button
                    className="wk-masonry-tile"
                    key={image.id || image.src}
                    type="button"
                    aria-label="View artwork"
                    onClick={() => setSelectedImageIndex(idx)}
                    onContextMenu={(event) => event.preventDefault()}
                  >
                    <div
                      className="wk-masonry-media"
                      style={{
                        aspectRatio:
                          image.width && image.height ? `${image.width} / ${image.height}` : undefined,
                      }}
                    >
                      <img
                        src={encodeURI(toThumbSrc(image.src))}
                        alt=""
                        className="wk-masonry-img"
                        decoding="async"
                        draggable={false}
                        loading="lazy"
                        onError={(event) => {
                          const img = event.currentTarget
                          const full = encodeURI(image.src)
                          // Thumbnail missing: fall back to the original file once
                          if (!img.dataset.fallback && img.getAttribute('src') !== full) {
                            img.dataset.fallback = '1'
                            img.src = full
                            return
                          }
                          reportMissingImage(image.src, image.category || item.name || 'Gallery')
                        }}
                      />
                    </div>
                  </button>
                ))}
              </div>

              {hasMoreImages && (
                <div style={{ display: 'flex', justifyContent: 'center', margin: '2rem 0' }}>
                  <button
                    type="button"
                    className="wk-detail-filter-btn"
                    style={{ padding: '10px 24px', fontSize: '0.85rem', cursor: 'pointer' }}
                    onClick={() => setVisibleCount((prev) => prev + 24)}
                  >
                    <span className="wk-filter-name">
                      LOAD MORE WORKS ({images.length - visibleCount} REMAINING)
                    </span>
                  </button>
                </div>
              )}
            </>
          ) : (
            <div className="wk-masonry-empty">
              <p className="wk-masonry-empty-text">No works currently published in this category.</p>
            </div>
          )}

          {closingNote && (
            <div className="wk-category-closing">
              <p className="wk-category-closing-text">{closingNote}</p>
            </div>
          )}
        </article>
      </motion.div>

      {/* Focused, minimal image viewer with dark overlay */}
      <ImageViewer
        images={images}
        currentIndex={selectedImageIndex ?? 0}
        isOpen={isViewerOpen}
        onClose={() => setSelectedImageIndex(null)}
        onNavigate={(nextIdx) => setSelectedImageIndex(nextIdx)}
      />
    </>
  )
}

function getCategoryNameFromItem(item: WorkListItem | null): string | null {
  if (!item) return null
  const slug = (item.slug || '').toLowerCase().trim()
  const name = (item.name || '').trim()
  const id = ((item as any).id || '').toLowerCase().trim()

  if (slug === 'paintings' || name.toLowerCase() === 'paintings' || (item as any).workGroupId === 'wg-paint') {
    return 'PAINTINGS'
  }
  if (slug === 'sketches' || name.toLowerCase() === 'sketches' || (item as any).workGroupId === 'wg-sketch') {
    return 'SKETCHES'
  }
  if (slug === 'studies' || name.toLowerCase() === 'studies' || (item as any).workGroupId === 'wg-studies') {
    return 'STUDIES'
  }
  if (
    slug === 'branding-identity' ||
    id === 'maker-branding' ||
    name.toLowerCase().includes('branding')
  ) {
    return 'BRANDING & IDENTITY'
  }
  if (
    slug === 'product-design' ||
    id === 'maker-product' ||
    name.toLowerCase().includes('product')
  ) {
    return 'PRODUCT DESIGN'
  }
  if (
    slug === 'sturvs' ||
    id === 'maker-sturvs' ||
    name.toLowerCase().includes('sturvs')
  ) {
    return 'STURVS'
  }
  if (slug === 'all' || name.toLowerCase().includes('illustration')) {
    return 'PAINTINGS'
  }
  return name.toUpperCase()
}

export default function Works({
  lang,
  innerRef,
  variant = 'full',
}: {
  lang: 'en'
  innerRef: Ref<HTMLElement>
  /** 'quick': every category card is laid out at once in a grid (no pinned horizontal slide) */
  variant?: 'full' | 'quick'
}) {
  const quick = variant === 'quick'
  const data = WORKS[lang]
  const dynamicSections = useContentStore((s) => s.getPublicSections())
  const siteContent = useContentStore((s) => s.site)
  const worksConfig = siteContent.worksConfig || {}

  const resolvedData: typeof data = {
    ...data,
    title: worksConfig.title || data.title,
    closeLabel: worksConfig.closeLabel || data.closeLabel,
    openLabel: worksConfig.openLabel || data.openLabel,
    hint: worksConfig.hint || data.hint,
    awardsLabel: worksConfig.awardsLabel || data.awardsLabel,
    visitLabel: worksConfig.visitLabel || data.visitLabel,
    detailPlaceholder: worksConfig.detailPlaceholder || data.detailPlaceholder,
    phImageLabel: worksConfig.phImageLabel || data.phImageLabel,
    phButtonLabel: worksConfig.phButtonLabel || data.phButtonLabel,
  }

  const sections = dynamicSections.length > 0 ? dynamicSections : resolvedData.sections
  const count = sections.length

  const [active, setActive] = useState<WorkListItem | null>(null) // 当前打开详情的作品 item
  // Full experience: the room (Illustrations desk or Designs desktop) that details open on top of
  const [room, setRoom] = useState<Room | null>(null)
  const roomRef = useRef(room)
  roomRef.current = room

  // 竖滚 pin 转横移：测量整排卡片的实际可横移距离（px），竖滚进度 → 横移
  const galleryRef = useRef<HTMLDivElement>(null)
  const trackRef = useRef<HTMLDivElement>(null)
  const firstCardRef = useRef<HTMLDivElement>(null)
  const { scrollYProgress } = useScroll({
    target: galleryRef,
    offset: ['start start', 'end end'],
  })

  // track 实际宽度 - 视口宽 = 需要横移的距离；随尺寸/语言变化重测
  const [scrollRange, setScrollRange] = useState(0)
  useEffect(() => {
    const el = trackRef.current
    if (!el) return
    const measure = () => {
      setScrollRange(Math.max(0, el.scrollWidth - window.innerWidth))
    }
    let cancelled = false
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    window.addEventListener('resize', measure)
    if (document.fonts) {
      document.fonts.ready.then(() => {
        if (!cancelled) measure()
      })
    }
    return () => {
      cancelled = true
      ro.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [count, lang])

  // Listen for hash navigation e.g. #contact or #works
  useEffect(() => {
    const handleHash = () => {
      if (window.location.hash === '#contact') {
        scrollToContact()
      } else if (window.location.hash === '#works') {
        scrollToWorks()
      }
    }
    window.addEventListener('hashchange', handleHash)
    let initialTimer: number | undefined
    if (window.location.hash === '#contact' || window.location.hash === '#works') {
      initialTimer = window.setTimeout(handleHash, 400)
    }
    return () => {
      window.clearTimeout(initialTimer)
      window.removeEventListener('hashchange', handleHash)
    }
  }, [])

  // px 数值插值（比 vw 字符串更顺）；竖滚行程与横移 1:1
  const x = useTransform(scrollYProgress, [0, 1], [0, -scrollRange])
  
  // Works horizontal scroll cue: remains fully visible while project cards are outside the viewport,
  // and smoothly fades out (300-500ms) only when the first project card begins meaningfully entering the visible viewport
  const [isFirstCardEntering, setIsFirstCardEntering] = useState(false)
  const isFirstCardEnteringRef = useRef(false)

  const checkCardIntersection = useCallback(() => {
    if (!firstCardRef.current) return
    const rect = firstCardRef.current.getBoundingClientRect()
    const viewportWidth = window.innerWidth || document.documentElement.clientWidth || 1000

    // Measure how much of the first project card has entered from the right edge into the visible viewport
    const visibleWidth = viewportWidth - rect.left

    // Enter threshold: starts fading as soon as a small, meaningful portion (~24px) of the card enters
    // Re-entry threshold: returns to visible if the card slides back out beyond the viewport edge (< 10px)
    if (!isFirstCardEnteringRef.current && visibleWidth >= 24) {
      isFirstCardEnteringRef.current = true
      setIsFirstCardEntering(true)
    } else if (isFirstCardEnteringRef.current && visibleWidth < 10) {
      isFirstCardEnteringRef.current = false
      setIsFirstCardEntering(false)
    }
  }, [])

  // Measure only after Framer Motion has written the track's new translateX to the DOM.
  // Scroll / progress events fire before that write, so measuring synchronously read the card's
  // previous position: after a jump (nav link, hash, fling) with no follow-up scroll event the cue
  // stayed visible with pointer-events enabled and swallowed taps on the project rows beneath it.
  // A coalesced double rAF lands after the motion frame that applies the transform.
  const cueCheckRafRef = useRef<number | null>(null)
  const scheduleCardCheck = useCallback(() => {
    if (cueCheckRafRef.current !== null) return
    cueCheckRafRef.current = requestAnimationFrame(() => {
      cueCheckRafRef.current = requestAnimationFrame(() => {
        cueCheckRafRef.current = null
        checkCardIntersection()
      })
    })
  }, [checkCardIntersection])

  useMotionValueEvent(scrollYProgress, 'change', scheduleCardCheck)

  useEffect(() => {
    checkCardIntersection()
    scheduleCardCheck()
    window.addEventListener('scroll', scheduleCardCheck, { passive: true })
    window.addEventListener('resize', scheduleCardCheck)
    return () => {
      if (cueCheckRafRef.current !== null) {
        cancelAnimationFrame(cueCheckRafRef.current)
        cueCheckRafRef.current = null
      }
      window.removeEventListener('scroll', scheduleCardCheck)
      window.removeEventListener('resize', scheduleCardCheck)
    }
  }, [checkCardIntersection, scheduleCardCheck])

  // WORKS title fades out progressively as user scrolls toward Contact
  const worksTitleOpacity = useTransform(scrollYProgress, [0.75, 0.96], [1, 0])

  // 详情打开时锁滚动 + 隐藏全局浮动控件 (如 Back to Top 和 Navigation Menu)：ref-counted modal lock
  useModalLock(Boolean(active || room))

  // With a room open and nothing on top of it, Back leaves the room
  useEffect(() => {
    if (!room || active) return
    const onPop = () => setRoom(null)
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [room, active])

  // ESC 关闭 + 返回手势关闭 + 音频分类环境联动
  useEffect(() => {
    if (!active) {
      useStore.getState().setSelectedCategory(null)
      return
    }

    const catName = getCategoryNameFromItem(active)
    useStore.getState().setSelectedCategory(catName)

    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      // A nested overlay (image viewer, case study, product project, Sturvs artwork) closes first
      if (document.querySelector(NESTED_OVERLAY_SELECTOR)) return
      closeDetail()
    }

    const handlePopState = () => {
      // Sturvs pushes and manages its own history entries (canvas + focused artwork)
      if (document.querySelector('.sturvs-canvas-overlay')) return
      // Browser back / swipe-back dismisses the detail together with any nested viewer inside it,
      // since the detail owns the history entry that was just popped.
      setActive(null)
    }

    window.addEventListener('keydown', onKey)
    window.addEventListener('popstate', handlePopState)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('popstate', handlePopState)
      useStore.getState().setSelectedCategory(null)
    }
  }, [active])

  const isModalOpen = useStore((s) => s.isModalOpen)

  // One shared cursor personality state for category row hovers
  const [activePersonality, setActivePersonality] = useState<CategoryPersonality | null>(null)
  const leaveTimerRef = useRef<number | null>(null)

  // Ensure cursor card is immediately cleared when detail modal opens
  useEffect(() => {
    if (active || isModalOpen) {
      setActivePersonality(null)
    }
  }, [active, isModalOpen])

  const openDetail = (item: WorkListItem) => {
    setActivePersonality(null)
    setActive(item)
    if (typeof window !== 'undefined') {
      try {
        const hash = item.slug || (item as any).id || 'detail'
        window.history.pushState({ modal: hash }, '', `#${hash}`)
      } catch {
        // ignore
      }
    }
    trackWorkView({
      workId: (item as any).id || (item.slug ? item.slug : item.name.toLowerCase().replace(/\s+/g, '-')),
      title: item.name,
      categoryId: (item as any).categoryId,
      workGroupId: (item as any).workGroupId,
    })
  }

  const closeDetail = () => {
    setActive(null)
    if (typeof window !== 'undefined' && window.location.hash) {
      try {
        // Inside a room, the address goes back to the room's
        window.history.replaceState(null, '', window.location.pathname + window.location.search + (roomRef.current ? `#${roomRef.current}` : ''))
      } catch {
        // ignore
      }
    }
  }

  const openRoom = (next: Room) => {
    setActivePersonality(null)
    setRoom(next)
    window.history.pushState({ modal: next }, '', `#${next}`)
  }
  const closeRoom = useCallback(() => {
    setRoom(null)
    if (window.location.hash) window.history.replaceState(null, '', window.location.pathname + window.location.search)
  }, [])

  // Rooms open the same items the category lists did, so tracking and detail views stay the same
  const findItem = (slug: string, name: string): WorkListItem => {
    for (const section of sections) {
      const found = section.items?.find((item) => item.slug === slug)
      if (found) return found
    }
    return { name, slug } as WorkListItem
  }
  const BOOK_NAMES: Record<BookCategory, string> = { paintings: 'Paintings', sketches: 'Sketches', studies: 'Studies' }
  const DESIGN_ITEMS: Record<DesignFolder, [string, string]> = {
    branding: ['branding-identity', 'Branding & Identity'],
    product: ['product-design', 'Product Design'],
    sturvs: ['sturvs', 'STURVS'],
  }

  const handleHoverItem = useCallback((item: WorkListItem | null) => {
    if (leaveTimerRef.current) {
      window.clearTimeout(leaveTimerRef.current)
      leaveTimerRef.current = null
    }

    if (active || isModalOpen) {
      setActivePersonality(null)
      return
    }

    if (item) {
      const personality = getCategoryPersonality(item)
      setActivePersonality(personality)
    } else {
      // Brief debounce so moving between adjacent category rows is seamless
      leaveTimerRef.current = window.setTimeout(() => {
        setActivePersonality(null)
      }, 50)
    }
  }, [active, isModalOpen])

  const isBranding =
    active &&
    (active.slug === 'branding-identity' ||
      active.id === 'maker-branding' ||
      active.name?.toLowerCase().includes('branding'))

  const isProductDesign =
    active &&
    (active.slug === 'product-design' ||
      active.id === 'maker-product' ||
      active.name?.toLowerCase().includes('product'))

  const isSturvs =
    active &&
    (active.slug === 'sturvs' ||
      active.id === 'maker-sturvs' ||
      active.name?.toLowerCase().includes('sturvs'))

  // Full experience: Paintings, Sketches and Studies each open as a 3D sketchbook.
  // Quick mode keeps the instant grid gallery.
  const bookCategory: BookCategory | null = (() => {
    if (quick || !active) return null
    const key = `${active.slug || ''}|${(active.name || '').toLowerCase()}|${(active as any).workGroupId || ''}`
    if (/(^|\|)(paintings|wg-paint)(\||$)/.test(key)) return 'paintings'
    if (/(^|\|)(sketches|wg-sketch)(\||$)/.test(key)) return 'sketches'
    if (/(^|\|)(studies|wg-studies)(\||$)/.test(key)) return 'studies'
    return null
  })()
  const isSketchbook = bookCategory !== null

  return (
    <section className="works" id="works" lang={lang} ref={innerRef}>
      {/* One shared cursor-following personality card rendered via body portal */}
      {!active && !isModalOpen && <FloatingCategoryCard personality={activePersonality} />}

      {quick ? (
        // Quick mode: everything stacked and visible at once — tap a category or project to open it
        <div className="wk-quick" ref={galleryRef}>
          <h2 className="wk-quick-title">{resolvedData.title}</h2>
          <div className="wk-quick-grid">
            {sections.map((s, idx) => (
              <SectionCard
                key={s.id}
                section={s}
                data={resolvedData}
                onOpen={openDetail}
                onHoverItem={handleHoverItem}
                innerRef={idx === 0 ? firstCardRef : undefined}
              />
            ))}
          </div>
          <Contact content={{ ...SITE_CONTENT.contact, ...siteContent.contact }} />
        </div>
      ) : (
        <div
          className="wk-gallery"
          ref={galleryRef}
          style={{ height: `calc(100vh + ${scrollRange}px)` }}
        >
          <div className="wk-gallery-sticky">
            <motion.span className="wk-gallery-title" style={{ opacity: worksTitleOpacity }}>{resolvedData.title}</motion.span>

            <motion.div className="wk-track" ref={trackRef} style={{ x }}>
              {sections.map((s, idx) => (
                <SectionDoor key={s.id} section={s} onEnter={openRoom} innerRef={idx === 0 ? firstCardRef : undefined} />
              ))}
              <Contact content={{ ...SITE_CONTENT.contact, ...siteContent.contact }} />
            </motion.div>

            <div className="wk-progress" aria-hidden="true">
              <motion.div className="wk-progress-fill" style={{ scaleX: scrollYProgress }} />
            </div>

            {/* Conversational Horizontal Scroll Cue (Tobi's personal invitation to keep exploring) */}
            <motion.div
              className="wk-scroll-cue"
              animate={{ opacity: isFirstCardEntering ? 0 : 1 }}
              transition={{ duration: 0.38, ease: [0.25, 0.1, 0.25, 1.0] }}
              style={{
                pointerEvents: isFirstCardEntering ? 'none' : 'auto',
              }}
              aria-label="Don’t stop... keep swiping up"
              aria-hidden={isFirstCardEntering}
            >
              <div className="wk-scroll-cue-inner">
                <span className="wk-scroll-cue-line">DON’T STOP...</span>
                <span className="wk-scroll-cue-line wk-scroll-cue-lead">
                  <span className="wk-cue-text-desktop">KEEP SCROLLING</span>
                  <span className="wk-cue-text-mobile">KEEP SWIPING UP</span>
                  <span className="wk-scroll-cue-arrow" aria-hidden="true">
                    <svg
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <line x1="5" y1="12" x2="19" y2="12" />
                      <polyline points="12 5 19 12 12 19" />
                    </svg>
                  </span>
                </span>
              </div>
            </motion.div>
          </div>
        </div>
      )}

      <ErrorBoundary
        name="Works detail overlay"
        resetKey={active}
        onError={() => closeDetail()}
      >
      <AnimatePresence>
        {!quick && room === 'illustrations' && (
          <IllustrationsRoom
            key="illustrations-room"
            covered={Boolean(active)}
            onOpenBook={(category) => openDetail(findItem(category, BOOK_NAMES[category]))}
            onClose={closeRoom}
          />
        )}
        {!quick && room === 'designs' && (
          <DesignsDesktop
            key="designs-desktop"
            covered={Boolean(active)}
            onLaunch={(folder) => openDetail(findItem(...DESIGN_ITEMS[folder]))}
            onClose={closeRoom}
          />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {active && isBranding && <BrandingGallery key="branding-gallery" onClose={closeDetail} />}
        {active && isProductDesign && (
          <ProductDesignView key="product-design-view" onClose={closeDetail} />
        )}
        {active && isSturvs && <SturvsCanvas key="sturvs-canvas" onClose={closeDetail} />}
        {active && bookCategory && <Sketchbook key={`book-${bookCategory}`} category={bookCategory} onClose={closeDetail} />}
        {active && !isBranding && !isProductDesign && !isSturvs && !isSketchbook && (
          <WorkDetail
            key={active.slug || active.name}
            item={active}
            data={resolvedData}
            onClose={closeDetail}
          />
        )}
      </AnimatePresence>
      </ErrorBoundary>
    </section>
  )
}
