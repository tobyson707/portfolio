/**
 * Still render of the real TOBI XP 3D character (captured from tbxp.glb).
 * Used wherever the live 3D scene is not shown: the Quick mode hero, and the About page
 * in Quick mode or when WebGL is unavailable. No WebGL, no model / HDR download.
 */
export default function CharacterStill({
  className,
  landscapeOnly = false,
}: {
  className: string
  /** Always use the wide framing (for slots wider than tall, e.g. the About image band on phones) */
  landscapeOnly?: boolean
}) {
  return (
    <picture className={className} aria-hidden="true">
      {/* Phones in portrait get the mobile framing (camera pulled back, as in the live scene) */}
      {!landscapeOnly && (
        <source media="(orientation: portrait) and (max-aspect-ratio: 5/8)" srcSet="/images/hero/hero-mobile-dark.webp" />
      )}
      <img
        src="/images/hero/hero-desktop-dark.webp"
        srcSet="/images/hero/hero-desktop-dark-1280.webp 1280w, /images/hero/hero-desktop-dark.webp 2160w"
        sizes="100vw"
        alt=""
        decoding="async"
        draggable={false}
      />
    </picture>
  )
}
