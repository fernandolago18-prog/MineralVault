'use client'

import { useEffect, useRef } from 'react'

interface OrbitalDescentOverlayProps {
  startedAt: number
  durationMs: number
  diveClockRef?: React.MutableRefObject<number | null>
}

const NOISE_SIZE = 128
let cachedCloudNoiseBytes: Uint8Array | null = null

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v
}

function smoothstepJS(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0))
  return t * t * (3 - 2 * t)
}

function hash2Periodic(x: number, y: number, period: number, seed: number): number {
  const px = ((x % period) + period) % period
  const py = ((y % period) + period) % period
  let h = Math.imul(px, 374761393) + Math.imul(py, 668265263) + Math.imul(seed, 1442695041)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

function pySeed(y: number, periodY: number): number {
  const py = ((y % periodY) + periodY) % periodY
  return Math.imul(py, 2246822519)
}

function periodicValueNoise(u: number, v: number, periodX: number, periodY: number, seed: number): number {
  const x = u * periodX
  const y = v * periodY
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const fx = x - ix
  const fy = y - iy
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10)
  const uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10)

  const a = hash2Periodic(ix, iy, periodX, seed + pySeed(iy, periodY))
  const b = hash2Periodic(ix + 1, iy, periodX, seed + pySeed(iy, periodY))
  const c = hash2Periodic(ix, iy + 1, periodX, seed + pySeed(iy + 1, periodY))
  const d = hash2Periodic(ix + 1, iy + 1, periodX, seed + pySeed(iy + 1, periodY))

  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy
}

function periodicWorley(u: number, v: number, period: number, seed: number): number {
  const x = u * period
  const y = v * period
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  let minDistSq = 4.0

  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const cx = ix + dx
      const cy = iy + dy
      const jx = hash2Periodic(cx, cy, period, seed)
      const jy = hash2Periodic(cx, cy, period, seed + 9719)
      const px = cx + 0.12 + jx * 0.76
      const py = cy + 0.12 + jy * 0.76
      const rx = px - x
      const ry = py - y
      const dSq = rx * rx + ry * ry
      if (dSq < minDistSq) minDistSq = dSq
    }
  }

  return 1 - clamp01(Math.sqrt(minDistSq) * 1.04)
}

/**
 * Genera (y cachea en memoria) una textura 128x128 RGBA repetible sin costuras
 * de ruido Perlin-Worley (< 10ms incluso en smartphones modestos; el filtrado LINEAR
 * de WebGL mantiene toda la suavidad volumétrica):
 *  - R: base cúmulo Perlin-Worley
 *  - G: billow Worley multifrecuencia
 *  - B: FBM turbulento de alta frecuencia
 *  - A: campo anisotrópico de cirros fibrosos
 */
function getOrCreateCloudNoise(): Uint8Array {
  if (cachedCloudNoiseBytes) return cachedCloudNoiseBytes

  const bytes = new Uint8Array(NOISE_SIZE * NOISE_SIZE * 4)
  let ptr = 0

  for (let y = 0; y < NOISE_SIZE; y++) {
    const v = y / NOISE_SIZE
    for (let x = 0; x < NOISE_SIZE; x++) {
      const u = x / NOISE_SIZE

      const pLow =
        periodicValueNoise(u, v, 4, 4, 11) * 0.53 +
        periodicValueNoise(u, v, 8, 8, 23) * 0.27 +
        periodicValueNoise(u, v, 16, 16, 37) * 0.13 +
        periodicValueNoise(u, v, 32, 32, 53) * 0.07

      const wLow =
        periodicWorley(u, v, 4, 101) * 0.62 +
        periodicWorley(u, v, 8, 211) * 0.26 +
        periodicWorley(u, v, 16, 307) * 0.12

      const rawPW = (pLow + (1 - wLow) * 0.45) / (1.45 - wLow * 0.55)
      const perlinWorley = clamp01((rawPW * 0.62 + wLow * 0.52 - 0.24) / 0.72)

      const wMid = clamp01(
        periodicWorley(u, v, 8, 401) * 0.56 +
          periodicWorley(u, v, 16, 509) * 0.29 +
          periodicWorley(u, v, 32, 613) * 0.15
      )

      const turbHigh = clamp01(
        periodicValueNoise(u, v, 16, 16, 701) * 0.52 +
          periodicValueNoise(u, v, 32, 32, 809) * 0.31 +
          periodicValueNoise(u, v, 64, 64, 907) * 0.17
      )

      const warpU = (u + (pLow - 0.5) * 0.14 + 1) % 1
      const warpV = (v + (turbHigh - 0.5) * 0.05 + 1) % 1
      const cirrus = clamp01(
        periodicValueNoise(warpU, warpV, 4, 20, 1009) * 0.6 +
          periodicValueNoise(warpU, warpV, 8, 40, 1103) * 0.4
      )

      bytes[ptr++] = Math.round(perlinWorley * 255)
      bytes[ptr++] = Math.round(wMid * 255)
      bytes[ptr++] = Math.round(turbHigh * 255)
      bytes[ptr++] = Math.round(cirrus * 255)
    }
  }

  cachedCloudNoiseBytes = bytes
  return bytes
}

/**
 * Pre-genera en segundo plano la textura Perlin-Worley para eliminar cualquier pausa
 * al pulsar una mina en smartphone.
 */
export function prewarmCloudNoise(): void {
  try {
    getOrCreateCloudNoise()
  } catch {
    // No bloquear el render inicial si falla el precalentamiento
  }
}

const VERT_SRC = `attribute vec2 aPos;
void main() {
  gl_Position = vec4(aPos, 0.0, 1.0);
}`

const CLOUD_STEPS = 8

function buildFragShader(): string {
  const denom = (CLOUD_STEPS - 1).toFixed(1)
  const sliceGap = (1.75 / (CLOUD_STEPS - 1)).toFixed(3)
  const densityGain = '1.46'

  return `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif

uniform sampler2D uNoise;
uniform vec2 uResolution;
uniform float uProgress;

void main() {
  float t = clamp(uProgress, 0.0, 1.0);
  if (t <= 0.22 || t >= 0.80) {
    gl_FragColor = vec4(0.0);
    return;
  }

  vec2 fragUv = gl_FragCoord.xy / uResolution;
  float refRes = mix(min(uResolution.x, uResolution.y), max(uResolution.x, uResolution.y), 0.28);
  vec2 uv = (gl_FragCoord.xy - 0.5 * uResolution) / refRes;
  float r = length(uv);

  // Leve deriva aerodinámica natural al atravesar las capas atmosféricas
  float swayAmp = sin(t * 3.14159265) * 0.016;
  vec2 camSway = vec2(sin(t * 4.4), cos(t * 3.3)) * swayAmp;
  vec3 rd = normalize(vec3((uv + camSway) * 1.22, 1.0));

  vec2 sunDir = normalize(vec2(0.60, 0.52));
  float sunAlign = clamp(dot(normalize(uv + vec2(0.0001)), sunDir) * 0.5 + 0.5, 0.0, 1.0);
  float sunSpot = pow(clamp(1.0 - length(uv - vec2(0.32, 0.26)) * 0.85, 0.0, 1.0), 2.2);

  // Acumulador físico front-to-back con alfa premultiplicado exacto
  vec3 accumPremul = vec3(0.0);
  float transmittance = 1.0;

  // Altitud descendente continua atravesando un único banco de nubes compacto (salida limpia en t ~ 0.71)
  float camZ = smoothstep(0.28, 0.74, t) * 4.75;

  // 1. Inmersión húmeda de visibilidad cero durante el relevo Globo -> Satélite (t ~ 0.50..0.72)
  if (t > 0.50 && t < 0.72) {
    float fogIn = smoothstep(0.505, 0.568, t);
    float fogOut = 1.0 - smoothstep(0.642, 0.715, t);
    float fogCore = fogIn * fogOut;

    vec4 mistA = texture2D(uNoise, fragUv * 0.85 + vec2(t * 0.16, -t * 0.11));
    vec4 mistB = texture2D(uNoise, fragUv * 2.10 - vec2(t * 0.24, t * 0.15));
    float vaporTex = mistA.r * 0.58 + mistB.b * 0.42;

    float fogAlpha = clamp(fogCore * (0.86 + 0.24 * vaporTex), 0.0, 0.994);
    if (t >= 0.568 && t <= 0.642) {
      fogAlpha = max(fogAlpha, 0.994);
    }

    float baseCool = smoothstep(0.54, 0.70, t);
    vec3 upperVapor = vec3(0.965, 0.982, 1.0);
    vec3 lowerVapor = vec3(0.81, 0.875, 0.945);
    vec3 vaporCol = mix(upperVapor, lowerVapor, baseCool);
    vaporCol += vec3(0.03) * (vaporTex - 0.5) + vec3(0.035, 0.032, 0.025) * sunSpot * (1.0 - baseCool);

    accumPremul += transmittance * clamp(vaporCol, 0.0, 1.0) * fogAlpha;
    transmittance *= (1.0 - fogAlpha);
  }

  // 2. Dispersión óptica atmosférica Rayleigh + Mie solo al acercarse a la alta atmósfera
  if (t > 0.24 && t < 0.66 && transmittance > 0.004) {
    float atmoEnv = smoothstep(0.24, 0.48, t) * (1.0 - smoothstep(0.56, 0.66, t));
    float limb = smoothstep(0.04, 0.94, r);

    vec3 deepCobalt = vec3(0.08, 0.32, 0.72);
    vec3 cerulean = vec3(0.28, 0.61, 0.96);
    vec3 mieGlow = vec3(0.87, 0.95, 1.0);

    vec3 skyCol = mix(cerulean, deepCobalt, 0.35 + 0.45 * (1.0 - limb));
    skyCol = mix(skyCol, mieGlow, clamp(sunSpot * 0.68 + limb * sunAlign * 0.38, 0.0, 0.92));

    float skyAlpha = atmoEnv * clamp(0.16 + 0.64 * pow(limb, 1.25) + 0.18 * sunSpot, 0.0, 0.86);
    accumPremul += transmittance * skyCol * skyAlpha;
    transmittance *= (1.0 - skyAlpha);
  }

  // 3. Capa superior de cirros fibrosos de la tropopausa justo antes del banco principal
  float cirrusZ = 1.28;
  if (camZ < cirrusZ + 0.30 && t > 0.30 && t < 0.55 && transmittance > 0.004) {
    float dzC = cirrusZ - camZ;
    float cEnv = smoothstep(0.30, 0.39, t) * smoothstep(-0.26, 0.10, dzC) * (1.0 - smoothstep(0.49, 0.55, t));
    if (cEnv > 0.005) {
      float projC = max(0.10, dzC + 0.24);
      vec2 cUv = (rd.xy / rd.z) * (projC * 0.56) + vec2(0.17, 0.31);
      vec4 cn1 = texture2D(uNoise, cUv);
      vec4 cn2 = texture2D(uNoise, cUv * 2.6 + vec2(cn1.b * 0.05, -0.19));
      float wisps = smoothstep(0.47, 0.85, cn1.a * 0.70 + cn2.b * 0.30);
      float cAlpha = clamp(wisps * cEnv * 0.58, 0.0, 0.65);
      vec3 cCol = mix(vec3(0.80, 0.90, 0.99), vec3(0.99, 0.995, 1.0), 0.45 + 0.55 * sunAlign);
      accumPremul += transmittance * cCol * cAlpha;
      transmittance *= (1.0 - cAlpha);
    }
  }

  // 4. Banco volumétrico único y cohesionado de cúmulos Perlin-Worley (sin segunda tanda al aterrizar)
  if (t > 0.38 && t < 0.73 && transmittance > 0.004) {
    for (int i = 0; i < ${CLOUD_STEPS}; i++) {
      if (transmittance <= 0.004) break;

      float fi = float(i);
      float h = fi / ${denom};
      float sliceZ = 2.15 + fi * ${sliceGap};
      float dz = sliceZ - camZ;

      if (dz > -0.26 && dz < 2.65) {
        float sliceEnv = smoothstep(-0.26, 0.08, dz) * (1.0 - smoothstep(1.80, 2.65, dz));
        sliceEnv *= smoothstep(0.38, 0.47, t) * (1.0 - smoothstep(0.66, 0.73, t));

        float proj = max(0.095, dz + 0.21);
        vec2 offset = vec2(fi * 0.382 + 0.11, fi * 0.618 + 0.27);
        vec2 pUv = (rd.xy / rd.z) * (proj * 0.48) + offset;

        vec4 nBase = texture2D(uNoise, pUv);
        vec4 nDet = texture2D(uNoise, pUv * 3.1 + vec2(nBase.g * 0.065, -nBase.b * 0.065));

        float rawCloud = nBase.r * 0.66 + nBase.g * 0.34;
        float eroded = rawCloud - (1.0 - nDet.b) * 0.25 - (1.0 - nDet.g) * 0.09;

        float threshold = mix(0.24, 0.35, h);
        if (h > 0.35 && t > 0.58) {
          float openProgress = smoothstep(0.58, 0.71, t);
          float holeRadius = openProgress * (0.35 + h * 0.78);
          float raggedDist = r + (nBase.g - 0.5) * 0.30 + (nDet.b - 0.5) * 0.14;
          float clearing = 1.0 - smoothstep(holeRadius * 0.38, holeRadius + 0.30, raggedDist);
          threshold += clearing * 0.62;
        }

        float density = smoothstep(threshold, threshold + 0.34, eroded);

        if (density > 0.004) {
          vec4 nSun = texture2D(uNoise, pUv + sunDir * 0.044);
          float sunOcc = max(0.0, (nSun.r * 0.68 + nSun.g * 0.32) - threshold);
          float beer = exp(-sunOcc * 3.35) * (1.0 - h * 0.46);
          float powder = 1.0 - exp(-density * 4.1);
          float directLight = clamp(beer * (0.42 + 0.78 * powder) + 0.14 * sunAlign, 0.0, 1.0);

          vec3 baseShadow = mix(vec3(0.60, 0.70, 0.82), vec3(0.41, 0.51, 0.64), h);
          vec3 sunlitTop = vec3(1.0, 0.992, 0.976);
          vec3 cloudCol = mix(baseShadow, sunlitTop, smoothstep(0.06, 0.86, directLight));

          float silverRim = (1.0 - smoothstep(0.0, 0.34, density)) * beer;
          cloudCol += vec3(0.15, 0.16, 0.17) * silverRim;

          float stepAlpha = clamp(density * sliceEnv * ${densityGain}, 0.0, 0.92);
          accumPremul += transmittance * clamp(cloudCol, 0.0, 1.0) * stepAlpha;
          transmittance *= (1.0 - stepAlpha);
        }
      }
    }
  }

  // 5. Bruma atmosférica ultra-sutil justo al salir bajo la base de la nube (cielo 100% despejado desde t = 0.78)
  if (t > 0.64 && t < 0.78 && transmittance > 0.004) {
    float aerialEnv = smoothstep(0.64, 0.68, t) * (1.0 - smoothstep(0.71, 0.78, t));
    float edgeMist = 0.45 + 0.55 * smoothstep(0.12, 0.95, r);
    float aerialAlpha = clamp(aerialEnv * edgeMist * 0.15, 0.0, 0.15);
    vec3 aerialCol = vec3(0.78, 0.88, 0.98);
    accumPremul += transmittance * aerialCol * aerialAlpha;
    transmittance *= (1.0 - aerialAlpha);
  }

  float finalAlpha = clamp(1.0 - transmittance, 0.0, 1.0);
  gl_FragColor = vec4(clamp(accumPremul, 0.0, 1.0), finalAlpha);
}
`
}

function compileShader(gl: WebGLRenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type)
  if (!shader) return null
  gl.shaderSource(shader, source.trim())
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    console.warn('[OrbitalDescentOverlay] shader compile failed:', gl.getShaderInfoLog(shader))
    gl.deleteShader(shader)
    return null
  }
  return shader
}

function createFallbackCumulusSprite(): HTMLCanvasElement {
  const size = 256
  const c = document.createElement('canvas')
  c.width = size
  c.height = size
  const ctx = c.getContext('2d')!
  const lobes: Array<[number, number, number, string, string]> = [
    [134, 152, 78, 'rgba(176, 204, 232, 0.72)', 'rgba(176, 204, 232, 0)'],
    [98, 146, 62, 'rgba(186, 212, 238, 0.65)', 'rgba(186, 212, 238, 0)'],
    [126, 128, 86, 'rgba(238, 246, 255, 0.92)', 'rgba(222, 237, 252, 0)'],
    [82, 122, 58, 'rgba(242, 248, 255, 0.88)', 'rgba(230, 242, 255, 0)'],
    [172, 124, 60, 'rgba(240, 247, 255, 0.86)', 'rgba(226, 240, 254, 0)'],
    [116, 98, 62, 'rgba(255, 255, 255, 0.96)', 'rgba(244, 249, 255, 0)'],
    [154, 102, 52, 'rgba(255, 255, 255, 0.92)', 'rgba(242, 248, 255, 0)'],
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
  return c
}

/**
 * Fallback Canvas 2D enriquecido (atmósfera azul + nubes cúmulo pre-renderizadas + niebla Mie)
 * para dispositivos móviles donde WebGL no esté disponible, falle el shader o se pierda el contexto.
 */
function start2DFallback(
  canvas: HTMLCanvasElement,
  getProgress: () => number
): () => void {
  const ctx = canvas.getContext('2d')
  if (!ctx) return () => {}

  const sprite = createFallbackCumulusSprite()
  const GOLDEN_ANGLE = 2.399963229728653
  const puffs = Array.from({ length: 18 }, (_, i) => {
    const f = i / 18
    return {
      angle: i * GOLDEN_ANGLE + 0.55,
      baseDist: i < 4 ? 0.04 : 0.08 + (i % 4) * 0.05,
      spreadDist: i < 4 ? 0.48 + i * 0.14 : 0.95 + (i % 5) * 0.18,
      startScale: 0.35 + (i % 3) * 0.1,
      endScale: 2.85 + (i % 4) * 0.3,
      startT: i < 4 ? 0.42 + i * 0.012 : 0.38 + f * 0.08,
      endT: i < 4 ? 0.71 : 0.64 + f * 0.08,
      alpha: i < 4 ? 0.92 : 0.72 + (i % 3) * 0.07,
      rot: i * 0.85,
      rotSpeed: (i % 2 === 0 ? 1 : -1) * 0.06,
    }
  })

  let width = 1
  let height = 1

  const updateSize = () => {
    const parent = canvas.parentElement
    width = Math.max(1, parent?.clientWidth || canvas.clientWidth || 360)
    height = Math.max(1, parent?.clientHeight || canvas.clientHeight || 360)
    canvas.width = width
    canvas.height = height
  }

  updateSize()
  const ro = new ResizeObserver(updateSize)
  if (canvas.parentElement) ro.observe(canvas.parentElement)

  let rafId = 0
  const draw = () => {
    const t = getProgress()
    ctx.clearRect(0, 0, width, height)

    const cx = width * 0.5
    const cy = height * 0.5
    const maxDim = Math.max(width, height)
    const diag = Math.hypot(cx, cy)

    if (t >= 0.24 && t <= 0.66) {
      const atmoEnv = smoothstepJS(0.24, 0.48, t) * (1 - smoothstepJS(0.56, 0.66, t))
      const grad = ctx.createRadialGradient(cx, cy, diag * 0.14, cx, cy, diag * 1.05)
      grad.addColorStop(0, `rgba(60, 152, 255, ${(0.14 * atmoEnv).toFixed(3)})`)
      grad.addColorStop(0.65, `rgba(52, 142, 245, ${(0.56 * atmoEnv).toFixed(3)})`)
      grad.addColorStop(1, `rgba(176, 224, 255, ${(0.88 * atmoEnv).toFixed(3)})`)
      ctx.fillStyle = grad
      ctx.fillRect(0, 0, width, height)
    }

    if (t >= 0.38 && t <= 0.72) {
      const baseSize = maxDim * 0.36
      for (const p of puffs) {
        if (t < p.startT || t > p.endT) continue
        const local = clamp01((t - p.startT) / (p.endT - p.startT))
        const alpha = p.alpha * smoothstepJS(0, 0.28, local) * (1 - smoothstepJS(0.68, 1, local))
        if (alpha <= 0.01) continue
        const depth = Math.pow(local, 1.45)
        const scale = p.startScale + (p.endScale - p.startScale) * depth
        const dist = diag * (p.baseDist + p.spreadDist * depth)
        const drawW = baseSize * scale * 1.18
        const drawH = baseSize * scale
        ctx.save()
        ctx.globalAlpha = clamp01(alpha)
        ctx.translate(cx + Math.cos(p.angle) * dist, cy + Math.sin(p.angle) * dist)
        ctx.rotate(p.rot + p.rotSpeed * local * 4)
        ctx.drawImage(sprite, -drawW * 0.5, -drawH * 0.5, drawW, drawH)
        ctx.restore()
      }
    }

    if (t >= 0.505 && t <= 0.715) {
      let mistAlpha = 0
      if (t < 0.568) {
        mistAlpha = smoothstepJS(0.505, 0.568, t) * 0.96
      } else if (t <= 0.642) {
        mistAlpha = 0.96
      } else {
        mistAlpha = (1 - smoothstepJS(0.642, 0.715, t)) * 0.96
      }
      if (mistAlpha > 0.01) {
        const baseCool = smoothstepJS(0.54, 0.70, t)
        const rC = Math.round(246 - 40 * baseCool)
        const gC = Math.round(250 - 27 * baseCool)
        const bC = Math.round(255 - 14 * baseCool)
        ctx.fillStyle = `rgba(${rC}, ${gC}, ${bC}, ${mistAlpha.toFixed(3)})`
        ctx.fillRect(0, 0, width, height)
      }
    }

    if (t < 1) {
      rafId = requestAnimationFrame(draw)
    }
  }

  rafId = requestAnimationFrame(draw)

  return () => {
    cancelAnimationFrame(rafId)
    ro.disconnect()
  }
}

/**
 * Descenso atmosférico y perforación volumétrica fotorrealista de nubes en WebGL
 * con fallback enriquecido en Canvas 2D y sincronización exacta con el primer frame del Globo 3D.
 */
export default function OrbitalDescentOverlay({
  startedAt,
  durationMs,
  diveClockRef,
}: OrbitalDescentOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    let localFallbackStart: number | null = null
    const getProgress = () => {
      const now = performance.now()
      const syncedStart = diveClockRef?.current
      if (syncedStart != null) {
        return clamp01((now - syncedStart) / durationMs)
      }
      // Esperar brevemente al primer frame real del globo 3D (evita saltos en móvil)
      if (now - startedAt < 900) {
        return 0
      }
      // Si el globo WebGL nunca arrancó, avanzar igualmente con reloj propio
      if (localFallbackStart == null) {
        localFallbackStart = now
      }
      return clamp01((now - localFallbackStart) / durationMs)
    }

    let cleanupFallback: (() => void) | null = null
    let disposed = false

    const gl = (canvas.getContext('webgl', {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
    }) ||
      canvas.getContext('experimental-webgl', {
        alpha: true,
        premultipliedAlpha: true,
        antialias: false,
        depth: false,
        stencil: false,
      })) as WebGLRenderingContext | null

    if (!gl) {
      return start2DFallback(canvas, getProgress)
    }

    const vert = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC)
    const frag = compileShader(gl, gl.FRAGMENT_SHADER, buildFragShader())
    const program = gl.createProgram()

    if (!vert || !frag || !program) {
      if (vert) gl.deleteShader(vert)
      if (frag) gl.deleteShader(frag)
      if (program) gl.deleteProgram(program)
      return start2DFallback(canvas, getProgress)
    }

    gl.attachShader(program, vert)
    gl.attachShader(program, frag)
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.warn('[OrbitalDescentOverlay] program link failed:', gl.getProgramInfoLog(program))
      gl.deleteProgram(program)
      gl.deleteShader(vert)
      gl.deleteShader(frag)
      return start2DFallback(canvas, getProgress)
    }

    const quadBuffer = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer)
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    )

    const aPosLoc = gl.getAttribLocation(program, 'aPos')
    const uNoiseLoc = gl.getUniformLocation(program, 'uNoise')
    const uResLoc = gl.getUniformLocation(program, 'uResolution')
    const uProgLoc = gl.getUniformLocation(program, 'uProgress')

    const noiseBytes = getOrCreateCloudNoise()
    const noiseTex = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, noiseTex)
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      NOISE_SIZE,
      NOISE_SIZE,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      noiseBytes
    )
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT)

    const updateSize = () => {
      const parent = canvas.parentElement
      const cssW = Math.max(1, parent?.clientWidth || canvas.clientWidth || 640)
      const cssH = Math.max(1, parent?.clientHeight || canvas.clientHeight || 480)
      const dpr = cssW <= 768 ? Math.min(window.devicePixelRatio || 1, 1.25) : Math.min(window.devicePixelRatio || 1, 1.5)
      const pxW = Math.round(cssW * dpr)
      const pxH = Math.round(cssH * dpr)
      if (canvas.width !== pxW || canvas.height !== pxH) {
        canvas.width = pxW
        canvas.height = pxH
      }
      gl.viewport(0, 0, canvas.width, canvas.height)
    }

    updateSize()
    const resizeObserver = new ResizeObserver(updateSize)
    if (canvas.parentElement) resizeObserver.observe(canvas.parentElement)

    gl.useProgram(program)
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer)
    gl.enableVertexAttribArray(aPosLoc)
    gl.vertexAttribPointer(aPosLoc, 2, gl.FLOAT, false, 0, 0)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, noiseTex)
    gl.uniform1i(uNoiseLoc, 0)

    let rafId = 0
    let contextLost = false

    const handleContextLost = (e: Event) => {
      e.preventDefault()
      if (disposed || contextLost) return
      contextLost = true
      cancelAnimationFrame(rafId)
      cleanupFallback = start2DFallback(canvas, getProgress)
    }
    canvas.addEventListener('webglcontextlost', handleContextLost, false)

    const render = () => {
      if (disposed || contextLost) return
      const t = getProgress()

      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.uniform2f(uResLoc, canvas.width, canvas.height)
      gl.uniform1f(uProgLoc, t)
      gl.drawArrays(gl.TRIANGLES, 0, 6)

      if (t < 1) {
        rafId = requestAnimationFrame(render)
      }
    }

    rafId = requestAnimationFrame(render)

    return () => {
      disposed = true
      cancelAnimationFrame(rafId)
      resizeObserver.disconnect()
      canvas.removeEventListener('webglcontextlost', handleContextLost, false)
      cleanupFallback?.()
      if (!contextLost) {
        if (noiseTex) gl.deleteTexture(noiseTex)
        if (quadBuffer) gl.deleteBuffer(quadBuffer)
        gl.deleteProgram(program)
        gl.deleteShader(vert)
        gl.deleteShader(frag)
      }
    }
  }, [startedAt, durationMs, diveClockRef])

  return (
    <div className="orbital-descent-overlay" aria-hidden="true">
      <canvas ref={canvasRef} className="orbital-descent-canvas" />
    </div>
  )
}
