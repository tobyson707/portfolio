import { useStore } from '../store'
import type { ExperienceMode } from '../utils/experienceMode'

const MODES: Array<{ mode: ExperienceMode; label: string; icon: JSX.Element }> = [
  {
    mode: 'full',
    label: 'Full experience',
    // 3D cube: the cinematic, 3D version of the site
    icon: (
      <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 2.8 20 7.2v9.6L12 21.2 4 16.8V7.2z" />
        <path d="M4 7.2 12 11.6l8-4.4M12 11.6v9.6" />
      </svg>
    ),
  },
  {
    mode: 'quick',
    label: 'Quick mode',
    // Lightning bolt: instant, no motion
    icon: (
      <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M13 2.5 4.5 13.5H11l-1 8 8.5-11H12z" />
      </svg>
    ),
  },
]

/** Full experience / Quick mode switch, shown next to the theme toggle. */
export default function ExperienceToggle() {
  const experienceMode = useStore((s) => s.experienceMode)
  const setExperienceMode = useStore((s) => s.setExperienceMode)

  const select = (mode: ExperienceMode) => {
    if (mode === experienceMode) return
    // Both modes start from the top of the page
    window.scrollTo({ top: 0, behavior: 'instant' })
    setExperienceMode(mode)
  }

  return (
    <div className="xp-mode-toggle" role="radiogroup" aria-label="Experience mode">
      {MODES.map(({ mode, label, icon }) => {
        const isActive = experienceMode === mode
        return (
          <button
            key={mode}
            type="button"
            role="radio"
            aria-checked={isActive}
            aria-label={label}
            data-tip={label}
            className={`xp-mode-btn ${isActive ? 'is-active' : ''}`}
            onClick={() => select(mode)}
          >
            {icon}
          </button>
        )
      })}
    </div>
  )
}
