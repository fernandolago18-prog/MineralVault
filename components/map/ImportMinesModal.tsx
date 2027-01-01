'use client'

import { useRef, useState } from 'react'
import { Upload, X, FileSpreadsheet, AlertTriangle, CheckCircle2, Download } from 'lucide-react'
import { SIERRA_MINERA_CSV_TEMPLATE, parseMinesFile, type ParsedMineDraft } from '@/lib/geo/sierra-minera-seed'
import { MINE_TYPE_LABELS } from '@/types/database'

interface ImportMinesModalProps {
  isOpen: boolean
  migrationPending: boolean
  onClose: () => void
  onImport: (drafts: ParsedMineDraft[]) => Promise<void>
}

export default function ImportMinesModal({
  isOpen,
  migrationPending,
  onClose,
  onImport,
}: ImportMinesModalProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [filename, setFilename] = useState<string | null>(null)
  const [drafts, setDrafts] = useState<ParsedMineDraft[]>([])
  const [errors, setErrors] = useState<string[]>([])
  const [dragOver, setDragOver] = useState(false)
  const [importing, setImporting] = useState(false)

  if (!isOpen) return null

  const MAX_IMPORT_FILE_BYTES = 2 * 1024 * 1024 // 2 MB

  const processFile = async (file: File) => {
    setFilename(file.name)
    if (file.size > MAX_IMPORT_FILE_BYTES) {
      setDrafts([])
      setErrors(['El archivo supera el límite máximo permitido de 2 MB.'])
      return
    }
    try {
      const text = await file.text()
      const result = parseMinesFile(text, file.name)
      setDrafts(result.mines)
      setErrors(result.errors)
    } catch (err) {
      setDrafts([])
      setErrors([err instanceof Error ? err.message : 'Error al leer el archivo.'])
    }
  }

  const handleConfirm = async () => {
    if (drafts.length === 0) return
    setImporting(true)
    try {
      await onImport(drafts)
      setDrafts([])
      setErrors([])
      setFilename(null)
      onClose()
    } catch (err) {
      setErrors([err instanceof Error ? err.message : 'Error al importar las minas.'])
    } finally {
      setImporting(false)
    }
  }

  const handleDownloadTemplate = () => {
    const blob = new Blob([`\uFEFF${SIERRA_MINERA_CSV_TEMPLATE}`], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'plantilla_minas_la_union.csv'
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 1100,
      background: 'rgba(0,0,0,0.78)', backdropFilter: 'blur(4px)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      padding: '1rem',
    }}>
      <div className="card-elevated" style={{
        width: '100%', maxWidth: '680px', maxHeight: '90dvh',
        overflowY: 'auto', WebkitOverflowScrolling: 'touch',
        padding: '1.25rem',
        paddingBottom: 'max(1.25rem, var(--safe-area-bottom, 0px))',
        background: 'var(--bg-surface)', border: '1px solid var(--border-strong)',
        display: 'flex', flexDirection: 'column', gap: '1rem',
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <FileSpreadsheet size={18} style={{ color: 'var(--accent-gold)' }} />
            <h3 style={{ fontSize: '1.15rem' }}>Importar Coordenadas de Minas</h3>
          </div>
          <button type="button" onClick={onClose} className="btn btn-ghost btn-icon" aria-label="Cerrar">
            <X size={18} />
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '0.75rem', flexWrap: 'wrap' }}>
          <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', lineHeight: 1.5, flex: '1 1 320px', margin: 0 }}>
            Sube un archivo <code className="scientific-mono">.csv</code> (coma o punto y coma),{' '}
            <code className="scientific-mono">.json</code> o <code className="scientific-mono">.geojson</code> con
            las minas de la Sierra Minera de La Unión o cualquier otra zona. Soporta automáticamente coordenadas en{' '}
            <strong>WGS84 decimales</strong>, <strong>grados-minutos-segundos (DMS)</strong> y{' '}
            <strong>UTM Huso 30N (ETRS89)</strong>. Columnas reconocidas:{' '}
            <code className="scientific-mono">nombre/name, lat/latitud/utm_y, lng/lon/longitud/utm_x, sector, tipo, estado, altitud, minerales, geologia, descripcion</code>.
          </p>
          <button type="button" className="btn btn-secondary btn-sm" onClick={handleDownloadTemplate} style={{ flexShrink: 0 }}>
            <Download size={13} /> Descargar plantilla CSV
          </button>
        </div>

        {migrationPending && (
          <div style={{
            display: 'flex', gap: '0.5rem', alignItems: 'flex-start',
            padding: '0.6rem 0.75rem', borderRadius: 'var(--radius-xs)',
            background: 'rgba(197,160,89,0.1)', border: '1px solid var(--border-accent)',
            fontSize: '0.76rem', color: 'var(--accent-gold)',
          }}>
            <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: '2px' }} />
            <span>
              La tabla <code>public.mines</code> aún no está creada en Supabase (migración <code>029_mines_and_geolocation.sql</code>).
              Las minas se cargarán en el mapa para esta sesión y podrás guardarlas definitivamente tras ejecutar la migración.
            </span>
          </div>
        )}

        {/* Dropzone */}
        <div
          onDragOver={e => { e.preventDefault(); setDragOver(true) }}
          onDragLeave={() => setDragOver(false)}
          onDrop={e => {
            e.preventDefault()
            setDragOver(false)
            const f = e.dataTransfer.files?.[0]
            if (f) void processFile(f)
          }}
          onClick={() => inputRef.current?.click()}
          style={{
            border: `2px dashed ${dragOver ? 'var(--accent-gold)' : 'var(--border-strong)'}`,
            borderRadius: 'var(--radius-md)',
            padding: '1.5rem 1rem',
            textAlign: 'center',
            cursor: 'pointer',
            background: dragOver ? 'rgba(197,160,89,0.08)' : 'var(--bg-void)',
          }}
        >
          <Upload size={26} style={{ color: 'var(--accent-gold)', margin: '0 auto 0.5rem' }} />
          <div style={{ fontSize: '0.85rem', color: 'var(--text-primary)', fontWeight: 500 }}>
            {filename ? `Archivo: ${filename}` : 'Arrastra tu archivo aquí o haz clic para seleccionarlo'}
          </div>
          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
            CSV, JSON o GeoJSON (UTF-8)
          </div>
          <input
            ref={inputRef}
            type="file"
            accept=".csv,.json,.geojson,.tsv,.txt"
            style={{ display: 'none' }}
            onChange={e => {
              const f = e.target.files?.[0]
              if (f) void processFile(f)
            }}
          />
        </div>

        {/* Parse errors */}
        {errors.length > 0 && (
          <div style={{
            background: 'rgba(163,59,59,0.1)', border: '1px solid rgba(163,59,59,0.35)',
            borderRadius: 'var(--radius-xs)', padding: '0.6rem 0.75rem',
            maxHeight: '110px', overflowY: 'auto', fontSize: '0.75rem', color: '#fca5a5',
          }}>
            {errors.map((err, i) => (
              <div key={i}>• {err}</div>
            ))}
          </div>
        )}

        {/* Preview table */}
        {drafts.length > 0 && (
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginBottom: '0.4rem', fontSize: '0.78rem', color: '#34d399' }}>
              <CheckCircle2 size={15} />
              <span>{drafts.length} mina{drafts.length !== 1 ? 's' : ''} validada{drafts.length !== 1 ? 's' : ''} lista{drafts.length !== 1 ? 's' : ''} para importar</span>
            </div>
            <div style={{ maxHeight: '220px', overflow: 'auto', WebkitOverflowScrolling: 'touch', border: '1px solid var(--border-default)', borderRadius: 'var(--radius-xs)' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.74rem' }}>
                <thead>
                  <tr style={{ background: 'var(--bg-elevated)', textAlign: 'left', position: 'sticky', top: 0 }}>
                    <th style={{ padding: '0.45rem 0.55rem', color: 'var(--text-muted)' }}>Nombre</th>
                    <th style={{ padding: '0.45rem 0.55rem', color: 'var(--text-muted)' }}>Lat / Lng</th>
                    <th style={{ padding: '0.45rem 0.55rem', color: 'var(--text-muted)' }}>Sector</th>
                    <th style={{ padding: '0.45rem 0.55rem', color: 'var(--text-muted)' }}>Tipo</th>
                  </tr>
                </thead>
                <tbody>
                  {drafts.slice(0, 50).map((m, idx) => (
                    <tr key={idx} style={{ borderTop: '1px solid var(--border-subtle)' }}>
                      <td style={{ padding: '0.4rem 0.55rem', color: 'var(--text-primary)' }}>{m.name}</td>
                      <td style={{ padding: '0.4rem 0.55rem', fontFamily: 'JetBrains Mono, monospace', color: 'var(--accent-gold)', whiteSpace: 'nowrap' }}>
                        {m.latitude.toFixed(5)}, {m.longitude.toFixed(5)}
                      </td>
                      <td style={{ padding: '0.4rem 0.55rem', color: 'var(--text-secondary)' }}>{m.sector || m.district || '—'}</td>
                      <td style={{ padding: '0.4rem 0.55rem', color: 'var(--text-muted)' }}>{MINE_TYPE_LABELS[m.mine_type]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {drafts.length > 50 && (
                <div style={{ padding: '0.4rem 0.6rem', fontSize: '0.7rem', color: 'var(--text-muted)', textAlign: 'center' }}>
                  Mostrando 50 de {drafts.length} registros.
                </div>
              )}
            </div>
          </div>
        )}

        <div style={{ display: 'flex', gap: '0.75rem', marginTop: '0.25rem' }}>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={importing} style={{ flex: 1 }}>
            Cancelar
          </button>
          <button type="button" className="btn btn-primary" onClick={handleConfirm} disabled={drafts.length === 0 || importing} style={{ flex: 2 }}>
            {importing ? 'Importando...' : `Importar ${drafts.length > 0 ? drafts.length : ''} minas`}
          </button>
        </div>
      </div>
    </div>
  )
}
