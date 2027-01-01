'use client'

import dynamic from 'next/dynamic'
import { useEffect, useMemo, useState } from 'react'
import { MapPin, ChevronDown, ChevronUp, Crosshair, X, Check, Search, Loader2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import type { Continent, Mine } from '@/types/database'
import { CONTINENT_LABELS } from '@/types/database'
import { LOCATION_PRESETS, formatCoords, isValidLatLng } from '@/lib/geo/continents'
import { geocodeGenericOrigin, searchGenericPlaces, type GeocodedPlace } from '@/lib/geo/geocode-client'
import { SIERRA_MINERA_SEED_MINES, mergeMinesWithSeed } from '@/lib/geo/sierra-minera-seed'

const InteractiveLeafletMap = dynamic(() => import('./InteractiveLeafletMap'), {
  ssr: false,
  loading: () => (
    <div style={{ height: '240px', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--bg-void)' }}>
      <div className="spinner" />
    </div>
  ),
})

export interface OriginLocationValue {
  origin: string
  mine_id: string | null
  origin_lat: number | null
  origin_lng: number | null
  origin_country: string | null
  origin_continent: Continent | null
}

interface OriginLocationPickerProps {
  value: OriginLocationValue
  onChange: (next: OriginLocationValue) => void
  availableMines?: Mine[]
  idPrefix?: string
}

const CONTINENT_OPTIONS: Continent[] = [
  'Europe',
  'Africa',
  'Asia',
  'North America',
  'South America',
  'Oceania',
  'Antarctica',
]

/**
 * Selector modular de procedencia geolocalizada para añadir o editar ejemplares.
 * Incluye autocompletado de minas (Sierra Minera de La Unión y BD), presets rápidos,
 * entrada manual de coordenadas y selector visual en mini-mapa Leaflet.
 */
export default function OriginLocationPicker({
  value,
  onChange,
  availableMines,
  idPrefix = 'origin-picker',
}: OriginLocationPickerProps) {
  const [remoteMines, setRemoteMines] = useState<Mine[] | null>(null)

  useEffect(() => {
    if (availableMines && availableMines.length > 0) return
    let active = true
    const loadMines = async () => {
      try {
        const supabase = createClient()
        const { data, error } = await supabase
          .from('mines')
          .select('*')
          .order('name', { ascending: true })
        if (error || !data || !active) return
        const parsed = (data as Mine[]).map(m => ({
          ...m,
          latitude: Number(m.latitude),
          longitude: Number(m.longitude),
        }))
        setRemoteMines(mergeMinesWithSeed(parsed))
      } catch {
        // Silencioso: mantiene SIERRA_MINERA_SEED_MINES si la migración 029 no se ha ejecutado aún
      }
    }
    void loadMines()
    return () => { active = false }
  }, [availableMines])

  const minesList = useMemo(() => {
    if (availableMines && availableMines.length > 0) return availableMines
    if (remoteMines && remoteMines.length > 0) return remoteMines
    return SIERRA_MINERA_SEED_MINES
  }, [availableMines, remoteMines])

  const hasInitialValidCoords = isValidLatLng(value.origin_lat, value.origin_lng)
  const initialInLaUnion =
    hasInitialValidCoords &&
    (value.origin_lat as number) >= 37.55 &&
    (value.origin_lat as number) <= 37.66 &&
    (value.origin_lng as number) >= -0.95 &&
    (value.origin_lng as number) <= -0.76

  const [showSuggestions, setShowSuggestions] = useState(false)
  const [expanded, setExpanded] = useState(hasInitialValidCoords)
  const [showMiniMap, setShowMiniMap] = useState(false)
  const [miniMapMode, setMiniMapMode] = useState<'la-union' | 'world'>(
    hasInitialValidCoords && !initialInLaUnion ? 'world' : 'la-union'
  )
  const [placeState, setPlaceState] = useState<{ query: string; items: GeocodedPlace[]; loading: boolean }>({
    query: '',
    items: [],
    loading: false,
  })
  const [locatingNow, setLocatingNow] = useState(false)
  const [locateMsg, setLocateMsg] = useState<string | null>(null)

  const trimmedOrigin = value.origin.trim()
  const placeSuggestions =
    showSuggestions && trimmedOrigin.length >= 3 && placeState.query === trimmedOrigin
      ? placeState.items
      : []
  const searchingPlaces =
    showSuggestions && trimmedOrigin.length >= 3 && placeState.query === trimmedOrigin && placeState.loading

  useEffect(() => {
    const q = value.origin.trim()
    if (!showSuggestions || q.length < 3) return

    const controller = new AbortController()
    const timer = setTimeout(async () => {
      setPlaceState(prev => ({ query: q, items: prev.query === q ? prev.items : [], loading: true }))
      try {
        const results = await searchGenericPlaces(q, controller.signal)
        if (!controller.signal.aborted) {
          setPlaceState({ query: q, items: results, loading: false })
        }
      } catch {
        if (!controller.signal.aborted) {
          setPlaceState({ query: q, items: [], loading: false })
        }
      }
    }, 380)

    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [value.origin, showSuggestions])

  const suggestions = useMemo(() => {
    const q = value.origin.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    const pool = minesList
    if (!q) return pool.slice(0, 6)
    return pool
      .filter(m => {
        const hay = `${m.name} ${(m.alt_names ?? []).join(' ')} ${m.sector ?? ''} ${m.district ?? ''} ${m.country}`
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
        return hay.includes(q)
      })
      .slice(0, 6)
  }, [value.origin, minesList])

  const hasCoords = isValidLatLng(value.origin_lat, value.origin_lng)

  const miniMapFocusCoords = useMemo(() => {
    if (!hasCoords) return null
    return {
      lat: value.origin_lat as number,
      lng: value.origin_lng as number,
      zoom: miniMapMode === 'la-union' ? 14 : 11,
    }
  }, [hasCoords, value.origin_lat, value.origin_lng, miniMapMode])

  const miniMapPickedCoords = useMemo(() => {
    if (!hasCoords) return null
    return { lat: value.origin_lat as number, lng: value.origin_lng as number }
  }, [hasCoords, value.origin_lat, value.origin_lng])

  const applyMine = (mine: Mine) => {
    const label = mine.district ? `${mine.name}, ${mine.district}` : `${mine.name}, ${mine.country}`
    // Las minas seed locales no tienen UUID real en BD, así que evitamos enviar su id como FK
    const realMineId = mine.id.startsWith('seed-') ? null : mine.id
    onChange({
      origin: label,
      mine_id: realMineId,
      origin_lat: Number(mine.latitude),
      origin_lng: Number(mine.longitude),
      origin_country: mine.country,
      origin_continent: mine.continent,
    })
    setLocateMsg(null)
    setShowSuggestions(false)
    setExpanded(true)
  }

  const applyPlace = (place: GeocodedPlace) => {
    onChange({
      origin: place.label,
      mine_id: null,
      origin_lat: place.lat,
      origin_lng: place.lng,
      origin_country: place.country,
      origin_continent: place.continent,
    })
    setLocateMsg(null)
    setShowSuggestions(false)
    setExpanded(true)
  }

  const handleLocateOriginNow = async () => {
    const q = value.origin.trim()
    if (q.length < 2) return
    setLocatingNow(true)
    setLocateMsg(null)
    try {
      const place = await geocodeGenericOrigin(q, 4500)
      if (!place) {
        setLocateMsg('No se encontró ese lugar. Prueba añadiendo la provincia o país.')
        setExpanded(true)
        return
      }
      onChange({
        ...value,
        mine_id: null,
        origin_lat: place.lat,
        origin_lng: place.lng,
        origin_country: place.country,
        origin_continent: place.continent,
      })
      setExpanded(true)
    } finally {
      setLocatingNow(false)
    }
  }

  const applyPreset = (presetId: string) => {
    const preset = LOCATION_PRESETS.find(p => p.id === presetId)
    if (!preset) return
    onChange({
      origin: value.origin.trim() ? value.origin : preset.label,
      mine_id: null,
      origin_lat: preset.lat,
      origin_lng: preset.lng,
      origin_country: preset.country,
      origin_continent: preset.continent,
    })
    setExpanded(true)
  }

  const clearLocation = () => {
    onChange({
      ...value,
      mine_id: null,
      origin_lat: null,
      origin_lng: null,
      origin_country: null,
      origin_continent: null,
    })
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
      {/* Origin text input + autocomplete (mines + generic towns/cities) */}
      <div className="form-group" style={{ position: 'relative' }}>
        <label htmlFor={`${idPrefix}-origin`}>Procedencia / Mina, pueblo o ciudad</label>
        <input
          id={`${idPrefix}-origin`}
          className="input"
          placeholder="Ej. Mina Agrupa Vicenta, Lorca (Murcia), Granada, Naica..."
          value={value.origin}
          onFocus={() => setShowSuggestions(true)}
          onBlur={() => setTimeout(() => setShowSuggestions(false), 260)}
          onChange={e => {
            setLocateMsg(null)
            onChange({ ...value, origin: e.target.value, mine_id: null })
          }}
          autoComplete="off"
        />

        {showSuggestions && (suggestions.length > 0 || placeSuggestions.length > 0 || searchingPlaces) && (
          <div
            style={{
              position: 'absolute',
              top: '100%',
              left: 0,
              right: 0,
              zIndex: 50,
              marginTop: '4px',
              background: 'var(--bg-elevated)',
              border: '1px solid var(--border-strong)',
              borderRadius: 'var(--radius-sm)',
              boxShadow: 'var(--shadow-lg)',
              maxHeight: '280px',
              overflowY: 'auto',
            }}
          >
            {suggestions.length > 0 && (
              <>
                <div style={{ padding: '0.35rem 0.65rem', fontSize: '0.6rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', borderBottom: '1px solid var(--border-subtle)' }}>
                  Minas catalogadas (clic para vincular)
                </div>
                {suggestions.map(mine => (
                  <button
                    key={mine.id}
                    type="button"
                    onPointerDown={e => {
                      e.preventDefault()
                      applyMine(mine)
                    }}
                    onClick={() => applyMine(mine)}
                    style={{
                      width: '100%',
                      textAlign: 'left',
                      background: 'transparent',
                      border: 'none',
                      borderBottom: '1px solid var(--border-subtle)',
                      padding: '0.55rem 0.75rem',
                      minHeight: '42px',
                      cursor: 'pointer',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '0.5rem',
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: '0.8rem', color: 'var(--text-primary)', fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {mine.name}
                      </div>
                      <div style={{ fontSize: '0.66rem', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {mine.sector || mine.district || mine.country}
                      </div>
                    </div>
                    <span style={{ fontSize: '0.62rem', color: 'var(--accent-gold)', fontFamily: 'JetBrains Mono, monospace', flexShrink: 0 }}>
                      {mine.latitude.toFixed(3)}, {mine.longitude.toFixed(3)}
                    </span>
                  </button>
                ))}
              </>
            )}

            {(placeSuggestions.length > 0 || searchingPlaces) && (
              <>
                <div style={{ padding: '0.35rem 0.65rem', fontSize: '0.6rem', color: '#34d399', textTransform: 'uppercase', letterSpacing: '0.06em', borderBottom: '1px solid var(--border-subtle)', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                  <Search size={11} />
                  <span>Pueblos, ciudades y zonas (ubicación genérica)</span>
                  {searchingPlaces && <Loader2 size={11} style={{ marginLeft: 'auto', animation: 'spin 0.8s linear infinite' }} />}
                </div>
                {placeSuggestions.map(place => (
                  <button
                    key={place.id}
                    type="button"
                    onPointerDown={e => {
                      e.preventDefault()
                      applyPlace(place)
                    }}
                    onClick={() => applyPlace(place)}
                    style={{
                      width: '100%',
                      textAlign: 'left',
                      background: 'transparent',
                      border: 'none',
                      borderBottom: '1px solid var(--border-subtle)',
                      padding: '0.55rem 0.75rem',
                      minHeight: '42px',
                      cursor: 'pointer',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '0.5rem',
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: '0.8rem', color: 'var(--text-primary)', fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {place.label}
                      </div>
                      <div style={{ fontSize: '0.66rem', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {place.subtitle}
                      </div>
                    </div>
                    <span style={{ fontSize: '0.62rem', color: '#34d399', fontFamily: 'JetBrains Mono, monospace', flexShrink: 0 }}>
                      {place.lat.toFixed(3)}, {place.lng.toFixed(3)}
                    </span>
                  </button>
                ))}
              </>
            )}
          </div>
        )}
      </div>

      {/* Collapsible coordinates & map picker bar */}
      <div
        style={{
          border: `1px solid ${hasCoords ? 'rgba(45,138,103,0.4)' : 'var(--border-default)'}`,
          borderRadius: 'var(--radius-xs)',
          background: hasCoords ? 'rgba(45,138,103,0.05)' : 'var(--bg-void)',
          padding: '0.5rem 0.7rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
          <button
            type="button"
            onClick={() => setExpanded(prev => !prev)}
            style={{
              background: 'transparent',
              border: 'none',
              padding: 0,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '0.4rem',
              color: hasCoords ? '#34d399' : 'var(--text-secondary)',
              fontSize: '0.73rem',
              fontWeight: 600,
              minWidth: 0,
              flex: 1,
              textAlign: 'left',
            }}
          >
            {hasCoords ? <Check size={14} /> : <MapPin size={14} style={{ color: 'var(--accent-gold)' }} />}
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {hasCoords
                ? `Ubicado: ${formatCoords(value.origin_lat, value.origin_lng, 4)}`
                : 'Ubicación en el mapa / Coordenadas (opcional)'}
            </span>
            {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>

          {!hasCoords && value.origin.trim().length >= 2 && (
            <button
              type="button"
              onClick={() => void handleLocateOriginNow()}
              disabled={locatingNow}
              style={{
                background: 'rgba(52,211,153,0.12)',
                border: '1px solid rgba(52,211,153,0.4)',
                color: '#34d399',
                borderRadius: 'var(--radius-xs)',
                padding: '0.24rem 0.55rem',
                fontSize: '0.64rem',
                fontWeight: 600,
                cursor: locatingNow ? 'wait' : 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.3rem',
                flexShrink: 0,
              }}
            >
              {locatingNow ? <Loader2 size={12} style={{ animation: 'spin 0.8s linear infinite' }} /> : <Search size={12} />}
              Ubicar lugar
            </button>
          )}

          {hasCoords && (
            <button
              type="button"
              onClick={clearLocation}
              title="Quitar coordenadas"
              style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', width: '32px', height: '32px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}
            >
              <X size={15} />
            </button>
          )}
        </div>

        {locateMsg && (
          <div style={{ marginTop: '0.45rem', fontSize: '0.68rem', color: '#f3c978' }}>
            {locateMsg}
          </div>
        )}

        {expanded && (
          <div style={{ marginTop: '0.7rem', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
            {/* Quick presets */}
            <div>
              <span style={{ display: 'block', fontSize: '0.62rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '0.3rem' }}>
                Zonas rápidas
              </span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem' }}>
                {LOCATION_PRESETS.slice(0, 6).map(preset => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyPreset(preset.id)}
                    style={{
                      background: preset.featured ? 'rgba(197,160,89,0.12)' : 'var(--bg-surface)',
                      border: `1px solid ${preset.featured ? 'var(--border-accent)' : 'var(--border-default)'}`,
                      color: preset.featured ? 'var(--accent-gold)' : 'var(--text-secondary)',
                      borderRadius: 'var(--radius-xs)',
                      padding: '0.2rem 0.45rem',
                      fontSize: '0.64rem',
                      cursor: 'pointer',
                    }}
                  >
                    {preset.id === 'la-union' ? '★ La Unión' : preset.country === 'España' ? preset.label.split(' ')[0] : preset.country}
                  </button>
                ))}
              </div>
            </div>

            {/* Lat / Lng */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '0.5rem' }}>
              <div>
                <label htmlFor={`${idPrefix}-lat`} style={{ fontSize: '0.64rem', marginBottom: '0.2rem' }}>Latitud</label>
                <input
                  id={`${idPrefix}-lat`}
                  className="input"
                  type="number"
                  step="0.000001"
                  min="-90"
                  max="90"
                  placeholder="37.606000"
                  value={value.origin_lat ?? ''}
                  onChange={e => {
                    const n = e.target.value === '' ? null : parseFloat(e.target.value)
                    onChange({ ...value, origin_lat: Number.isFinite(n as number) ? n : null })
                  }}
                  style={{ fontSize: '0.8rem', padding: '0.4rem 0.6rem', fontFamily: 'JetBrains Mono, monospace' }}
                />
              </div>
              <div>
                <label htmlFor={`${idPrefix}-lng`} style={{ fontSize: '0.64rem', marginBottom: '0.2rem' }}>Longitud</label>
                <input
                  id={`${idPrefix}-lng`}
                  className="input"
                  type="number"
                  step="0.000001"
                  min="-180"
                  max="180"
                  placeholder="-0.868000"
                  value={value.origin_lng ?? ''}
                  onChange={e => {
                    const n = e.target.value === '' ? null : parseFloat(e.target.value)
                    onChange({ ...value, origin_lng: Number.isFinite(n as number) ? n : null })
                  }}
                  style={{ fontSize: '0.8rem', padding: '0.4rem 0.6rem', fontFamily: 'JetBrains Mono, monospace' }}
                />
              </div>
            </div>

            {/* Country / Continent */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '0.5rem' }}>
              <div>
                <label htmlFor={`${idPrefix}-country`} style={{ fontSize: '0.64rem', marginBottom: '0.2rem' }}>País</label>
                <input
                  id={`${idPrefix}-country`}
                  className="input"
                  placeholder="España"
                  value={value.origin_country ?? ''}
                  onChange={e => onChange({ ...value, origin_country: e.target.value || null })}
                  style={{ fontSize: '0.8rem', padding: '0.4rem 0.6rem' }}
                />
              </div>
              <div>
                <label htmlFor={`${idPrefix}-continent`} style={{ fontSize: '0.64rem', marginBottom: '0.2rem' }}>Continente</label>
                <select
                  id={`${idPrefix}-continent`}
                  className="input"
                  value={value.origin_continent ?? ''}
                  onChange={e => onChange({ ...value, origin_continent: (e.target.value || null) as Continent | null })}
                  style={{ fontSize: '0.8rem', padding: '0.4rem 0.5rem' }}
                >
                  <option value="">Sin especificar</option>
                  {CONTINENT_OPTIONS.map(c => (
                    <option key={c} value={c}>{CONTINENT_LABELS[c]}</option>
                  ))}
                </select>
              </div>
            </div>

            {/* Interactive mini-map toggle */}
            <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setShowMiniMap(prev => !prev)}
                style={{ fontSize: '0.68rem', padding: '0.3rem 0.6rem' }}
              >
                <Crosshair size={13} />
                {showMiniMap ? 'Ocultar mapa' : 'Elegir punto en el mapa'}
              </button>
              {showMiniMap && (
                <>
                  <button
                    type="button"
                    className={`btn btn-sm ${miniMapMode === 'la-union' ? 'btn-primary' : 'btn-ghost'}`}
                    onClick={() => setMiniMapMode('la-union')}
                    style={{ fontSize: '0.66rem', padding: '0.25rem 0.5rem' }}
                  >
                    La Unión
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${miniMapMode === 'world' ? 'btn-primary' : 'btn-ghost'}`}
                    onClick={() => setMiniMapMode('world')}
                    style={{ fontSize: '0.66rem', padding: '0.25rem 0.5rem' }}
                  >
                    Mundo
                  </button>
                </>
              )}
            </div>

            {showMiniMap && (
              <div style={{ height: '240px', borderRadius: 'var(--radius-sm)', overflow: 'hidden', border: '1px solid var(--border-default)' }}>
                <InteractiveLeafletMap
                  mode={miniMapMode}
                  baseLayer={miniMapMode === 'la-union' ? 'satellite' : 'dark'}
                  markers={[]}
                  initialView={miniMapFocusCoords}
                  focusCoords={miniMapFocusCoords}
                  pickMode
                  pickedCoords={miniMapPickedCoords}
                  onPickCoords={coords => {
                    const inLaUnion =
                      coords.lat >= 37.55 && coords.lat <= 37.66 &&
                      coords.lng >= -0.95 && coords.lng <= -0.76
                    onChange({
                      ...value,
                      origin_lat: coords.lat,
                      origin_lng: coords.lng,
                      origin_country: value.origin_country || (inLaUnion ? 'España' : null),
                      origin_continent: value.origin_continent || (inLaUnion ? 'Europe' : null),
                    })
                  }}
                />
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
