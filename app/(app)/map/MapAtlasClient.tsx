'use client'

import dynamic from 'next/dynamic'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Globe2,
  Map as MapIcon,
  Mountain,
  Layers,
  Plus,
  Upload,
  Search,
  Copy,
  Check,
  X,
  ExternalLink,
  AlertTriangle,
  Sparkles,
  Gem,
  Compass,
  Navigation,
  Pencil,
  Trash2,
} from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import type { Continent, Mine } from '@/types/database'
import {
  CONTINENT_LABELS,
  MINE_STATUS_LABELS,
  MINE_TYPE_LABELS,
  getDriveImageUrl,
} from '@/types/database'
import { CONTINENTS_CONFIG, formatCoords, haversineKm, isValidLatLng } from '@/lib/geo/continents'
import { getSafeHttpUrl } from '@/lib/security/validation'
import {
  SIERRA_MINERA_CENTER,
  SIERRA_MINERA_COMMON_MINERALS,
  SIERRA_MINERA_DISTRICT_NAME,
  SIERRA_MINERA_SECTORS,
  isSierraMineraMine,
  type ParsedMineDraft,
} from '@/lib/geo/sierra-minera-seed'
import type { GlobePin } from '@/components/map/WorldGlobe3D'

const ORBITAL_DIVE_TOTAL_MS = 5700
const ORBITAL_DIVE_POST_PEAK_MS = 2180
const MINES_LIST_PAGE_SIZE = 12
import type { BaseLayerKey, LaUnionLayersConfig, MapMarkerItem } from '@/components/map/InteractiveLeafletMap'
import OrbitalDescentOverlay, { prewarmCloudNoise } from '@/components/map/OrbitalDescentOverlay'
import AddMineModal from '@/components/map/AddMineModal'
import ImportMinesModal from '@/components/map/ImportMinesModal'

const WorldGlobe3D = dynamic(() => import('@/components/map/WorldGlobe3D'), {
  ssr: false,
  loading: () => (
    <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#090b11' }}>
      <div style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
        <div className="spinner" style={{ width: 32, height: 32, margin: '0 auto 0.75rem' }} />
        <p style={{ fontSize: '0.82rem' }}>Cargando globo terráqueo 3D...</p>
      </div>
    </div>
  ),
})

const InteractiveLeafletMap = dynamic(() => import('@/components/map/InteractiveLeafletMap'), {
  ssr: false,
  loading: () => (
    <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#090b11' }}>
      <div style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
        <div className="spinner" style={{ width: 32, height: 32, margin: '0 auto 0.75rem' }} />
        <p style={{ fontSize: '0.82rem' }}>Cargando cartografía...</p>
      </div>
    </div>
  ),
})

export interface AtlasSpecimen {
  id: string
  mineral_id: string
  specimen_label: string | null
  origin: string | null
  mine_id?: string | null
  origin_lat?: number | null
  origin_lng?: number | null
  origin_country?: string | null
  origin_continent?: Continent | null
  primary_photo_url: string | null
  acquired_at: string | null
  quality: number | null
  mineral?: {
    id: string
    name: string
    name_es: string | null
    chemical_formula: string | null
    thumbnail_url: string | null
    mineral_class: string | null
    is_rock: boolean | null
  } | null
}

type ViewMode = 'globe' | 'world' | 'la-union'

interface MapAtlasClientProps {
  initialMines: Mine[]
  specimens: AtlasSpecimen[]
  userId: string
  migrationPending: boolean
}

function normStr(s: string | null | undefined): string {
  if (!s) return ''
  return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim()
}

function getMineMeta(mine: Mine | null | undefined): {
  code?: string
  precision?: 'exacta' | 'aproximada'
  location_note?: string
  mindat_loc_id?: number
  mindat_scope?: 'mine' | 'zone'
} {
  if (!mine || !mine.metadata || typeof mine.metadata !== 'object' || Array.isArray(mine.metadata)) {
    return {}
  }
  const m = mine.metadata as Record<string, unknown>
  return {
    code: typeof m.code === 'string' ? m.code : undefined,
    precision: m.precision === 'aproximada' ? 'aproximada' : m.precision === 'exacta' ? 'exacta' : undefined,
    location_note: typeof m.location_note === 'string' ? m.location_note : undefined,
    mindat_loc_id: typeof m.mindat_loc_id === 'number' ? m.mindat_loc_id : undefined,
    mindat_scope: m.mindat_scope === 'zone' ? 'zone' : m.mindat_scope === 'mine' ? 'mine' : undefined,
  }
}

function matchesMineralFilter(mineMinerals: string[] | null | undefined, filterVal: string): boolean {
  if (!mineMinerals || mineMinerals.length === 0) return false
  const f = normStr(filterVal)
  const aliases: string[] = [f]
  if (f === 'baritina' || f === 'barita') aliases.push('baritina', 'barita')
  if (f === 'hidrocincita' || f === 'hidrozincita') aliases.push('hidrocincita', 'hidrozincita')
  if (f === 'esfalerita' || f === 'blenda') aliases.push('esfalerita', 'blenda')
  return mineMinerals.some(mn => {
    const n = normStr(mn)
    return aliases.some(a => n.includes(a))
  })
}

export default function MapAtlasClient({
  initialMines,
  specimens,
  userId,
  migrationPending: initialMigrationPending,
}: MapAtlasClientProps) {
  const searchParams = useSearchParams()
  const supabase = createClient()

  const initialViewParam = searchParams.get('view')
  const initialView: ViewMode =
    initialViewParam === 'world' || initialViewParam === 'la-union' || initialViewParam === 'globe'
      ? initialViewParam
      : 'globe'
  const initialMineParam = searchParams.get('mine')
  const initialSpecimenParam = searchParams.get('specimen')
  const paramLat = searchParams.get('lat')
  const paramLng = searchParams.get('lng')

  const initialDeepLinkDive = useMemo(() => {
    const matchedMine = initialMineParam ? initialMines.find(m => m.id === initialMineParam) ?? null : null
    const parsedLat = paramLat ? parseFloat(paramLat) : NaN
    const parsedLng = paramLng ? parseFloat(paramLng) : NaN
    const lat =
      matchedMine && isValidLatLng(matchedMine.latitude, matchedMine.longitude)
        ? matchedMine.latitude
        : parsedLat
    const lng =
      matchedMine && isValidLatLng(matchedMine.latitude, matchedMine.longitude)
        ? matchedMine.longitude
        : parsedLng

    if (!isValidLatLng(lat, lng)) return null

    const inSierra = matchedMine
      ? isSierraMineraMine(matchedMine)
      : lat >= 37.55 && lat <= 37.66 && lng >= -0.95 && lng <= -0.76
    const targetMode: 'world' | 'la-union' = inSierra ? 'la-union' : 'world'
    const initialZoom = inSierra ? 13 : matchedMine ? 11 : 10
    const finalZoom = inSierra ? 15 : matchedMine ? 13 : 12

    return {
      id: `deeplink-${matchedMine?.id ?? initialSpecimenParam ?? 'loc'}`,
      mine: matchedMine,
      orphanId: !matchedMine ? (initialSpecimenParam ?? null) : null,
      lat,
      lng,
      initialZoom,
      finalZoom,
      targetMode,
      startedAt: 0,
      fadingGlobe: false,
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const [mines, setMines] = useState<Mine[]>(initialMines)
  const [migrationPending, setMigrationPending] = useState(initialMigrationPending)
  const [viewMode, setViewMode] = useState<ViewMode>(initialDeepLinkDive ? 'globe' : initialView)
  const [baseLayer, setBaseLayer] = useState<BaseLayerKey>('satellite')
  const [activeContinent, setActiveContinent] = useState<Continent | 'all'>('all')
  const [activeSector, setActiveSector] = useState<string>('all')
  const [activeMineralFilter, setActiveMineralFilter] = useState<string | null>(null)
  const [laUnionLayers, setLaUnionLayers] = useState<LaUnionLayersConfig>({
    perimeter: true,
    camino33: true,
    landmarks: true,
  })
  const [searchQuery, setSearchQuery] = useState('')
  const [onlyWithSpecimens, setOnlyWithSpecimens] = useState(false)
  const [selectedMineId, setSelectedMineId] = useState<string | null>(
    initialDeepLinkDive ? null : initialMineParam
  )
  const [highlightedMineId, setHighlightedMineId] = useState<string | null>(
    initialDeepLinkDive ? (initialDeepLinkDive.mine?.id ?? null) : initialMineParam
  )
  const [selectedOrphanId, setSelectedOrphanId] = useState<string | null>(
    initialDeepLinkDive ? null : !initialMineParam && initialSpecimenParam ? initialSpecimenParam : null
  )
  const [focusCoords, setFocusCoords] = useState<{ lat: number; lng: number; zoom?: number; duration?: number } | null>(() => {
    if (initialDeepLinkDive) return null
    const lat = paramLat ? parseFloat(paramLat) : NaN
    const lng = paramLng ? parseFloat(paramLng) : NaN
    if (isValidLatLng(lat, lng)) {
      return { lat, lng, zoom: initialView === 'la-union' ? 15 : 12 }
    }
    return null
  })
  const [copiedCoords, setCopiedCoords] = useState(false)
  const [isAddMineOpen, setIsAddMineOpen] = useState(false)
  const [editingMine, setEditingMine] = useState<Mine | null>(null)
  const [pickForNewMine, setPickForNewMine] = useState(false)
  const [newMineCoords, setNewMineCoords] = useState<{ lat: number; lng: number } | null>(null)
  const [isImportOpen, setIsImportOpen] = useState(false)
  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' | 'info' } | null>(null)
  const [orbitalDive, setOrbitalDive] = useState<{
    id: string
    mine: Mine | null
    orphanId: string | null
    lat: number
    lng: number
    initialZoom: number
    finalZoom: number
    targetMode: 'world' | 'la-union'
    startedAt: number
    fadingGlobe: boolean
  } | null>(initialDeepLinkDive)
  const diveFinishTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const diveSafetyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const diveClockRef = useRef<number | null>(null)
  const mapViewportRef = useRef<HTMLDivElement | null>(null)
  const orbitalDiveRef = useRef(orbitalDive)

  useEffect(() => {
    orbitalDiveRef.current = orbitalDive
  }, [orbitalDive])

  // Precalentar el ruido Perlin-Worley en reposo para evitar congelaciones al tocar una mina en móvil
  useEffect(() => {
    const timer = setTimeout(() => prewarmCloudNoise(), 700)
    return () => clearTimeout(timer)
  }, [])

  useEffect(() => {
    return () => {
      if (diveFinishTimerRef.current) clearTimeout(diveFinishTimerRef.current)
      if (diveSafetyTimerRef.current) clearTimeout(diveSafetyTimerRef.current)
    }
  }, [])

  const showToast = useCallback((msg: string, type: 'success' | 'error' | 'info' = 'info') => {
    setToast({ msg, type })
    setTimeout(() => setToast(null), 3500)
  }, [])

  // Smart matching: bind specimens to mines by mine_id, proximity (<0.5km) or normalized origin name
  const { specimensByMineId, orphanSpecimens } = useMemo(() => {
    const map = new Map<string, AtlasSpecimen[]>()
    const orphans: AtlasSpecimen[] = []

    const mineMatchers = mines.map(mine => ({
      mine,
      tokens: [mine.name, ...(mine.alt_names ?? [])]
        .map(t => normStr(t))
        .filter(t => t.length >= 5),
    }))

    for (const sp of specimens) {
      let matchedMine: Mine | null = null

      if (sp.mine_id) {
        matchedMine = mines.find(m => m.id === sp.mine_id) ?? null
      }

      if (!matchedMine && sp.origin_lat != null && sp.origin_lng != null) {
        const sLat = Number(sp.origin_lat)
        const sLng = Number(sp.origin_lng)
        if (Number.isFinite(sLat) && Number.isFinite(sLng)) {
          let bestDist = 0.55 // km
          for (const m of mines) {
            const d = haversineKm(sLat, sLng, m.latitude, m.longitude)
            if (d < bestDist) {
              bestDist = d
              matchedMine = m
            }
          }
        }
      }

      if (!matchedMine && sp.origin) {
        const origNorm = normStr(sp.origin)
        for (const { mine, tokens } of mineMatchers) {
          if (tokens.some(tok => origNorm.includes(tok))) {
            matchedMine = mine
            break
          }
        }
      }

      if (matchedMine) {
        const list = map.get(matchedMine.id) ?? []
        list.push(sp)
        map.set(matchedMine.id, list)
      } else if (sp.origin_lat != null && sp.origin_lng != null) {
        orphans.push(sp)
      }
    }

    return { specimensByMineId: map, orphanSpecimens: orphans }
  }, [mines, specimens])

  // KPI metrics
  const stats = useMemo(() => {
    const minesWithOwned = mines.filter(m => (specimensByMineId.get(m.id)?.length ?? 0) > 0).length
    const locatedSpecimens = Array.from(specimensByMineId.values()).reduce((acc, list) => acc + list.length, 0) + orphanSpecimens.length
    const continents = new Set<string>()
    for (const m of mines) {
      if ((specimensByMineId.get(m.id)?.length ?? 0) > 0) continents.add(m.continent)
    }
    for (const sp of orphanSpecimens) {
      if (sp.origin_continent) continents.add(sp.origin_continent)
    }
    return {
      totalMines: mines.length,
      sierraMines: mines.filter(isSierraMineraMine).length,
      minesWithOwned,
      locatedSpecimens,
      continentsCount: continents.size,
    }
  }, [mines, specimensByMineId, orphanSpecimens])

  // Count mines per continent & per La Unión sector for toolbar badges
  const continentCounts = useMemo(() => {
    const counts: Record<string, number> = {}
    for (const m of mines) {
      counts[m.continent] = (counts[m.continent] ?? 0) + 1
    }
    return counts
  }, [mines])

  const sectorCounts = useMemo(() => {
    const counts: Record<string, number> = {}
    for (const m of mines) {
      if (isSierraMineraMine(m) && m.sector) {
        counts[m.sector] = (counts[m.sector] ?? 0) + 1
      }
    }
    return counts
  }, [mines])

  // Filter mines for active view + controls
  const filteredMines = useMemo(() => {
    const q = normStr(searchQuery)
    return mines.filter(m => {
      if (viewMode === 'la-union') {
        if (!isSierraMineraMine(m)) return false
        if (activeSector !== 'all' && (m.sector ?? '') !== activeSector) return false
      } else if (activeContinent !== 'all' && m.continent !== activeContinent) {
        return false
      }

      if (activeMineralFilter && !matchesMineralFilter(m.main_minerals, activeMineralFilter)) {
        return false
      }

      if (onlyWithSpecimens && (specimensByMineId.get(m.id)?.length ?? 0) === 0) {
        return false
      }

      if (q) {
        const meta = getMineMeta(m)
        const hay = normStr(
          `${m.name} ${(m.alt_names ?? []).join(' ')} ${m.sector ?? ''} ${m.district ?? ''} ${m.country} ${meta.code ?? ''} ${meta.location_note ?? ''} ${(m.main_minerals ?? []).join(' ')}`
        )
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [mines, viewMode, activeContinent, activeSector, activeMineralFilter, onlyWithSpecimens, searchQuery, specimensByMineId])

  const minesFilterKey = `${viewMode}|${activeContinent}|${activeSector}|${activeMineralFilter ?? ''}|${onlyWithSpecimens ? '1' : '0'}|${searchQuery}`
  const [minesPagination, setMinesPagination] = useState<{ key: string; count: number }>({
    key: minesFilterKey,
    count: MINES_LIST_PAGE_SIZE,
  })
  const visibleMinesCount =
    minesPagination.key === minesFilterKey ? minesPagination.count : MINES_LIST_PAGE_SIZE

  const visibleMines = useMemo(
    () => filteredMines.slice(0, visibleMinesCount),
    [filteredMines, visibleMinesCount]
  )
  const remainingMinesCount = Math.max(0, filteredMines.length - visibleMines.length)
  const nextMinesBatchSize = Math.min(MINES_LIST_PAGE_SIZE, remainingMinesCount)

  const handleLoadMoreMines = () => {
    setMinesPagination(prev => ({
      key: minesFilterKey,
      count: (prev.key === minesFilterKey ? prev.count : MINES_LIST_PAGE_SIZE) + MINES_LIST_PAGE_SIZE,
    }))
  }

  const filteredOrphans = useMemo(() => {
    const q = normStr(searchQuery)
    return orphanSpecimens.filter(sp => {
      if (viewMode === 'la-union') {
        const lat = Number(sp.origin_lat)
        const lng = Number(sp.origin_lng)
        if (lat < 37.55 || lat > 37.66 || lng < -0.95 || lng > -0.76) return false
      } else if (activeContinent !== 'all' && sp.origin_continent !== activeContinent) {
        return false
      }
      if (q) {
        const hay = normStr(
          `${sp.specimen_label ?? ''} ${sp.mineral?.name_es ?? ''} ${sp.mineral?.name ?? ''} ${sp.origin ?? ''} ${sp.origin_country ?? ''}`
        )
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [orphanSpecimens, viewMode, activeContinent, searchQuery])

  const selectedMine = useMemo(
    () => (selectedMineId ? mines.find(m => m.id === selectedMineId) ?? null : null),
    [mines, selectedMineId]
  )

  const selectedOrphan = useMemo(
    () => (selectedOrphanId ? orphanSpecimens.find(s => s.id === selectedOrphanId) ?? null : null),
    [orphanSpecimens, selectedOrphanId]
  )

  // Globe 3D pins
  const globePins = useMemo<GlobePin[]>(() => {
    const list: GlobePin[] = filteredMines.map(m => ({
      id: m.id,
      label: m.name,
      subtitle: m.sector || m.district || `${m.country}`,
      lat: m.latitude,
      lng: m.longitude,
      continent: m.continent,
      kind: m.is_featured_zone ? 'featured' : 'mine',
      specimenCount: specimensByMineId.get(m.id)?.length ?? 0,
      mine: m,
    }))

    for (const sp of orphanSpecimens) {
      if (activeContinent !== 'all' && sp.origin_continent !== activeContinent) continue
      list.push({
        id: `orphan-${sp.id}`,
        label: sp.specimen_label || sp.mineral?.name_es || sp.mineral?.name || 'Ejemplar',
        subtitle: sp.origin || sp.origin_country || 'Ubicación personal',
        lat: Number(sp.origin_lat),
        lng: Number(sp.origin_lng),
        continent: sp.origin_continent,
        kind: 'specimen',
        specimenCount: 1,
      })
    }

    return list
  }, [filteredMines, orphanSpecimens, activeContinent, specimensByMineId])

  // Leaflet markers
  const mapMarkers = useMemo<MapMarkerItem[]>(() => {
    const list: MapMarkerItem[] = filteredMines.map(m => {
      const meta = getMineMeta(m)
      return {
        id: m.id,
        label: m.name,
        lat: m.latitude,
        lng: m.longitude,
        mineType: m.mine_type,
        subtitle: m.sector || m.country,
        precision: meta.precision,
        locationNote: meta.location_note,
        specimenCount: specimensByMineId.get(m.id)?.length ?? 0,
        mine: m,
      }
    })

    if (!onlyWithSpecimens || orphanSpecimens.length > 0) {
      for (const sp of orphanSpecimens) {
        if (viewMode === 'world' && activeContinent !== 'all' && sp.origin_continent !== activeContinent) continue
        if (viewMode === 'la-union') {
          const lat = Number(sp.origin_lat)
          const lng = Number(sp.origin_lng)
          if (lat < 37.55 || lat > 37.66 || lng < -0.95 || lng > -0.76) continue
        }
        list.push({
          id: `orphan-${sp.id}`,
          label: sp.specimen_label || sp.mineral?.name_es || sp.mineral?.name || 'Ejemplar',
          subtitle: sp.origin || 'Ubicación personal',
          lat: Number(sp.origin_lat),
          lng: Number(sp.origin_lng),
          specimenCount: 1,
          isOrphanSpecimen: true,
        })
      }
    }

    return list
  }, [filteredMines, orphanSpecimens, viewMode, activeContinent, onlyWithSpecimens, specimensByMineId])

  const diveMapMarkers = useMemo<MapMarkerItem[]>(() => {
    if (!orbitalDive) return mapMarkers
    if (orbitalDive.targetMode === 'la-union') {
      return mines.filter(isSierraMineraMine).map(m => {
        const meta = getMineMeta(m)
        return {
          id: m.id,
          label: m.name,
          lat: m.latitude,
          lng: m.longitude,
          mineType: m.mine_type,
          subtitle: m.sector || m.country,
          precision: meta.precision,
          locationNote: meta.location_note,
          specimenCount: specimensByMineId.get(m.id)?.length ?? 0,
          mine: m,
        }
      })
    }
    return mapMarkers
  }, [orbitalDive, mapMarkers, mines, specimensByMineId])

  const clearDiveTimer = useCallback(() => {
    if (diveFinishTimerRef.current) {
      clearTimeout(diveFinishTimerRef.current)
      diveFinishTimerRef.current = null
    }
    if (diveSafetyTimerRef.current) {
      clearTimeout(diveSafetyTimerRef.current)
      diveSafetyTimerRef.current = null
    }
  }, [])

  const handleDivePeak = useCallback(() => {
    const current = orbitalDiveRef.current
    if (!current || current.fadingGlobe) return
    if (diveSafetyTimerRef.current) {
      clearTimeout(diveSafetyTimerRef.current)
      diveSafetyTimerRef.current = null
    }
    setOrbitalDive(prev => (prev ? { ...prev, fadingGlobe: true } : null))
    setFocusCoords({
      lat: current.lat,
      lng: current.lng,
      zoom: current.finalZoom,
      duration: 2.10,
    })
    if (diveFinishTimerRef.current) clearTimeout(diveFinishTimerRef.current)
    diveFinishTimerRef.current = setTimeout(() => {
      setViewMode(current.targetMode)
      const isMobile = typeof window !== 'undefined' && window.innerWidth <= 768
      if (current.mine) {
        setHighlightedMineId(current.mine.id)
        setSelectedMineId(isMobile ? null : current.mine.id)
        setSelectedOrphanId(null)
      } else if (current.orphanId) {
        setHighlightedMineId(null)
        setSelectedMineId(null)
        setSelectedOrphanId(isMobile ? null : current.orphanId)
      } else {
        setHighlightedMineId(null)
        setSelectedMineId(null)
        setSelectedOrphanId(null)
      }
      diveClockRef.current = null
      setOrbitalDive(null)
      diveFinishTimerRef.current = null
    }, ORBITAL_DIVE_POST_PEAK_MS)
  }, [])

  const startOrbitalDive = useCallback((mine: Mine) => {
    if (!isValidLatLng(mine.latitude, mine.longitude)) return
    clearDiveTimer()
    const targetMode: 'world' | 'la-union' = isSierraMineraMine(mine) ? 'la-union' : 'world'
    const finalZoom = targetMode === 'la-union' ? 15 : 13
    const initialZoom = targetMode === 'la-union' ? 13 : 11
    // Cerrar inmediatamente la pestaña/sheet de información para no tapar el descenso
    setSelectedOrphanId(null)
    setSelectedMineId(null)
    setHighlightedMineId(mine.id)
    setPickForNewMine(false)
    setFocusCoords(null)
    setBaseLayer('satellite')

    if (activeContinent !== 'all' && activeContinent !== mine.continent) {
      setActiveContinent('all')
    }
    if (targetMode === 'la-union' && activeSector !== 'all' && activeSector !== (mine.sector ?? '')) {
      setActiveSector('all')
    }

    diveClockRef.current = null
    setViewMode('globe')
    setOrbitalDive({
      id: `${mine.id}-${Date.now()}`,
      mine,
      orphanId: null,
      lat: mine.latitude,
      lng: mine.longitude,
      initialZoom,
      finalZoom,
      targetMode,
      startedAt: performance.now(),
      fadingGlobe: false,
    })

    // Garantiza que el relevo Globo -> Satélite ocurra aunque WebGL falle en un dispositivo restringido
    diveSafetyTimerRef.current = setTimeout(() => {
      handleDivePeak()
    }, 4350)

    if (typeof window !== 'undefined' && window.innerWidth <= 768) {
      mapViewportRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }
  }, [activeContinent, activeSector, clearDiveTimer, handleDivePeak])

  const startOrphanOrbitalDive = useCallback((sp: AtlasSpecimen) => {
    const lat = Number(sp.origin_lat)
    const lng = Number(sp.origin_lng)
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return

    clearDiveTimer()
    const inSierra = lat >= 37.55 && lat <= 37.66 && lng >= -0.95 && lng <= -0.76
    const targetMode: 'world' | 'la-union' = inSierra ? 'la-union' : 'world'
    const initialZoom = inSierra ? 13 : 10
    const finalZoom = inSierra ? 15 : 12

    setSelectedMineId(null)
    setSelectedOrphanId(null)
    setHighlightedMineId(null)
    setPickForNewMine(false)
    setFocusCoords(null)
    setBaseLayer('satellite')

    if (activeContinent !== 'all' && sp.origin_continent && activeContinent !== sp.origin_continent) {
      setActiveContinent('all')
    }

    diveClockRef.current = null
    setViewMode('globe')
    setOrbitalDive({
      id: `orphan-${sp.id}-${Date.now()}`,
      mine: null,
      orphanId: sp.id,
      lat,
      lng,
      initialZoom,
      finalZoom,
      targetMode,
      startedAt: performance.now(),
      fadingGlobe: false,
    })

    diveSafetyTimerRef.current = setTimeout(() => {
      handleDivePeak()
    }, 4350)

    if (typeof window !== 'undefined' && window.innerWidth <= 768) {
      mapViewportRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }
  }, [activeContinent, clearDiveTimer, handleDivePeak])

  const startSierraMineraDive = useCallback(() => {
    clearDiveTimer()
    const [lat, lng] = SIERRA_MINERA_CENTER
    setSelectedOrphanId(null)
    setSelectedMineId(null)
    setHighlightedMineId(null)
    setPickForNewMine(false)
    setActiveSector('all')
    setBaseLayer('satellite')

    if (viewMode === 'la-union' && !orbitalDiveRef.current) {
      setFocusCoords({ lat, lng, zoom: 13, duration: 0.85 })
      return
    }

    diveClockRef.current = null
    setFocusCoords(null)
    setViewMode('globe')
    setOrbitalDive({
      id: `zone-sierra-minera-${Date.now()}`,
      mine: null,
      orphanId: null,
      lat,
      lng,
      initialZoom: 11,
      finalZoom: 13,
      targetMode: 'la-union',
      startedAt: performance.now(),
      fadingGlobe: false,
    })

    diveSafetyTimerRef.current = setTimeout(() => {
      handleDivePeak()
    }, 4350)

    if (typeof window !== 'undefined' && window.innerWidth <= 768) {
      mapViewportRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }
  }, [clearDiveTimer, handleDivePeak, viewMode])

  const orbitalDiveId = orbitalDive?.id ?? null
  const orbitalDiveLat = orbitalDive?.lat ?? null
  const orbitalDiveLng = orbitalDive?.lng ?? null
  const orbitalDiveStartedAt = orbitalDive?.startedAt ?? null

  const globeDiveTarget = useMemo(() => {
    if (!orbitalDiveId || orbitalDiveLat == null || orbitalDiveLng == null || orbitalDiveStartedAt == null) {
      return null
    }
    return {
      lat: orbitalDiveLat,
      lng: orbitalDiveLng,
      id: orbitalDiveId,
      startedAt: orbitalDiveStartedAt,
    }
  }, [orbitalDiveId, orbitalDiveLat, orbitalDiveLng, orbitalDiveStartedAt])

  const handleDiveComplete = useCallback(() => {
    handleDivePeak()
  }, [handleDivePeak])

  // Si llegamos desde la ficha de un ejemplar con coordenadas, activar red de seguridad y centrar viewport en móvil
  useEffect(() => {
    if (!orbitalDiveRef.current) return
    diveSafetyTimerRef.current = setTimeout(() => {
      handleDivePeak()
    }, 5400)
    if (typeof window !== 'undefined' && window.innerWidth <= 768) {
      mapViewportRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }
  }, [handleDivePeak])

  const handleSelectView = (next: ViewMode) => {
    clearDiveTimer()
    setOrbitalDive(null)
    setViewMode(next)
    setPickForNewMine(false)
    if (next === 'la-union') {
      setBaseLayer('satellite')
      setActiveSector('all')
    }
  }

  const handleSelectMine = useCallback((mine: Mine, shouldFocus = true) => {
    if (!isValidLatLng(mine.latitude, mine.longitude)) return
    if (viewMode === 'globe') {
      startOrbitalDive(mine)
      return
    }
    setSelectedOrphanId(null)
    setSelectedMineId(mine.id)
    setHighlightedMineId(mine.id)
    if (shouldFocus) {
      setFocusCoords({ lat: mine.latitude, lng: mine.longitude, zoom: isSierraMineraMine(mine) ? 15 : 8 })
    }
    if (typeof window !== 'undefined' && window.innerWidth <= 768) {
      window.scrollTo({ top: 0, behavior: 'smooth' })
    }
  }, [startOrbitalDive, viewMode])

  const handleCopyCoords = async (lat: number, lng: number) => {
    try {
      await navigator.clipboard.writeText(`${lat.toFixed(6)}, ${lng.toFixed(6)}`)
      setCopiedCoords(true)
      setTimeout(() => setCopiedCoords(false), 1800)
    } catch {
      showToast('No se pudieron copiar las coordenadas', 'error')
    }
  }

  const handleSaveNewMine = async (mineData: Omit<Mine, 'id' | 'created_at' | 'updated_at'>) => {
    if (editingMine) {
      await handleUpdateMine(editingMine.id, mineData)
      return
    }
    const payload = { ...mineData, user_id: userId }
    const makeLocalId = () => `local-${globalThis.crypto?.randomUUID?.() ?? 'temp'}`
    if (migrationPending) {
      const localMine: Mine = {
        ...payload,
        id: makeLocalId(),
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }
      setMines(prev => [localMine, ...prev])
      setSelectedMineId(localMine.id)
      setFocusCoords({ lat: localMine.latitude, lng: localMine.longitude, zoom: 15 })
      showToast('Mina añadida localmente (ejecuta la migración 029 para persistirla en Supabase)', 'info')
      return
    }

    const { data, error } = await supabase
      .from('mines')
      .insert(payload)
      .select('*')
      .single()

    if (error) {
      if (error.code === '42P01' || error.code === 'PGRST205') {
        setMigrationPending(true)
        const localMine: Mine = {
          ...payload,
          id: makeLocalId(),
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        }
        setMines(prev => [localMine, ...prev])
        showToast('Tabla mines pendiente de migración. Añadida temporalmente en sesión.', 'info')
        return
      }
      throw new Error(error.message)
    }

    const created: Mine = { ...data, latitude: Number(data.latitude), longitude: Number(data.longitude) }
    setMines(prev => [created, ...prev])
    setSelectedMineId(created.id)
    setFocusCoords({ lat: created.latitude, lng: created.longitude, zoom: 15 })
    showToast(`Mina "${created.name}" guardada correctamente`, 'success')
  }

  const handleUpdateMine = async (mineId: string, mineData: Omit<Mine, 'id' | 'created_at' | 'updated_at'>) => {
    const updatedPayload = { ...mineData, user_id: userId, updated_at: new Date().toISOString() }
    if (migrationPending || mineId.startsWith('local-')) {
      setMines(prev =>
        prev.map(m => (m.id === mineId ? { ...m, ...updatedPayload, id: mineId } : m))
      )
      setEditingMine(null)
      setFocusCoords({ lat: mineData.latitude, lng: mineData.longitude, zoom: 15 })
      showToast(`Mina "${mineData.name}" actualizada`, 'success')
      return
    }

    const { data, error } = await supabase
      .from('mines')
      .update(updatedPayload)
      .eq('id', mineId)
      .eq('user_id', userId)
      .select('*')
      .single()

    if (error) {
      throw new Error(error.message)
    }

    const saved: Mine = { ...data, latitude: Number(data.latitude), longitude: Number(data.longitude) }
    setMines(prev => prev.map(m => (m.id === mineId ? saved : m)))
    setEditingMine(null)
    setFocusCoords({ lat: saved.latitude, lng: saved.longitude, zoom: 15 })
    showToast(`Mina "${saved.name}" actualizada en Supabase`, 'success')
  }

  const handleDeleteMine = async (mine: Mine) => {
    if (!confirm(`¿Seguro que quieres eliminar "${mine.name}"?`)) return
    if (migrationPending || mine.id.startsWith('local-')) {
      setMines(prev => prev.filter(m => m.id !== mine.id))
      setSelectedMineId(null)
      showToast(`Mina "${mine.name}" eliminada`, 'info')
      return
    }

    const { error } = await supabase
      .from('mines')
      .delete()
      .eq('id', mine.id)
      .eq('user_id', userId)

    if (error) {
      showToast(`No se pudo eliminar: ${error.message}`, 'error')
      return
    }
    setMines(prev => prev.filter(m => m.id !== mine.id))
    setSelectedMineId(null)
    showToast(`Mina "${mine.name}" eliminada`, 'info')
  }

  const handleImportDrafts = async (drafts: ParsedMineDraft[]) => {
    const now = new Date().toISOString()
    const rows = drafts.map((d, i) => ({
      slug: `${normStr(d.name).replace(/[^a-z0-9]+/g, '-')}-${Date.now().toString(36)}-${i}`,
      user_id: userId,
      name: d.name,
      alt_names: [],
      district: d.district ?? SIERRA_MINERA_DISTRICT_NAME,
      sector: d.sector ?? null,
      municipality: d.municipality ?? null,
      region: d.region ?? 'Región de Murcia',
      country: d.country,
      country_code: d.country.toLowerCase() === 'españa' ? 'ES' : null,
      continent: d.continent,
      latitude: d.latitude,
      longitude: d.longitude,
      altitude_m: d.altitude_m ?? null,
      mine_type: d.mine_type,
      status: d.status,
      active_period: d.active_period ?? null,
      geology: d.geology ?? null,
      description: d.description ?? null,
      main_minerals: d.main_minerals,
      access_notes: d.access_notes ?? null,
      external_url: null,
      metadata: (d.metadata ?? { source: 'import' }) as Mine['metadata'],
      is_featured_zone: Boolean(d.is_featured_zone),
    }))

    if (migrationPending) {
      const localMines: Mine[] = rows.map((r, i) => ({
        ...r,
        id: `local-import-${Date.now().toString(36)}-${i}`,
        created_at: now,
        updated_at: now,
      }))
      setMines(prev => [...localMines, ...prev])
      handleSelectView('la-union')
      showToast(`${localMines.length} minas cargadas en vista previa (aplica la migración 029 para guardarlas)`, 'info')
      return
    }

    const { data, error } = await supabase
      .from('mines')
      .insert(rows)
      .select('*')

    if (error) {
      if (error.code === '42P01' || error.code === 'PGRST205') {
        setMigrationPending(true)
        const localMines: Mine[] = rows.map((r, i) => ({
          ...r,
          id: `local-import-${Date.now().toString(36)}-${i}`,
          created_at: now,
          updated_at: now,
        }))
        setMines(prev => [...localMines, ...prev])
        handleSelectView('la-union')
        showToast(`${localMines.length} minas cargadas en sesión (tabla mines pendiente de migración).`, 'info')
        return
      }
      throw new Error(error.message)
    }

    const inserted = ((data ?? []) as Mine[]).map(m => ({
      ...m,
      latitude: Number(m.latitude),
      longitude: Number(m.longitude),
    }))
    setMines(prev => [...inserted, ...prev])
    handleSelectView('la-union')
    showToast(`¡${inserted.length} minas importadas a tu Atlas Minero!`, 'success')
  }

  return (
    <div className="map-atlas-page">
      {/* Header */}
      <div className="map-atlas-header">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
            <Compass size={16} style={{ color: 'var(--accent-gold)' }} />
            <span style={{ fontSize: '0.68rem', fontWeight: 600, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--accent-gold)' }}>
              Cartografía Mineralógica
            </span>
          </div>
          <h1 style={{ fontSize: 'clamp(1.6rem, 3vw, 2.3rem)', margin: 0 }}>
            Atlas <span style={{ color: 'var(--accent-gold)', fontStyle: 'italic' }}>Minero</span>
          </h1>
        </div>

        {/* View switcher */}
        <div className="map-view-switcher">
          <button
            type="button"
            className={`map-view-btn ${viewMode === 'globe' ? 'active' : ''}`}
            onClick={() => handleSelectView('globe')}
          >
            <Globe2 size={15} />
            <span>Globo 3D</span>
          </button>
          <button
            type="button"
            className={`map-view-btn ${viewMode === 'world' ? 'active' : ''}`}
            onClick={() => handleSelectView('world')}
          >
            <MapIcon size={15} />
            <span>Mapa Mundial</span>
          </button>
          <button
            type="button"
            className={`map-view-btn featured ${viewMode === 'la-union' ? 'active' : ''}`}
            onClick={startSierraMineraDive}
          >
            <Mountain size={15} />
            <span><span className="hide-on-mobile">Sierra Minera de </span>La Unión</span>
            <span style={{ fontSize: '0.62rem', fontFamily: 'JetBrains Mono, monospace', background: 'rgba(197,160,89,0.2)', padding: '0 5px', borderRadius: '9999px' }}>
              {stats.sierraMines}
            </span>
          </button>
        </div>
      </div>

      {/* Migration banner if SQL 029 hasn't been executed yet */}
      {migrationPending && (
        <div
          style={{
            display: 'flex', alignItems: 'center', gap: '0.6rem',
            padding: '0.6rem 0.9rem', marginBottom: '0.85rem',
            background: 'rgba(197,160,89,0.08)',
            border: '1px solid var(--border-accent)',
            borderRadius: 'var(--radius-xs)',
            fontSize: '0.78rem', color: 'var(--accent-gold)',
          }}
        >
          <AlertTriangle size={16} style={{ flexShrink: 0 }} />
          <span>
            Usando datos locales de referencia de la <strong>Sierra Minera de La Unión</strong>.
            Ejecuta la migración <code className="scientific-mono">029_mines_and_geolocation.sql</code> en Supabase SQL Editor para guardar tus propias minas y coordenadas de ejemplares de forma permanente.
          </span>
        </div>
      )}

      {/* Secondary toolbar: Continents / La Unión sectors + Base layer + Actions */}
      <div className="map-toolbar">
        {viewMode === 'la-union' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
            <div className="map-chip-row">
              {SIERRA_MINERA_SECTORS.map(sec => {
                const cnt = sec.id === 'all' ? stats.sierraMines : (sectorCounts[sec.id] ?? 0)
                return (
                  <button
                    key={sec.id}
                    type="button"
                    className={`map-chip ${activeSector === sec.id ? 'active' : ''}`}
                    onClick={() => setActiveSector(sec.id)}
                  >
                    {sec.shortLabel}
                    <span style={{ fontSize: '0.62rem', opacity: 0.72, fontFamily: 'JetBrains Mono, monospace' }}>
                      {cnt}
                    </span>
                  </button>
                )
              })}
            </div>
            <div className="map-chip-row">
              <span style={{ fontSize: '0.62rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', marginRight: '0.15rem' }}>
                Capas:
              </span>
              <button
                type="button"
                className={`map-chip ${laUnionLayers.perimeter ? 'active' : ''}`}
                style={{ fontSize: '0.64rem', padding: '0.2rem 0.5rem' }}
                onClick={() => setLaUnionLayers(prev => ({ ...prev, perimeter: !prev.perimeter }))}
              >
                Perímetro
              </button>
              <button
                type="button"
                className={`map-chip ${laUnionLayers.camino33 ? 'active' : ''}`}
                style={{ fontSize: '0.64rem', padding: '0.2rem 0.5rem' }}
                onClick={() => setLaUnionLayers(prev => ({ ...prev, camino33: !prev.camino33 }))}
              >
                Camino del 33
              </button>
              <button
                type="button"
                className={`map-chip ${laUnionLayers.landmarks ? 'active' : ''}`}
                style={{ fontSize: '0.64rem', padding: '0.2rem 0.5rem' }}
                onClick={() => setLaUnionLayers(prev => ({ ...prev, landmarks: !prev.landmarks }))}
              >
                Topónimos
              </button>
            </div>
          </div>
        ) : (
          <div className="map-chip-row">
            <button
              type="button"
              className={`map-chip ${activeContinent === 'all' ? 'active' : ''}`}
              onClick={() => setActiveContinent('all')}
            >
              Todos ({mines.length})
            </button>
            {CONTINENTS_CONFIG.filter(c => c.key !== 'Antarctica').map(cont => {
              const cnt = continentCounts[cont.key] ?? 0
              return (
                <button
                  key={cont.key}
                  type="button"
                  className={`map-chip ${activeContinent === cont.key ? 'active' : ''}`}
                  onClick={() => setActiveContinent(cont.key)}
                >
                  {cont.shortLabel}
                  {cnt > 0 && (
                    <span style={{ fontSize: '0.62rem', opacity: 0.75, fontFamily: 'JetBrains Mono, monospace' }}>
                      {cnt}
                    </span>
                  )}
                </button>
              )
            })}
            <button
              type="button"
              className="map-chip featured"
              onClick={startSierraMineraDive}
            >
              <Sparkles size={12} /> Ir a La Unión
            </button>
          </div>
        )}

        <div className="map-toolbar-actions">
          {viewMode !== 'globe' && (
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem', background: 'var(--bg-surface)', border: '1px solid var(--border-default)', borderRadius: 'var(--radius-xs)', padding: '2px' }}>
              <Layers size={13} style={{ color: 'var(--text-muted)', marginLeft: '6px' }} />
              {(['satellite', 'topo', 'dark'] as BaseLayerKey[]).map(layer => (
                <button
                  key={layer}
                  type="button"
                  onClick={() => setBaseLayer(layer)}
                  style={{
                    background: baseLayer === layer ? 'var(--bg-elevated)' : 'transparent',
                    color: baseLayer === layer ? 'var(--accent-gold)' : 'var(--text-muted)',
                    border: 'none',
                    borderRadius: '2px',
                    padding: '0.28rem 0.5rem',
                    fontSize: '0.68rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  {layer === 'satellite' ? 'Satélite' : layer === 'topo' ? (viewMode === 'la-union' ? 'IGN Topo' : 'Topo') : 'Oscuro'}
                </button>
              ))}
            </div>
          )}

          {viewMode !== 'globe' && (
            <button
              type="button"
              className={`btn btn-sm ${pickForNewMine ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => {
                if (pickForNewMine) {
                  setPickForNewMine(false)
                } else {
                  setNewMineCoords(null)
                  setPickForNewMine(true)
                  showToast('Haz clic en el mapa para elegir dónde ubicar la nueva mina', 'info')
                }
              }}
            >
              <Plus size={14} />
              {pickForNewMine ? 'Cancelar clic' : 'Añadir mina'}
            </button>
          )}

          {viewMode === 'globe' && (
            <button
              type="button"
              className="btn btn-sm btn-secondary"
              onClick={() => {
                setNewMineCoords(null)
                setIsAddMineOpen(true)
              }}
            >
              <Plus size={14} /> Añadir mina
            </button>
          )}

          <button
            type="button"
            className="btn btn-sm btn-secondary"
            onClick={() => setIsImportOpen(true)}
          >
            <Upload size={14} /> Importar datos
          </button>
        </div>
      </div>

      {/* Main split workspace: Map viewport + Inspector sidebar */}
      <div className="map-workspace">
        <div ref={mapViewportRef} className={`map-viewport-card ${orbitalDive ? 'is-orbital-diving' : ''}`}>
          {(viewMode !== 'globe' || Boolean(orbitalDive)) && (
            <div style={{ position: 'absolute', inset: 0, zIndex: 1, isolation: 'isolate' }}>
              <InteractiveLeafletMap
                mode={orbitalDive ? orbitalDive.targetMode : viewMode === 'la-union' ? 'la-union' : 'world'}
                baseLayer={orbitalDive ? 'satellite' : baseLayer}
                markers={orbitalDive ? diveMapMarkers : mapMarkers}
                activeContinent={activeContinent}
                activeSector={activeSector}
                selectedId={
                  orbitalDive
                    ? (orbitalDive.mine?.id ?? null)
                    : (selectedMineId ?? highlightedMineId ?? (selectedOrphanId ? `orphan-${selectedOrphanId}` : null))
                }
                initialView={
                  orbitalDive
                    ? {
                        lat: orbitalDive.lat,
                        lng: orbitalDive.lng,
                        zoom: orbitalDive.initialZoom,
                      }
                    : focusCoords
                      ? {
                          lat: focusCoords.lat,
                          lng: focusCoords.lng,
                          zoom: focusCoords.zoom ?? (viewMode === 'la-union' ? 15 : 13),
                        }
                      : null
                }
                diveInitialView={
                  orbitalDive
                    ? {
                        lat: orbitalDive.lat,
                        lng: orbitalDive.lng,
                        zoom: orbitalDive.initialZoom,
                        id: orbitalDive.id,
                      }
                    : null
                }
                focusCoords={orbitalDive ? (orbitalDive.fadingGlobe ? focusCoords : null) : focusCoords}
                pickMode={pickForNewMine}
                pickedCoords={newMineCoords}
                laUnionLayers={laUnionLayers}
                onPickCoords={coords => {
                  setNewMineCoords(coords)
                  setPickForNewMine(false)
                  setIsAddMineOpen(true)
                }}
                onSelectMarker={marker => {
                  if (marker.mine) {
                    handleSelectMine(marker.mine, true)
                  } else if (marker.isOrphanSpecimen) {
                    setSelectedMineId(null)
                    setSelectedOrphanId(marker.id.replace('orphan-', ''))
                  }
                }}
              />
            </div>
          )}

          {viewMode === 'globe' && (
            <div className={`orbital-globe-layer ${orbitalDive?.fadingGlobe ? 'is-fading' : ''}`}>
              <WorldGlobe3D
                pins={globePins}
                activeContinent={activeContinent}
                selectedMineId={selectedMineId}
                diveTarget={globeDiveTarget}
                diveClockRef={diveClockRef}
                onDivePeak={handleDivePeak}
                onDiveComplete={handleDiveComplete}
                onSelectContinent={setActiveContinent}
                onSelectPin={pin => {
                  if (pin.mine) {
                    startOrbitalDive(pin.mine)
                  } else if (pin.id.startsWith('orphan-')) {
                    const orphanId = pin.id.replace('orphan-', '')
                    const sp = orphanSpecimens.find(s => s.id === orphanId)
                    if (sp) {
                      startOrphanOrbitalDive(sp)
                    } else {
                      setSelectedMineId(null)
                      setSelectedOrphanId(orphanId)
                    }
                  }
                }}
                onOpenSierraMinera={startSierraMineraDive}
              />
            </div>
          )}

          {orbitalDive && (
            <OrbitalDescentOverlay
              startedAt={orbitalDive.startedAt}
              durationMs={ORBITAL_DIVE_TOTAL_MS}
              diveClockRef={diveClockRef}
            />
          )}
        </div>

        {/* Mobile Bottom Sheet backdrop */}
        {(selectedMine || selectedOrphan) && !orbitalDive && (
          <div
            className="map-sheet-backdrop"
            onClick={() => {
              setSelectedMineId(null)
              setSelectedOrphanId(null)
            }}
            aria-hidden="true"
          />
        )}

        {/* Side inspector panel (turns into Bottom Sheet on smartphone when a pin is selected) */}
        <aside className={`map-inspector ${(selectedMine || selectedOrphan) && !orbitalDive ? 'is-sheet-open' : ''}`}>
          {(selectedMine || selectedOrphan) && (
            <button
              type="button"
              className="map-sheet-handle"
              onClick={() => {
                setSelectedMineId(null)
                setSelectedOrphanId(null)
              }}
              aria-label="Cerrar panel de mina"
            >
              <span />
            </button>
          )}
          {selectedMine ? (() => {
            const meta = getMineMeta(selectedMine)
            return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
                <div>
                  <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', marginBottom: '0.35rem' }}>
                    {selectedMine.is_featured_zone && (
                      <span className="badge badge-gold">La Unión</span>
                    )}
                    {meta.code && (
                      <span className="badge" style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: '0.6rem' }}>
                        {meta.code.toUpperCase()}
                      </span>
                    )}
                    {meta.mindat_loc_id && (
                      <span className="badge badge-violet" style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: '0.6rem' }}>
                        {meta.mindat_scope === 'zone' ? 'Mindat zona' : 'Mindat'} #{meta.mindat_loc_id}
                      </span>
                    )}
                    {meta.precision && (
                      <span
                        className={`badge ${meta.precision === 'exacta' ? 'badge-emerald' : ''}`}
                        style={meta.precision === 'aproximada' ? { color: '#f3c978', borderColor: 'rgba(197,160,89,0.45)', background: 'rgba(197,160,89,0.08)' } : undefined}
                      >
                        {meta.precision === 'exacta' ? 'Coord. exacta' : 'Coord. aproximada'}
                      </span>
                    )}
                    <span className="badge badge-cyan">{MINE_TYPE_LABELS[selectedMine.mine_type] ?? selectedMine.mine_type}</span>
                    <span className="badge">{MINE_STATUS_LABELS[selectedMine.status] ?? selectedMine.status}</span>
                  </div>
                  <h2 style={{ fontSize: '1.35rem', lineHeight: 1.2 }}>{selectedMine.name}</h2>
                  <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                    {[selectedMine.sector, selectedMine.municipality, selectedMine.country].filter(Boolean).join(' · ')}
                  </p>
                  {meta.location_note && (
                    <p style={{ fontSize: '0.73rem', color: 'var(--text-secondary)', marginTop: '0.3rem', fontStyle: 'italic' }}>
                      {meta.location_note}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  className="btn btn-ghost btn-icon"
                  onClick={() => setSelectedMineId(null)}
                  aria-label="Cerrar ficha de mina"
                >
                  <X size={17} />
                </button>
              </div>

              {/* Coordinates box */}
              <div
                style={{
                  background: 'var(--bg-void)',
                  border: '1px solid var(--border-default)',
                  borderRadius: 'var(--radius-xs)',
                  padding: '0.6rem 0.75rem',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '0.5rem',
                }}
              >
                <div>
                  <div style={{ fontSize: '0.6rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                    Coordenadas GPS
                  </div>
                  <div className="scientific-mono" style={{ fontSize: '0.78rem', color: 'var(--accent-gold)' }}>
                    {formatCoords(selectedMine.latitude, selectedMine.longitude, 5)}
                  </div>
                  {selectedMine.altitude_m != null && (
                    <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                      Altitud: {selectedMine.altitude_m} m
                    </div>
                  )}
                </div>
                <div style={{ display: 'flex', gap: '0.3rem' }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-icon"
                    title="Copiar coordenadas"
                    onClick={() => void handleCopyCoords(selectedMine.latitude, selectedMine.longitude)}
                  >
                    {copiedCoords ? <Check size={14} style={{ color: '#34d399' }} /> : <Copy size={14} />}
                  </button>
                  {viewMode !== 'globe' && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      title="Animación de descenso desde el espacio"
                      onClick={() => startOrbitalDive(selectedMine)}
                    >
                      <Globe2 size={12} /> Descenso
                    </button>
                  )}
                  {viewMode === 'globe' && isSierraMineraMine(selectedMine) && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => startOrbitalDive(selectedMine)}
                    >
                      <Navigation size={12} /> Ver
                    </button>
                  )}
                </div>
              </div>

              {/* User specimens from this mine */}
              <div>
                <h4 style={{ fontSize: '0.72rem', letterSpacing: '0.06em', textTransform: 'uppercase', color: '#34d399', marginBottom: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                  <Gem size={13} />
                  Tus ejemplares ({specimensByMineId.get(selectedMine.id)?.length ?? 0})
                </h4>
                {(specimensByMineId.get(selectedMine.id)?.length ?? 0) > 0 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                    {specimensByMineId.get(selectedMine.id)!.map(sp => {
                      const thumb = sp.primary_photo_url ? getDriveImageUrl(sp.primary_photo_url, 160) : sp.mineral?.thumbnail_url
                      return (
                        <Link
                          key={sp.id}
                          href={`/collection/${sp.id}`}
                          style={{
                            display: 'flex', alignItems: 'center', gap: '0.6rem',
                            padding: '0.45rem',
                            background: 'var(--bg-void)',
                            border: '1px solid rgba(45,138,103,0.35)',
                            borderRadius: 'var(--radius-xs)',
                            textDecoration: 'none',
                          }}
                        >
                          <div style={{ width: 38, height: 38, borderRadius: '3px', overflow: 'hidden', flexShrink: 0, background: 'var(--bg-elevated)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            {thumb ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={thumb} alt={sp.mineral?.name_es || sp.mineral?.name || ''} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                            ) : (
                              <span style={{ color: 'var(--accent-gold)', fontSize: '0.9rem' }}>◆</span>
                            )}
                          </div>
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div style={{ fontSize: '0.8rem', color: 'var(--text-primary)', fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {sp.specimen_label || sp.mineral?.name_es || sp.mineral?.name}
                            </div>
                            <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                              {sp.mineral?.name_es || sp.mineral?.name}
                            </div>
                          </div>
                          <ExternalLink size={13} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
                        </Link>
                      )
                    })}
                  </div>
                ) : (
                  <p style={{ fontSize: '0.76rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                    Aún no has vinculado ningún ejemplar a esta mina. Al añadir un mineral en el catálogo puedes elegirla como procedencia.
                  </p>
                )}
              </div>

              {selectedMine.active_period && (
                <div>
                  <div style={{ fontSize: '0.64rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Periodo de actividad</div>
                  <div style={{ fontSize: '0.82rem', color: 'var(--text-primary)' }}>{selectedMine.active_period}</div>
                </div>
              )}

              {selectedMine.description && (
                <div>
                  <div style={{ fontSize: '0.64rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '0.2rem' }}>Historia y descripción</div>
                  <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>{selectedMine.description}</p>
                </div>
              )}

              {selectedMine.geology && (
                <div>
                  <div style={{ fontSize: '0.64rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '0.2rem' }}>Geología y mineralización</div>
                  <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>{selectedMine.geology}</p>
                </div>
              )}

              {Array.isArray(selectedMine.main_minerals) && selectedMine.main_minerals.length > 0 && (
                <div>
                  <div style={{ fontSize: '0.64rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '0.35rem' }}>
                    Minerales característicos
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem' }}>
                    {selectedMine.main_minerals.map((mName, idx) => (
                      <Link
                        key={idx}
                        href={`/catalog?q=${encodeURIComponent(mName)}`}
                        className="badge badge-gold"
                        style={{ textDecoration: 'none', fontSize: '0.64rem' }}
                      >
                        {mName}
                      </Link>
                    ))}
                  </div>
                </div>
              )}

              {selectedMine.access_notes && (
                <div style={{ padding: '0.55rem 0.7rem', borderRadius: 'var(--radius-xs)', background: 'rgba(163,59,59,0.08)', border: '1px solid rgba(163,59,59,0.28)', fontSize: '0.74rem', color: '#e5b4b4' }}>
                  <strong>Acceso y seguridad:</strong> {selectedMine.access_notes}
                </div>
              )}

              {(() => {
                const safeExternalUrl = getSafeHttpUrl(selectedMine.external_url)
                if (!safeExternalUrl) return null
                return (
                  <a
                    href={safeExternalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-secondary btn-sm"
                    style={{ width: '100%' }}
                  >
                    <ExternalLink size={13} />{' '}
                    {safeExternalUrl.includes('mindat.org')
                      ? (meta.mindat_scope === 'zone' ? 'Ver zona en Mindat.org' : 'Ver ficha en Mindat.org')
                      : 'Web oficial / Referencia'}
                  </a>
                )
              })()}

              {(selectedMine.user_id === userId || selectedMine.id.startsWith('local-')) && (
                <div style={{ display: 'flex', gap: '0.45rem', marginTop: '0.25rem', paddingTop: '0.75rem', borderTop: '1px solid var(--border-subtle)' }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ flex: 1 }}
                    onClick={() => {
                      setEditingMine(selectedMine)
                      setNewMineCoords(null)
                      setIsAddMineOpen(true)
                    }}
                  >
                    <Pencil size={13} /> Editar
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    style={{ flex: 1 }}
                    onClick={() => void handleDeleteMine(selectedMine)}
                  >
                    <Trash2 size={13} /> Eliminar
                  </button>
                </div>
              )}
            </div>
            )
          })() : selectedOrphan ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <span className="badge badge-emerald">Ubicación genérica</span>
                  <h2 style={{ fontSize: '1.3rem', marginTop: '0.35rem' }}>
                    {selectedOrphan.specimen_label || selectedOrphan.mineral?.name_es || selectedOrphan.mineral?.name}
                  </h2>
                  <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                    {[
                      selectedOrphan.origin,
                      selectedOrphan.origin_country && !(selectedOrphan.origin ?? '').toLowerCase().includes(selectedOrphan.origin_country.toLowerCase())
                        ? selectedOrphan.origin_country
                        : null,
                      selectedOrphan.origin_continent ? CONTINENT_LABELS[selectedOrphan.origin_continent] : null,
                    ].filter(Boolean).join(' · ') || 'Ubicación personalizada'}
                  </p>
                </div>
                <button type="button" className="btn btn-ghost btn-icon" onClick={() => setSelectedOrphanId(null)}>
                  <X size={17} />
                </button>
              </div>
              <div
                style={{
                  background: 'var(--bg-void)',
                  border: '1px solid var(--border-default)',
                  borderRadius: 'var(--radius-xs)',
                  padding: '0.55rem 0.7rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.5rem',
                }}
              >
                <div className="scientific-mono" style={{ fontSize: '0.76rem', color: 'var(--accent-gold)' }}>
                  {formatCoords(Number(selectedOrphan.origin_lat), Number(selectedOrphan.origin_lng), 5)}
                </div>
                {viewMode !== 'globe' && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    title="Animación de descenso desde el espacio"
                    onClick={() => startOrphanOrbitalDive(selectedOrphan)}
                  >
                    <Globe2 size={12} /> Descenso
                  </button>
                )}
              </div>
              <Link href={`/collection/${selectedOrphan.id}`} className="btn btn-primary btn-sm">
                Abrir ficha del ejemplar
              </Link>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem', height: '100%' }}>
              {/* KPI Grid */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
                <div className="map-kpi">
                  <div className="map-kpi-val">{stats.totalMines}</div>
                  <div className="map-kpi-label">Minas catalogadas</div>
                </div>
                <div className="map-kpi">
                  <div className="map-kpi-val" style={{ color: '#34d399' }}>{stats.minesWithOwned}</div>
                  <div className="map-kpi-label">Con tus minerales</div>
                </div>
                <div className="map-kpi">
                  <div className="map-kpi-val">{stats.locatedSpecimens}</div>
                  <div className="map-kpi-label">Ejemplares ubicados</div>
                </div>
                <div className="map-kpi">
                  <div className="map-kpi-val">
                    {viewMode === 'la-union' ? stats.sierraMines : Object.keys(continentCounts).length}
                  </div>
                  <div className="map-kpi-label">
                    {viewMode === 'la-union' ? 'En La Unión' : 'Continentes'}
                  </div>
                </div>
              </div>

              {/* Search & Filter */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                <div style={{ position: 'relative' }}>
                  <Search size={14} style={{ position: 'absolute', left: '0.65rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                  <input
                    className="input"
                    placeholder="Buscar mina, mineral, sector..."
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    style={{ paddingLeft: '2.1rem', fontSize: '0.8rem', paddingTop: '0.45rem', paddingBottom: '0.45rem' }}
                  />
                </div>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', margin: 0, cursor: 'pointer', fontSize: '0.72rem', textTransform: 'none', letterSpacing: 'normal', color: 'var(--text-secondary)' }}>
                  <input
                    type="checkbox"
                    checked={onlyWithSpecimens}
                    onChange={e => setOnlyWithSpecimens(e.target.checked)}
                    style={{ accentColor: 'var(--accent-emerald)' }}
                  />
                  Mostrar solo minas con mis minerales
                </label>

                {viewMode === 'la-union' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', marginTop: '0.2rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '0.62rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                        Filtrar por mineral
                      </span>
                      {activeMineralFilter && (
                        <button
                          type="button"
                          onClick={() => setActiveMineralFilter(null)}
                          style={{ background: 'transparent', border: 'none', color: 'var(--accent-gold)', fontSize: '0.62rem', cursor: 'pointer' }}
                        >
                          Limpiar
                        </button>
                      )}
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.28rem' }}>
                      {SIERRA_MINERA_COMMON_MINERALS.map(mn => (
                        <button
                          key={mn}
                          type="button"
                          className={`map-mineral-chip ${activeMineralFilter === mn ? 'active' : ''}`}
                          onClick={() => setActiveMineralFilter(prev => (prev === mn ? null : mn))}
                        >
                          {mn}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Mine list */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', fontSize: '0.65rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.07em' }}>
                <span>
                  {viewMode === 'la-union' ? 'Minas de la Sierra de La Unión' : 'Yacimientos visibles'} ({filteredMines.length})
                </span>
                {filteredMines.length > 0 && (
                  <span style={{ fontFamily: 'JetBrains Mono, monospace', opacity: 0.85 }}>
                    {visibleMines.length}/{filteredMines.length}
                  </span>
                )}
              </div>

              <div className="map-mine-list">
                {filteredMines.length === 0 && filteredOrphans.length === 0 ? (
                  <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', textAlign: 'center', padding: '1.5rem 0.5rem' }}>
                    No hay minas ni ubicaciones que coincidan con el filtro actual.
                  </p>
                ) : (
                  <>
                  {visibleMines.map(mine => {
                    const count = specimensByMineId.get(mine.id)?.length ?? 0
                    const meta = getMineMeta(mine)
                    return (
                      <button
                        key={mine.id}
                        type="button"
                        className="map-mine-row"
                        onClick={() => handleSelectMine(mine, true)}
                      >
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                            {meta.precision && (
                              <span
                                title={meta.precision === 'exacta' ? 'Coordenada exacta' : 'Coordenada aproximada'}
                                style={{
                                  width: 6,
                                  height: 6,
                                  borderRadius: '50%',
                                  flexShrink: 0,
                                  background: meta.precision === 'exacta' ? '#c5a059' : 'transparent',
                                  border: '1.5px solid #c5a059',
                                }}
                              />
                            )}
                            <div style={{ fontSize: '0.82rem', fontWeight: 500, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {mine.name}
                            </div>
                          </div>
                          <div style={{ fontSize: '0.66rem', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {mine.sector || CONTINENT_LABELS[mine.continent]} · {MINE_TYPE_LABELS[mine.mine_type]}
                          </div>
                        </div>
                        {count > 0 && (
                          <span className="badge badge-emerald" style={{ flexShrink: 0 }}>{count}</span>
                        )}
                      </button>
                    )
                  })}

                  {remainingMinesCount > 0 && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={handleLoadMoreMines}
                      style={{ width: '100%', marginTop: '0.25rem', justifyContent: 'center', flexShrink: 0 }}
                    >
                      Cargar {nextMinesBatchSize} más ({remainingMinesCount} restantes)
                    </button>
                  )}

                  {filteredOrphans.length > 0 && (
                    <>
                      <div style={{ fontSize: '0.62rem', color: '#34d399', textTransform: 'uppercase', letterSpacing: '0.07em', marginTop: filteredMines.length > 0 ? '0.65rem' : 0, marginBottom: '0.15rem' }}>
                        Ubicaciones genéricas (pueblos / ciudades) ({filteredOrphans.length})
                      </div>
                      {filteredOrphans.map(sp => {
                        const title = sp.specimen_label || sp.mineral?.name_es || sp.mineral?.name || 'Ejemplar'
                        return (
                          <button
                            key={`orphan-row-${sp.id}`}
                            type="button"
                            className="map-mine-row"
                            onClick={() => {
                              if (viewMode === 'globe') {
                                startOrphanOrbitalDive(sp)
                              } else {
                                setSelectedMineId(null)
                                setHighlightedMineId(null)
                                setSelectedOrphanId(sp.id)
                                setFocusCoords({
                                  lat: Number(sp.origin_lat),
                                  lng: Number(sp.origin_lng),
                                  zoom: 11,
                                })
                                if (typeof window !== 'undefined' && window.innerWidth <= 768) {
                                  mapViewportRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
                                }
                              }
                            }}
                          >
                            <div style={{ minWidth: 0, flex: 1 }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                                <span
                                  style={{
                                    width: 6,
                                    height: 6,
                                    borderRadius: '50%',
                                    flexShrink: 0,
                                    background: '#34d399',
                                  }}
                                />
                                <div style={{ fontSize: '0.82rem', fontWeight: 500, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                  {title}
                                </div>
                              </div>
                              <div style={{ fontSize: '0.66rem', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {sp.origin || sp.origin_country || 'Ubicación genérica'}
                              </div>
                            </div>
                          </button>
                        )
                      })}
                    </>
                  )}
                  </>
                )}
              </div>
            </div>
          )}
        </aside>
      </div>

      {/* Modals */}
      {isAddMineOpen && (
        <AddMineModal
          isOpen={true}
          initialCoords={newMineCoords}
          editingMine={editingMine}
          onClose={() => {
            setIsAddMineOpen(false)
            setEditingMine(null)
            setNewMineCoords(null)
          }}
          onSave={handleSaveNewMine}
        />
      )}
      <ImportMinesModal
        isOpen={isImportOpen}
        migrationPending={migrationPending}
        onClose={() => setIsImportOpen(false)}
        onImport={handleImportDrafts}
      />

      {toast && (
        <div className="toast-container">
          <div className={`toast toast-${toast.type}`}>{toast.msg}</div>
        </div>
      )}
    </div>
  )
}
