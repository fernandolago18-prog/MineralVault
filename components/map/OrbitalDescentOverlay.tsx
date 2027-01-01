'use client'

import { useEffect, useRef } from 'react'

interface OrbitalDescentOverlayProps {
  startedAt: number
  durationMs: number
}

interface CloudParticle {
  angle: number
  baseDist: number
  spreadDist: number
  startScale: number
  endScale: number
  startT: number
  endT: number
  alpha: number
  rotation: number
  rotSpeed: number
  stretchX: number
  stretchY: number
  band: 'wisp' | 'mid' | 'deck'
}

interface SlipstreamLine {
  angle: number
  offset: number
  length: number
  alpha: number
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0))
  return t * t * (3 - 2 * t)
}

function createCumulusSprite(): HTMLCanvasElement {
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!

  const lobes: Array<[number, number, number, string, string]> = [
    // Cool soft shadow underside
    [134, 152, 78, 'rgba(186, 212, 238, 0.72)', 'rgba(186, 212, 238, 0)'],
    [98, 146, 62, 'rgba(195, 219, 243, 0.65)', 'rgba(195, 219, 243, 0)'],
    // Main fluffy cloud body
    [126, 128, 86, 'rgba(238, 246, 255, 0.92)', 'rgba(222, 237, 252, 0)'],
    [82, 122, 58, 'rgba(242, 248, 255, 0.88)', 'rgba(230, 242, 255, 0)'],
    [172, 124, 60, 'rgba(240, 247, 255, 0.86)', 'rgba(226, 240, 254, 0)'],
    // Sunlit white upper puffs
    [116, 98, 62, 'rgba(255, 255, 255, 0.95)', 'rgba(244, 249, 255, 0)'],
    [154, 102, 52, 'rgba(255, 255, 255, 0.9)', 'rgba(242, 248, 255, 0)'],
  ]

  for (const [cx, cy, r, c0, c1] of lobes) {
    const grad = ctx.createRadialGradient(cx, cy, r * 0.08, cx, cy, r)
    grad.addColorStop(0, c0)
    grad.addColorStop(0.55, c0.replace(/[\d.]+\)$/, m => `${(parseFloat(m) * 0.55).toFixed(3)})`))
    grad.addColorStop(1, c1)
    ctx.fillStyle = grad
    ctx.beginPath()
    ctx.arc(cx, cy, r, 0, Math.PI * 2)
    ctx.fill()
  }

  return canvas
}

function createWispSprite(): HTMLCanvasElement {
  const width = 256
  const height = 128
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')!

  ctx.save()
  ctx.scale(2, 1)
  const blobs: Array<[number, number, number, number]> = [
    [64, 64, 54, 0.58],
    [42, 58, 36, 0.44],
    [88, 68, 38, 0.42],
  ]
  for (const [cx, cy, r, a] of blobs) {
    const grad = ctx.createRadialGradient(cx, cy, r * 0.05, cx, cy, r)
    grad.addColorStop(0, `rgba(244, 250, 255, ${a})`)
    grad.addColorStop(0.5, `rgba(206, 231, 255, ${(a * 0.45).toFixed(3)})`)
    grad.addColorStop(1, 'rgba(206, 231, 255, 0)')
    ctx.fillStyle = grad
    ctx.beginPath()
    ctx.arc(cx, cy, r, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()

  return canvas
}

function buildParticles(): CloudParticle[] {
  const GOLDEN_ANGLE = 2.399963229728653
  const particles: CloudParticle[] = []

  // 1. High-altitude cirrus wisps (entering upper atmosphere)
  for (let i = 0; i < 8; i++) {
    const f = i / 8
    const angle = i * GOLDEN_ANGLE + 0.3
    particles.push({
      angle,
      baseDist: 0.06 + (i % 3) * 0.05,
      spreadDist: 0.85 + f * 0.45,
      startScale: 0.45 + (i % 2) * 0.18,
      endScale: 2.35 + (i % 3) * 0.45,
      startT: 0.28 + (i % 4) * 0.025,
      endT: 0.62 + (i % 3) * 0.03,
      alpha: 0.46 + (i % 3) * 0.09,
      rotation: angle,
      rotSpeed: (i % 2 === 0 ? 1 : -1) * 0.06,
      stretchX: 1.55,
      stretchY: 0.72,
      band: 'wisp',
    })
  }

  // 2. Mid cumulus cloud banks rushing past the camera lens
  for (let i = 0; i < 16; i++) {
    const f = i / 16
    const angle = i * GOLDEN_ANGLE + 1.1
    particles.push({
      angle,
      baseDist: 0.05 + (i % 4) * 0.055,
      spreadDist: 1.05 + (i % 5) * 0.18,
      startScale: 0.2 + (i % 3) * 0.06,
      endScale: 2.8 + (i % 4) * 0.32,
      startT: 0.39 + f * 0.11,
      endT: 0.80 + f * 0.12,
      alpha: 0.72 + (i % 3) * 0.08,
      rotation: (i * 0.7) % (Math.PI * 2),
      rotSpeed: (i % 2 === 0 ? 1 : -1) * (0.08 + (i % 3) * 0.025),
      stretchX: 1.18 + (i % 3) * 0.12,
      stretchY: 0.92 + (i % 2) * 0.1,
      band: 'mid',
    })
  }

  // 3. Dense central cloud deck masking the Globe -> Satellite swap
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2 + 0.42
    particles.push({
      angle,
      baseDist: i === 0 ? 0 : 0.06 + (i % 2) * 0.05,
      spreadDist: i === 0 ? 0.16 : 0.88 + (i % 2) * 0.2,
      startScale: 0.42 + (i % 2) * 0.14,
      endScale: 3.35 + (i % 2) * 0.35,
      startT: 0.46 + i * 0.014,
      endT: 0.79 + (i % 3) * 0.025,
      alpha: 0.92,
      rotation: i * 1.05,
      rotSpeed: (i % 2 === 0 ? 1 : -1) * 0.05,
      stretchX: 1.22,
      stretchY: 1.04,
      band: 'deck',
    })
  }

  return particles
}

function buildSlipstreams(): SlipstreamLine[] {
  const lines: SlipstreamLine[] = []
  for (let i = 0; i < 20; i++) {
    const angle = (i / 20) * Math.PI * 2 + ((i % 3) - 1) * 0.06
    lines.push({
      angle,
      offset: (i % 5) * 0.16,
      length: 0.14 + (i % 4) * 0.055,
      alpha: 0.13 + (i % 3) * 0.05,
    })
  }
  return lines
}

/**
 * Animación cinematográfica de entrada atmosférica y vuelo entre nubes en Canvas 2D:
 * sprites pre-renderizados fuera de pantalla para 60fps reales sin re-renders de React.
 */
export default function OrbitalDescentOverlay({
  startedAt,
  durationMs,
}: OrbitalDescentOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const cumulusSprite = createCumulusSprite()
    const wispSprite = createWispSprite()
    const particles = buildParticles()
    const slipstreams = buildSlipstreams()

    let width = 1
    let height = 1

    const updateSize = () => {
      const parent = canvas.parentElement
      const cssW = Math.max(1, parent?.clientWidth || canvas.clientWidth || 640)
      const cssH = Math.max(1, parent?.clientHeight || canvas.clientHeight || 480)
      const dpr = cssW <= 768 ? 1 : Math.min(window.devicePixelRatio || 1, 1.5)
      width = cssW
      height = cssH
      canvas.width = Math.round(cssW * dpr)
      canvas.height = Math.round(cssH * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }

    updateSize()
    const resizeObserver = new ResizeObserver(updateSize)
    if (canvas.parentElement) resizeObserver.observe(canvas.parentElement)

    let rafId = 0

    const drawFrame = () => {
      const elapsed = performance.now() - startedAt
      const t = clamp01(elapsed / durationMs)

      ctx.clearRect(0, 0, width, height)

      const cx = width * 0.5
      const cy = height * 0.5
      const maxDim = Math.max(width, height)
      const diagRadius = Math.hypot(cx, cy)

      // 1. Entrada en la atmósfera (halo estratosférico azul + dispersión solar + líneas de velocidad)
      if (t >= 0.14 && t <= 0.68) {
        const atmoT = clamp01((t - 0.14) / 0.52)
        const atmoEnv = Math.pow(Math.sin(atmoT * Math.PI), 0.72)

        const limbGrad = ctx.createRadialGradient(
          cx,
          cy,
          diagRadius * 0.2,
          cx,
          cy,
          diagRadius * 1.04
        )
        limbGrad.addColorStop(0, 'rgba(54, 152, 255, 0)')
        limbGrad.addColorStop(0.28, `rgba(54, 152, 255, ${(0.08 * atmoEnv).toFixed(3)})`)
        limbGrad.addColorStop(0.66, `rgba(54, 152, 255, ${(0.56 * atmoEnv).toFixed(3)})`)
        limbGrad.addColorStop(1, `rgba(158, 222, 255, ${(0.84 * atmoEnv).toFixed(3)})`)
        ctx.fillStyle = limbGrad
        ctx.fillRect(0, 0, width, height)

        const scatterGrad = ctx.createRadialGradient(
          cx,
          cy,
          0,
          cx,
          cy,
          diagRadius * 0.95
        )
        scatterGrad.addColorStop(0, `rgba(115, 190, 255, ${(0.24 * atmoEnv).toFixed(3)})`)
        scatterGrad.addColorStop(0.6, `rgba(88, 172, 255, ${(0.18 * atmoEnv).toFixed(3)})`)
        scatterGrad.addColorStop(1, 'rgba(88, 172, 255, 0)')
        ctx.fillStyle = scatterGrad
        ctx.fillRect(0, 0, width, height)

        if (t >= 0.22 && t <= 0.6) {
          const streakT = clamp01((t - 0.22) / 0.38)
          const streakEnv = Math.sin(streakT * Math.PI)
          ctx.save()
          ctx.lineCap = 'round'
          for (const line of slipstreams) {
            const cycle = (streakT * 1.85 + line.offset) % 1
            const rInner = diagRadius * (0.24 + cycle * 0.66)
            const rOuter = rInner + diagRadius * (line.length * (0.55 + cycle * 0.7))
            const cosA = Math.cos(line.angle)
            const sinA = Math.sin(line.angle)
            const x0 = cx + cosA * rInner
            const y0 = cy + sinA * rInner
            const x1 = cx + cosA * rOuter
            const y1 = cy + sinA * rOuter
            const lineAlpha = line.alpha * streakEnv * Math.sin(cycle * Math.PI)
            if (lineAlpha <= 0.005) continue
            ctx.strokeStyle = `rgba(205, 236, 255, ${lineAlpha.toFixed(3)})`
            ctx.lineWidth = 1.4 + cycle * 1.1
            ctx.beginPath()
            ctx.moveTo(x0, y0)
            ctx.lineTo(x1, y1)
            ctx.stroke()
          }
          ctx.restore()
        }
      }

      // 2. Vuelo a través de las capas de nubes (cirros -> cúmulos medios -> cubierta central)
      if (t >= 0.28 && t <= 0.94) {
        const baseSpriteSize = maxDim * 0.34

        for (const p of particles) {
          if (t < p.startT || t > p.endT) continue
          const local = clamp01((t - p.startT) / (p.endT - p.startT))

          const fadeIn = smoothstep(0, 0.28, local)
          const fadeOut = 1 - smoothstep(0.68, 1, local)
          const opacity = p.alpha * fadeIn * fadeOut
          if (opacity <= 0.008) continue

          // Aceleración no lineal para sensación real de profundidad atravesando las nubes
          const depth = Math.pow(local, 1.55)
          const scale = p.startScale + (p.endScale - p.startScale) * depth
          const dist = diagRadius * (p.baseDist + p.spreadDist * depth)

          const x = cx + Math.cos(p.angle) * dist
          const y = cy + Math.sin(p.angle) * dist
          const drawW = baseSpriteSize * scale * p.stretchX
          const drawH =
            (p.band === 'wisp' ? baseSpriteSize * 0.5 : baseSpriteSize) *
            scale *
            p.stretchY

          ctx.save()
          ctx.globalAlpha = clamp01(opacity)
          ctx.translate(x, y)
          ctx.rotate(p.rotation + p.rotSpeed * local * 4)
          ctx.drawImage(
            p.band === 'wisp' ? wispSprite : cumulusSprite,
            -drawW * 0.5,
            -drawH * 0.5,
            drawW,
            drawH
          )
          ctx.restore()
        }

        // Bruma luminosa blanca-azulada en el núcleo de la nube (oculta el relevo Globo -> Satélite)
        if (t >= 0.51 && t <= 0.8) {
          let mistAlpha = 0
          if (t < 0.57) {
            mistAlpha = smoothstep(0.51, 0.57, t) * 0.9
          } else if (t <= 0.66) {
            mistAlpha = 0.9
          } else {
            mistAlpha = (1 - smoothstep(0.66, 0.8, t)) * 0.9
          }

          if (mistAlpha > 0.005) {
            const mistGrad = ctx.createRadialGradient(
              cx,
              cy,
              0,
              cx,
              cy,
              diagRadius * 1.15
            )
            mistGrad.addColorStop(0, `rgba(245, 251, 255, ${mistAlpha.toFixed(3)})`)
            mistGrad.addColorStop(
              0.68,
              `rgba(226, 242, 255, ${(mistAlpha * 0.92).toFixed(3)})`
            )
            mistGrad.addColorStop(
              1,
              `rgba(214, 236, 255, ${(mistAlpha * 0.86).toFixed(3)})`
            )
            ctx.fillStyle = mistGrad
            ctx.fillRect(0, 0, width, height)
          }
        }
      }

      if (t < 1) {
        rafId = requestAnimationFrame(drawFrame)
      }
    }

    rafId = requestAnimationFrame(drawFrame)

    return () => {
      cancelAnimationFrame(rafId)
      resizeObserver.disconnect()
    }
  }, [startedAt, durationMs])

  return (
    <div className="orbital-descent-overlay" aria-hidden="true">
      <canvas ref={canvasRef} className="orbital-descent-canvas" />
    </div>
  )
}
