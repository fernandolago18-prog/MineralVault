'use client'

import type { Mine } from '@/types/database'

interface OrbitalDescentOverlayProps {
  mine: Mine
  progress: number
  fadingGlobe: boolean
  onSkip: () => void
}

/**
 * Transición cinematográfica minimalista del descenso orbital:
 * velo atmosférico azul cielo suave y capas orgánicas de nubes
 * que se abren directamente sobre el mapa satélite en movimiento.
 */
export default function OrbitalDescentOverlay({
  mine,
  progress,
  fadingGlobe,
  onSkip,
}: OrbitalDescentOverlayProps) {
  // Velo atmosférico suave en bordes mientras nos acercamos a la Tierra
  const hazeOpacity = fadingGlobe
    ? 0
    : Math.sin(Math.min(1, progress) * Math.PI) * 0.55

  // Las nubes crecen con suavidad, cubren el relevo alrededor de 0.65-0.75 y se abren sobre el mapa
  const cloudT = Math.max(0, Math.min(1, (progress - 0.36) / 0.54))
  const cloudPeak = fadingGlobe
    ? 0
    : Math.pow(Math.sin(cloudT * Math.PI), 0.78)

  const scale1 = 0.78 + cloudT * 1.45
  const scale2 = 0.62 + cloudT * 1.85
  const scale3 = 0.52 + cloudT * 2.25

  const veilPeak = fadingGlobe ? 0 : Math.pow(Math.max(0, Math.sin(Math.max(0, (progress - 0.44) / 0.48) * Math.PI)), 1.35) * 0.62
  const locationLine = mine.sector || mine.district || mine.country

  return (
    <div
      className={`orbital-descent-overlay ${fadingGlobe ? 'is-clearing' : ''}`}
      aria-live="polite"
    >
      {/* Halo atmosférico azul cielo suave */}
      <div
        className="orbital-sky-haze"
        style={{ opacity: hazeOpacity }}
      />

      {/* Capas suaves y orgánicas de nubes */}
      <div
        className="orbital-cloud-layer orbital-cloud-1"
        style={{
          opacity: cloudPeak * 0.9,
          transform: `scale(${scale1}) translate3d(${cloudT * -2}%, ${cloudT * 1.5}%, 0)`,
        }}
      />
      <div
        className="orbital-cloud-layer orbital-cloud-2"
        style={{
          opacity: cloudPeak * 0.85,
          transform: `scale(${scale2}) rotate(14deg) translate3d(${cloudT * 2}%, ${cloudT * -1.5}%, 0)`,
        }}
      />
      <div
        className="orbital-cloud-layer orbital-cloud-3"
        style={{
          opacity: cloudPeak * 0.92,
          transform: `scale(${scale3}) rotate(-10deg)`,
        }}
      />

      {/* Bruma blanca suave en el instante exacto del relevo Globo → Satélite */}
      <div
        className="orbital-cloud-veil"
        style={{ opacity: veilPeak }}
      />

      {/* Etiqueta discreta minimalista */}
      <div className={`orbital-caption-pill ${fadingGlobe ? 'is-clearing' : ''}`}>
        <div style={{ minWidth: 0 }}>
          <div className="orbital-caption-title">{mine.name}</div>
          <div className="orbital-caption-sub">{locationLine}</div>
        </div>
        <button
          type="button"
          className="orbital-skip-btn"
          onClick={onSkip}
        >
          Saltar
        </button>
      </div>
    </div>
  )
}
