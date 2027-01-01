'use client'

import { useEffect } from 'react'
import Link from 'next/link'
import { AlertTriangle, RotateCcw, ArrowLeft } from 'lucide-react'

interface MapErrorProps {
  error: Error & { digest?: string }
  reset: () => void
}

export default function MapError({ error, reset }: MapErrorProps) {
  useEffect(() => {
    console.error('[Map Route Error]:', error)
  }, [error])

  return (
    <div
      className="map-atlas-page"
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: '60dvh',
        padding: '2rem 1rem',
      }}
    >
      <div
        className="card-elevated"
        style={{
          maxWidth: '460px',
          width: '100%',
          padding: '1.75rem',
          textAlign: 'center',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '1rem',
          border: '1px solid var(--border-strong)',
        }}
      >
        <div
          style={{
            width: 48,
            height: 48,
            borderRadius: '50%',
            background: 'rgba(244, 63, 94, 0.12)',
            border: '1px solid rgba(244, 63, 94, 0.35)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'var(--accent-rose)',
          }}
        >
          <AlertTriangle size={22} />
        </div>
        <div>
          <h2 style={{ fontSize: '1.25rem', marginBottom: '0.4rem' }}>
            No se pudo cargar el Mapa Minero
          </h2>
          <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: 1.5, margin: 0 }}>
            Ha ocurrido un error inesperado al mostrar la ubicación o inicializar el mapa interactivo.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap', justifyContent: 'center', width: '100%' }}>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={reset}
          >
            <RotateCcw size={14} /> Reintentar
          </button>
          <Link href="/collection" className="btn btn-secondary btn-sm">
            <ArrowLeft size={14} /> Volver a Mi Colección
          </Link>
        </div>
      </div>
    </div>
  )
}
