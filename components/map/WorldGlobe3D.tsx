'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { Pause, Play, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react'
import { feature, mesh } from 'topojson-client'
import worldAtlasData from 'world-atlas/countries-50m.json'
import type { Topology, GeometryCollection } from 'topojson-specification'
import type { FeatureCollection, Geometry, MultiLineString, Position } from 'geojson'
import type { Continent, Mine } from '@/types/database'
import { CONTINENT_LABELS } from '@/types/database'
import {
  CONTINENTS_CONFIG,
  isoNumericToContinent,
  latLngToVector3Tuple,
} from '@/lib/geo/continents'
import { SIERRA_MINERA_CENTER } from '@/lib/geo/sierra-minera-seed'

export interface GlobePin {
  id: string
  label: string
  subtitle?: string
  lat: number
  lng: number
  continent?: Continent | null
  kind: 'mine' | 'specimen' | 'featured'
  specimenCount: number
  mine?: Mine
}

export interface OrbitalDiveProgress {
  progress: number
  phase: 'orbit' | 'atmosphere' | 'arrival'
  altitudeKm: number
}

interface WorldGlobe3DProps {
  pins: GlobePin[]
  activeContinent: Continent | 'all'
  selectedMineId: string | null
  diveTarget?: { lat: number; lng: number; id: string; startedAt: number } | null
  diveClockRef?: React.MutableRefObject<number | null>
  onDiveProgress?: (info: OrbitalDiveProgress) => void
  onDivePeak?: () => void
  onDiveComplete?: () => void
  onSelectPin: (pin: GlobePin) => void
  onSelectContinent?: (continent: Continent | 'all') => void
  onOpenSierraMinera: () => void
  height?: string
}

const GLOBE_RADIUS = 1.0
const MIN_GLOBE_DIST = 1.14
const MAX_GLOBE_DIST = 4.4
const LABEL_CONTINENTS = CONTINENTS_CONFIG.filter(c => c.key !== 'Antarctica')

const COUNTRY_LABELS: Array<{ key: string; label: string; lat: number; lng: number }> = [
  { key: 'es', label: 'España', lat: 40.3, lng: -3.7 },
  { key: 'pt', label: 'Portugal', lat: 39.6, lng: -8.1 },
  { key: 'fr', label: 'Francia', lat: 46.6, lng: 2.3 },
  { key: 'it', label: 'Italia', lat: 42.6, lng: 12.6 },
  { key: 'de', label: 'Alemania', lat: 51.1, lng: 10.4 },
  { key: 'gb', label: 'Reino Unido', lat: 54.4, lng: -2.4 },
  { key: 'ch', label: 'Suiza', lat: 46.8, lng: 8.2 },
  { key: 'no', label: 'Noruega', lat: 62.5, lng: 10.0 },
  { key: 'se', label: 'Suecia', lat: 62.2, lng: 15.6 },
  { key: 'pl', label: 'Polonia', lat: 52.1, lng: 19.4 },
  { key: 'cz', label: 'Rep. Checa', lat: 49.8, lng: 15.5 },
  { key: 'ro', label: 'Rumanía', lat: 45.9, lng: 24.9 },
  { key: 'bg', label: 'Bulgaria', lat: 42.7, lng: 25.5 },
  { key: 'gr', label: 'Grecia', lat: 39.1, lng: 22.0 },
  { key: 'xk', label: 'Kosovo', lat: 42.6, lng: 20.9 },
  { key: 'ua', label: 'Ucrania', lat: 49.0, lng: 31.4 },
  { key: 'tr', label: 'Turquía', lat: 39.0, lng: 35.2 },
  { key: 'ru', label: 'Rusia', lat: 61.5, lng: 90.0 },
  { key: 'kz', label: 'Kazajistán', lat: 48.0, lng: 67.2 },
  { key: 'ma', label: 'Marruecos', lat: 31.8, lng: -6.2 },
  { key: 'dz', label: 'Argelia', lat: 28.0, lng: 2.0 },
  { key: 'eg', label: 'Egipto', lat: 26.8, lng: 30.8 },
  { key: 'ng', label: 'Nigeria', lat: 9.1, lng: 8.7 },
  { key: 'et', label: 'Etiopía', lat: 9.1, lng: 40.5 },
  { key: 'cd', label: 'RD Congo', lat: -3.5, lng: 23.6 },
  { key: 'tz', label: 'Tanzania', lat: -6.4, lng: 34.9 },
  { key: 'zm', label: 'Zambia', lat: -13.1, lng: 27.8 },
  { key: 'mz', label: 'Mozambique', lat: -18.7, lng: 35.5 },
  { key: 'na', label: 'Namibia', lat: -22.6, lng: 17.1 },
  { key: 'za', label: 'Sudáfrica', lat: -29.0, lng: 24.5 },
  { key: 'mg', label: 'Madagascar', lat: -18.8, lng: 46.9 },
  { key: 'us', label: 'EE. UU.', lat: 39.5, lng: -98.4 },
  { key: 'ca', label: 'Canadá', lat: 57.5, lng: -106.0 },
  { key: 'mx', label: 'México', lat: 23.6, lng: -102.5 },
  { key: 'co', label: 'Colombia', lat: 4.6, lng: -74.1 },
  { key: 'pe', label: 'Perú', lat: -9.5, lng: -75.0 },
  { key: 'br', label: 'Brasil', lat: -13.5, lng: -51.9 },
  { key: 'bo', label: 'Bolivia', lat: -16.3, lng: -63.6 },
  { key: 'cl', label: 'Chile', lat: -30.5, lng: -71.0 },
  { key: 'ar', label: 'Argentina', lat: -35.4, lng: -64.5 },
  { key: 'uy', label: 'Uruguay', lat: -32.5, lng: -55.8 },
  { key: 'cn', label: 'China', lat: 35.8, lng: 104.2 },
  { key: 'mn', label: 'Mongolia', lat: 46.8, lng: 103.8 },
  { key: 'jp', label: 'Japón', lat: 36.2, lng: 138.3 },
  { key: 'in', label: 'India', lat: 22.0, lng: 79.0 },
  { key: 'pk', label: 'Pakistán', lat: 30.4, lng: 69.3 },
  { key: 'af', label: 'Afganistán', lat: 33.9, lng: 67.7 },
  { key: 'ir', label: 'Irán', lat: 32.4, lng: 53.7 },
  { key: 'sa', label: 'Arabia Saudí', lat: 23.9, lng: 45.1 },
  { key: 'np', label: 'Nepal', lat: 28.4, lng: 84.1 },
  { key: 'mm', label: 'Myanmar', lat: 21.9, lng: 96.0 },
  { key: 'vn', label: 'Vietnam', lat: 15.9, lng: 107.6 },
  { key: 'ph', label: 'Filipinas', lat: 12.9, lng: 121.8 },
  { key: 'id', label: 'Indonesia', lat: -2.0, lng: 118.0 },
  { key: 'au', label: 'Australia', lat: -25.3, lng: 133.8 },
  { key: 'nz', label: 'Nueva Zelanda', lat: -41.5, lng: 172.5 },
]

function getBaseFov(aspect: number): number {
  return aspect < 1 ? Math.min(54, 42 / Math.pow(Math.max(0.55, aspect), 0.38)) : 42
}

interface VectorGlobeBuffers {
  coastPositions: Float32Array
  borderPositions: Float32Array
  graticulePositions: Float32Array
  equatorPositions: Float32Array
}

let cachedVectorGlobeBuffers: VectorGlobeBuffers | null = null

function pushSubdividedLine(
  out: number[],
  lng0: number,
  lat0: number,
  lng1: number,
  lat1: number,
  radius: number
): void {
  const dlng = lng1 - lng0
  const dlat = lat1 - lat0
  if (Math.abs(dlng) > 180) return
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dlng), Math.abs(dlat)) / 2.2))
  let prev = latLngToVector3Tuple(lat0, lng0, radius)
  for (let s = 1; s <= steps; s++) {
    const f = s / steps
    const curr = latLngToVector3Tuple(lat0 + dlat * f, lng0 + dlng * f, radius)
    out.push(prev[0], prev[1], prev[2], curr[0], curr[1], curr[2])
    prev = curr
  }
}

function multiLineToPositions(mls: MultiLineString, radius: number): Float32Array {
  const out: number[] = []
  for (const line of mls.coordinates) {
    for (let i = 1; i < line.length; i++) {
      const [lng0, lat0] = line[i - 1]
      const [lng1, lat1] = line[i]
      pushSubdividedLine(out, lng0, lat0, lng1, lat1, radius)
    }
  }
  return new Float32Array(out)
}

function getVectorGlobeBuffers(): VectorGlobeBuffers {
  if (cachedVectorGlobeBuffers) return cachedVectorGlobeBuffers

  const topology = worldAtlasData as unknown as Topology<{
    countries: GeometryCollection<{ name?: string }>
  }>
  const coastMls = mesh(topology, topology.objects.countries, (a, b) => a === b)
  const borderMls = mesh(topology, topology.objects.countries, (a, b) => a !== b)

  const graticule: number[] = []
  const graticuleR = GLOBE_RADIUS * 1.0014
  for (let lng = -180; lng < 180; lng += 15) {
    for (let lat = -84; lat < 84; lat += 3) {
      const p0 = latLngToVector3Tuple(lat, lng, graticuleR)
      const p1 = latLngToVector3Tuple(lat + 3, lng, graticuleR)
      graticule.push(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2])
    }
  }
  for (let lat = -75; lat <= 75; lat += 15) {
    if (lat === 0) continue
    for (let lng = -180; lng < 180; lng += 3) {
      const p0 = latLngToVector3Tuple(lat, lng, graticuleR)
      const p1 = latLngToVector3Tuple(lat, lng + 3, graticuleR)
      graticule.push(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2])
    }
  }

  const equator: number[] = []
  const equatorR = GLOBE_RADIUS * 1.0016
  for (let lng = -180; lng < 180; lng += 3) {
    const p0 = latLngToVector3Tuple(0, lng, equatorR)
    const p1 = latLngToVector3Tuple(0, lng + 3, equatorR)
    equator.push(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2])
  }

  cachedVectorGlobeBuffers = {
    coastPositions: multiLineToPositions(coastMls, GLOBE_RADIUS * 1.0026),
    borderPositions: multiLineToPositions(borderMls, GLOBE_RADIUS * 1.0020),
    graticulePositions: new Float32Array(graticule),
    equatorPositions: new Float32Array(equator),
  }
  return cachedVectorGlobeBuffers
}

function buildWorldTexture(activeContinent: Continent | 'all', highRes = false): HTMLCanvasElement {
  const width = highRes ? 4096 : 2048
  const height = highRes ? 2048 : 1024
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')!

  // Deep museum ocean gradient
  const oceanGrad = ctx.createLinearGradient(0, 0, 0, height)
  oceanGrad.addColorStop(0, '#07090f')
  oceanGrad.addColorStop(0.5, '#0b101b')
  oceanGrad.addColorStop(1, '#06080d')
  ctx.fillStyle = oceanGrad
  ctx.fillRect(0, 0, width, height)

  // Helper to project GeoJSON ring to equirectangular canvas (solid fills only; borders/coastlines are crisp 3D vectors)
  const drawRing = (ring: Position[]) => {
    if (!ring || ring.length === 0) return
    for (let i = 0; i < ring.length; i++) {
      const [lng, lat] = ring[i]
      const x = ((lng + 180) / 360) * width
      const y = ((90 - lat) / 180) * height
      if (i === 0) {
        ctx.moveTo(x, y)
      } else {
        const [prevLng] = ring[i - 1]
        if (Math.abs(lng - prevLng) > 180) {
          ctx.moveTo(x, y)
        } else {
          ctx.lineTo(x, y)
        }
      }
    }
  }

  const topology = worldAtlasData as unknown as Topology<{
    countries: GeometryCollection<{ name?: string }>
  }>
  const countriesGeo = feature(
    topology,
    topology.objects.countries
  ) as unknown as FeatureCollection<Geometry, { name?: string }>

  for (const feat of countriesGeo.features) {
    const continent = isoNumericToContinent(feat.id)
    const isHighlighted = activeContinent !== 'all' && continent === activeContinent
    const geom = feat.geometry
    if (!geom) continue

    ctx.beginPath()
    if (geom.type === 'Polygon') {
      for (const ring of geom.coordinates) {
        drawRing(ring)
      }
    } else if (geom.type === 'MultiPolygon') {
      for (const poly of geom.coordinates) {
        for (const ring of poly) {
          drawRing(ring)
        }
      }
    }

    if (isHighlighted) {
      ctx.fillStyle = 'rgba(197, 160, 89, 0.28)'
    } else {
      ctx.fillStyle = continent === 'Antarctica' ? '#1d2332' : '#242c3d'
    }
    ctx.fill('evenodd')
  }

  return canvas
}

/**
 * Globo terráqueo 3D interactivo basado en Three.js + TopoJSON (world-atlas).
 * Permite explorar continentes, minas catalogadas y ejemplares geolocalizados,
 * con baliza pulsante destacada en la Sierra Minera de Cartagena–La Unión.
 */
export default function WorldGlobe3D({
  pins,
  activeContinent,
  selectedMineId,
  diveTarget = null,
  diveClockRef,
  onDiveProgress,
  onDivePeak,
  onDiveComplete,
  onSelectPin,
  onSelectContinent,
  onOpenSierraMinera,
  height = '100%',
}: WorldGlobe3DProps) {
  const mountRef = useRef<HTMLDivElement>(null)
  const onSelectPinRef = useRef(onSelectPin)
  const onOpenSierraRef = useRef(onOpenSierraMinera)
  const onDiveProgressRef = useRef(onDiveProgress)
  const onDivePeakRef = useRef(onDivePeak)
  const onDiveCompleteRef = useRef(onDiveComplete)
  const diveClockRefProp = useRef(diveClockRef)
  const isDivingRef = useRef(Boolean(diveTarget))
  const continentLabelRefs = useRef<Record<string, HTMLButtonElement | null>>({})
  const countryLabelRefs = useRef<Record<string, HTMLSpanElement | null>>({})
  const highResTextureRef = useRef(false)
  const [autoRotateEnabled, setAutoRotateEnabled] = useState(true)
  const [webglUnavailable, setWebglUnavailable] = useState(false)
  const autoRotateRef = useRef(true)
  const [hoverInfo, setHoverInfo] = useState<{
    x: number
    y: number
    containerWidth: number
    label: string
    subtitle?: string
    count: number
    isFeatured?: boolean
  } | null>(null)

  const cameraTargetRef = useRef<{ pos: THREE.Vector3; active: boolean }>({
    pos: new THREE.Vector3(...latLngToVector3Tuple(37.6, -0.86, 2.55)),
    active: false,
  })
  const globeTextureRef = useRef<THREE.CanvasTexture | null>(null)
  const controlsRef = useRef<OrbitControls | null>(null)
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null)
  const pinsGroupRef = useRef<THREE.Group | null>(null)
  const pinNodesRef = useRef<THREE.Group[]>([])
  const clickableMeshesRef = useRef<THREE.Mesh[]>([])
  const pinDisposablesRef = useRef<Array<{ dispose: () => void }>>([])
  const sharedPinGeosRef = useRef<{
    pinGeo: THREE.SphereGeometry
    hitGeo: THREE.SphereGeometry
    hitMat: THREE.MeshBasicMaterial
    stemGeo: THREE.CylinderGeometry
    beaconHitGeo: THREE.SphereGeometry
    beaconHitMat: THREE.MeshBasicMaterial
    ringGeo: THREE.RingGeometry
    ringMat: THREE.MeshBasicMaterial
  } | null>(null)
  const pulseRingRef = useRef<THREE.Mesh | null>(null)
  const pulseRingMatRef = useRef<THREE.MeshBasicMaterial | null>(null)
  const atmosMatRef = useRef<THREE.ShaderMaterial | null>(null)
  const reentryMatRef = useRef<THREE.ShaderMaterial | null>(null)
  const borderMatRef = useRef<THREE.LineBasicMaterial | null>(null)
  const coastMatRef = useRef<THREE.LineBasicMaterial | null>(null)
  const graticuleMatRef = useRef<THREE.LineBasicMaterial | null>(null)
  const equatorMatRef = useRef<THREE.LineBasicMaterial | null>(null)
  const starsRef = useRef<THREE.Points | null>(null)
  const diveTargetRef = useRef(diveTarget)
  const diveStateRef = useRef<{
    active: boolean
    id: string
    startMs: number
    durationMs: number
    startDir: THREE.Vector3
    endDir: THREE.Vector3
    approachTangent: THREE.Vector3
    startAngle: number
    startRadius: number
    startFov: number
    peaked: boolean
    completed: boolean
  }>({
    active: false,
    id: '',
    startMs: 0,
    durationMs: 4100,
    startDir: new THREE.Vector3(0, 0, 1),
    endDir: new THREE.Vector3(0, 0, 1),
    approachTangent: new THREE.Vector3(0, -1, 0),
    startAngle: 0,
    startRadius: 2.55,
    startFov: 42,
    peaked: false,
    completed: false,
  })

  const beginDiveIfReady = useCallback((target: { lat: number; lng: number; id: string; startedAt: number } | null) => {
    const cam = cameraRef.current
    const controls = controlsRef.current
    isDivingRef.current = Boolean(target)

    if (!target) {
      diveStateRef.current.active = false
      diveStateRef.current.id = ''
      diveStateRef.current.peaked = false
      diveStateRef.current.completed = false
      if (controls) {
        controls.target.set(0, 0, 0)
        controls.enabled = true
      }
      if (cam) {
        cam.up.set(0, 1, 0)
        const baseFov = getBaseFov(cam.aspect || 1)
        if (Math.abs(cam.fov - baseFov) > 0.05) {
          cam.fov = baseFov
          cam.updateProjectionMatrix()
        }
      }
      if (starsRef.current) starsRef.current.scale.setScalar(1)
      if (pinsGroupRef.current) pinsGroupRef.current.scale.setScalar(1)
      if (atmosMatRef.current) {
        atmosMatRef.current.uniforms.glowIntensity.value = 1.0
        atmosMatRef.current.uniforms.glowColor.value.setHex(0xc5a059)
      }
      if (reentryMatRef.current) {
        reentryMatRef.current.uniforms.uReentry.value = 0.0
      }
      return
    }

    if (!cam) return
    if (diveStateRef.current.id === target.id) return
    setHoverInfo(null)
    cameraTargetRef.current.active = false
    if (controls) {
      controls.autoRotate = false
      controls.enabled = false
    }

    const startRadius = Math.max(1.4, cam.position.length())
    const startDir = cam.position.clone().normalize()
    const endDir = new THREE.Vector3(...latLngToVector3Tuple(target.lat, target.lng, 1)).normalize()
    const startAngle = startDir.angleTo(endDir)

    // Vector tangente estable para trazar una aproximación orbital oblicua viendo el horizonte curvo
    const rawTangent = startDir.clone().sub(endDir.clone().multiplyScalar(startDir.dot(endDir)))
    if (rawTangent.lengthSq() < 0.0004) {
      const refAxis = Math.abs(endDir.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, -1, 0)
      rawTangent.copy(refAxis).sub(endDir.clone().multiplyScalar(refAxis.dot(endDir)))
    }
    const approachTangent = rawTangent.normalize()

    diveStateRef.current = {
      active: true,
      id: target.id,
      // 0 arranca el reloj en el primer frame realmente pintado (evita saltos en móvil tras montar WebGL)
      startMs: 0,
      durationMs: 4100,
      startDir,
      endDir,
      approachTangent,
      startAngle,
      startRadius,
      startFov: cam.fov,
      peaked: false,
      completed: false,
    }
  }, [])

  useEffect(() => {
    onSelectPinRef.current = onSelectPin
  }, [onSelectPin])

  useEffect(() => {
    onOpenSierraRef.current = onOpenSierraMinera
  }, [onOpenSierraMinera])

  useEffect(() => {
    onDiveProgressRef.current = onDiveProgress
  }, [onDiveProgress])

  useEffect(() => {
    onDivePeakRef.current = onDivePeak
  }, [onDivePeak])

  useEffect(() => {
    onDiveCompleteRef.current = onDiveComplete
  }, [onDiveComplete])

  useEffect(() => {
    diveClockRefProp.current = diveClockRef
  }, [diveClockRef])

  // Start or reset orbital dive when diveTarget changes
  useEffect(() => {
    diveTargetRef.current = diveTarget
    beginDiveIfReady(diveTarget)
  }, [diveTarget, beginDiveIfReady])

  useEffect(() => {
    autoRotateRef.current = autoRotateEnabled
    if (controlsRef.current && !isDivingRef.current) {
      controlsRef.current.autoRotate = autoRotateEnabled && activeContinent === 'all' && !selectedMineId
    }
  }, [autoRotateEnabled, activeContinent, selectedMineId])

  // Smooth camera transition when active continent changes
  useEffect(() => {
    if (selectedMineId || isDivingRef.current) return
    if (activeContinent === 'all') {
      cameraTargetRef.current = {
        pos: new THREE.Vector3(...latLngToVector3Tuple(32, 0, 2.65)),
        active: true,
      }
      if (controlsRef.current) controlsRef.current.autoRotate = autoRotateRef.current
      return
    }
    const cfg = CONTINENTS_CONFIG.find(c => c.key === activeContinent)
    if (cfg) {
      cameraTargetRef.current = {
        pos: new THREE.Vector3(...latLngToVector3Tuple(cfg.center[0], cfg.center[1], cfg.globeDistance)),
        active: true,
      }
      if (controlsRef.current) controlsRef.current.autoRotate = false
    }
  }, [activeContinent, selectedMineId])

  // Smooth camera fly-to selected mine
  useEffect(() => {
    if (!selectedMineId || isDivingRef.current) return
    const targetPin = pins.find(p => p.mine?.id === selectedMineId)
    if (!targetPin) return
    cameraTargetRef.current = {
      pos: new THREE.Vector3(...latLngToVector3Tuple(targetPin.lat, targetPin.lng, 2.15)),
      active: true,
    }
    if (controlsRef.current) controlsRef.current.autoRotate = false
  }, [selectedMineId, pins])

  // Redraw texture when continent highlight changes
  useEffect(() => {
    if (!globeTextureRef.current) return
    const nextCanvas = buildWorldTexture(activeContinent, highResTextureRef.current)
    globeTextureRef.current.image = nextCanvas
    globeTextureRef.current.needsUpdate = true
  }, [activeContinent])

  // Main Three.js scene lifecycle
  useEffect(() => {
    const container = mountRef.current
    if (!container) return

    const width = container.clientWidth || 640
    const heightPx = container.clientHeight || 520
    const isMobileViewport = typeof window !== 'undefined' && window.innerWidth <= 768
    const sphereSegs = isMobileViewport ? 72 : 96

    const scene = new THREE.Scene()
    // near = 0.005 evita cualquier recorte de geometría al rasar las nubes a baja órbita
    const camera = new THREE.PerspectiveCamera(getBaseFov(width / heightPx), width / heightPx, 0.005, 100)
    const initialCam = latLngToVector3Tuple(36.0, -4.0, 2.55)
    camera.position.set(...initialCam)
    camera.lookAt(0, 0, 0)
    cameraRef.current = camera

    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      })
    } catch (err) {
      console.warn('[WorldGlobe3D WebGL unavailable]:', err)
      queueMicrotask(() => setWebglUnavailable(true))
      if (diveTargetRef.current) {
        onDivePeakRef.current?.()
      }
      return
    }
    renderer.setSize(width, heightPx)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobileViewport ? 1.5 : 2))
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.15
    container.appendChild(renderer.domElement)

    const handleContextLost = (e: Event) => {
      e.preventDefault()
      if (diveStateRef.current.active && !diveStateRef.current.peaked) {
        diveStateRef.current.peaked = true
        onDivePeakRef.current?.()
      }
    }
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost, false)

    // Lighting — uniforme desde cualquier ángulo (luces principales acopladas a la cámara)
    scene.add(camera)
    const ambientLight = new THREE.AmbientLight(0xeef2fa, 1.85)
    scene.add(ambientLight)
    const hemiLight = new THREE.HemisphereLight(0xfff7e6, 0x3b4d70, 0.75)
    scene.add(hemiLight)
    const sunLight = new THREE.DirectionalLight(0xfff6e5, 1.35)
    sunLight.position.set(2.5, 2.2, 3.5)
    scene.add(sunLight.target)
    camera.add(sunLight)
    const rimLight = new THREE.DirectionalLight(0x7fa2d4, 0.65)
    rimLight.position.set(-3, -1.5, 1.5)
    camera.add(rimLight)

    // Subtle starfield
    const starCount = 900
    const starPositions = new Float32Array(starCount * 3)
    for (let i = 0; i < starCount; i++) {
      const r = 8 + Math.random() * 14
      const u = Math.random()
      const v = Math.random()
      const theta = 2 * Math.PI * u
      const phi = Math.acos(2 * v - 1)
      starPositions[i * 3] = r * Math.sin(phi) * Math.cos(theta)
      starPositions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta)
      starPositions[i * 3 + 2] = r * Math.cos(phi)
    }
    const starGeo = new THREE.BufferGeometry()
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3))
    const starMat = new THREE.PointsMaterial({
      color: 0xe6decb,
      size: 0.045,
      transparent: true,
      opacity: 0.55,
      sizeAttenuation: true,
    })
    const stars = new THREE.Points(starGeo, starMat)
    scene.add(stars)
    starsRef.current = stars

    // Earth sphere with procedural TopoJSON canvas texture (countries-50m)
    const useHighRes = !isMobileViewport && renderer.capabilities.maxTextureSize >= 4096
    highResTextureRef.current = useHighRes
    const earthCanvas = buildWorldTexture(activeContinent, useHighRes)
    const earthTexture = new THREE.CanvasTexture(earthCanvas)
    earthTexture.colorSpace = THREE.SRGBColorSpace
    earthTexture.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), isMobileViewport ? 4 : 8)
    globeTextureRef.current = earthTexture

    const earthGeo = new THREE.SphereGeometry(GLOBE_RADIUS, sphereSegs, sphereSegs)
    const earthMat = new THREE.MeshStandardMaterial({
      map: earthTexture,
      roughness: 0.84,
      metalness: 0.06,
    })
    const earthMesh = new THREE.Mesh(earthGeo, earthMat)
    scene.add(earthMesh)

    // Crisp 3D vector graticule, equator, country borders & coastlines (resolution-independent at any zoom)
    const vecBuf = getVectorGlobeBuffers()
    const graticuleGeo = new THREE.BufferGeometry()
    graticuleGeo.setAttribute('position', new THREE.BufferAttribute(vecBuf.graticulePositions, 3))
    const graticuleMat = new THREE.LineBasicMaterial({
      color: 0xc5a059,
      transparent: true,
      opacity: 0.09,
      depthWrite: false,
    })
    scene.add(new THREE.LineSegments(graticuleGeo, graticuleMat))
    graticuleMatRef.current = graticuleMat

    const equatorGeo = new THREE.BufferGeometry()
    equatorGeo.setAttribute('position', new THREE.BufferAttribute(vecBuf.equatorPositions, 3))
    const equatorMat = new THREE.LineBasicMaterial({
      color: 0xc5a059,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
    })
    scene.add(new THREE.LineSegments(equatorGeo, equatorMat))
    equatorMatRef.current = equatorMat

    const borderGeo = new THREE.BufferGeometry()
    borderGeo.setAttribute('position', new THREE.BufferAttribute(vecBuf.borderPositions, 3))
    const borderMat = new THREE.LineBasicMaterial({
      color: 0xd4bc84,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    })
    scene.add(new THREE.LineSegments(borderGeo, borderMat))
    borderMatRef.current = borderMat

    const coastGeo = new THREE.BufferGeometry()
    coastGeo.setAttribute('position', new THREE.BufferAttribute(vecBuf.coastPositions, 3))
    const coastMat = new THREE.LineBasicMaterial({
      color: 0xe0c17a,
      transparent: true,
      opacity: 0.74,
      depthWrite: false,
    })
    scene.add(new THREE.LineSegments(coastGeo, coastMat))
    coastMatRef.current = coastMat

    // Capa realista de dispersión atmosférica Rayleigh + sistemas sinópticos de nubes 3D (optimizada para GPU móvil y escritorio)
    const reentryGeo = new THREE.SphereGeometry(GLOBE_RADIUS * 1.011, sphereSegs, sphereSegs)
    const reentryMat = new THREE.ShaderMaterial({
      uniforms: {
        uReentry: { value: 0.0 },
        uTime: { value: 0.0 },
      },
      vertexShader: `
        varying vec3 vSpherePos;
        varying vec3 vNormalView;
        varying vec3 vViewPos;
        void main() {
          vSpherePos = normalize(position);
          vNormalView = normalize(normalMatrix * normal);
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vViewPos = -mvPos.xyz;
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform float uReentry;
        uniform float uTime;
        varying vec3 vSpherePos;
        varying vec3 vNormalView;
        varying vec3 vViewPos;

        float hash31(vec3 p) {
          p = fract(p * 0.1031);
          p += dot(p, p.yzx + 33.33);
          return fract((p.x + p.y) * p.z);
        }

        float valueNoise3(vec3 x) {
          vec3 i = floor(x);
          vec3 f = fract(x);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(mix(hash31(i + vec3(0.0, 0.0, 0.0)), hash31(i + vec3(1.0, 0.0, 0.0)), f.x),
                mix(hash31(i + vec3(0.0, 1.0, 0.0)), hash31(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
            mix(mix(hash31(i + vec3(0.0, 0.0, 1.0)), hash31(i + vec3(1.0, 0.0, 1.0)), f.x),
                mix(hash31(i + vec3(0.0, 1.0, 1.0)), hash31(i + vec3(1.0, 1.0, 1.0)), f.x), f.y),
            f.z
          );
        }

        float cloudFbm3(vec3 p) {
          float v = 0.0;
          float a = 0.56;
          for (int i = 0; i < 3; i++) {
            v += a * valueNoise3(p);
            p = p * 2.12 + vec3(13.1, 7.7, 5.3);
            a *= 0.48;
          }
          return v;
        }

        void main() {
          if (uReentry <= 0.002) discard;

          vec3 n = normalize(vNormalView);
          vec3 v = normalize(vViewPos);
          float ndv = clamp(dot(n, v), 0.0, 1.0);
          float limb = pow(1.0 - ndv, 1.85);

          // Dispersión de Rayleigh vista desde órbita baja (azul oceánico -> celeste -> limbo luminoso tipo ISS)
          vec3 deepAtmo = vec3(0.05, 0.21, 0.47);
          vec3 midSky = vec3(0.19, 0.51, 0.89);
          vec3 horizonGlow = vec3(0.75, 0.91, 1.0);
          vec3 rayleigh = mix(deepAtmo, midSky, smoothstep(0.0, 0.64, limb));
          rayleigh = mix(rayleigh, horizonGlow, smoothstep(0.50, 1.0, limb));

          // Sistemas frontales abundantes de nubes 3D con doble escala (frontales + cúmulos)
          vec3 q = vSpherePos * 5.2 + vec3(uTime * 0.008, -uTime * 0.004, 0.0);
          float warp = valueNoise3(q * 0.9) * 0.65 + valueNoise3(q * 1.9 + vec3(4.2)) * 0.35;
          float f = cloudFbm3(q + vec3(warp * 1.15));
          float detail = valueNoise3(q * 2.25 + vec3(7.1, -3.4, 2.8));
          float fRich = f * 0.78 + detail * 0.28;
          float cloudMask = smoothstep(0.35, 0.66, fRich);

          vec3 sunView = normalize(vec3(0.42, 0.52, 0.74));
          float sunLit = clamp(dot(n, sunView) * 0.5 + 0.54, 0.30, 1.0);
          vec3 cloudShadow = vec3(0.55, 0.69, 0.85);
          vec3 cloudTop = vec3(1.0, 0.996, 0.988);
          vec3 cloudCol = mix(cloudShadow, cloudTop, smoothstep(0.38, 0.72, fRich) * sunLit);

          float atmoAlpha = uReentry * mix(0.32, 0.95, limb);
          float cloudAlpha = uReentry * cloudMask * 0.96;
          float outAlpha = clamp(atmoAlpha + cloudAlpha * (1.0 - atmoAlpha * 0.28), 0.0, 0.98);
          vec3 outCol = mix(rayleigh, cloudCol, clamp(cloudMask * 0.93, 0.0, 1.0));

          gl_FragColor = vec4(outCol, outAlpha);
        }
      `,
      transparent: true,
      depthWrite: false,
    })
    const reentryMesh = new THREE.Mesh(reentryGeo, reentryMat)
    scene.add(reentryMesh)
    reentryMatRef.current = reentryMat

    // Fresnel atmospheric glow (dynamic during orbital reentry)
    const atmosGeo = new THREE.SphereGeometry(GLOBE_RADIUS * 1.078, 64, 64)
    const atmosMat = new THREE.ShaderMaterial({
      uniforms: {
        glowColor: { value: new THREE.Color(0xc5a059) },
        glowIntensity: { value: 1.0 },
      },
      vertexShader: `
        varying vec3 vNormal;
        void main() {
          vNormal = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 glowColor;
        uniform float glowIntensity;
        varying vec3 vNormal;
        void main() {
          float intensity = pow(max(0.0, 0.65 - dot(vNormal, vec3(0.0, 0.0, 1.0))), 2.8);
          gl_FragColor = vec4(glowColor, clamp(intensity * glowIntensity, 0.0, 0.92));
        }
      `,
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    })
    const atmosMesh = new THREE.Mesh(atmosGeo, atmosMat)
    scene.add(atmosMesh)
    atmosMatRef.current = atmosMat

    // Pins group (populated dynamically without recreating WebGL context)
    const pinsGroup = new THREE.Group()
    scene.add(pinsGroup)
    pinsGroupRef.current = pinsGroup

    const disposables: Array<{ dispose: () => void }> = [
      starGeo,
      starMat,
      earthGeo,
      earthMat,
      graticuleGeo,
      graticuleMat,
      equatorGeo,
      equatorMat,
      borderGeo,
      borderMat,
      coastGeo,
      coastMat,
      reentryGeo,
      reentryMat,
      atmosGeo,
      atmosMat,
      earthTexture,
    ]

    // Shared geometries for beacon & pins
    const ringGeo = new THREE.RingGeometry(0.028, 0.042, 32)
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xc5a059,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    })
    const beaconHitGeo = new THREE.SphereGeometry(isMobileViewport ? 0.044 : 0.032, 16, 16)
    const beaconHitMat = new THREE.MeshBasicMaterial({ color: 0xe6c47a })
    const pinGeo = new THREE.SphereGeometry(0.014, 14, 14)
    const hitGeo = new THREE.SphereGeometry(isMobileViewport ? 0.058 : 0.038, 10, 10)
    const hitMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
    const stemGeo = new THREE.CylinderGeometry(0.0025, 0.001, 0.055, 8)
    disposables.push(ringGeo, ringMat, beaconHitGeo, beaconHitMat, pinGeo, hitGeo, hitMat, stemGeo)

    sharedPinGeosRef.current = {
      pinGeo,
      hitGeo,
      hitMat,
      stemGeo,
      beaconHitGeo,
      beaconHitMat,
      ringGeo,
      ringMat,
    }

    // Featured pulsing beacon at Sierra Minera de La Unión
    const beaconPos = new THREE.Vector3(...latLngToVector3Tuple(SIERRA_MINERA_CENTER[0], SIERRA_MINERA_CENTER[1], GLOBE_RADIUS + 0.012))
    const beaconNormal = beaconPos.clone().normalize()
    const beaconQuat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), beaconNormal)

    const pulseRing = new THREE.Mesh(ringGeo, ringMat)
    pulseRing.position.copy(beaconPos)
    pulseRing.quaternion.copy(beaconQuat)
    scene.add(pulseRing)
    pulseRingRef.current = pulseRing
    pulseRingMatRef.current = ringMat

    // Orbit controls
    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true
    controls.dampingFactor = 0.06
    controls.enablePan = false
    controls.enableZoom = true
    controls.zoomSpeed = 0.85
    controls.minDistance = MIN_GLOBE_DIST
    controls.maxDistance = MAX_GLOBE_DIST
    controls.rotateSpeed = 0.55
    controls.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_ROTATE,
    }
    controls.autoRotate = activeContinent === 'all' && !selectedMineId && !diveTargetRef.current
    controls.autoRotateSpeed = 0.35
    controlsRef.current = controls

    if (diveTargetRef.current) {
      beginDiveIfReady(diveTargetRef.current)
    }

    const stopAutoRotate = () => {
      controls.autoRotate = false
      cameraTargetRef.current.active = false
    }
    controls.addEventListener('start', stopAutoRotate)

    // Raycaster for hover and click
    const raycaster = new THREE.Raycaster()
    const pointer = new THREE.Vector2()
    let pointerDownPos = { x: 0, y: 0 }

    const getIntersections = (clientX: number, clientY: number) => {
      const rect = renderer.domElement.getBoundingClientRect()
      pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1
      pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1
      raycaster.setFromCamera(pointer, camera)
      return { hits: raycaster.intersectObjects(clickableMeshesRef.current, false), rect }
    }

    const handlePointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return
      const { hits, rect } = getIntersections(e.clientX, e.clientY)
      if (hits.length > 0) {
        const obj = hits[0].object
        renderer.domElement.style.cursor = 'pointer'
        if (obj.userData.isSierraBeacon) {
          setHoverInfo({
            x: e.clientX - rect.left,
            y: e.clientY - rect.top,
            containerWidth: rect.width,
            label: obj.userData.label,
            subtitle: obj.userData.subtitle,
            count: obj.userData.count,
            isFeatured: true,
          })
        } else if (obj.userData.pin) {
          const p = obj.userData.pin as GlobePin
          setHoverInfo({
            x: e.clientX - rect.left,
            y: e.clientY - rect.top,
            containerWidth: rect.width,
            label: p.label,
            subtitle: p.subtitle || (p.continent ? CONTINENT_LABELS[p.continent] : undefined),
            count: p.specimenCount,
          })
        }
      } else {
        renderer.domElement.style.cursor = 'grab'
        setHoverInfo(null)
      }
    }

    const handlePointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY }
    }

    const handlePointerUp = (e: PointerEvent) => {
      const dx = Math.abs(e.clientX - pointerDownPos.x)
      const dy = Math.abs(e.clientY - pointerDownPos.y)
      const tolerance = e.pointerType === 'touch' ? 14 : 6
      if (dx > tolerance || dy > tolerance) return
      const { hits } = getIntersections(e.clientX, e.clientY)
      if (hits.length === 0) return
      const obj = hits[0].object
      if (obj.userData.isSierraBeacon) {
        onOpenSierraRef.current()
      } else if (obj.userData.pin) {
        onSelectPinRef.current(obj.userData.pin as GlobePin)
      }
    }

    renderer.domElement.addEventListener('pointermove', handlePointerMove)
    renderer.domElement.addEventListener('pointerdown', handlePointerDown)
    renderer.domElement.addEventListener('pointerup', handlePointerUp)

    // Resize observer
    const resizeObserver = new ResizeObserver(entries => {
      for (const entry of entries) {
        const w = Math.max(100, entry.contentRect.width)
        const h = Math.max(100, entry.contentRect.height)
        camera.aspect = w / h
        if (!diveStateRef.current.active) {
          camera.fov = getBaseFov(w / h)
        }
        camera.updateProjectionMatrix()
        renderer.setSize(w, h)
      }
    })
    resizeObserver.observe(container)

    // Precompute continent & country anchor vectors for 2D projected DOM labels
    const continentAnchors = LABEL_CONTINENTS.map(c => ({
      key: c.key,
      worldPos: new THREE.Vector3(...latLngToVector3Tuple(c.center[0], c.center[1], GLOBE_RADIUS + 0.03)),
      normal: new THREE.Vector3(...latLngToVector3Tuple(c.center[0], c.center[1], 1)).normalize(),
    }))
    const countryAnchors = COUNTRY_LABELS.map(c => ({
      key: c.key,
      worldPos: new THREE.Vector3(...latLngToVector3Tuple(c.lat, c.lng, GLOBE_RADIUS + 0.012)),
      normal: new THREE.Vector3(...latLngToVector3Tuple(c.lat, c.lng, 1)).normalize(),
    }))
    const tempVec = new THREE.Vector3()
    const camDir = new THREE.Vector3()
    const diveQuat = new THREE.Quaternion()
    const identityQuat = new THREE.Quaternion()
    const stepQuat = new THREE.Quaternion()
    const bankQuat = new THREE.Quaternion()
    const defaultUp = new THREE.Vector3(0, 1, 0)
    const diveUp = new THREE.Vector3(0, 1, 0)
    const diveCurrentDir = new THREE.Vector3()
    const diveLookAt = new THREE.Vector3()
    const goldColor = new THREE.Color(0xc5a059)
    const skyBlueColor = new THREE.Color(0x3a98ff)
    const cyanAtmoColor = new THREE.Color(0xb6e3ff)
    const easeOutCubic = (x: number) => 1 - Math.pow(1 - x, 3)
    const easeInOutCubic = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2)
    const smoothstep = (e0: number, e1: number, x: number) => {
      const k = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)))
      return k * k * (3 - 2 * k)
    }

    // Animation loop
    let animId = 0
    const clock = new THREE.Clock()
    const animate = () => {
      animId = requestAnimationFrame(animate)
      const t = clock.getElapsedTime()
      reentryMat.uniforms.uTime.value = t

      const camDistNow = camera.position.length()
      const altitude = Math.max(0.08, camDistNow - GLOBE_RADIUS)
      const basePinScale = Math.max(0.14, Math.min(1.12, Math.pow(altitude / 1.55, 0.85)))
      const detailZoom = Math.max(0, Math.min(1, (2.2 - camDistNow) / (2.2 - MIN_GLOBE_DIST)))
      const pulse = 1 + 0.55 * (0.5 + 0.5 * Math.sin(t * 2.6))
      let effectivePinScale = basePinScale
      let vectorFade = 1

      const dive = diveStateRef.current
      if (dive.active) {
        const now = performance.now()
        if (dive.startMs === 0) {
          dive.startMs = now
          if (diveClockRefProp.current) {
            diveClockRefProp.current.current = now
          }
        }
        const progress = Math.min(1, (now - dive.startMs) / dive.durationMs)

        // Fase 1: alineación orbital suave y trayectoria curva sobre el horizonte terrestre
        const rotT = Math.min(1, progress / 0.58)
        const rotEased = 0.38 * easeInOutCubic(rotT) + 0.62 * easeOutCubic(rotT)
        diveQuat.setFromUnitVectors(dive.startDir, dive.endDir)
        stepQuat.slerpQuaternions(identityQuat, diveQuat, rotEased)
        diveCurrentDir.copy(dive.startDir).applyQuaternion(stepQuat).normalize()

        const extraArc =
          Math.sin(Math.min(1, progress / 0.80) * Math.PI) *
          0.25 *
          (1 - Math.min(1, dive.startAngle / 1.05))
        if (extraArc > 0.0001) {
          diveCurrentDir.addScaledVector(dive.approachTangent, extraArc).normalize()
        }

        // Fase 2: caída clara desde el espacio hacia el planeta antes de entrar en el mar de nubes
        const plunge = smoothstep(0.0, 0.90, progress)
        const zoomEased = Math.pow(plunge, 1.24)
        const radius = dive.startRadius * Math.pow(1.016 / dive.startRadius, zoomEased)
        camera.position.copy(diveCurrentDir).multiplyScalar(radius)

        // Mirada oblicua rozando el horizonte luminoso que gira a nadir vertical justo antes de entrar en las nubes
        const targetPull = smoothstep(0.10, 0.82, progress)
        const horizonGlance = Math.sin(smoothstep(0.16, 0.78, progress) * Math.PI)
        diveLookAt
          .copy(dive.endDir)
          .multiplyScalar(0.92 * targetPull)
          .addScaledVector(dive.approachTangent, -0.16 * horizonGlance)

        // Ligero alabeo de nave orbital (~3.9°) que se nivela a 0° antes de la entrada nubosa
        const bankAngle = Math.sin(smoothstep(0.08, 0.76, progress) * Math.PI) * 0.068
        bankQuat.setFromAxisAngle(diveCurrentDir, bankAngle)
        diveUp.copy(defaultUp).applyQuaternion(bankQuat)
        camera.up.copy(diveUp)
        camera.lookAt(diveLookAt)

        // Aumento tardío de FOV solo en el tramo de picado atmosférico (evita distorsión ojo de pez en el espacio)
        const fovRush = smoothstep(0.42, 0.94, progress)
        camera.fov = dive.startFov + 11.5 * fovRush
        camera.updateProjectionMatrix()

        // Nubes planetarias 3D retrasadas para ver primero la caída clara hacia el planeta
        reentryMat.uniforms.uReentry.value = smoothstep(0.46, 0.82, progress)
        vectorFade = 1 - smoothstep(0.52, 0.82, progress)
        const pinRetract = smoothstep(0.52, 0.82, progress)
        effectivePinScale = basePinScale * (1 - 0.85 * pinRetract)
        pinsGroup.scale.setScalar(1)
        if (pulseRingRef.current && pulseRingMatRef.current) {
          pulseRingRef.current.scale.setScalar(pulse * effectivePinScale)
          pulseRingMatRef.current.opacity = (0.85 - 0.5 * (0.5 + 0.5 * Math.sin(t * 2.6))) * (1 - pinRetract)
        }

        const rimT = smoothstep(0.24, 0.90, progress)
        atmosMat.uniforms.glowIntensity.value =
          1.0 + Math.pow(Math.sin(rimT * Math.PI * 0.92), 0.75) * 2.4
        if (rimT < 0.45) {
          atmosMat.uniforms.glowColor.value.copy(goldColor).lerp(skyBlueColor, rimT / 0.45)
        } else {
          atmosMat.uniforms.glowColor.value.copy(skyBlueColor).lerp(cyanAtmoColor, (rimT - 0.45) / 0.55)
        }
        stars.scale.setScalar(1.0 + zoomEased * 0.14)

        if (progress >= 0.86 && !dive.peaked) {
          dive.peaked = true
          onDivePeakRef.current?.()
        }

        if (progress >= 1 && !dive.completed) {
          dive.completed = true
          dive.active = false
          camera.up.set(0, 1, 0)
          onDiveCompleteRef.current?.()
        }
      } else {
        // Smooth camera fly-to target (zoom buttons, continent chips, reset)
        if (cameraTargetRef.current.active) {
          camera.position.lerp(cameraTargetRef.current.pos, 0.12)
          if (camera.position.distanceTo(cameraTargetRef.current.pos) < 0.015) {
            cameraTargetRef.current.active = false
          }
        }
        // Rotación proporcional a la distancia para inspección precisa de países al acercar zoom
        const dist = camera.position.length()
        const zoomT = Math.max(0, Math.min(1, (dist - MIN_GLOBE_DIST) / (2.6 - MIN_GLOBE_DIST)))
        controls.rotateSpeed = 0.16 + zoomT * 0.42
        controls.update()
        if (pulseRingRef.current && pulseRingMatRef.current) {
          pulseRingRef.current.scale.setScalar(pulse * effectivePinScale)
          pulseRingMatRef.current.opacity = 0.85 - 0.5 * (0.5 + 0.5 * Math.sin(t * 2.6))
        }
      }

      for (const node of pinNodesRef.current) {
        node.scale.setScalar(effectivePinScale)
      }

      if (borderMatRef.current) {
        borderMatRef.current.opacity = (0.34 + detailZoom * 0.42) * vectorFade
      }
      if (coastMatRef.current) {
        coastMatRef.current.opacity = (0.72 + detailZoom * 0.22) * vectorFade
      }
      if (graticuleMatRef.current) {
        graticuleMatRef.current.opacity = 0.09 * (1 - detailZoom * 0.45) * vectorFade
      }
      if (equatorMatRef.current) {
        equatorMatRef.current.opacity = 0.24 * (1 - detailZoom * 0.45) * vectorFade
      }

      renderer.render(scene, camera)

      // Project continent & country labels directly to DOM refs (zero React re-renders per frame)
      const viewW = renderer.domElement.clientWidth
      const viewH = renderer.domElement.clientHeight
      if (viewW > 0 && viewH > 0) {
        const camDist = camera.position.length()
        camDir.copy(camera.position).normalize()

        // Las etiquetas de continente se atenúan al acercar para dar paso limpio a los países
        const contZoomFade = Math.max(0, Math.min(1, (camDist - 1.55) / (1.9 - 1.55)))
        for (const anchor of continentAnchors) {
          const el = continentLabelRefs.current[anchor.key]
          if (!el) continue
          const dot = anchor.normal.dot(camDir)
          if (isDivingRef.current || dot < 0.2 || contZoomFade <= 0.02) {
            el.style.opacity = '0'
            el.style.pointerEvents = 'none'
          } else {
            tempVec.copy(anchor.worldPos).project(camera)
            const sx = (tempVec.x * 0.5 + 0.5) * viewW
            const sy = (-tempVec.y * 0.5 + 0.5) * viewH
            el.style.transform = `translate3d(${sx}px, ${sy}px, 0) translate(-50%, -50%)`
            el.style.opacity = String(Math.min(1, (dot - 0.2) * 2.4) * contZoomFade)
            el.style.pointerEvents = contZoomFade > 0.3 ? 'auto' : 'none'
          }
        }

        // Las etiquetas de países aparecen suavemente al acercar el globo
        const countryZoomFade = Math.max(0, Math.min(1, (2.08 - camDist) / (2.08 - 1.68)))
        for (const anchor of countryAnchors) {
          const el = countryLabelRefs.current[anchor.key]
          if (!el) continue
          const dot = anchor.normal.dot(camDir)
          if (isDivingRef.current || countryZoomFade <= 0.02 || dot < 0.35) {
            el.style.opacity = '0'
          } else {
            tempVec.copy(anchor.worldPos).project(camera)
            const sx = (tempVec.x * 0.5 + 0.5) * viewW
            const sy = (-tempVec.y * 0.5 + 0.5) * viewH
            el.style.transform = `translate3d(${sx}px, ${sy}px, 0) translate(-50%, -50%)`
            el.style.opacity = String(Math.min(1, (dot - 0.35) * 2.6) * countryZoomFade)
          }
        }
      }
    }
    animate()

    return () => {
      cancelAnimationFrame(animId)
      resizeObserver.disconnect()
      controls.removeEventListener('start', stopAutoRotate)
      controls.dispose()
      renderer.domElement.removeEventListener('pointermove', handlePointerMove)
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown)
      renderer.domElement.removeEventListener('pointerup', handlePointerUp)
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost, false)
      for (const d of pinDisposablesRef.current) {
        d.dispose()
      }
      pinDisposablesRef.current = []
      pinNodesRef.current = []
      clickableMeshesRef.current = []
      for (const d of disposables) {
        d.dispose()
      }
      try {
        renderer.forceContextLoss()
      } catch {
        // Ignore context loss errors during teardown
      }
      renderer.dispose()
      globeTextureRef.current = null
      pinsGroupRef.current = null
      sharedPinGeosRef.current = null
      pulseRingRef.current = null
      pulseRingMatRef.current = null
      atmosMatRef.current = null
      reentryMatRef.current = null
      borderMatRef.current = null
      coastMatRef.current = null
      graticuleMatRef.current = null
      equatorMatRef.current = null
      starsRef.current = null
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement)
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Update 3D pins in place without recreating the WebGL context
  useEffect(() => {
    const pinsGroup = pinsGroupRef.current
    const shared = sharedPinGeosRef.current
    if (!pinsGroup || !shared) return

    // Remove previous pins and dispose their materials
    while (pinsGroup.children.length > 0) {
      pinsGroup.remove(pinsGroup.children[0])
    }
    for (const d of pinDisposablesRef.current) {
      d.dispose()
    }
    const localDisposables: Array<{ dispose: () => void }> = []
    const clickable: THREE.Mesh[] = []
    const nodes: THREE.Group[] = []
    const upAxis = new THREE.Vector3(0, 1, 0)
    const initScale = cameraRef.current
      ? Math.max(0.14, Math.min(1.12, Math.pow(Math.max(0.08, cameraRef.current.position.length() - GLOBE_RADIUS) / 1.55, 0.85)))
      : 1

    // Sierra Minera beacon clickable core (anchored flush on surface for proportional scaling)
    const beaconDir = new THREE.Vector3(...latLngToVector3Tuple(SIERRA_MINERA_CENTER[0], SIERRA_MINERA_CENTER[1], 1)).normalize()
    const beaconNode = new THREE.Group()
    beaconNode.position.copy(beaconDir.clone().multiplyScalar(GLOBE_RADIUS))
    beaconNode.quaternion.setFromUnitVectors(upAxis, beaconDir)
    beaconNode.scale.setScalar(initScale)
    const beaconCore = new THREE.Mesh(shared.beaconHitGeo, shared.beaconHitMat)
    beaconCore.position.set(0, 0.018, 0)
    beaconCore.userData = {
      isSierraBeacon: true,
      label: 'Sierra Minera de La Unión',
      subtitle: 'Distrito destacado · Haz clic para explorar',
      count: pins.filter(p => p.mine?.is_featured_zone).reduce((acc, p) => acc + p.specimenCount, 0),
    }
    beaconNode.add(beaconCore)
    pinsGroup.add(beaconNode)
    nodes.push(beaconNode)
    clickable.push(beaconCore)

    // Individual mine / specimen pins
    for (const pin of pins) {
      const hasSpecimens = pin.specimenCount > 0
      const isSelected = selectedMineId != null && pin.mine?.id === selectedMineId
      const colorHex = isSelected ? 0xffffff : hasSpecimens ? 0x34d399 : 0xc5a059
      const pinHeight = isSelected ? 0.085 : hasSpecimens ? 0.068 : 0.045

      const surfaceVec = new THREE.Vector3(...latLngToVector3Tuple(pin.lat, pin.lng, GLOBE_RADIUS))
      const dir = surfaceVec.clone().normalize()

      const pinNode = new THREE.Group()
      pinNode.position.copy(surfaceVec)
      pinNode.quaternion.setFromUnitVectors(upAxis, dir)
      pinNode.scale.setScalar(initScale)

      const stemMat = new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: isSelected ? 1 : 0.85,
      })
      const stem = new THREE.Mesh(shared.stemGeo, stemMat)
      stem.scale.y = pinHeight / 0.055
      stem.position.set(0, pinHeight / 2, 0)
      pinNode.add(stem)
      localDisposables.push(stemMat)

      const headMat = new THREE.MeshBasicMaterial({ color: colorHex })
      const head = new THREE.Mesh(shared.pinGeo, headMat)
      head.scale.setScalar(isSelected ? 1.55 : hasSpecimens ? 1.25 : 0.88)
      head.position.set(0, pinHeight, 0)
      head.userData = { pin }
      pinNode.add(head)
      localDisposables.push(headMat)

      // Esfera hitbox invisible más amplia para pulsación precisa con el dedo en smartphone
      const hitMesh = new THREE.Mesh(shared.hitGeo, shared.hitMat)
      hitMesh.position.set(0, pinHeight, 0)
      hitMesh.userData = { pin }
      pinNode.add(hitMesh)
      pinsGroup.add(pinNode)
      nodes.push(pinNode)
      clickable.push(hitMesh)
    }

    pinNodesRef.current = nodes
    pinDisposablesRef.current = localDisposables
    clickableMeshesRef.current = clickable
  }, [pins, selectedMineId])

  const handleZoomStep = useCallback((factor: number) => {
    const cam = cameraRef.current
    if (!cam || isDivingRef.current) return
    const baseVec = cameraTargetRef.current.active ? cameraTargetRef.current.pos : cam.position
    const dir = baseVec.clone().normalize()
    const nextDist = Math.max(MIN_GLOBE_DIST, Math.min(MAX_GLOBE_DIST, baseVec.length() * factor))
    setAutoRotateEnabled(false)
    if (controlsRef.current) {
      controlsRef.current.autoRotate = false
    }
    cameraTargetRef.current = {
      pos: dir.multiplyScalar(nextDist),
      active: true,
    }
  }, [])

  const handleResetView = () => {
    onSelectContinent?.('all')
    cameraTargetRef.current = {
      pos: new THREE.Vector3(...latLngToVector3Tuple(32, 0, 2.65)),
      active: true,
    }
    setAutoRotateEnabled(true)
    if (controlsRef.current) {
      controlsRef.current.autoRotate = true
    }
  }

  return (
    <div style={{ position: 'relative', width: '100%', height, background: 'radial-gradient(circle at 50% 45%, #111522 0%, #07080c 72%)', overflow: 'hidden', touchAction: 'none' }}>
      <div ref={mountRef} style={{ width: '100%', height: '100%', touchAction: 'none' }} />

      {webglUnavailable && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            zIndex: 20,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '0.75rem',
            padding: '1.5rem',
            textAlign: 'center',
            background: 'radial-gradient(circle at 50% 45%, #111522 0%, #07080c 72%)',
            color: 'var(--text-secondary)',
          }}
        >
          <p style={{ fontSize: '0.9rem', color: 'var(--text-primary)', fontWeight: 500, margin: 0 }}>
            El globo 3D (WebGL) no está disponible en este momento
          </p>
          <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', maxWidth: '340px', margin: 0 }}>
            Puedes continuar usando el mapa mundial 2D o abrir directamente la Sierra Minera de La Unión.
          </p>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={onOpenSierraMinera}
          >
            Abrir Sierra Minera
          </button>
        </div>
      )}

      {/* Projected continent & country labels (60fps DOM-updated) */}
      <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'hidden', zIndex: 4 }}>
        {LABEL_CONTINENTS.map(c => (
          <button
            key={c.key}
            ref={el => { continentLabelRefs.current[c.key] = el }}
            type="button"
            className={`globe-continent-label ${activeContinent === c.key ? 'active' : ''}`}
            style={{ opacity: 0, position: 'absolute', top: 0, left: 0 }}
            onClick={() => onSelectContinent?.(c.key)}
          >
            {c.shortLabel}
          </button>
        ))}
        {COUNTRY_LABELS.map(c => (
          <span
            key={c.key}
            ref={el => { countryLabelRefs.current[c.key] = el }}
            className="globe-country-label"
            style={{ opacity: 0, position: 'absolute', top: 0, left: 0 }}
          >
            {c.label}
          </span>
        ))}
      </div>

      {/* Top-left Zoom controls (+ / -) */}
      {!diveTarget && (
        <div className="globe-zoom-controls" aria-label="Controles de zoom del globo">
          <button
            type="button"
            className="globe-zoom-btn"
            title="Acercar globo"
            aria-label="Acercar globo"
            onClick={() => handleZoomStep(0.76)}
          >
            <ZoomIn size={16} />
          </button>
          <button
            type="button"
            className="globe-zoom-btn"
            title="Alejar globo"
            aria-label="Alejar globo"
            onClick={() => handleZoomStep(1.32)}
          >
            <ZoomOut size={16} />
          </button>
        </div>
      )}

      {/* Top-right compact HUD controls */}
      {!diveTarget && (
      <div style={{ position: 'absolute', top: '0.85rem', right: '0.85rem', display: 'flex', gap: '0.35rem', zIndex: 12 }}>
        <button
          type="button"
          className="globe-hud-btn"
          title={autoRotateEnabled ? 'Pausar rotación automática' : 'Reanudar rotación automática'}
          onClick={() => setAutoRotateEnabled(prev => !prev)}
        >
          {autoRotateEnabled ? <Pause size={13} /> : <Play size={13} />}
          <span>{autoRotateEnabled ? 'Pausar' : 'Girar'}</span>
        </button>
        <button
          type="button"
          className="globe-hud-btn"
          title="Restablecer vista global"
          onClick={handleResetView}
        >
          <RotateCcw size={13} />
          <span>Global</span>
        </button>
      </div>
      )}

      {/* Tooltip overlay */}
      {!diveTarget && hoverInfo && (
        <div
          style={{
            position: 'absolute',
            left: Math.min(hoverInfo.x + 14, hoverInfo.containerWidth - 220),
            top: Math.max(12, hoverInfo.y - 12),
            pointerEvents: 'none',
            background: 'rgba(12, 12, 17, 0.94)',
            border: `1px solid ${hoverInfo.isFeatured ? 'var(--accent-gold)' : 'var(--border-strong)'}`,
            borderRadius: 'var(--radius-sm)',
            padding: '0.5rem 0.7rem',
            maxWidth: '220px',
            boxShadow: 'var(--shadow-md)',
            zIndex: 10,
          }}
        >
          <div style={{ fontSize: '0.78rem', fontWeight: 600, color: hoverInfo.isFeatured ? 'var(--accent-gold)' : 'var(--text-primary)' }}>
            {hoverInfo.label}
          </div>
          {hoverInfo.subtitle && (
            <div style={{ fontSize: '0.67rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
              {hoverInfo.subtitle}
            </div>
          )}
          {hoverInfo.count > 0 && (
            <div style={{ fontSize: '0.64rem', color: '#34d399', fontFamily: 'JetBrains Mono, monospace', marginTop: '4px' }}>
              {hoverInfo.count} ejemplar{hoverInfo.count !== 1 ? 'es' : ''} en tu colección
            </div>
          )}
        </div>
      )}

      {/* Legend */}
      {!diveTarget && (
      <div
        className="globe-legend-bar"
        style={{
          position: 'absolute',
          left: '1rem',
          bottom: '1rem',
          background: 'rgba(12, 12, 17, 0.82)',
          backdropFilter: 'blur(8px)',
          border: '1px solid var(--border-default)',
          borderRadius: 'var(--radius-xs)',
          padding: '0.45rem 0.7rem',
          display: 'flex',
          flexWrap: 'wrap',
          gap: '0.75rem',
          fontSize: '0.65rem',
          color: 'var(--text-secondary)',
          pointerEvents: 'none',
        }}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
          <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#34d399', display: 'inline-block' }} />
          Con tus minerales
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
          <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#c5a059', display: 'inline-block' }} />
          Mina catalogada
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
          <span style={{ width: 9, height: 9, borderRadius: '50%', border: '1.5px solid #c5a059', display: 'inline-block' }} />
          Sierra Minera de La Unión
        </span>
      </div>
      )}

      {/* Interaction hint */}
      {!diveTarget && (
      <div
        className="globe-hint-bar"
        style={{
          position: 'absolute',
          right: '1rem',
          bottom: '1rem',
          fontSize: '0.62rem',
          fontFamily: 'JetBrains Mono, monospace',
          color: 'var(--text-muted)',
          background: 'rgba(12, 12, 17, 0.72)',
          padding: '0.3rem 0.55rem',
          borderRadius: 'var(--radius-xs)',
          border: '1px solid var(--border-subtle)',
          pointerEvents: 'none',
        }}
      >
        Arrastra para girar · Rueda / + − para zoom · Clic en un pin
      </div>
      )}
    </div>
  )
}
