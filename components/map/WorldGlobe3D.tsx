'use client'

import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { Pause, Play, RotateCcw } from 'lucide-react'
import { feature } from 'topojson-client'
import worldAtlasData from 'world-atlas/countries-110m.json'
import type { Topology, GeometryCollection } from 'topojson-specification'
import type { FeatureCollection, Geometry, Position } from 'geojson'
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

interface WorldGlobe3DProps {
  pins: GlobePin[]
  activeContinent: Continent | 'all'
  selectedMineId: string | null
  onSelectPin: (pin: GlobePin) => void
  onSelectContinent?: (continent: Continent | 'all') => void
  onOpenSierraMinera: () => void
  height?: string
}

const GLOBE_RADIUS = 1.0
const LABEL_CONTINENTS = CONTINENTS_CONFIG.filter(c => c.key !== 'Antarctica')

function buildWorldTexture(activeContinent: Continent | 'all'): HTMLCanvasElement {
  const width = 2048
  const height = 1024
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

  // Lat/Lng graticule every 15 degrees
  ctx.strokeStyle = 'rgba(197, 160, 89, 0.08)'
  ctx.lineWidth = 1
  for (let lng = -180; lng <= 180; lng += 15) {
    const x = ((lng + 180) / 360) * width
    ctx.beginPath()
    ctx.moveTo(x, 0)
    ctx.lineTo(x, height)
    ctx.stroke()
  }
  for (let lat = -75; lat <= 75; lat += 15) {
    const y = ((90 - lat) / 180) * height
    ctx.beginPath()
    ctx.moveTo(0, y)
    ctx.lineTo(width, y)
    ctx.stroke()
  }

  // Subtle dashed equator
  const eqY = height / 2
  ctx.save()
  ctx.strokeStyle = 'rgba(197, 160, 89, 0.28)'
  ctx.setLineDash([8, 8])
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(0, eqY)
  ctx.lineTo(width, eqY)
  ctx.stroke()
  ctx.restore()

  // Helper to project GeoJSON ring to equirectangular canvas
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
      ctx.strokeStyle = 'rgba(229, 194, 118, 0.85)'
      ctx.lineWidth = 1.6
    } else {
      ctx.fillStyle = continent === 'Antarctica' ? '#161a24' : '#1b202d'
      ctx.strokeStyle = 'rgba(197, 160, 89, 0.32)'
      ctx.lineWidth = 0.9
    }
    ctx.fill('evenodd')
    ctx.stroke()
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
  onSelectPin,
  onSelectContinent,
  onOpenSierraMinera,
  height = '100%',
}: WorldGlobe3DProps) {
  const mountRef = useRef<HTMLDivElement>(null)
  const onSelectPinRef = useRef(onSelectPin)
  const onOpenSierraRef = useRef(onOpenSierraMinera)
  const continentLabelRefs = useRef<Record<string, HTMLButtonElement | null>>({})
  const [autoRotateEnabled, setAutoRotateEnabled] = useState(true)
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

  useEffect(() => {
    onSelectPinRef.current = onSelectPin
  }, [onSelectPin])

  useEffect(() => {
    onOpenSierraRef.current = onOpenSierraMinera
  }, [onOpenSierraMinera])

  useEffect(() => {
    autoRotateRef.current = autoRotateEnabled
    if (controlsRef.current) {
      controlsRef.current.autoRotate = autoRotateEnabled && activeContinent === 'all' && !selectedMineId
    }
  }, [autoRotateEnabled, activeContinent, selectedMineId])

  // Smooth camera transition when active continent changes
  useEffect(() => {
    if (selectedMineId) return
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
    if (!selectedMineId) return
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
    const nextCanvas = buildWorldTexture(activeContinent)
    globeTextureRef.current.image = nextCanvas
    globeTextureRef.current.needsUpdate = true
  }, [activeContinent])

  // Main Three.js scene lifecycle
  useEffect(() => {
    const container = mountRef.current
    if (!container) return

    const width = container.clientWidth || 640
    const heightPx = container.clientHeight || 520

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(42, width / heightPx, 0.1, 100)
    const initialCam = latLngToVector3Tuple(36.0, -4.0, 2.55)
    camera.position.set(...initialCam)
    camera.lookAt(0, 0, 0)
    cameraRef.current = camera

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    })
    renderer.setSize(width, heightPx)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.15
    container.appendChild(renderer.domElement)

    // Lighting
    const ambientLight = new THREE.AmbientLight(0xd4d9e8, 0.9)
    scene.add(ambientLight)
    const sunLight = new THREE.DirectionalLight(0xfff4df, 1.8)
    sunLight.position.set(5, 4, 4)
    scene.add(sunLight)
    const rimLight = new THREE.DirectionalLight(0x4b74a8, 0.75)
    rimLight.position.set(-4, -2, -3)
    scene.add(rimLight)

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

    // Earth sphere with procedural TopoJSON canvas texture
    const earthCanvas = buildWorldTexture(activeContinent)
    const earthTexture = new THREE.CanvasTexture(earthCanvas)
    earthTexture.colorSpace = THREE.SRGBColorSpace
    earthTexture.anisotropy = renderer.capabilities.getMaxAnisotropy()
    globeTextureRef.current = earthTexture

    const earthGeo = new THREE.SphereGeometry(GLOBE_RADIUS, 72, 72)
    const earthMat = new THREE.MeshStandardMaterial({
      map: earthTexture,
      roughness: 0.78,
      metalness: 0.14,
    })
    const earthMesh = new THREE.Mesh(earthGeo, earthMat)
    scene.add(earthMesh)

    // Fresnel atmospheric glow
    const atmosGeo = new THREE.SphereGeometry(GLOBE_RADIUS * 1.075, 64, 64)
    const atmosMat = new THREE.ShaderMaterial({
      uniforms: {
        glowColor: { value: new THREE.Color(0xc5a059) },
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
        varying vec3 vNormal;
        void main() {
          float intensity = pow(0.62 - dot(vNormal, vec3(0.0, 0.0, 1.0)), 3.2);
          gl_FragColor = vec4(glowColor, clamp(intensity, 0.0, 0.45));
        }
      `,
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    })
    const atmosMesh = new THREE.Mesh(atmosGeo, atmosMat)
    scene.add(atmosMesh)

    // Pins group (populated dynamically without recreating WebGL context)
    const pinsGroup = new THREE.Group()
    scene.add(pinsGroup)
    pinsGroupRef.current = pinsGroup

    const disposables: Array<{ dispose: () => void }> = [
      starGeo, starMat, earthGeo, earthMat, atmosGeo, atmosMat, earthTexture,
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
    const beaconHitGeo = new THREE.SphereGeometry(0.032, 16, 16)
    const beaconHitMat = new THREE.MeshBasicMaterial({ color: 0xe6c47a })
    const pinGeo = new THREE.SphereGeometry(0.014, 14, 14)
    const hitGeo = new THREE.SphereGeometry(0.038, 10, 10)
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
    controls.minDistance = 1.38
    controls.maxDistance = 4.2
    controls.rotateSpeed = 0.55
    controls.autoRotate = activeContinent === 'all' && !selectedMineId
    controls.autoRotateSpeed = 0.35
    controlsRef.current = controls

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
        camera.updateProjectionMatrix()
        renderer.setSize(w, h)
      }
    })
    resizeObserver.observe(container)

    // Precompute continent anchor vectors for 2D projected DOM labels
    const continentAnchors = LABEL_CONTINENTS.map(c => ({
      key: c.key,
      worldPos: new THREE.Vector3(...latLngToVector3Tuple(c.center[0], c.center[1], GLOBE_RADIUS + 0.03)),
      normal: new THREE.Vector3(...latLngToVector3Tuple(c.center[0], c.center[1], 1)).normalize(),
    }))
    const tempVec = new THREE.Vector3()
    const camDir = new THREE.Vector3()

    // Animation loop
    let animId = 0
    const clock = new THREE.Clock()
    const animate = () => {
      animId = requestAnimationFrame(animate)
      const t = clock.getElapsedTime()

      // Pulsing Sierra Minera ring
      if (pulseRingRef.current && pulseRingMatRef.current) {
        const pulse = 1 + 0.55 * (0.5 + 0.5 * Math.sin(t * 2.6))
        pulseRingRef.current.scale.setScalar(pulse)
        pulseRingMatRef.current.opacity = 0.85 - 0.5 * (0.5 + 0.5 * Math.sin(t * 2.6))
      }

      // Smooth camera fly-to target
      if (cameraTargetRef.current.active) {
        camera.position.lerp(cameraTargetRef.current.pos, 0.06)
        if (camera.position.distanceTo(cameraTargetRef.current.pos) < 0.025) {
          cameraTargetRef.current.active = false
        }
      }

      controls.update()
      renderer.render(scene, camera)

      // Project continent labels directly to DOM refs (zero React re-renders per frame)
      const viewW = renderer.domElement.clientWidth
      const viewH = renderer.domElement.clientHeight
      if (viewW > 0 && viewH > 0) {
        camDir.copy(camera.position).normalize()
        for (const anchor of continentAnchors) {
          const el = continentLabelRefs.current[anchor.key]
          if (!el) continue
          const dot = anchor.normal.dot(camDir)
          if (dot < 0.2) {
            el.style.opacity = '0'
            el.style.pointerEvents = 'none'
          } else {
            tempVec.copy(anchor.worldPos).project(camera)
            const sx = (tempVec.x * 0.5 + 0.5) * viewW
            const sy = (-tempVec.y * 0.5 + 0.5) * viewH
            el.style.transform = `translate3d(${sx}px, ${sy}px, 0) translate(-50%, -50%)`
            el.style.opacity = String(Math.min(1, (dot - 0.2) * 2.4))
            el.style.pointerEvents = 'auto'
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
      for (const d of pinDisposablesRef.current) {
        d.dispose()
      }
      pinDisposablesRef.current = []
      clickableMeshesRef.current = []
      for (const d of disposables) {
        d.dispose()
      }
      renderer.dispose()
      globeTextureRef.current = null
      pinsGroupRef.current = null
      sharedPinGeosRef.current = null
      pulseRingRef.current = null
      pulseRingMatRef.current = null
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

    // Sierra Minera beacon clickable core
    const beaconDir = new THREE.Vector3(...latLngToVector3Tuple(SIERRA_MINERA_CENTER[0], SIERRA_MINERA_CENTER[1], 1)).normalize()
    const beaconCore = new THREE.Mesh(shared.beaconHitGeo, shared.beaconHitMat)
    beaconCore.position.copy(beaconDir.multiplyScalar(GLOBE_RADIUS + 0.018))
    beaconCore.userData = {
      isSierraBeacon: true,
      label: 'Sierra Minera de La Unión',
      subtitle: 'Distrito destacado · Haz clic para explorar',
      count: pins.filter(p => p.mine?.is_featured_zone).reduce((acc, p) => acc + p.specimenCount, 0),
    }
    pinsGroup.add(beaconCore)
    clickable.push(beaconCore)

    // Individual mine / specimen pins
    for (const pin of pins) {
      const hasSpecimens = pin.specimenCount > 0
      const isSelected = selectedMineId != null && pin.mine?.id === selectedMineId
      const colorHex = isSelected ? 0xffffff : hasSpecimens ? 0x34d399 : 0xc5a059
      const pinHeight = isSelected ? 0.085 : hasSpecimens ? 0.068 : 0.045

      const surfaceVec = new THREE.Vector3(...latLngToVector3Tuple(pin.lat, pin.lng, GLOBE_RADIUS))
      const dir = surfaceVec.clone().normalize()
      const tipVec = dir.clone().multiplyScalar(GLOBE_RADIUS + pinHeight)

      const stemMat = new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: isSelected ? 1 : 0.85,
      })
      const stem = new THREE.Mesh(shared.stemGeo, stemMat)
      stem.scale.y = pinHeight / 0.055
      stem.position.copy(dir.clone().multiplyScalar(GLOBE_RADIUS + pinHeight / 2))
      stem.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir)
      pinsGroup.add(stem)
      localDisposables.push(stemMat)

      const headMat = new THREE.MeshBasicMaterial({ color: colorHex })
      const head = new THREE.Mesh(shared.pinGeo, headMat)
      head.scale.setScalar(isSelected ? 1.55 : hasSpecimens ? 1.25 : 0.88)
      head.position.copy(tipVec)
      head.userData = { pin }
      pinsGroup.add(head)
      localDisposables.push(headMat)

      // Esfera hitbox invisible más amplia para pulsación precisa con el dedo en smartphone
      const hitMesh = new THREE.Mesh(shared.hitGeo, shared.hitMat)
      hitMesh.position.copy(tipVec)
      hitMesh.userData = { pin }
      pinsGroup.add(hitMesh)
      clickable.push(hitMesh)
    }

    pinDisposablesRef.current = localDisposables
    clickableMeshesRef.current = clickable
  }, [pins, selectedMineId])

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

      {/* Projected continent labels (60fps DOM-updated) */}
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
      </div>

      {/* Top-right compact HUD controls */}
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

      {/* Tooltip overlay */}
      {hoverInfo && (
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

      {/* Interaction hint */}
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
        Arrastra para girar · Rueda para zoom · Clic en un pin
      </div>
    </div>
  )
}
