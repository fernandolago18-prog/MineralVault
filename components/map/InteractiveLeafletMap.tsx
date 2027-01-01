'use client'

import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import type { Continent, Mine, MineType } from '@/types/database'
import { MINE_TYPE_LABELS } from '@/types/database'
import { CONTINENTS_CONFIG, escapeHtml, formatCoords, isValidLatLng } from '@/lib/geo/continents'
import {
  CAMINO_DEL_33_PATH,
  SIERRA_MINERA_BOUNDS,
  SIERRA_MINERA_CENTER,
  SIERRA_MINERA_LANDMARKS,
  SIERRA_MINERA_POLYGON,
  SIERRA_MINERA_SECTORS,
} from '@/lib/geo/sierra-minera-seed'

export interface LaUnionLayersConfig {
  perimeter: boolean
  camino33: boolean
  landmarks: boolean
}

export type BaseLayerKey = 'dark' | 'satellite' | 'topo'

export interface MapMarkerItem {
  id: string
  label: string
  lat: number
  lng: number
  mineType?: MineType
  specimenCount: number
  subtitle?: string
  precision?: 'exacta' | 'aproximada'
  locationNote?: string | null
  mine?: Mine
  isOrphanSpecimen?: boolean
}

interface InteractiveLeafletMapProps {
  mode: 'world' | 'la-union'
  baseLayer: BaseLayerKey
  markers: MapMarkerItem[]
  activeContinent?: Continent | 'all'
  activeSector?: string
  selectedId?: string | null
  initialView?: { lat: number; lng: number; zoom: number } | null
  diveInitialView?: { lat: number; lng: number; zoom: number; id: string } | null
  focusCoords?: { lat: number; lng: number; zoom?: number; duration?: number } | null
  pickMode?: boolean
  pickedCoords?: { lat: number; lng: number } | null
  laUnionLayers?: LaUnionLayersConfig
  onSelectMarker?: (marker: MapMarkerItem) => void
  onPickCoords?: (coords: { lat: number; lng: number }) => void
  height?: string
}

interface TileConfig {
  url: string
  referenceUrl?: string
  attribution: string
  maxZoom: number
  maxNativeZoom?: number
}

function getTileConfig(baseLayer: BaseLayerKey, mode: 'world' | 'la-union'): TileConfig {
  if (baseLayer === 'satellite') {
    return {
      url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      attribution: 'Tiles &copy; Esri &mdash; World Imagery',
      maxZoom: 19,
    }
  }
  if (baseLayer === 'topo') {
    if (mode === 'la-union') {
      return {
        url: 'https://www.ign.es/wmts/mapa-raster?layer=MTN&style=default&tilematrixset=GoogleMapsCompatible&Service=WMTS&Request=GetTile&Version=1.0.0&Format=image/jpeg&TileMatrix={z}&TileCol={x}&TileRow={y}',
        attribution: '&copy; Instituto Geográfico Nacional (IGN España)',
        maxZoom: 18,
      }
    }
    return {
      url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
      attribution: '&copy; OpenTopoMap (CC-BY-SA)',
      maxZoom: 17,
    }
  }
  return {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
    referenceUrl: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri &mdash; Esri, HERE, Garmin, OpenStreetMap contributors',
    maxZoom: 19,
    maxNativeZoom: 16,
  }
}

function applyTileLayers(
  map: L.Map,
  cfg: TileConfig,
  tileLayerRef: { current: L.TileLayer | null },
  referenceLayerRef: { current: L.TileLayer | null }
): void {
  if (referenceLayerRef.current) {
    map.removeLayer(referenceLayerRef.current)
    referenceLayerRef.current = null
  }
  if (tileLayerRef.current) {
    map.removeLayer(tileLayerRef.current)
    tileLayerRef.current = null
  }

  const base = L.tileLayer(cfg.url, {
    attribution: cfg.attribution,
    maxZoom: cfg.maxZoom,
    ...(cfg.maxNativeZoom != null ? { maxNativeZoom: cfg.maxNativeZoom } : {}),
    keepBuffer: 6,
  }).addTo(map)
  tileLayerRef.current = base

  if (cfg.referenceUrl) {
    const refLayer = L.tileLayer(cfg.referenceUrl, {
      maxZoom: cfg.maxZoom,
      ...(cfg.maxNativeZoom != null ? { maxNativeZoom: cfg.maxNativeZoom } : {}),
      keepBuffer: 6,
      pane: 'tilePane',
    }).addTo(map)
    referenceLayerRef.current = refLayer
  }

  base.bringToBack()
}

function getMineSvg(type: MineType | undefined): string {
  switch (type) {
    case 'open_pit':
      // Terraced pit
      return '<path d="M3 6h18l-3 12H6L3 6zm4 4h10m-9 4h8" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'
    case 'outcrop':
      // Mountain ridge / fracture
      return '<path d="M3 18l6-10 3 5 3-4 6 9H3z" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linejoin="round"/>'
    case 'slag_heap':
      // Industrial chimney / heap
      return '<path d="M4 18h16M7 18l3-10h4l3 10M9 11h6" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'
    case 'quarry':
      // Stepped block
      return '<path d="M4 18V8h6v4h5v3h5v3H4z" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linejoin="round"/>'
    default:
      // Underground arch / shaft
      return '<path d="M4 19h16M6 19v-7a6 6 0 0 1 12 0v7M10 19v-4h4v4" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'
  }
}

function safeMoveTo(
  map: L.Map,
  lat: number,
  lng: number,
  zoom: number,
  animate: boolean,
  duration = 0.95
): void {
  if (!isValidLatLng(lat, lng) || !Number.isFinite(zoom)) return
  const container = map.getContainer()
  const size = map.getSize()
  const hasSize =
    Boolean(container) &&
    container.clientWidth > 0 &&
    container.clientHeight > 0 &&
    size.x > 0 &&
    size.y > 0

  if (!animate || !hasSize) {
    try {
      map.setView([lat, lng], zoom, { animate: false })
    } catch {
      // Ignore transient Leaflet layout errors
    }
    return
  }

  try {
    map.flyTo([lat, lng], zoom, {
      duration,
      easeLinearity: 0.32,
    })
  } catch {
    try {
      map.setView([lat, lng], zoom, { animate: false })
    } catch {
      // Ignore transient Leaflet layout errors
    }
  }
}

/**
 * Mapa interactivo Leaflet con soporte para vista mundial y mapa de precisión
 * de la Sierra Minera de Cartagena–La Unión (Satélite / Topográfico IGN / Oscuro).
 */
export default function InteractiveLeafletMap({
  mode,
  baseLayer,
  markers,
  activeContinent = 'all',
  activeSector = 'all',
  selectedId = null,
  initialView = null,
  diveInitialView = null,
  focusCoords = null,
  pickMode = false,
  pickedCoords = null,
  laUnionLayers = { perimeter: true, camino33: true, landmarks: true },
  onSelectMarker,
  onPickCoords,
  height = '100%',
}: InteractiveLeafletMapProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const tileLayerRef = useRef<L.TileLayer | null>(null)
  const referenceLayerRef = useRef<L.TileLayer | null>(null)
  const markersLayerRef = useRef<L.LayerGroup | null>(null)
  const overlayLayerRef = useRef<L.LayerGroup | null>(null)
  const pickMarkerRef = useRef<L.Marker | null>(null)
  const onSelectMarkerRef = useRef(onSelectMarker)
  const onPickCoordsRef = useRef(onPickCoords)
  const pickModeRef = useRef(pickMode)
  const prevModeRef = useRef(mode)
  const prevContinentRef = useRef(activeContinent)
  const prevSectorRef = useRef(activeSector)
  const diveInitialViewRef = useRef(diveInitialView)
  const didInitFocusRef = useRef(false)
  const tileLayerKeyRef = useRef<string | null>(null)

  useEffect(() => {
    diveInitialViewRef.current = diveInitialView
  }, [diveInitialView])

  const [cursorCoords, setCursorCoords] = useState<{ lat: number; lng: number } | null>(null)

  useEffect(() => { onSelectMarkerRef.current = onSelectMarker }, [onSelectMarker])
  useEffect(() => { onPickCoordsRef.current = onPickCoords }, [onPickCoords])
  useEffect(() => { pickModeRef.current = pickMode }, [pickMode])

  // Initialize Leaflet map once
  useEffect(() => {
    const el = containerRef.current
    if (!el || mapRef.current) return

    // Clear stale _leaflet_id left over from fast remounts or strict mode
    const leafletEl = el as HTMLDivElement & { _leaflet_id?: number | null }
    if (leafletEl._leaflet_id != null) {
      delete leafletEl._leaflet_id
    }

    const rawStartView = diveInitialView ?? initialView
    const startView =
      rawStartView &&
      isValidLatLng(rawStartView.lat, rawStartView.lng) &&
      Number.isFinite(rawStartView.zoom)
        ? rawStartView
        : null

    const map = L.map(el, {
      center: startView
        ? [startView.lat, startView.lng]
        : mode === 'la-union'
          ? SIERRA_MINERA_CENTER
          : [28, 5],
      zoom: startView ? startView.zoom : mode === 'la-union' ? 13 : 2,
      minZoom: 2,
      maxZoom: 19,
      zoomControl: true,
      worldCopyJump: true,
    })

    if (startView) {
      didInitFocusRef.current = true
    }

    if (!startView && mode === 'la-union' && el.clientWidth > 0 && el.clientHeight > 0) {
      try {
        map.fitBounds(SIERRA_MINERA_BOUNDS, { padding: [24, 24] })
      } catch {
        // Fallback center/zoom already applied
      }
    }

    const tileCfg = getTileConfig(baseLayer, mode)
    applyTileLayers(map, tileCfg, tileLayerRef, referenceLayerRef)
    tileLayerKeyRef.current = `${baseLayer}:${mode}`

    overlayLayerRef.current = L.layerGroup().addTo(map)
    markersLayerRef.current = L.layerGroup().addTo(map)

    map.on('mousemove', (e: L.LeafletMouseEvent) => {
      if (isValidLatLng(e.latlng.lat, e.latlng.lng)) {
        setCursorCoords({ lat: e.latlng.lat, lng: e.latlng.lng })
      }
    })
    map.on('mouseout', () => {
      setCursorCoords(null)
    })
    map.on('click', (e: L.LeafletMouseEvent) => {
      if (
        pickModeRef.current &&
        onPickCoordsRef.current &&
        isValidLatLng(e.latlng.lat, e.latlng.lng)
      ) {
        onPickCoordsRef.current({
          lat: Number(e.latlng.lat.toFixed(6)),
          lng: Number(e.latlng.lng.toFixed(6)),
        })
      }
    })

    mapRef.current = map

    const updatePinScale = () => {
      const z = map.getZoom()
      const s = z <= 9 ? 0.92 : Math.max(0.58, 0.92 - (z - 9) * 0.042)
      el.style.setProperty('--map-pin-scale', s.toFixed(3))
    }
    updatePinScale()
    map.on('zoom', updatePinScale)
    map.on('zoomend', updatePinScale)

    const resizeObserver = new ResizeObserver(() => {
      if (!mapRef.current || el.clientWidth <= 0 || el.clientHeight <= 0) return
      try {
        map.invalidateSize({ animate: false })
      } catch {
        // Ignore transient resize errors during unmount/route switch
      }
    })
    resizeObserver.observe(el)

    return () => {
      resizeObserver.disconnect()
      try {
        map.stop()
        map.remove()
      } catch {
        // Ignore Leaflet teardown errors
      }
      mapRef.current = null
      tileLayerRef.current = null
      referenceLayerRef.current = null
      tileLayerKeyRef.current = null
      didInitFocusRef.current = false
      markersLayerRef.current = null
      overlayLayerRef.current = null
      pickMarkerRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Update cursor style in pickMode
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    map.getContainer().style.cursor = pickMode ? 'crosshair' : ''
  }, [pickMode])

  // Swap tile layer when baseLayer or mode changes
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const nextKey = `${baseLayer}:${mode}`
    if (tileLayerKeyRef.current === nextKey) return
    tileLayerKeyRef.current = nextKey
    try {
      const cfg = getTileConfig(baseLayer, mode)
      applyTileLayers(map, cfg, tileLayerRef, referenceLayerRef)
    } catch {
      // Ignore transient tile swap errors
    }
  }, [baseLayer, mode])

  // Draw Sierra Minera district polygon & adjust viewport on mode change
  useEffect(() => {
    const map = mapRef.current
    const overlay = overlayLayerRef.current
    if (!map || !overlay) return

    overlay.clearLayers()

    if (mode === 'la-union') {
      if (laUnionLayers.perimeter) {
        const polygon = L.polygon(SIERRA_MINERA_POLYGON, {
          color: '#c5a059',
          weight: 2,
          opacity: 0.78,
          dashArray: '6, 6',
          fillColor: '#c5a059',
          fillOpacity: 0.08,
          interactive: false,
        })
        overlay.addLayer(polygon)

        const labelIcon = L.divIcon({
          className: 'sierra-district-label',
          html: '<div>DISTRITO MINERO · CARTAGENA – LA UNIÓN</div>',
          iconSize: [280, 22],
          iconAnchor: [140, 11],
        })
        overlay.addLayer(
          L.marker([37.6462, -0.858], { icon: labelIcon, interactive: false })
        )
      }

      if (laUnionLayers.camino33) {
        const caminoLine = L.polyline(CAMINO_DEL_33_PATH, {
          color: '#e6c47a',
          weight: 2.5,
          opacity: 0.85,
          dashArray: '5, 7',
        })
        caminoLine.bindTooltip(
          '<div class="mine-tooltip-inner"><div class="mine-tooltip-title">Camino del 33</div><div class="mine-tooltip-sub">Ruta minera histórica · La Unión – Portmán</div></div>',
          { sticky: true, className: 'mine-leaflet-tooltip', opacity: 1 }
        )
        overlay.addLayer(caminoLine)
      }

      if (laUnionLayers.landmarks) {
        for (const lm of SIERRA_MINERA_LANDMARKS) {
          const safeName = escapeHtml(lm.name)
          const lmIcon = L.divIcon({
            className: 'sierra-landmark-label',
            html: `<span class="sierra-landmark-${lm.kind}">${safeName}</span>`,
            iconSize: [140, 18],
            iconAnchor: [70, 9],
          })
          overlay.addLayer(L.marker(lm.coords, { icon: lmIcon, interactive: false }))
        }
      }
    } else {
      // Subtle highlight ring on Sierra Minera in world view
      const beacon = L.circleMarker(SIERRA_MINERA_CENTER, {
        radius: 14,
        color: '#c5a059',
        weight: 1.5,
        fillColor: '#c5a059',
        fillOpacity: 0.14,
        interactive: false,
      })
      overlay.addLayer(beacon)
    }
  }, [mode, laUnionLayers.perimeter, laUnionLayers.camino33, laUnionLayers.landmarks])

  // Preload satellite tiles silently at dive initial coords when an orbital dive starts
  const diveId = diveInitialView?.id ?? null
  useEffect(() => {
    const map = mapRef.current
    const target = diveInitialViewRef.current
    if (!map || !diveId || !target || !isValidLatLng(target.lat, target.lng)) return
    prevModeRef.current = mode
    prevContinentRef.current = activeContinent
    prevSectorRef.current = activeSector
    try {
      map.stop()
      map.setView([target.lat, target.lng], target.zoom, { animate: false })
      const container = map.getContainer()
      if (container && container.clientWidth > 0 && container.clientHeight > 0) {
        map.invalidateSize({ animate: false })
      }
    } catch {
      // Ignore transient dive preload errors
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [diveId])

  // Fit bounds only when mode genuinely changes (never interrupt or undo an orbital dive)
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    if (prevModeRef.current === mode) return
    prevModeRef.current = mode
    if (diveInitialView) return
    const pad = typeof window !== 'undefined' && window.innerWidth <= 768 ? 12 : 24
    try {
      if (mode === 'la-union') {
        const container = map.getContainer()
        if (container && container.clientWidth > 0 && container.clientHeight > 0) {
          map.fitBounds(SIERRA_MINERA_BOUNDS, { padding: [pad, pad], animate: true })
        } else {
          safeMoveTo(map, SIERRA_MINERA_CENTER[0], SIERRA_MINERA_CENTER[1], 13, false)
        }
      } else if (activeContinent === 'all') {
        safeMoveTo(map, 28, 5, typeof window !== 'undefined' && window.innerWidth <= 768 ? 1 : 2, true)
      }
    } catch {
      // Ignore transient mode switch errors
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode])

  // Fly to continent only when activeContinent genuinely changes in world mode
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    if (prevContinentRef.current === activeContinent) return
    prevContinentRef.current = activeContinent
    if (diveInitialView || mode !== 'world') return
    if (activeContinent === 'all') {
      safeMoveTo(map, 28, 5, typeof window !== 'undefined' && window.innerWidth <= 768 ? 1 : 2, true)
      return
    }
    const cfg = CONTINENTS_CONFIG.find(c => c.key === activeContinent)
    if (cfg) {
      const pad = typeof window !== 'undefined' && window.innerWidth <= 768 ? 12 : 24
      try {
        const container = map.getContainer()
        if (container && container.clientWidth > 0 && container.clientHeight > 0) {
          map.fitBounds(cfg.bounds, { padding: [pad, pad], animate: true })
        } else {
          safeMoveTo(map, cfg.center[0], cfg.center[1], 3, false)
        }
      } catch {
        safeMoveTo(map, cfg.center[0], cfg.center[1], 3, false)
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeContinent, mode])

  // Fly to sector only when activeSector genuinely changes in Sierra Minera mode
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    if (prevSectorRef.current === activeSector) return
    prevSectorRef.current = activeSector
    if (diveInitialView || mode !== 'la-union') return
    if (!activeSector || activeSector === 'all') {
      const pad = typeof window !== 'undefined' && window.innerWidth <= 768 ? 12 : 24
      try {
        const container = map.getContainer()
        if (container && container.clientWidth > 0 && container.clientHeight > 0) {
          map.fitBounds(SIERRA_MINERA_BOUNDS, { padding: [pad, pad], animate: true })
        } else {
          safeMoveTo(map, SIERRA_MINERA_CENTER[0], SIERRA_MINERA_CENTER[1], 13, false)
        }
      } catch {
        safeMoveTo(map, SIERRA_MINERA_CENTER[0], SIERRA_MINERA_CENTER[1], 13, false)
      }
      return
    }
    const sec = SIERRA_MINERA_SECTORS.find(s => s.id === activeSector)
    if (sec) {
      safeMoveTo(map, sec.center[0], sec.center[1], sec.zoom, true, 0.85)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSector, mode])

  // Focus specific coordinates when requested
  useEffect(() => {
    const map = mapRef.current
    if (!map || !focusCoords || !isValidLatLng(focusCoords.lat, focusCoords.lng)) return
    const targetZoom = focusCoords.zoom ?? (mode === 'la-union' ? 15 : 13)

    if (didInitFocusRef.current) {
      didInitFocusRef.current = false
      try {
        const center = map.getCenter()
        const currentZoom = map.getZoom()
        if (
          Math.abs(center.lat - focusCoords.lat) < 0.0001 &&
          Math.abs(center.lng - focusCoords.lng) < 0.0001 &&
          Math.abs(currentZoom - targetZoom) < 0.05
        ) {
          return
        }
      } catch {
        // Proceed to safeMoveTo if reading current view fails
      }
    }

    safeMoveTo(map, focusCoords.lat, focusCoords.lng, targetZoom, true, focusCoords.duration ?? 0.95)
  }, [focusCoords, mode])

  // Render picked marker in pickMode
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    if (pickMarkerRef.current) {
      map.removeLayer(pickMarkerRef.current)
      pickMarkerRef.current = null
    }
    if (pickedCoords && isValidLatLng(pickedCoords.lat, pickedCoords.lng)) {
      const icon = L.divIcon({
        className: 'mine-map-pin-wrapper',
        html: '<div class="mine-pick-pin"></div>',
        iconSize: [22, 22],
        iconAnchor: [11, 11],
      })
      pickMarkerRef.current = L.marker([pickedCoords.lat, pickedCoords.lng], { icon }).addTo(map)
    }
  }, [pickedCoords])

  // Render markers
  useEffect(() => {
    const layer = markersLayerRef.current
    if (!layer) return
    layer.clearLayers()

    const isTouchDevice =
      typeof window !== 'undefined' && window.matchMedia('(hover: none)').matches

    for (const item of markers) {
      if (!isValidLatLng(item.lat, item.lng)) continue
      const hasOwned = item.specimenCount > 0
      const isSelected = selectedId != null && item.id === selectedId
      const isApprox = item.precision === 'aproximada'
      const classes = [
        'mine-map-pin',
        hasOwned ? 'has-specimens' : '',
        isSelected ? 'is-selected' : '',
        isApprox ? 'is-approx' : '',
        item.isOrphanSpecimen ? 'is-orphan' : '',
      ].filter(Boolean).join(' ')

      const badge = hasOwned ? `<span class="mine-pin-badge">${item.specimenCount}</span>` : ''
      const icon = L.divIcon({
        className: 'mine-map-pin-wrapper',
        html: `<div class="${classes}"><svg viewBox="0 0 24 24" width="15" height="15">${getMineSvg(item.mineType)}</svg>${badge}</div>`,
        iconSize: [34, 34],
        iconAnchor: [17, 17],
      })

      const marker = L.marker([item.lat, item.lng], { icon, zIndexOffset: isSelected ? 600 : hasOwned ? 250 : 0 })

      if (!isTouchDevice) {
        const safeTitle = escapeHtml(item.label)
        const safeSub = escapeHtml(item.subtitle || (item.mineType ? MINE_TYPE_LABELS[item.mineType] : ''))
        const safeLocation = item.locationNote ? escapeHtml(item.locationNote) : ''
        const safeCoords = escapeHtml(formatCoords(item.lat, item.lng, 4))
        const precisionTag = isApprox ? '<span class="mine-tooltip-approx"> · Aproximada</span>' : ''
        const countLine = hasOwned
          ? `<div class="mine-tooltip-count">${item.specimenCount} ejemplar${item.specimenCount !== 1 ? 'es' : ''} tuyo${item.specimenCount !== 1 ? 's' : ''}</div>`
          : ''

        marker.bindTooltip(
          `<div class="mine-tooltip-inner">
            <div class="mine-tooltip-title">${safeTitle}</div>
            ${safeSub ? `<div class="mine-tooltip-sub">${safeSub}</div>` : ''}
            ${safeLocation ? `<div class="mine-tooltip-loc">${safeLocation}</div>` : ''}
            <div class="mine-tooltip-coords">${safeCoords}${precisionTag}</div>
            ${countLine}
          </div>`,
          {
            direction: 'top',
            offset: [0, -14],
            className: 'mine-leaflet-tooltip',
            opacity: 1,
          }
        )
      }

      marker.on('click', () => {
        marker.closeTooltip()
        if (!pickModeRef.current && onSelectMarkerRef.current) {
          onSelectMarkerRef.current(item)
        }
      })

      layer.addLayer(marker)
    }
  }, [markers, selectedId])

  return (
    <div
      className={diveInitialView ? 'leaflet-orbital-diving' : undefined}
      style={{ position: 'relative', width: '100%', height, background: '#0b0e16' }}
    >
      <div ref={containerRef} style={{ width: '100%', height: '100%', zIndex: 1 }} />

      {/* Pick mode banner */}
      {pickMode && (
        <div
          style={{
            position: 'absolute',
            top: '0.85rem',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 450,
            background: 'rgba(14, 14, 18, 0.94)',
            border: '1px solid var(--accent-gold)',
            color: 'var(--accent-gold)',
            padding: '0.4rem 0.9rem',
            borderRadius: 'var(--radius-sm)',
            fontSize: '0.75rem',
            fontWeight: 600,
            boxShadow: 'var(--shadow-md)',
            pointerEvents: 'none',
          }}
        >
          Haz clic en el mapa para fijar las coordenadas
        </div>
      )}

      {/* Compact legend in La Unión mode */}
      {mode === 'la-union' && (
        <div className="map-legend-overlay">
          <span className="map-legend-item">
            <span className="map-legend-dot owned" />
            Con tus minerales
          </span>
          <span className="map-legend-item">
            <span className="map-legend-dot exact" />
            Coord. exacta
          </span>
          <span className="map-legend-item">
            <span className="map-legend-dot approx" />
            Coord. aproximada
          </span>
        </div>
      )}

      {/* Live cursor coordinates HUD (hidden on touch devices) */}
      {cursorCoords && (
        <div
          className="leaflet-cursor-hud"
          style={{
            position: 'absolute',
            right: '0.75rem',
            bottom: '1.75rem',
            zIndex: 450,
            background: 'rgba(10, 10, 14, 0.85)',
            border: '1px solid var(--border-default)',
            borderRadius: 'var(--radius-xs)',
            padding: '0.25rem 0.55rem',
            fontSize: '0.68rem',
            fontFamily: 'JetBrains Mono, monospace',
            color: 'var(--text-secondary)',
            pointerEvents: 'none',
          }}
        >
          {cursorCoords.lat.toFixed(5)}, {cursorCoords.lng.toFixed(5)}
        </div>
      )}
    </div>
  )
}
