'use client'

import { FastForward } from 'lucide-react'
import type { Mine } from '@/types/database'
import { formatCoords } from '@/lib/geo/continents'

interface OrbitalDescentOverlayProps {
  mine: Mine
  phase: 'orbit' | 'atmosphere' | 'arrival'
  progress: number
  altitudeKm: number
  fadingGlobe: boolean
  onSkip: () => void
}

function getPhaseLabel(phase: 'orbit' | 'atmosphere' | 'arrival', progress: number): string {
  if (phase === 'orbit') return 'Espacio exterior'
  if (phase === 'atmosphere' && progress < 0.68) return 'Entrando en la atmósfera'
  if (phase === 'atmosphere') return 'Atravesando nubes'
  return 'Aproximación local'
}

/**
 * Superposición visual cinematográfica del descenso orbital:
 * halo estratosférico, capas translúcidas de nubes, retícula dorada
 * y telemetría minimalista estilo museo.
 */
export default function OrbitalDescentOverlay({
  mine,
  phase,
  progress,
  altitudeKm,
  fadingGlobe,
  onSkip,
}: OrbitalDescentOverlayProps) {
  const atmosphereOpacity =
    fadingGlobe
      ? 0.25
      : phase === 'orbit'
        ? Math.max(0, (progress - 0.22) * 1.4)
        : Math.min(0.95, 0.35 + (progress - 0.45) * 1.35)

  const cloudProgress = Math.max(0, Math.min(1, (progress - 0.42) / 0.58))
  const cloudOpacity = fadingGlobe
    ? 0
    : Math.sin(Math.min(1, cloudProgress) * Math.PI) * 0.92
  const cloudScale1 = 0.85 + cloudProgress * 1.95
  const cloudScale2 = 0.6 + cloudProgress * 2.45
  const cloudScale3 = 0.45 + cloudProgress * 2.95

  const reticleScale = fadingGlobe ? 0.55 : 1.35 - Math.min(1, progress) * 0.55
  const reticleOpacity = fadingGlobe ? 0 : Math.min(0.92, 0.35 + progress * 0.65)

  const phaseLabel = getPhaseLabel(phase, progress)
  const locationLine = mine.sector || mine.district || mine.country

  return (
    <div className={`orbital-descent-overlay ${fadingGlobe ? 'is-fading' : ''}`} aria-live="polite">
      {/* Halo atmosférico azul-dorado */}
      <div
        className="orbital-atmosphere-halo"
        style={{ opacity: atmosphereOpacity }}
      />

      {/* Capas de nubes / estratosfera expandiéndose al atravesarlas */}
      <div
        className="orbital-cloud-layer orbital-cloud-1"
        style={{
          opacity: cloudOpacity * 0.85,
          transform: `scale(${cloudScale1})`,
        }}
      />
      <div
        className="orbital-cloud-layer orbital-cloud-2"
        style={{
          opacity: cloudOpacity * 0.72,
          transform: `scale(${cloudScale2}) rotate(22deg)`,
        }}
      />
      <div
        className="orbital-cloud-layer orbital-cloud-3"
        style={{
          opacity: cloudOpacity * 0.62,
          transform: `scale(${cloudScale3}) rotate(-18deg)`,
        }}
      />

      {/* Retícula orbital dorada */}
      <div
        className="orbital-reticle"
        style={{
          opacity: reticleOpacity,
          transform: `translate(-50%, -50%) scale(${reticleScale})`,
        }}
      >
        <div className="orbital-reticle-ring" />
        <div className="orbital-reticle-dot" />
      </div>

      {/* Telemetría inferior */}
      <div className="orbital-telemetry-bar">
        <div style={{ minWidth: 0, flex: 1 }}>
          <div className="orbital-telemetry-phase">
            <span className="orbital-telemetry-pulse" />
            <span>{phaseLabel}</span>
            <span className="orbital-telemetry-alt">
              {altitudeKm.toLocaleString('es-ES')} km
            </span>
          </div>
          <div className="orbital-telemetry-title">{mine.name}</div>
          <div className="orbital-telemetry-meta">
            <span>{locationLine}</span>
            <span className="orbital-telemetry-coords">
              {formatCoords(mine.latitude, mine.longitude, 4)}
            </span>
          </div>
        </div>

        <button
          type="button"
          className="orbital-skip-btn"
          onClick={onSkip}
        >
          <FastForward size={13} />
          <span>Saltar</span>
        </button>
      </div>
    </div>
  )
}
