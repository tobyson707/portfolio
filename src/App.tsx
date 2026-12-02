import React, { Suspense, useRef, useEffect, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import { motion, AnimatePresence, useScroll, useTransform, useReducedMotion, type MotionValue, type MotionStyle } from 'framer-motion'
import * as THREE from 'three'
import Scene from './scene/Scene'
import Resume from './ui/Resume'
import EditorialStats from './ui/EditorialStats'
import Works from './ui/Works'
import LoadingScreen from './ui/LoadingScreen'
import SoundControl from './ui/SoundControl'
import SoundActivationPrompt from './ui/SoundActivationPrompt'
import NavigationMenu from './ui/NavigationMenu'
import AboutPage from './ui/AboutPage'
import NotFoundPage from './ui/NotFoundPage'
import BackToTop from './ui/BackToTop'
import ErrorBoundary from './ui/ErrorBoundary'
import { useStore } from './store'
import { SITE_CONTENT } from './data/siteContent'
import { scrollToWorks, scrollToContact } from './utils/scroll'
import { useContentStore } from './services/contentStore'
import { useAudioEngineEffects } from './hooks/useAudioEngineEffects'
import { heroModelManager } from './scene/heroModelManager'
import { isMobileDevice, getSafeDpr } from './utils/device'
import {
  initAnalytics,
  trackPageView,
  trackScrollMilestone,
  recordEngagementTime,
} from './services/analytics'

class CanvasErrorBoundary extends React.Component<
  { fallback?: React.ReactNode; children: React.ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false }
  static getDerivedStateFromError() {
    return { hasError: true }
  }
  componentDidCatch(error: Error, errorInfo: any) {
    console.error('[TOBI XP] 3D Canvas error caught by boundary:', error, errorInfo)
    try {
      heroModelManager.markModelError(error)
    } catch {
      // ignore
    }
  }
  render() {
    if (this.state.hasError) {
      return this.props.fallback || null
    }
    return this.props.children
  }
}

function Backdrop() {
  // 点击空白处收起详情
  const setActive = useStore((s) => s.setActive)
  return (
    <mesh position={[0, 0, -40]} onClick={() => setActive(null)}>
      <planeGeometry args={[600, 300]} />
      <meshBasicMaterial transparent opacity={0} depthWrite={false} />
    </mesh>
  )
}

function Hero({
  cueOpacity,
  isStatic = false,
  backdrop,
}: {
  cueOpacity?: MotionValue<number>
  /** Quick mode: no scroll-linked fade / drift, the hero simply sits there */
  isStatic?: boolean
  /** Rendered behind the hero text (Quick mode: still render of the 3D character) */
  backdrop?: React.ReactNode
}) {
  const heroContent = useContentStore((s) => s.site.hero)
  const heroRef = useRef<HTMLElement>(null)
  const shouldReduceMotion = useReducedMotion()

  const { scrollYProgress: heroProgress } = useScroll({
    target: heroRef,
    offset: ['start start', 'end start'],
  })

  // Smooth, eased non-linear curve for natural cinematic fade
  // Hero text remains 100% visible during initial scroll [0, 0.15], then fades gradually to 0 before Resume
  const heroTextOpacity = useTransform(
    heroProgress,
    [0, 0.15, 0.35, 0.55, 0.75, 0.9],
    [1, 1, 0.8, 0.5, 0.15, 0]
  )

  // Subtle upward drift (0px down to -32px), disabled if prefers-reduced-motion
  const heroTextY = useTransform(
    heroProgress,
    [0, 0.15, 0.35, 0.55, 0.75, 0.9],
    shouldReduceMotion
      ? [0, 0, 0, 0, 0, 0]
      : [0, 0, -8, -18, -26, -32]
  )

  const heroTextPointerEvents = useTransform(heroTextOpacity, (v) => (v < 0.05 ? 'none' : 'auto'))

  const textStyle = isStatic
    ? undefined
    : { opacity: heroTextOpacity, y: heroTextY, pointerEvents: heroTextPointerEvents }
  const cueStyle = isStatic || !cueOpacity ? undefined : { opacity: cueOpacity }

  return (
    <section className="hero" id="home" ref={heroRef}>
      {backdrop}
      {/* Scroll-faded Hero Text Layer (Cinematic fade & subtle upward translation) */}
      <motion.div
        className="hero-text-container"
        style={textStyle}
      >
        {/* 巨大层叠艺术字体：TOBI + 身份标签，XP + I MAKE STUFF... (Hero Foreground Layer - Desktop & Tablet) */}
        <div className="hero-giant-typography hero-desktop-only" aria-hidden="true">
          <div className="hgt-tobi-wrap">
            <span className="hgt-tobi">TOBI</span>
            <span className="hgt-role-under">
              {heroContent.role?.includes('&') ? (
                <>
                  {heroContent.role.split('&')[0].trim()} <span className="hgt-amp">&amp;</span> {heroContent.role.split('&')[1].trim()}
                </>
              ) : (
                heroContent.role || (
                  <>
                    ILLUSTRATOR <span className="hgt-amp">&amp;</span> DESIGNER
                  </>
                )
              )}
            </span>
          </div>
          <div className="hgt-xp-wrap">
            <span className="hgt-xp">XP</span>
            <div className="hgt-statement-annotation">
              <p style={{ whiteSpace: 'pre-line' }}>
                {heroContent.heroStatement || `UHMMM... I DIDN’T REALLY\nKNOW WHAT TO PUT HERE,\nSO THIS IS WHAT WE’RE\nGOING WITH LOL`}
              </p>
            </div>
          </div>
        </div>

        {/* 顶部中心微标语 (Desktop & Tablet) */}
        <div className="hero-micro top-center hero-desktop-only">
          <span>{heroContent.microCopyTop || 'FIGURING IT OUT AS I GO.'}</span>
          <span className="micro-dot-orange" />
        </div>

        {/* 左侧微标语 (Desktop & Tablet) */}
        <div className="hero-micro left-side hero-desktop-only">
          <div className="crosshair-marker">+</div>
          <p className="hero-bio-lines" style={{ whiteSpace: 'pre-line' }}>
            {heroContent.microCopyLeft || 'I DRAW.\nI DESIGN.\nI BUILD THINGS.'}
          </p>
          <span className="micro-line" />
        </div>

        {/* 角色旁微标语 (Desktop & Tablet) */}
        <div className="hero-micro near-character hero-desktop-only">
          <div className="crosshair-marker">+</div>
          <p className="hero-interact-hint" style={{ whiteSpace: 'pre-line' }}>
            {heroContent.microCopyHint || 'GO AHEAD.\nMOVE IT.'}
          </p>
        </div>
      </motion.div>

      {/* 底部居中局域暗色渐变（提升 SCROLL 指示器在深色角色与背景上的对比度与易读性） */}
      <motion.div
        className="hero-scroll-gradient hero-desktop-only"
        style={cueStyle}
        aria-hidden="true"
      />

      {/* 底部居中精致滚动指示器 (Desktop & Tablet) */}
      <motion.div
        className="scroll-cue hero-desktop-only"
        style={cueStyle}
        onClick={() => {
          scrollToWorks()
        }}
        role="button"
        tabIndex={0}
        aria-label="Scroll to content"
      >
        <svg className="scroll-mouse-icon" viewBox="0 0 24 36" width="22" height="32" fill="none" stroke="currentColor" strokeWidth="2">
          <rect x="3" y="3" width="18" height="30" rx="9" strokeWidth="2" />
          <circle className="scroll-mouse-wheel" cx="12" cy="10" r="2.5" fill="currentColor" stroke="none" />
        </svg>
        <span className="scroll-cue-label">SCROLL</span>
      </motion.div>

      {/* 移动端专属极简居中底部布局 (Mobile Hero Only) */}
      <div className="hero-mobile-gradient" aria-hidden="true" />
      <div className="hero-mobile-layout">
        <motion.div
          className="hero-mobile-branding"
          style={textStyle}
        >
          <h1 className="hero-mobile-title">
            TOBI <span className="hero-mobile-orange">XP</span>
          </h1>
          <p className="hero-mobile-subtitle">
            ILLUSTRATOR <span className="hero-mobile-orange">&amp;</span> DESIGNER
          </p>
        </motion.div>
        <motion.div
          className="hero-mobile-scroll-cue"
          style={cueStyle}
          aria-hidden="true"
        >
          <span className="hero-mobile-swipe-label">SWIPE</span>
          <svg
            className="hero-mobile-chevron"
            viewBox="0 0 16 10"
            width="12"
            height="8"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <polyline points="2 3 8 8 14 3" />
          </svg>
        </motion.div>
      </div>
    </section>
  )
}

// 首屏装饰：发丝内框 + 四角定位标 + 角标元数据 + 左上角主品牌 xp.png 徽标
// Full: fixed over the 3D scene and faded out on scroll. Quick: part of the hero, scrolls away with it.
function HeroChrome({ style, isStatic = false }: { style?: MotionStyle; isStatic?: boolean }) {
  const heroContent = useContentStore((s) => s.site.hero)
  return (
    <motion.div className={isStatic ? 'hero-chrome is-static' : 'hero-chrome'} style={style} aria-hidden="true">
      <div className="hero-frame" />
      <span className="hero-mark tl">+</span>
      <span className="hero-mark tr">+</span>
      <span className="hero-mark bl">+</span>
      <span className="hero-mark br">+</span>
      <div className="hero-meta hm-tl">
        <img
          src="/images/xp.png"
          alt="TOBI XP"
          className="hero-xp-logo"
        />
      </div>
      <div className="hero-meta hm-bl">{heroContent.disciplines || SITE_CONTENT.hero.disciplines}</div>
      <div className="hero-meta hm-right">{heroContent.statusLine || SITE_CONTENT.hero.statusLine}</div>
    </motion.div>
  )
}

function HomeView() {
  const theme = useStore((s) => s.theme)
  const isAboutOpen = useStore((s) => s.isAboutOpen)
  const isModalOpen = useStore((s) => s.isModalOpen)
  const pendingScrollTarget = useStore((s) => s.pendingScrollTarget)
  const setPendingScrollTarget = useStore((s) => s.setPendingScrollTarget)
  const { scrollY } = useScroll()

  const [isMobileScreen, setIsMobileScreen] = useState(() => isMobileDevice())

  useEffect(() => {
    const handleResize = () => {
      setIsMobileScreen(isMobileDevice())
    }
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [])

  // Handle pending scroll target when HomeView mounts into DOM or transitions from About
  useEffect(() => {
    if (pendingScrollTarget === 'works') {
      let cancelled = false
      const rafId = requestAnimationFrame(() => {
        if (cancelled) return
        scrollToWorks('smooth')
        setPendingScrollTarget(null)

        // Secondary check once layout completes
        setTimeout(() => {
          if (!cancelled) {
            scrollToWorks('smooth')
          }
        }, 180)
      })

      return () => {
        cancelled = true
        cancelAnimationFrame(rafId)
      }
    }
  }, [pendingScrollTarget, setPendingScrollTarget])

  // 作品区蒙层：以作品区顶部从视口底进入到视口中部的进度，驱动 3D 柔化
  const worksRef = useRef<HTMLElement>(null)
  const { scrollYProgress: worksProgress } = useScroll({
    target: worksRef,
    offset: ['start end', 'start center'],
  })
  const isDark = theme === 'dark'
  const fogBg = useTransform(
    worksProgress,
    [0, 1],
    isDark
      ? ['rgba(13, 13, 15, 0)', 'rgba(13, 13, 15, 0.8)']
      : ['rgba(255, 255, 255, 0)', 'rgba(255, 255, 255, 0.88)']
  )
  // 滚动后柔和提亮/压暗背景，保证履历与统计文字在任何背景下皆清晰易读
  const scrimOpacity = useTransform(scrollY, [0, 520], [0, isDark ? 0.65 : 0.75])
  // 首屏滚动提示随之淡出
  const cueOpacity = useTransform(scrollY, [0, 160], [1, 0])
  // 磨砂右轨：进入履历区后淡入（首屏不磨砂）
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800
  const railOpacity = useTransform(scrollY, [vh * 0.5, vh * 1.1], [0, 1])
  // 首屏装饰画框/角标：滚动后淡出
  const heroChromeOpacity = useTransform(scrollY, [0, 280], [1, 0])

  return (
    <motion.div
      key="home-view"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.36, ease: [0.16, 1, 0.3, 1] }}
    >

      {/* 固定的背景：统一渲染高质量 3D 场景，并在移动端应用安全 DPR 与着色设置 */}
      <div className="scene-bg">
        <CanvasErrorBoundary>
          <Canvas
            // Stop rendering while the scene is fully covered: About always, and on mobile also while a
            // Works overlay is open. There the scene is static (scroll locked, no mouse parallax), so pausing
            // is visually lossless, and it frees the GPU / memory headroom the gallery images need.
            frameloop={isAboutOpen || (isMobileScreen && isModalOpen) ? 'never' : 'always'}
            shadows={isMobileScreen ? false : { type: THREE.PCFShadowMap }}
            dpr={getSafeDpr()}
            camera={{ position: [0, 5, 19], fov: 39, near: 0.1, far: 500 }}
            gl={{
              alpha: true,
              antialias: !isMobileScreen,
              stencil: false,
              depth: true,
              powerPreference: isMobileScreen ? 'low-power' : 'default',
              toneMapping: THREE.ACESFilmicToneMapping,
            }}
            onCreated={({ gl }) => {
              const dom = gl.domElement
              dom.addEventListener(
                'webglcontextlost',
                (e) => {
                  e.preventDefault()
                  console.warn('[TOBI XP] Background WebGL context lost handled')
                },
                false
              )
            }}
          >
            <Suspense fallback={null}>
              <Backdrop />
              <Scene />
            </Suspense>
          </Canvas>
        </CanvasErrorBoundary>
      </div>

      {/* 滚动渐暗蒙层 */}
      <motion.div className="scrim" style={{ opacity: scrimOpacity }} aria-hidden="true" />

      {/* 作品区固定蒙层 */}
      <motion.div
        className="stage-fog"
        style={{ background: fogBg }}
        aria-hidden="true"
      />

      {/* 固定磨砂右轨 */}
      <motion.div className="glass-rail" style={{ opacity: railOpacity }} aria-hidden="true" />

      {/* 首屏装饰：发丝内框 + 四角定位标 + 角标元数据 + 左上角主品牌 xp.png 徽标（随滚动淡出） */}
      <HeroChrome style={{ opacity: heroChromeOpacity }} />

      {/* 可滚动内容 */}
      <main className="content">
        <Hero cueOpacity={cueOpacity} />
        <Resume />
        <EditorialStats />
        <Works lang="en" innerRef={worksRef} />
      </main>
    </motion.div>
  )
}

// Quick mode hero backdrop: a still render of the real 3D hero (captured from tbxp.glb),
// so the page opens instantly with no WebGL, no model / HDR download and no loading screen.
function QuickHeroStill() {
  const theme = useStore((s) => s.theme)
  const t = theme === 'light' ? 'light' : 'dark'
  return (
    <picture className="quick-hero-still" aria-hidden="true">
      {/* Phones in portrait get the mobile framing (camera pulled back, as in the live scene) */}
      <source media="(orientation: portrait) and (max-aspect-ratio: 5/8)" srcSet={`/images/hero/hero-mobile-${t}.webp`} />
      <img
        src={`/images/hero/hero-desktop-${t}.webp`}
        srcSet={`/images/hero/hero-desktop-${t}-1280.webp 1280w, /images/hero/hero-desktop-${t}.webp 2160w`}
        sizes="100vw"
        alt=""
        decoding="async"
        draggable={false}
      />
    </picture>
  )
}

// Quick mode: same content, no waiting and no motion. Still hero, résumé stacked in one row,
// stats shown immediately, and every Works category laid out at once (no horizontal slide).
function QuickHomeView() {
  const pendingScrollTarget = useStore((s) => s.pendingScrollTarget)
  const setPendingScrollTarget = useStore((s) => s.setPendingScrollTarget)
  const worksRef = useRef<HTMLElement>(null)

  // Direct visits to /works (or menu navigation from About) land on the Works grid
  useEffect(() => {
    if (pendingScrollTarget !== 'works') return
    const rafId = requestAnimationFrame(() => {
      scrollToWorks('instant')
      setPendingScrollTarget(null)
    })
    return () => cancelAnimationFrame(rafId)
  }, [pendingScrollTarget, setPendingScrollTarget])

  return (
    <div className="quick-home">
      <main className="content">
        <Hero
          isStatic
          backdrop={
            <>
              <QuickHeroStill />
              <HeroChrome isStatic />
            </>
          }
        />
        <Resume variant="quick" />
        <EditorialStats instant />
        <Works lang="en" innerRef={worksRef} variant="quick" />
      </main>
    </div>
  )
}

function PublicPortfolio() {
  useAudioEngineEffects()

  const currentView = useStore((s) => s.currentView)
  const isAboutOpen = useStore((s) => s.isAboutOpen)
  const setIsAboutOpen = useStore((s) => s.setIsAboutOpen)
  const theme = useStore((s) => s.theme)
  const setTheme = useStore((s) => s.setTheme)
  const experienceMode = useStore((s) => s.experienceMode)

  // Initialize analytics & check initial route
  useEffect(() => {
    initAnalytics()
    const rawPath = window.location.pathname.toLowerCase().replace(/\/+$/, '') || '/'
    if (rawPath === '/about') {
      // Direct access or reload on /about: keep /about in URL and open About without hamburger menu
      useStore.getState().setCameFromHome(false)
      useStore.getState().setSavedHomeScrollY(0)
      setIsAboutOpen(true)
    } else if (rawPath === '/' || rawPath === '/index.html') {
      useStore.getState().setCurrentView('home')
      setIsAboutOpen(false)
    } else if (rawPath === '/works' || rawPath === '/illustrations' || rawPath === '/designs') {
      useStore.getState().setCurrentView('home')
      setIsAboutOpen(false)
      useStore.getState().setPendingScrollTarget('works')
    } else if (rawPath === '/resume') {
      useStore.getState().setCurrentView('home')
      setIsAboutOpen(false)
      setTimeout(() => {
        const el = document.getElementById('resume')
        el?.scrollIntoView({ behavior: 'smooth' })
      }, 500)
    } else if (rawPath === '/contact') {
      useStore.getState().setCurrentView('home')
      setIsAboutOpen(false)
      setTimeout(() => {
        scrollToContact('smooth')
      }, 500)
    } else {
      useStore.getState().setCurrentView('404')
    }
  }, [setIsAboutOpen])

  // Support browser Back and Forward navigation smoothly
  useEffect(() => {
    const handlePopState = (e: PopStateEvent) => {
      const path = window.location.pathname.toLowerCase().replace(/\/+$/, '') || '/'
      if (path === '/about') {
        setIsAboutOpen(true)
      } else if (
        path === '/' ||
        path === '/index.html' ||
        path === '/works' ||
        path === '/illustrations' ||
        path === '/designs' ||
        path === '/resume' ||
        path === '/contact'
      ) {
        // Already on the home view with About closed: this is a hash-only history entry
        // (e.g. #paintings / #sturvs pushed by a Works overlay, which closes itself on popstate).
        // Treating it as page navigation used to scroll the page back to the top whenever a project
        // was closed with the browser back button or the mobile swipe-back gesture.
        const { isAboutOpen: aboutOpen, currentView: view } = useStore.getState()
        if (!aboutOpen && view === 'home') return

        setIsAboutOpen(false)
        useStore.getState().setCurrentView('home')
        const state = e.state as { fromHome?: boolean; target?: string } | null
        const came = useStore.getState().cameFromHome || Boolean(state?.fromHome)
        const savedY = useStore.getState().savedHomeScrollY
        if (came && savedY > 0) {
          window.scrollTo({ top: savedY, behavior: 'instant' })
        } else if (path === '/works' || path === '/illustrations' || path === '/designs') {
          scrollToWorks('smooth')
        } else if (path === '/contact') {
          scrollToContact('smooth')
        } else {
          window.scrollTo({ top: 0, behavior: 'instant' })
        }
      }
    }

    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [setIsAboutOpen])

  useEffect(() => {
    if (currentView === '404') {
      trackPageView('404 Not Found', '/404')
      return
    }

    const pageName = isAboutOpen ? 'About' : 'Home'
    const pagePath = isAboutOpen ? '/about' : '/'
    trackPageView(pageName, pagePath)

    const startTime = Date.now()
    return () => {
      const elapsedSeconds = (Date.now() - startTime) / 1000
      if (elapsedSeconds > 1) {
        recordEngagementTime(elapsedSeconds, pageName)
      }
    }
  }, [isAboutOpen, currentView])

  // Track meaningful scroll milestones on home page (25%, 50%, 75%, 90%)
  useEffect(() => {
    if (currentView !== 'home' || isAboutOpen) return

    const handleScroll = () => {
      const docHeight = document.documentElement.scrollHeight - window.innerHeight
      if (docHeight <= 0) return
      const scrolled = (window.scrollY / docHeight) * 100

      if (scrolled >= 90) {
        trackScrollMilestone(90, 'Home')
      } else if (scrolled >= 75) {
        trackScrollMilestone(75, 'Home')
      } else if (scrolled >= 50) {
        trackScrollMilestone(50, 'Home')
      } else if (scrolled >= 25) {
        trackScrollMilestone(25, 'Home')
      }
    }

    window.addEventListener('scroll', handleScroll, { passive: true })
    return () => window.removeEventListener('scroll', handleScroll)
  }, [currentView, isAboutOpen])

  // Theme persistence & initialization
  useEffect(() => {
    try {
      const savedTheme = (localStorage.getItem('tobi-xp-theme') || localStorage.getItem('theme')) as 'light' | 'dark' | null
      if (savedTheme === 'light' || savedTheme === 'dark') {
        setTheme(savedTheme)
      } else {
        setTheme('dark')
      }
    } catch {
      setTheme('dark')
    }
  }, [setTheme])

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
    document.documentElement.dataset.theme = theme
    try {
      localStorage.setItem('tobi-xp-theme', theme)
      localStorage.setItem('theme', theme)
    } catch {
      // ignore
    }
  }, [theme])

  return (
    <>
      {/* 加载遮罩：模型全部加载完成前覆盖全屏，完成后淡出（Quick mode 无 3D，无需加载遮罩） */}
      {experienceMode === 'full' && <LoadingScreen />}

      {/* 主视图：404 独立渲染；首页按体验模式渲染 Full（3D）或 Quick（静态、无动效） */}
      {currentView === '404' ? (
        <NotFoundPage />
      ) : experienceMode === 'quick' ? (
        <QuickHomeView key="quick-view" />
      ) : (
        <HomeView key="home-view" />
      )}

      {/* 全屏电影感 About 页面 / 遮罩层 (Full-Screen About Page) */}
      <AnimatePresence>
        {isAboutOpen && (
          <AboutPage
            key="about-overlay"
            onClose={() => {
              setIsAboutOpen(false)
              if (typeof window !== 'undefined' && window.location.pathname !== '/') {
                try {
                  window.history.pushState(null, '', '/')
                } catch {
                  // ignore
                }
              }
              const came = useStore.getState().cameFromHome
              const savedY = useStore.getState().savedHomeScrollY
              if (came && savedY > 0) {
                window.scrollTo({ top: savedY, behavior: 'instant' })
              } else {
                window.scrollTo({ top: 0, behavior: 'instant' })
              }
            }}
          />
        )}
      </AnimatePresence>

      {/* 顶部右侧常驻电影感导航菜单 (Navigation Menu) — ONLY rendered on homepage, completely excluded/unmounted on /about */}
      {currentView === 'home' && !isAboutOpen && <NavigationMenu />}

      {/* 底部左侧常驻返回顶部 (Back to Top Button) */}
      <BackToTop />

      {/* 底部右侧常驻全局控制 (Global Sound Control) */}
      <div className="global-controls">
        <SoundControl />
      </div>

      {/* 首屏鼠标跟随/触屏声音激活提示卡片 */}
      <SoundActivationPrompt />
    </>
  )
}

function AppCrashFallback() {
  return (
    <div
      role="alert"
      style={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 16,
        padding: 24,
        textAlign: 'center',
        background: 'var(--background, #0D0D0F)',
        color: 'var(--text, #f2f2f2)',
        fontFamily: 'Poppins, system-ui, sans-serif',
      }}
    >
      <p style={{ margin: 0, letterSpacing: '0.08em' }}>SOMETHING BROKE ON MY END.</p>
      <button
        type="button"
        onClick={() => window.location.reload()}
        style={{ padding: '10px 22px', borderRadius: 999, border: '1px solid currentColor', background: 'transparent', color: 'inherit', cursor: 'pointer' }}
      >
        RELOAD
      </button>
    </div>
  )
}

export default function App() {
  return (
    <ErrorBoundary name="Portfolio" fallback={<AppCrashFallback />}>
      <PublicPortfolio />
    </ErrorBoundary>
  )
}
