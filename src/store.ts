import { create } from 'zustand'
import {
  type ExperienceMode,
  getStoredExperienceMode,
  persistExperienceMode,
  applyExperienceMode,
} from './utils/experienceMode'

// 全站交互状态：当前展开的领域 / 悬停的领域 / 是否已进入 / 当前页面视图 / 主题
interface StoreState {
  active: string | null
  hovered: string | null
  entered: boolean
  currentView: 'home' | 'about' | '404'
  theme: 'light' | 'dark'
  heroModelReady: boolean
  heroModelStatus: 'idle' | 'loading' | 'loaded' | 'ready' | 'error'
  heroModelProgress: number
  heroModelError: string | null
  heroEnvReady: boolean
  heroEnvStatus: 'idle' | 'loading' | 'loaded' | 'ready' | 'error'
  heroEnvProgress: number
  heroEnvError: string | null
  isFallbackActive: boolean
  isModalOpen: boolean
  /** Number of overlays currently holding the modal lock (see acquireModalLock). */
  modalLockCount: number
  isMenuOpen: boolean
  pendingScrollTarget: string | null
  isAboutOpen: boolean
  savedHomeScrollY: number
  cameFromHome: boolean
  selectedCategory: string | null
  /** 'full' (cinematic, 3D) or 'quick' (still hero, no motion, stacked layout). Persisted. */
  experienceMode: ExperienceMode
  setActive: (id: string | null) => void
  setHovered: (id: string | null) => void
  enter: () => void
  setCurrentView: (view: 'home' | 'about' | '404') => void
  toggleTheme: () => void
  setTheme: (theme: 'light' | 'dark') => void
  setHeroModelReady: (ready: boolean) => void
  setHeroModelStatus: (status: 'idle' | 'loading' | 'loaded' | 'ready' | 'error', error?: string | null) => void
  setHeroModelProgress: (progress: number) => void
  setHeroEnvReady: (ready: boolean) => void
  setHeroEnvStatus: (status: 'idle' | 'loading' | 'loaded' | 'ready' | 'error', error?: string | null) => void
  setHeroEnvProgress: (progress: number) => void
  setFallbackActive: (active: boolean) => void
  /**
   * Registers an open full-screen overlay. Returns a release function.
   * Ref-counted so nested overlays (gallery → image viewer / case study) cannot clear
   * each other's state; also owns the body scroll lock for the same reason.
   */
  acquireModalLock: () => () => void
  setIsMenuOpen: (open: boolean) => void
  setPendingScrollTarget: (target: string | null) => void
  setIsAboutOpen: (open: boolean) => void
  setSavedHomeScrollY: (y: number) => void
  setCameFromHome: (came: boolean) => void
  setSelectedCategory: (cat: string | null) => void
  setExperienceMode: (mode: ExperienceMode) => void
}

const getInitialTheme = (): 'light' | 'dark' => {
  if (typeof window === 'undefined') return 'dark'
  try {
    const saved = (localStorage.getItem('tobi-xp-theme') || localStorage.getItem('theme')) as 'light' | 'dark' | null
    if (saved === 'dark' || saved === 'light') return saved
  } catch {
    // ignore
  }
  return 'dark'
}

const applyThemeToDOM = (theme: 'light' | 'dark') => {
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.theme = theme
    document.documentElement.setAttribute('data-theme', theme)
  }
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem('tobi-xp-theme', theme)
      localStorage.setItem('theme', theme)
    } catch {
      // ignore
    }
  }
}

// Body overflow value captured when the first modal lock is acquired, restored when the last is released
let savedBodyOverflow = ''

const initialTheme = getInitialTheme()
applyThemeToDOM(initialTheme)

const initialExperienceMode = getStoredExperienceMode()
applyExperienceMode(initialExperienceMode)

export const useStore = create<StoreState>((set) => ({
  active: null,
  hovered: null,
  // Quick mode has no loading screen, so the visitor has "entered" immediately
  entered: initialExperienceMode === 'quick',
  currentView: 'home',
  theme: initialTheme,
  heroModelReady: false,
  heroModelStatus: 'idle',
  heroModelProgress: 0,
  heroModelError: null,
  heroEnvReady: false,
  heroEnvStatus: 'idle',
  heroEnvProgress: 0,
  heroEnvError: null,
  isFallbackActive: false,
  isModalOpen: false,
  modalLockCount: 0,
  isMenuOpen: false,
  pendingScrollTarget: null,
  isAboutOpen: false,
  savedHomeScrollY: 0,
  cameFromHome: false,
  selectedCategory: null,
  experienceMode: initialExperienceMode,
  setActive: (id) => set({ active: id }),
  setHovered: (id) => set({ hovered: id }),
  enter: () => set({ entered: true }),
  setCurrentView: (view) => set({ currentView: view }),
  toggleTheme: () =>
    set((state) => {
      const nextTheme = state.theme === 'light' ? 'dark' : 'light'
      applyThemeToDOM(nextTheme)
      return { theme: nextTheme }
    }),
  setTheme: (theme) => {
    applyThemeToDOM(theme)
    set({ theme })
  },
  setHeroModelReady: (ready) => set({ heroModelReady: ready }),
  setHeroModelStatus: (status, error = null) =>
    set((state) => ({
      heroModelStatus: status,
      heroModelError: error !== undefined ? error : state.heroModelError,
      heroModelReady: status === 'ready' ? true : (status === 'loading' || status === 'error' ? false : state.heroModelReady),
    })),
  setHeroModelProgress: (progress) =>
    set((state) => ({
      heroModelProgress: Math.max(state.heroModelProgress, progress),
    })),
  setHeroEnvReady: (ready) => set({ heroEnvReady: ready }),
  setHeroEnvStatus: (status, error = null) =>
    set((state) => ({
      heroEnvStatus: status,
      heroEnvError: error !== undefined ? error : state.heroEnvError,
      heroEnvReady: status === 'ready' ? true : (status === 'loading' || status === 'error' ? false : state.heroEnvReady),
    })),
  setHeroEnvProgress: (progress) =>
    set((state) => ({
      heroEnvProgress: Math.max(state.heroEnvProgress, progress),
    })),
  setFallbackActive: (active) => set({ isFallbackActive: active }),
  acquireModalLock: () => {
    set((state) => {
      if (state.modalLockCount === 0 && typeof document !== 'undefined') {
        savedBodyOverflow = document.body.style.overflow
        document.body.style.overflow = 'hidden'
      }
      return { modalLockCount: state.modalLockCount + 1, isModalOpen: true }
    })
    let released = false
    return () => {
      if (released) return
      released = true
      set((state) => {
        const next = Math.max(0, state.modalLockCount - 1)
        if (next === 0 && state.modalLockCount > 0 && typeof document !== 'undefined') {
          document.body.style.overflow = savedBodyOverflow
        }
        return { modalLockCount: next, isModalOpen: next > 0 }
      })
    }
  },
  setIsMenuOpen: (open) => set({ isMenuOpen: open }),
  setPendingScrollTarget: (target) => set({ pendingScrollTarget: target }),
  setIsAboutOpen: (open) =>
    set((state) => {
      if (state.isAboutOpen === open) return state
      if (open && typeof window !== 'undefined') {
        return { isAboutOpen: true }
      }
      return { isAboutOpen: open }
    }),
  setSavedHomeScrollY: (y) => set({ savedHomeScrollY: y }),
  setCameFromHome: (came) => set({ cameFromHome: came }),
  setSelectedCategory: (cat) => set({ selectedCategory: cat }),
  setExperienceMode: (mode) =>
    set((state) => {
      if (state.experienceMode === mode) return state
      persistExperienceMode(mode)
      applyExperienceMode(mode)
      // Entering Full shows the loading screen again until the 3D scene has rendered;
      // Quick mode needs no loading gate.
      return { experienceMode: mode, entered: mode === 'quick' }
    }),
}))

// 开发期调试钩子：可在 console 用 __store.getState().setActive('ads')
declare global {
  interface Window {
    __store?: typeof useStore
  }
}
if (import.meta.env.DEV) window.__store = useStore
