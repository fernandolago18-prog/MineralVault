'use client'

import { useState, useRef, useCallback } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import type { CollectionItem, Mineral, SpecimenPhoto } from '@/types/database'
import { CRYSTAL_SYSTEM_LABELS, MINERAL_CLASS_LABELS, getDriveImageUrl, sanitizeChemicalFormula } from '@/types/database'
import { Star, Check, Trash2, CameraOff, X, RotateCw, MapPin } from 'lucide-react'
import { processAndOrientImage } from '@/lib/images'
import { getSafeHttpUrl } from '@/lib/security/validation'
import OriginLocationPicker, { type OriginLocationValue } from '@/components/map/OriginLocationPicker'
import { geocodeGenericOrigin } from '@/lib/geo/geocode-client'
import { isValidLatLng } from '@/lib/geo/continents'

interface Props {
  item: CollectionItem & { mineral: Mineral }
  initialPhotos: SpecimenPhoto[]
  driveConnected: boolean
  userId: string
}

type ToastType = 'success' | 'error' | 'info'

export default function SpecimenDetailClient({ item, initialPhotos, driveConnected, userId }: Props) {
  const mineral = item.mineral
  const supabase = createClient()
  const router = useRouter()

  // ── State ──────────────────────────────────────────────────────────────────
  const [photos, setPhotos]           = useState<SpecimenPhoto[]>(initialPhotos)
  const [uploading, setUploading]     = useState(false)
  const [uploadProgress, setUploadProgress] = useState(0)
  const [saving, setSaving]           = useState(false)
  const [deleting, setDeleting]       = useState<string | null>(null)
  const [deletingSpecimen, setDeletingSpecimen] = useState(false)
  const [lightbox, setLightbox]       = useState<SpecimenPhoto | null>(null)
  const [isDriveConnected, setIsDriveConnected] = useState(driveConnected)
  const [toast, setToast]             = useState<{ msg: string; type: ToastType } | null>(null)
  const [dragOver, setDragOver]       = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Form state — editable fields
  const [specimenLabel, setSpecimenLabel] = useState(item.specimen_label ?? '')
  const [quality,     setQuality]     = useState<number>(item.quality ?? 0)
  const [locationValue, setLocationValue] = useState<OriginLocationValue>({
    origin: item.origin ?? '',
    mine_id: item.mine_id ?? null,
    origin_lat: item.origin_lat != null ? Number(item.origin_lat) : null,
    origin_lng: item.origin_lng != null ? Number(item.origin_lng) : null,
    origin_country: item.origin_country ?? null,
    origin_continent: item.origin_continent ?? null,
  })
  const [acquiredAt,  setAcquiredAt]  = useState(item.acquired_at ?? '')
  const [priceEur,    setPriceEur]    = useState<string>(item.price_eur?.toString() ?? '')
  const [weightG,     setWeightG]     = useState<string>(item.weight_g?.toString() ?? '')
  const [dimensions,  setDimensions]  = useState(item.dimensions ?? '')
  const [notes,       setNotes]       = useState(item.notes ?? '')

  // ── Helpers ────────────────────────────────────────────────────────────────
  const showToast = useCallback((msg: string, type: ToastType = 'info') => {
    setToast({ msg, type })
    setTimeout(() => setToast(null), 3500)
  }, [])

  // ── Save specimen metadata (forced redeploy) ──────────────────────────────────
  const handleSave = async () => {
    setSaving(true)
    try {
      let resolvedLocation = locationValue
      if (
        locationValue.origin.trim().length >= 2 &&
        !locationValue.mine_id &&
        (locationValue.origin_lat == null || locationValue.origin_lng == null)
      ) {
        const place = await geocodeGenericOrigin(locationValue.origin.trim())
        if (place) {
          resolvedLocation = {
            ...locationValue,
            origin_lat: place.lat,
            origin_lng: place.lng,
            origin_country: locationValue.origin_country ?? place.country,
            origin_continent: locationValue.origin_continent ?? place.continent,
          }
          setLocationValue(resolvedLocation)
        }
      }

      const basePayload = {
        specimen_label: specimenLabel.trim() || null,
        quality:     quality || null,
        origin:      resolvedLocation.origin.trim() || null,
        acquired_at: acquiredAt || null,
        price_eur:   priceEur ? parseFloat(priceEur) : null,
        weight_g:    weightG  ? parseFloat(weightG)  : null,
        dimensions:  dimensions.trim() || null,
        notes:       notes.trim() || null,
        updated_at:  new Date().toISOString(),
      }
      let { error } = await (supabase
        .from('user_collection') as any)
        .update({
          ...basePayload,
          mine_id: resolvedLocation.mine_id,
          origin_lat: resolvedLocation.origin_lat,
          origin_lng: resolvedLocation.origin_lng,
          origin_country: resolvedLocation.origin_country,
          origin_continent: resolvedLocation.origin_continent,
        })
        .eq('id', item.id)
        .eq('user_id', userId)

      // Fallback si la migración 029 aún no se ha aplicado en Supabase
      if (error && (error.code === 'PGRST204' || error.code === '42703' || /mine_id|origin_lat|origin_lng|origin_country|origin_continent/i.test(String(error.message)))) {
        const retry = await (supabase
          .from('user_collection') as any)
          .update(basePayload)
          .eq('id', item.id)
          .eq('user_id', userId)
        error = retry.error
      }

      if (error) throw error
      showToast('Datos guardados', 'success')
    } catch (err) {
      console.error('[Save Error]:', err)
      showToast('Error al guardar', 'error')
    } finally {
      setSaving(false)
    }
  }

  // ── Rotar foto 90° (para fotos ya subidas que se ven volteadas a horizontal) ──
  const [rotating, setRotating] = useState<string | null>(null)

  const handleRotatePhoto = async (photo: SpecimenPhoto) => {
    setRotating(photo.id)
    try {
      const res = await fetch('/api/drive/delete', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'rotate',
          photoId: photo.id,
          collectionId: item.id,
        }),
      })
      const data = await res.json() as { success?: boolean; drive_thumb_url?: string; rotation?: number; error?: string }
      if (!res.ok || !data.success || !data.drive_thumb_url) {
        throw new Error(data.error ?? 'Error al rotar la foto')
      }

      const newThumbUrl = data.drive_thumb_url
      const nextDeg = data.rotation ?? 0

      setPhotos(prev =>
        prev.map(p => (p.id === photo.id ? { ...p, drive_thumb_url: newThumbUrl } : p))
      )

      if (lightbox?.id === photo.id) {
        setLightbox(prev => (prev ? { ...prev, drive_thumb_url: newThumbUrl } : null))
      }

      showToast(`Foto rotada ${nextDeg}°`, 'success')
      router.refresh()
    } catch (err) {
      console.error('[Rotate Error]:', err)
      showToast('Error al rotar la foto', 'error')
    } finally {
      setRotating(null)
    }
  }

  // ── Upload photos ──────────────────────────────────────────────────────────
  const handleUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return
    if (!isDriveConnected) {
      showToast('Conecta tu Google Drive primero', 'error'); return
    }

    const fileArray = Array.from(files)
    setUploading(true)
    
    let successCount = 0
    let failCount = 0

    for (let i = 0; i < fileArray.length; i++) {
      const raw  = fileArray[i]
      // Progreso aproximado basado en el archivo actual
      setUploadProgress(Math.round(((i) / fileArray.length) * 100) + 10)

      try {
        // Normalizar orientación (evita que fotos verticales se volteen) y comprimir si es necesario
        const file = await processAndOrientImage(raw)

        const fd = new FormData()
        fd.append('file',         file)
        fd.append('collectionId', item.id)
        fd.append('mineralName',  mineral.name)

        const res  = await fetch('/api/drive/upload', { method: 'POST', body: fd })
        const data = await res.json() as { photo?: SpecimenPhoto; error?: string; code?: string }

        if (res.status === 401 || data.code === 'GOOGLE_TOKEN_EXPIRED' || (data.error && data.error.includes('expirado'))) {
          setIsDriveConnected(false)
          showToast('Tu sesión de Google Drive ha expirado. Por favor reconecta tu cuenta.', 'error')
          break
        }

        if (!res.ok || data.error) throw new Error(data.error ?? 'Error al subir')

        setPhotos(prev => {
          if (data.photo!.is_primary) {
            return [data.photo!, ...prev.map(p => ({ ...p, is_primary: false }))]
          }
          return [...prev, data.photo!]
        })
        successCount++
      } catch (err) {
        console.error(`[Upload Error] ${raw.name}:`, err)
        failCount++
      }
    }

    setUploadProgress(100)
    setTimeout(() => {
      setUploading(false)
      setUploadProgress(0)
    }, 500)

    if (successCount > 0) {
      showToast(`¡${successCount} foto${successCount > 1 ? 's' : ''} subida${successCount > 1 ? 's' : ''} a Google Drive!`, 'success')
    }
    if (failCount > 0) {
      showToast(`${failCount} foto${failCount > 1 ? 's' : ''} fallaron al subir`, 'error')
    }

    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  // ── Delete photo ───────────────────────────────────────────────────────────
  const handleDeletePhoto = async (photo: SpecimenPhoto) => {
    if (!confirm(`¿Eliminar esta foto? Se borrará también de Google Drive.`)) return
    setDeleting(photo.id)
    try {
      const res  = await fetch('/api/drive/delete', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ photoId: photo.id }),
      })
      const data = await res.json() as { success?: boolean; error?: string }
      if (!res.ok || data.error) throw new Error(data.error)

      setPhotos(prev => {
        const remaining = prev.filter(p => p.id !== photo.id)
        if (photo.is_primary && remaining.length > 0) {
          return [{ ...remaining[0], is_primary: true }, ...remaining.slice(1)]
        }
        return remaining
      })
      if (lightbox?.id === photo.id) setLightbox(null)
      showToast('Foto eliminada', 'info')
    } catch (err) {
      console.error('[Delete Error]:', err)
      showToast('Error al eliminar la foto', 'error')
    } finally {
      setDeleting(null)
    }
  }

  // ── Set primary photo ──────────────────────────────────────────────────────
  const handleSetPrimary = async (photo: SpecimenPhoto) => {
    if (photo.is_primary) return
    try {
      const res = await fetch('/api/drive/delete', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ photoId: photo.id, collectionId: item.id }),
      })
      if (!res.ok) throw new Error('Error al actualizar')
      setPhotos(prev => prev.map(p => ({ ...p, is_primary: p.id === photo.id })))
      showToast('Foto principal actualizada', 'success')
    } catch (err) {
      console.error('[SetPrimary Error]:', err)
      showToast('Error al actualizar foto principal', 'error')
    }
  }

  // ── Delete entire specimen ──────────────────────────────────────────────────
  const handleDeleteSpecimen = async () => {
    if (!confirm('¿Seguro que quieres eliminar por completo este ejemplar de tu colección? Esto también borrará todas sus fotos asociadas en Google Drive.')) return
    setDeletingSpecimen(true)
    try {
      const res = await fetch('/api/collection/delete', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ collectionId: item.id }),
      })
      const data = await res.json() as { success?: boolean; error?: string }
      if (!res.ok || data.error) throw new Error(data.error ?? 'Error al eliminar')
      
      showToast('Ejemplar eliminado', 'success')
      router.push('/collection')
      router.refresh()
    } catch (err) {
      console.error('[Delete Specimen Error]:', err)
      showToast('Error al eliminar el ejemplar', 'error')
    } finally {
      setDeletingSpecimen(false)
    }
  }

  // ── Drag & drop ────────────────────────────────────────────────────────────
  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault(); setDragOver(false)
    handleUpload(e.dataTransfer.files)
  }

  const primaryPhoto = photos.find(p => p.is_primary)

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <div className="catalog-container" style={{ maxWidth: '1200px', margin: '0 auto' }}>

      {/* Breadcrumb */}
      <nav style={{ marginBottom: '1.5rem', fontSize: '0.85rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
        <Link href="/collection" style={{ color: 'var(--text-muted)' }}>Mi Colección</Link>
        <span>/</span>
        <Link href={`/mineral/${mineral.id}`} style={{ color: 'var(--text-muted)' }}>{mineral.name_es || mineral.name}</Link>
        <span>/</span>
        <span style={{ color: 'var(--text-primary)' }}>{specimenLabel || 'Mi ejemplar'}</span>
      </nav>

      {/* Header */}
      <div style={{ marginBottom: '2rem', display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '1rem', flexWrap: 'wrap' }}>
        <div>
          <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.5rem', flexWrap: 'wrap' }}>
            {mineral.is_rock ? (
              <span className="badge badge-rock">ROCA</span>
            ) : (
              <>
                {mineral.mineral_class && (
                  <span className="badge badge-violet">{MINERAL_CLASS_LABELS[mineral.mineral_class] ?? mineral.mineral_class}</span>
                )}
                {mineral.crystal_system && (
                  <span className="badge badge-cyan">◆ {CRYSTAL_SYSTEM_LABELS[mineral.crystal_system] ?? mineral.crystal_system}</span>
                )}
              </>
            )}
            <span className="badge badge-emerald" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
              <Check size={12} /> En colección
            </span>
          </div>
          <h1 style={{ marginBottom: '0.25rem' }}>{specimenLabel || mineral.name_es || mineral.name}</h1>
          {specimenLabel && (
            <p style={{ fontStyle: 'italic', color: 'var(--text-muted)', marginBottom: '0.25rem' }}>
              {mineral.name_es || mineral.name}
            </p>
          )}
          {(!specimenLabel && mineral.name_es && mineral.name_es !== mineral.name) && (
            <p style={{ fontStyle: 'italic', color: 'var(--text-muted)' }}>{mineral.name}</p>
          )}
          {mineral.chemical_formula && (
            <code 
              style={{ color: 'var(--accent-cyan)', background: 'rgba(6,182,212,0.08)', padding: '0.2rem 0.6rem', borderRadius: '6px', border: '1px solid rgba(6,182,212,0.2)', fontSize: '0.9rem' }}
              dangerouslySetInnerHTML={{ __html: sanitizeChemicalFormula(mineral.chemical_formula) }}
            />
          )}
        </div>
        <Link href={`/mineral/${mineral.id}`}>
          <button className="btn btn-secondary btn-sm">Ver ficha del mineral</button>
        </Link>
      </div>

      {/* Main grid */}
      <div className="detail-grid">

        {/* ── Left: Photos ── */}
        <div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem' }}>
            <h3 style={{ fontSize: '1.1rem' }}>Fotos del ejemplar</h3>
            <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{photos.length} foto{photos.length !== 1 ? 's' : ''}</span>
          </div>

          {/* Upload zone */}
          {isDriveConnected ? (
            <div
              onDrop={handleDrop}
              onDragOver={e => { e.preventDefault(); setDragOver(true) }}
              onDragLeave={() => setDragOver(false)}
              onClick={() => !uploading && fileInputRef.current?.click()}
              style={{
                border: `2px dashed ${dragOver ? 'var(--accent-violet)' : 'var(--border-default)'}`,
                borderRadius: 'var(--radius-lg)',
                padding: '1.5rem',
                textAlign: 'center',
                cursor: uploading ? 'not-allowed' : 'pointer',
                background: dragOver ? 'rgba(124,58,237,0.06)' : 'var(--bg-surface)',
                transition: 'all var(--transition-base)',
                marginBottom: '1rem',
              }}
            >
              {uploading ? (
                <div>
                  <div className="spinner" style={{ margin: '0 auto 0.75rem' }} />
                  <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem' }}>Subiendo a Google Drive...</p>
                  <div style={{ height: '4px', background: 'var(--bg-overlay)', borderRadius: '2px', marginTop: '0.75rem', overflow: 'hidden' }}>
                    <div style={{ height: '100%', width: `${uploadProgress}%`, background: 'var(--gradient-gem-h)', borderRadius: '2px', transition: 'width 0.3s ease' }} />
                  </div>
                </div>
              ) : (
                <>
                  <p style={{ color: 'var(--text-secondary)', fontSize: '0.875rem', marginBottom: '0.25rem' }}>
                    Arrastra una foto o <span style={{ color: 'var(--accent-purple)' }}>haz clic para seleccionar</span>
                  </p>
                  <p style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>JPEG, PNG, WebP, HEIC — máx. 10 MB</p>
                </>
              )}
            </div>
          ) : (
            <div style={{
              border: '2px dashed var(--border-default)', borderRadius: 'var(--radius-lg)',
              padding: '1.5rem', textAlign: 'center', marginBottom: '1rem',
              background: 'rgba(245,158,11,0.04)',
            }}>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.875rem', marginBottom: '0.75rem' }}>
                Conecta Google Drive para subir fotos de tus especímenes
              </p>
              <a href="/api/auth/google/connect">
                <button className="btn btn-secondary btn-sm">Conectar Google Drive</button>
              </a>
            </div>
          )}

          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
            style={{ display: 'none' }}
            onChange={e => handleUpload(e.target.files)}
          />

          {/* Photo gallery */}
          {photos.length > 0 ? (
            <div className="photo-grid">
              {photos.map(photo => (
                <div key={photo.id} style={{ position: 'relative' }} className="photo-thumb">
                  {/* Primary badge */}
                  {photo.is_primary && (
                    <div style={{
                      position: 'absolute', top: '6px', left: '6px', zIndex: 2,
                      background: 'var(--accent-amber)', color: 'white',
                      borderRadius: '4px', fontSize: '0.6rem', fontWeight: 700,
                      padding: '2px 5px', fontFamily: 'Outfit',
                      display: 'flex', alignItems: 'center', gap: '3px'
                    }}>
                      <Star size={9} fill="currentColor" /> PRINCIPAL
                    </div>
                  )}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={getDriveImageUrl(photo.drive_thumb_url || photo.drive_file_id, 400)}
                    alt={photo.caption ?? photo.filename ?? 'Foto del mineral'}
                    referrerPolicy="no-referrer"
                    loading="lazy"
                    style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'center', imageOrientation: 'from-image', cursor: 'pointer' }}
                    onClick={() => setLightbox(photo)}
                    onError={e => { (e.target as HTMLImageElement).src = '/placeholder-mineral.svg' }}
                  />
                  {/* Overlay actions */}
                  <div
                    className="photo-actions-overlay"
                    style={{
                      position: 'absolute', inset: 0,
                      background: 'rgba(0,0,0,0.5)',
                      display: 'flex', gap: '4px',
                      alignItems: 'center', justifyContent: 'center',
                      opacity: 0, transition: 'opacity 0.2s',
                    }}
                    onMouseEnter={e => { (e.currentTarget as HTMLElement).style.opacity = '1' }}
                    onMouseLeave={e => { (e.currentTarget as HTMLElement).style.opacity = '0' }}
                  >
                    {!photo.is_primary && (
                      <button
                        onClick={() => handleSetPrimary(photo)}
                        title="Establecer como principal"
                        style={{ background: 'rgba(245,158,11,0.9)', border: 'none', borderRadius: '6px', padding: '5px 8px', cursor: 'pointer', color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                      >
                        <Star size={12} fill="currentColor" />
                      </button>
                    )}
                    <button
                      onClick={() => handleRotatePhoto(photo)}
                      disabled={rotating === photo.id}
                      title="Rotar foto 90° (ajustar orientación vertical/horizontal)"
                      style={{ background: 'rgba(99,102,241,0.9)', border: 'none', borderRadius: '6px', padding: '5px 8px', cursor: 'pointer', color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                    >
                      <RotateCw size={12} className={rotating === photo.id ? 'spin' : ''} />
                    </button>
                    <button
                      onClick={() => {
                        const safeDriveUrl = getSafeHttpUrl(photo.drive_view_url)
                        if (safeDriveUrl) {
                          window.open(safeDriveUrl, '_blank', 'noopener,noreferrer')
                        }
                      }}
                      title="Ver en Drive"
                      style={{ background: 'rgba(6,182,212,0.9)', border: 'none', borderRadius: '6px', padding: '4px 8px', cursor: 'pointer', color: 'white', fontSize: '0.7rem', fontWeight: 600 }}
                    >
                      Drive
                    </button>
                    <button
                      onClick={() => handleDeletePhoto(photo)}
                      disabled={deleting === photo.id}
                      title="Eliminar foto"
                      style={{ background: 'rgba(244,63,94,0.9)', border: 'none', borderRadius: '6px', padding: '5px 8px', cursor: 'pointer', color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                    >
                      {deleting === photo.id ? '…' : <Trash2 size={12} />}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>
              <CameraOff size={36} style={{ margin: '0 auto 0.75rem', color: 'var(--text-muted)', display: 'block', opacity: 0.6 }} />
              <p style={{ fontSize: '0.875rem' }}>Aún no has subido fotos de este ejemplar</p>
            </div>
          )}
        </div>

        {/* ── Right: Edit form ── */}
        <div className="detail-sidebar">
          {/* Preview */}
          <div
            onClick={() => primaryPhoto && setLightbox(primaryPhoto)}
            style={{
              minHeight: '200px',
              maxHeight: '380px',
              borderRadius: 'var(--radius-lg)',
              overflow: 'hidden',
              marginBottom: '1.25rem',
              background: 'var(--bg-void)',
              border: '1px solid var(--border-subtle)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: primaryPhoto ? 'pointer' : 'default',
            }}
          >
            {primaryPhoto ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={getDriveImageUrl(primaryPhoto.drive_thumb_url || primaryPhoto.drive_file_id, 800)}
                alt={mineral.name}
                referrerPolicy="no-referrer"
                style={{
                  width: '100%',
                  height: 'auto',
                  maxHeight: '380px',
                  objectFit: 'contain',
                  objectPosition: 'center',
                  display: 'block',
                  imageOrientation: 'from-image',
                }}
                onError={e => { (e.target as HTMLImageElement).src = '/placeholder-mineral.svg' }}
              />
            ) : (
              <div style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                <div style={{ fontSize: '2rem', marginBottom: '0.5rem' }}>◆</div>
                <p style={{ fontSize: '0.75rem', marginTop: '0.5rem' }}>Sin foto principal</p>
              </div>
            )}
          </div>

          {/* Stars */}
          <div className="card-elevated" style={{ padding: '1.25rem', marginBottom: '1rem' }}>
            <label style={{ marginBottom: '0.75rem' }}>Calidad del ejemplar</label>
            <div className="star-rating" style={{ justifyContent: 'center', gap: '0.5rem', display: 'flex' }}>
              {[1, 2, 3, 4, 5].map(n => (
                <span key={n}
                  className={`star ${n <= quality ? 'active' : ''}`}
                  onClick={() => setQuality(n === quality ? 0 : n)}
                  style={{ cursor: 'pointer', display: 'flex', alignItems: 'center', padding: '4px' }}
                >
                  <Star
                    size={24}
                    fill={n <= quality ? 'var(--accent-amber)' : 'none'}
                    stroke={n <= quality ? 'var(--accent-amber)' : 'var(--border-strong)'}
                  />
                </span>
              ))}
            </div>
            {quality > 0 && (
              <p style={{ textAlign: 'center', fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
                {['', 'Deficiente', 'Regular', 'Bueno', 'Muy bueno', 'Excepcional'][quality]}
              </p>
            )}
          </div>

          {/* Form fields */}
          <div className="card-elevated" style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.875rem' }}>
            <div className="form-group">
              <label>Etiqueta / Nombre del ejemplar</label>
              <input className="input" placeholder="Ej: Drusa de Cuarzo rosa, Ejemplar #2" value={specimenLabel}
                onChange={e => setSpecimenLabel(e.target.value)} />
            </div>
            <OriginLocationPicker
              value={locationValue}
              onChange={setLocationValue}
              idPrefix="specimen-detail"
            />
            {isValidLatLng(locationValue.origin_lat, locationValue.origin_lng) && (() => {
              const lat = locationValue.origin_lat as number
              const lng = locationValue.origin_lng as number
              const view =
                lat >= 37.55 && lat <= 37.66 && lng >= -0.95 && lng <= -0.76
                  ? 'la-union'
                  : 'world'
              const entityParam = locationValue.mine_id
                ? `&mine=${encodeURIComponent(locationValue.mine_id)}`
                : `&specimen=${encodeURIComponent(item.id)}`
              return (
                <Link
                  href={`/map?view=${view}&lat=${lat}&lng=${lng}${entityParam}`}
                  className="btn btn-secondary btn-sm"
                  style={{ width: '100%', fontSize: '0.72rem' }}
                >
                  <MapPin size={13} /> Ver en el Mapa Minero
                </Link>
              )
            })()}
            <div className="form-group">
              <label>Fecha de adquisición</label>
              <input className="input" type="date" value={acquiredAt}
                onChange={e => setAcquiredAt(e.target.value)} />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.625rem' }}>
              <div className="form-group">
                <label>Precio (€)</label>
                <input className="input" type="number" min="0" step="0.01" placeholder="0.00"
                  value={priceEur} onChange={e => setPriceEur(e.target.value)} />
              </div>
              <div className="form-group">
                <label>Peso (g)</label>
                <input className="input" type="number" min="0" step="0.1" placeholder="0.0"
                  value={weightG} onChange={e => setWeightG(e.target.value)} />
              </div>
            </div>
            <div className="form-group">
              <label>Dimensiones</label>
              <input className="input" placeholder="Ej: 8×5×4 cm" value={dimensions}
                onChange={e => setDimensions(e.target.value)} />
            </div>
            <div className="form-group">
              <label>Notas personales</label>
              <textarea className="input" rows={3}
                placeholder="Observaciones, historia del especimen..."
                value={notes} onChange={e => setNotes(e.target.value)}
                style={{ resize: 'vertical', minHeight: '80px', fontFamily: 'Inter, sans-serif', lineHeight: 1.5 }}
              />
            </div>

            <button className="btn btn-primary" onClick={handleSave} disabled={saving}
              style={{ marginTop: '0.25rem' }}>
              {saving ? <><span className="spinner" style={{ width: 16, height: 16 }} /> Guardando...</> : 'Guardar cambios'}
            </button>

            <button 
              className="btn" 
              onClick={handleDeleteSpecimen} 
              disabled={saving || deletingSpecimen}
              style={{ 
                marginTop: '0.5rem', 
                background: 'rgba(244,63,94,0.1)', 
                color: 'var(--accent-rose)', 
                border: '1px solid rgba(244,63,94,0.2)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.5rem',
                width: '100%'
              }}
            >
              {deletingSpecimen ? <><span className="spinner" style={{ width: 16, height: 16, borderLeftColor: 'var(--accent-rose)' }} /> Eliminando...</> : <><Trash2 size={14} /> Eliminar Ejemplar</>}
            </button>
          </div>

          {/* Drive status pill */}
          <div style={{
            marginTop: '1rem', padding: '0.625rem 1rem',
            borderRadius: 'var(--radius-md)', display: 'flex', alignItems: 'center', gap: '0.5rem',
            background: driveConnected ? 'rgba(16,185,129,0.08)' : 'rgba(245,158,11,0.08)',
            border: `1px solid ${driveConnected ? 'rgba(16,185,129,0.2)' : 'rgba(245,158,11,0.2)'}`,
          }}>
            <span style={{ color: driveConnected ? 'var(--accent-emerald)' : 'var(--accent-amber)', fontSize: '0.9rem', lineHeight: 1 }}>●</span>
            <div>
              <div style={{ fontSize: '0.75rem', fontWeight: 600, color: driveConnected ? 'var(--accent-emerald)' : 'var(--accent-amber)' }}>
                Google Drive {driveConnected ? 'conectado' : 'no conectado'}
              </div>
              {!driveConnected && (
                <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                  Las fotos se guardan en tu Drive personal
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ── Lightbox ── */}
      {lightbox && (
        <div
          onClick={() => setLightbox(null)}
          style={{
            position: 'fixed', inset: 0, zIndex: 200,
            background: 'rgba(0,0,0,0.92)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            padding: '2rem',
          }}
        >
          <button onClick={() => setLightbox(null)}
            style={{ position: 'absolute', top: '1.5rem', right: '1.5rem', background: 'rgba(255,255,255,0.1)', border: 'none', color: 'white', borderRadius: '50%', width: '40px', height: '40px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <X size={20} />
          </button>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={getDriveImageUrl(lightbox.drive_thumb_url || lightbox.drive_file_id, 's0')}
            alt={lightbox.caption ?? 'Foto del mineral'}
            referrerPolicy="no-referrer"
            style={{ maxWidth: '90vw', maxHeight: '85vh', objectFit: 'contain', borderRadius: 'var(--radius-md)', boxShadow: 'var(--shadow-lg)', imageOrientation: 'from-image' }}
            onClick={e => e.stopPropagation()}
            onError={e => {
              // Si la resolución original fallara, intentar con w1600
              const target = e.currentTarget
              const fallback = getDriveImageUrl(lightbox.drive_thumb_url || lightbox.drive_file_id, 1600)
              if (target.src !== fallback) {
                target.src = fallback
              }
            }}
          />
          {lightbox.caption && (
            <p style={{ position: 'absolute', bottom: '2rem', color: 'rgba(255,255,255,0.7)', fontSize: '0.875rem', textAlign: 'center' }}>
              {lightbox.caption}
            </p>
          )}
        </div>
      )}

      {/* ── Toast ── */}
      {toast && (
        <div className="toast-container">
          <div className={`toast toast-${toast.type}`}>{toast.msg}</div>
        </div>
      )}
    </div>
  )
}
