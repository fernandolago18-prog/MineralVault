'use client'

import { useState } from 'react'
import { X, MapPin, Search, Loader2 } from 'lucide-react'
import type { Continent, Mine, MineStatus, MineType } from '@/types/database'
import { CONTINENT_LABELS, MINE_STATUS_LABELS, MINE_TYPE_LABELS } from '@/types/database'
import { SIERRA_MINERA_DISTRICT_NAME, SIERRA_MINERA_SECTORS, isSierraMineraMine } from '@/lib/geo/sierra-minera-seed'
import { isValidLatLng, utm30NToLatLng } from '@/lib/geo/continents'
import { geocodeGenericOrigin } from '@/lib/geo/geocode-client'

interface AddMineModalProps {
  isOpen: boolean
  initialCoords?: { lat: number; lng: number } | null
  defaultDistrict?: string
  editingMine?: Mine | null
  onClose: () => void
  onSave: (mineData: Omit<Mine, 'id' | 'created_at' | 'updated_at'>) => Promise<void>
}

export default function AddMineModal({
  isOpen,
  initialCoords,
  defaultDistrict = SIERRA_MINERA_DISTRICT_NAME,
  editingMine = null,
  onClose,
  onSave,
}: AddMineModalProps) {
  const [name, setName] = useState(editingMine?.name ?? '')
  const [sector, setSector] = useState(editingMine?.sector ?? '')
  const [district, setDistrict] = useState(editingMine?.district ?? defaultDistrict)
  const [municipality, setMunicipality] = useState(editingMine?.municipality ?? 'La Unión')
  const [region, setRegion] = useState(editingMine?.region ?? 'Región de Murcia')
  const [country, setCountry] = useState(editingMine?.country ?? 'España')
  const [continent, setContinent] = useState<Continent>(editingMine?.continent ?? 'Europe')
  const [coordMode, setCoordMode] = useState<'wgs84' | 'utm30n'>('wgs84')
  const [lat, setLat] = useState(
    editingMine ? String(editingMine.latitude) : initialCoords ? String(initialCoords.lat) : '37.606'
  )
  const [lng, setLng] = useState(
    editingMine ? String(editingMine.longitude) : initialCoords ? String(initialCoords.lng) : '-0.868'
  )
  const [utmX, setUtmX] = useState('')
  const [utmY, setUtmY] = useState('')
  const [altitude, setAltitude] = useState(editingMine?.altitude_m != null ? String(editingMine.altitude_m) : '')
  const [mineType, setMineType] = useState<MineType>(editingMine?.mine_type ?? 'underground')
  const [status, setStatus] = useState<MineStatus>(editingMine?.status ?? 'historical')
  const [activePeriod, setActivePeriod] = useState(editingMine?.active_period ?? '')
  const [mainMinerals, setMainMinerals] = useState((editingMine?.main_minerals ?? []).join(', '))
  const [geology, setGeology] = useState(editingMine?.geology ?? '')
  const [description, setDescription] = useState(editingMine?.description ?? '')
  const [accessNotes, setAccessNotes] = useState(editingMine?.access_notes ?? '')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [locatingPlace, setLocatingPlace] = useState(false)

  if (!isOpen) return null

  const handleLocatePlace = async () => {
    const q = name.trim()
    if (q.length < 2) {
      setError('Escribe primero el nombre del pueblo, ciudad o zona a buscar.')
      return
    }
    setError(null)
    setLocatingPlace(true)
    try {
      const place = await geocodeGenericOrigin(q, 4500)
      if (!place) {
        setError('No se encontraron coordenadas para ese lugar. Prueba añadiendo la provincia o país.')
        return
      }
      setCoordMode('wgs84')
      setLat(String(place.lat))
      setLng(String(place.lng))
      if (place.municipality) setMunicipality(place.municipality)
      if (place.region) setRegion(place.region)
      if (place.country) setCountry(place.country)
      if (place.continent) setContinent(place.continent)
      if (!editingMine && mineType === 'underground' && !/\bmina\b/i.test(q)) {
        setMineType('other')
      }
    } finally {
      setLocatingPlace(false)
    }
  }

  const handleUtmChange = (nextX: string, nextY: string) => {
    setUtmX(nextX)
    setUtmY(nextY)
    const xNum = parseFloat(nextX.replace(',', '.'))
    const yNum = parseFloat(nextY.replace(',', '.'))
    if (Number.isFinite(xNum) && Number.isFinite(yNum) && xNum > 100000 && xNum < 900000 && yNum > 3500000 && yNum < 5000000) {
      const converted = utm30NToLatLng(xNum, yNum)
      setLat(String(converted.lat))
      setLng(String(converted.lng))
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    const trimmedName = name.trim()
    if (!trimmedName) {
      setError('Introduce el nombre de la mina o yacimiento.')
      return
    }
    const latNum = parseFloat(lat.replace(',', '.'))
    const lngNum = parseFloat(lng.replace(',', '.'))
    if (!isValidLatLng(latNum, lngNum)) {
      setError('Introduce coordenadas válidas (Latitud -90 a 90, Longitud -180 a 180).')
      return
    }

    const featured = isSierraMineraMine({
      district: district.trim() || null,
      is_featured_zone: false,
      latitude: latNum,
      longitude: lngNum,
    })

    const slug = editingMine?.slug ?? `${trimmedName.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-')}-${Date.now().toString(36)}`
    const mineralsArr = mainMinerals
      .split(/[,;]+/)
      .map(s => s.trim())
      .filter(Boolean)

    setSaving(true)
    try {
      await onSave({
        slug,
        user_id: editingMine?.user_id ?? null, // El padre reemplaza por user.id antes de insertar en Supabase
        name: trimmedName,
        alt_names: editingMine?.alt_names ?? [],
        district: district.trim() || null,
        sector: sector.trim() || null,
        municipality: municipality.trim() || null,
        region: region.trim() || null,
        country: country.trim() || 'España',
        country_code: country.trim().toLowerCase() === 'españa' ? 'ES' : editingMine?.country_code ?? null,
        continent,
        latitude: Number(latNum.toFixed(6)),
        longitude: Number(lngNum.toFixed(6)),
        altitude_m: altitude ? parseInt(altitude, 10) : null,
        mine_type: mineType,
        status,
        active_period: activePeriod.trim() || null,
        geology: geology.trim() || null,
        description: description.trim() || null,
        main_minerals: mineralsArr,
        access_notes: accessNotes.trim() || null,
        external_url: editingMine?.external_url ?? null,
        metadata: coordMode === 'utm30n' && utmX && utmY
          ? { source: editingMine ? 'edited' : 'manual', utm_x: parseFloat(utmX), utm_y: parseFloat(utmY), utm_zone: '30N' }
          : (editingMine?.metadata ?? { source: 'manual' }),
        is_featured_zone: featured,
      })
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar la mina.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 1100,
      background: 'rgba(0,0,0,0.78)', backdropFilter: 'blur(4px)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      padding: '1rem',
    }}>
      <div className="card-elevated" style={{
        width: '100%', maxWidth: '540px', maxHeight: '90dvh',
        overflowY: 'auto', WebkitOverflowScrolling: 'touch',
        padding: '1.25rem',
        paddingBottom: 'max(1.25rem, var(--safe-area-bottom, 0px))',
        background: 'var(--bg-surface)', border: '1px solid var(--border-strong)',
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <MapPin size={18} style={{ color: 'var(--accent-gold)' }} />
            <h3 style={{ fontSize: '1.15rem' }}>{editingMine ? 'Editar Mina / Ubicación' : 'Añadir Mina, Pueblo o Ciudad'}</h3>
          </div>
          <button type="button" onClick={onClose} className="btn btn-ghost btn-icon" aria-label="Cerrar">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
          {error && (
            <div style={{
              background: 'rgba(163,59,59,0.14)', border: '1px solid rgba(163,59,59,0.45)',
              color: '#fca5a5', padding: '0.55rem 0.75rem', borderRadius: 'var(--radius-xs)', fontSize: '0.8rem',
            }}>
              {error}
            </div>
          )}

          <div className="form-group">
            <label htmlFor="mine-name">Nombre de la mina, pueblo o ciudad *</label>
            <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
              <input
                id="mine-name"
                className="input"
                style={{ flex: 1, minWidth: '180px' }}
                placeholder="Ej. Mina San Francisco Javier, Lorca, Granada..."
                value={name}
                onChange={e => setName(e.target.value)}
                required
              />
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => void handleLocatePlace()}
                disabled={locatingPlace}
                title="Rellenar coordenadas automáticamente buscando el pueblo o ciudad"
                style={{ whiteSpace: 'nowrap' }}
              >
                {locatingPlace ? <Loader2 size={13} style={{ animation: 'spin 0.8s linear infinite' }} /> : <Search size={13} />}
                Buscar pueblo/ciudad
              </button>
            </div>
          </div>

          {/* Coordinate input mode switcher */}
          <div style={{ background: 'var(--bg-void)', border: '1px solid var(--border-default)', borderRadius: 'var(--radius-xs)', padding: '0.6rem', display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '0.66rem', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Sistema de coordenadas
              </span>
              <div style={{ display: 'inline-flex', gap: '2px', background: 'var(--bg-surface)', padding: '2px', borderRadius: 'var(--radius-xs)', border: '1px solid var(--border-default)' }}>
                <button
                  type="button"
                  onClick={() => setCoordMode('wgs84')}
                  style={{
                    background: coordMode === 'wgs84' ? 'var(--bg-elevated)' : 'transparent',
                    color: coordMode === 'wgs84' ? 'var(--accent-gold)' : 'var(--text-muted)',
                    border: 'none', borderRadius: '2px', padding: '0.2rem 0.48rem', fontSize: '0.64rem', fontWeight: 600, cursor: 'pointer',
                  }}
                >
                  Decimales (WGS84)
                </button>
                <button
                  type="button"
                  onClick={() => setCoordMode('utm30n')}
                  style={{
                    background: coordMode === 'utm30n' ? 'var(--bg-elevated)' : 'transparent',
                    color: coordMode === 'utm30n' ? 'var(--accent-gold)' : 'var(--text-muted)',
                    border: 'none', borderRadius: '2px', padding: '0.2rem 0.48rem', fontSize: '0.64rem', fontWeight: 600, cursor: 'pointer',
                  }}
                >
                  UTM 30N (Murcia)
                </button>
              </div>
            </div>

            {coordMode === 'utm30n' && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '0.6rem' }}>
                <div className="form-group">
                  <label htmlFor="mine-utm-x" style={{ fontSize: '0.64rem' }}>UTM X / Este (m)</label>
                  <input id="mine-utm-x" className="input" type="number" step="0.1" placeholder="687550" value={utmX} onChange={e => handleUtmChange(e.target.value, utmY)} style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: '0.8rem' }} />
                </div>
                <div className="form-group">
                  <label htmlFor="mine-utm-y" style={{ fontSize: '0.64rem' }}>UTM Y / Norte (m)</label>
                  <input id="mine-utm-y" className="input" type="number" step="0.1" placeholder="4164200" value={utmY} onChange={e => handleUtmChange(utmX, e.target.value)} style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: '0.8rem' }} />
                </div>
              </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '0.6rem' }}>
              <div className="form-group">
                <label htmlFor="mine-lat" style={{ fontSize: '0.64rem' }}>Latitud * {coordMode === 'utm30n' && '(auto)'}</label>
                <input id="mine-lat" className="input" type="number" step="0.000001" value={lat} onChange={e => setLat(e.target.value)} style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: '0.8rem' }} required />
              </div>
              <div className="form-group">
                <label htmlFor="mine-lng" style={{ fontSize: '0.64rem' }}>Longitud * {coordMode === 'utm30n' && '(auto)'}</label>
                <input id="mine-lng" className="input" type="number" step="0.000001" value={lng} onChange={e => setLng(e.target.value)} style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: '0.8rem' }} required />
              </div>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '0.6rem' }}>
            <div className="form-group">
              <label htmlFor="mine-district">Distrito / Zona</label>
              <input id="mine-district" className="input" value={district} onChange={e => setDistrict(e.target.value)} />
            </div>
            <div className="form-group">
              <label htmlFor="mine-sector">Sector (La Unión)</label>
              <input id="mine-sector" className="input" list="la-union-sectors" placeholder="Ej. Cabezo Rajao" value={sector} onChange={e => setSector(e.target.value)} />
              <datalist id="la-union-sectors">
                {SIERRA_MINERA_SECTORS.filter(s => s.id !== 'all').map(s => (
                  <option key={s.id} value={s.id} />
                ))}
              </datalist>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(105px, 1fr))', gap: '0.6rem' }}>
            <div className="form-group">
              <label htmlFor="mine-country">País</label>
              <input id="mine-country" className="input" value={country} onChange={e => setCountry(e.target.value)} />
            </div>
            <div className="form-group">
              <label htmlFor="mine-continent">Continente</label>
              <select id="mine-continent" className="input" value={continent} onChange={e => setContinent(e.target.value as Continent)}>
                {Object.entries(CONTINENT_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>{label}</option>
                ))}
              </select>
            </div>
            <div className="form-group">
              <label htmlFor="mine-alt">Altitud (m)</label>
              <input id="mine-alt" className="input" type="number" placeholder="145" value={altitude} onChange={e => setAltitude(e.target.value)} />
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '0.6rem' }}>
            <div className="form-group">
              <label htmlFor="mine-municipality">Municipio</label>
              <input id="mine-municipality" className="input" value={municipality} onChange={e => setMunicipality(e.target.value)} />
            </div>
            <div className="form-group">
              <label htmlFor="mine-region">Región / Provincia</label>
              <input id="mine-region" className="input" value={region} onChange={e => setRegion(e.target.value)} />
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '0.6rem' }}>
            <div className="form-group">
              <label htmlFor="mine-type">Tipo de explotación</label>
              <select id="mine-type" className="input" value={mineType} onChange={e => setMineType(e.target.value as MineType)}>
                {Object.entries(MINE_TYPE_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>{label}</option>
                ))}
              </select>
            </div>
            <div className="form-group">
              <label htmlFor="mine-status">Estado</label>
              <select id="mine-status" className="input" value={status} onChange={e => setStatus(e.target.value as MineStatus)}>
                {Object.entries(MINE_STATUS_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>{label}</option>
                ))}
              </select>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '0.6rem' }}>
            <div className="form-group">
              <label htmlFor="mine-period">Periodo de actividad</label>
              <input id="mine-period" className="input" placeholder="1880–1965" value={activePeriod} onChange={e => setActivePeriod(e.target.value)} />
            </div>
            <div className="form-group">
              <label htmlFor="mine-minerals">Minerales (separados por comas)</label>
              <input id="mine-minerals" className="input" placeholder="Pirita, Galena, Siderita" value={mainMinerals} onChange={e => setMainMinerals(e.target.value)} />
            </div>
          </div>

          <div className="form-group">
            <label htmlFor="mine-geology">Geología / Mineralización</label>
            <textarea id="mine-geology" className="input" rows={2} value={geology} onChange={e => setGeology(e.target.value)} />
          </div>

          <div className="form-group">
            <label htmlFor="mine-desc">Descripción e historia</label>
            <textarea id="mine-desc" className="input" rows={2} value={description} onChange={e => setDescription(e.target.value)} />
          </div>

          <div className="form-group">
            <label htmlFor="mine-access">Notas de acceso / seguridad</label>
            <input id="mine-access" className="input" placeholder="Ej. Pozos sin vallar, acceso por pista..." value={accessNotes} onChange={e => setAccessNotes(e.target.value)} />
          </div>

          <div style={{ display: 'flex', gap: '0.75rem', marginTop: '0.5rem' }}>
            <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving} style={{ flex: 1 }}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving} style={{ flex: 2 }}>
              {saving ? 'Guardando...' : editingMine ? 'Guardar cambios' : 'Guardar Mina'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
