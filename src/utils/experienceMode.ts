import { MotionGlobalConfig } from 'framer-motion'

/**
 * Experience modes
 * - full:  the cinematic site — live 3D hero with scroll-driven camera, Framer Motion reveals,
 *          horizontally sliding Works gallery.
 * - quick: the same content with no waiting and no motion — a still render of the 3D hero
 *          (no WebGL, no model / HDR download, no loading screen), compact stacked sections,
 *          and every animation completing instantly.
 */
export type ExperienceMode = 'full' | 'quick'

const STORAGE_KEY = 'tobi-xp-mode'

/** Visitors land in the Full experience unless they previously chose Quick mode. */
export function getStoredExperienceMode(): ExperienceMode {
  if (typeof window === 'undefined') return 'full'
  try {
    return window.localStorage.getItem(STORAGE_KEY) === 'quick' ? 'quick' : 'full'
  } catch (err) {
    // Storage can be unavailable (private mode, blocked site data); fall back to the default.
    console.warn('[TOBI XP] Could not read experience mode preference:', err)
    return 'full'
  }
}

export function persistExperienceMode(mode: ExperienceMode): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, mode)
  } catch (err) {
    console.warn('[TOBI XP] Could not save experience mode preference:', err)
  }
}

/**
 * Quick mode: every Framer Motion animation completes instantly (entrances, overlays, menus),
 * so content is simply there. Also exposes the mode to CSS via <html data-experience>.
 */
export function applyExperienceMode(mode: ExperienceMode): void {
  MotionGlobalConfig.skipAnimations = mode === 'quick'
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.experience = mode
  }
}
