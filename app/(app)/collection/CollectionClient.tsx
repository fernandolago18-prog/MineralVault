'use client'

import { useState, useMemo } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import AddSpecimenModal from '@/components/catalog/AddSpecimenModal'
import { getStreakColors, MINERAL_CLASS_LABELS, CRYSTAL_SYSTEM_LABELS, VALID_3D_SYSTEMS, getDriveImageUrl, matchesSearch, sanitizeChemicalFormula } from '@/types/database'
import { Gem, Layers, Sparkles, MapPin, Star, Plus, Globe2 } from 'lucide-react'

interface CollectionClientProps {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  items: any[]
  driveConnected: boolean
  userId: string
}

export default function CollectionClient({ items, driveConnected, userId }: CollectionClientProps) {
  const [search, setSearch] = useState('')
  const [filterType, setFilterType] = useState('') // '' | 'mineral' | 'rock'
  const [filterStreak, setFilterStreak] = useState('')
  const [filterClass, setFilterClass] = useState('')
  const [filterSystem, setFilterSystem] = useState('')
  const [hardnessMin, setHardnessMin] = useState<number | ''>('')
  const [hardnessMax, setHardnessMax] = useState<number | ''>('')

  const [activeTab, setActiveTab] = useState<'owned' | 'wanted'>('owned')
  const [activeMineralForAdd, setActiveMineralForAdd] = useState<any | null>(null)

  const supabase = createClient()
  const router = useRouter()

  const ownedItems = useMemo(() => items.filter(i => i.status === 'owned'), [items])
  const wantedItems = useMemo(() => items.filter(i => i.status === 'wanted'), [items])
  const currentTabItems = useMemo(() => activeTab === 'owned' ? ownedItems : wantedItems, [activeTab, ownedItems, wantedItems])

  const handleRemoveWanted = async (item: any) => {
    const title = item.mineral?.name_es || item.mineral?.name || 'mineral'
    if (!confirm(`¿Quitar "${title}" de tu lista de deseos?`)) return
    try {
      const { error } = await (supabase
        .from('user_collection') as any)
        .delete()
        .eq('id', item.id)
        .eq('user_id', userId)

      if (error) throw error
      router.refresh()
    } catch (err) {
      console.error('[Remove Wanted Error]:', err)
      alert('Error al quitar de la lista de deseos')
    }
  }

  const handleSaveSpecimen = async (specimenData: any) => {
    if (!activeMineralForAdd) return
    try {
      const { files, ...fields } = specimenData
      let { data, error } = await (supabase
        .from('user_collection') as any)
        .insert({
          user_id: userId,
          mineral_id: activeMineralForAdd.id,
          status: 'owned',
          ...fields
        })
        .select()
        .single()

      // Fallback si la migración 029 aún no se ha aplicado en Supabase
      if (error && (error.code === 'PGRST204' || error.code === '42703' || /mine_id|origin_lat|origin_lng|origin_country|origin_continent/i.test(String(error.message)))) {
        const { mine_id, origin_lat, origin_lng, origin_country, origin_continent, ...legacyFields } = fields
        void mine_id; void origin_lat; void origin_lng; void origin_country; void origin_continent
        const retry = await (supabase
          .from('user_collection') as any)
          .insert({
            user_id: userId,
            mineral_id: activeMineralForAdd.id,
            status: 'owned',
            ...legacyFields
          })
          .select()
          .single()
        data = retry.data
        error = retry.error
      }

      if (error) throw error

      // Si el mineral estaba en wanted, limpiarlo de la lista de deseos
      await (supabase
        .from('user_collection') as any)
        .delete()
        .eq('mineral_id', activeMineralForAdd.id)
        .eq('user_id', userId)
        .eq('status', 'wanted')

      // Subir fotos a Drive si se adjuntaron
      if (files && files.length > 0) {
        for (const file of files) {
          try {
            const fd = new FormData()
            fd.append('file', file)
            fd.append('collectionId', data.id)
            fd.append('mineralName', activeMineralForAdd.name)

            await fetch('/api/drive/upload', { method: 'POST', body: fd })
          } catch (uploadErr) {
            console.error('[Drive Direct Upload Error]:', uploadErr)
          }
        }
      }

      router.refresh()
    } catch (err) {
      console.error('[Add Specimen Error]:', err)
      alert('Error al registrar el ejemplar')
    } finally {
      setActiveMineralForAdd(null)
    }
  }

  // Filtrado en memoria según la pestaña activa
  const filteredItems = useMemo(() => {
    return currentTabItems.filter(item => {
      const mineral = item.mineral
      if (!mineral) return false

      // Búsqueda por texto (insensible a mayúsculas, minúsculas y tildes)
      if (search.trim()) {
        const matches = matchesSearch(
          search,
          mineral.name,
          mineral.name_es,
          item.specimen_label,
          item.origin,
          mineral.chemical_formula
        )
        if (!matches) return false
      }

      // Tipo
      if (filterType === 'rock' && !mineral.is_rock) return false
      if (filterType === 'mineral' && mineral.is_rock) return false

      // Raya (también insensible a tildes)
      if (filterStreak) {
        if (!matchesSearch(filterStreak, mineral.streak)) return false
      }

      // Clase
      if (filterClass && mineral.mineral_class !== filterClass) return false

      // Sistema
      if (filterSystem && mineral.crystal_system !== filterSystem) return false

      // Dureza Mohs
      if (hardnessMin !== '') {
        if (mineral.hardness_max === null || mineral.hardness_max === undefined || mineral.hardness_max < hardnessMin) return false
      }
      if (hardnessMax !== '') {
        if (mineral.hardness_min === null || mineral.hardness_min === undefined || mineral.hardness_min > hardnessMax) return false
      }

      return true
    })
  }, [currentTabItems, search, filterType, filterStreak, filterClass, filterSystem, hardnessMin, hardnessMax])

  // Estadísticas derivadas de los items FILTRADOS
  const byClass: Record<string, number> = {}
  filteredItems.forEach(i => {
    const cls = i.mineral?.mineral_class ?? 'Sin clase'
    byClass[cls] = (byClass[cls] ?? 0) + 1
  })

  // Extraer clases únicas de TODOS los items para rellenar el selector
  const availableClasses = useMemo(() => {
    const classes = new Set<string>()
    items.forEach(i => {
      if (i.mineral?.mineral_class) classes.add(i.mineral.mineral_class)
    })
    return Array.from(classes).sort()
  }, [items])

  // Agrupar ejemplares por especie mineral/roca
  const groupedItems = useMemo(() => {
    const groups: Record<string, { mineral: any, specimens: any[] }> = {}
    
    filteredItems.forEach(item => {
      const mineralId = item.mineral?.id
      if (!mineralId) return

      if (!groups[mineralId]) {
        groups[mineralId] = {
          mineral: item.mineral,
          specimens: []
        }
      }
      groups[mineralId].specimens.push(item)
    })

    return Object.values(groups).sort((a, b) => {
      const nameA = a.mineral.name_es || a.mineral.name || ''
      const nameB = b.mineral.name_es || b.mineral.name || ''
      return nameA.localeCompare(nameB)
    })
  }, [filteredItems])

  return (
    <div className="catalog-container">
      {/* Header */}
      <div style={{ marginBottom: '2rem', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 style={{ marginBottom: '0.375rem' }}>
            Mi <span className="gradient-text">Colección</span>
          </h1>
          <p style={{ color: 'var(--text-muted)' }}>
            Tus minerales catalogados y documentados
          </p>
        </div>
        
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <Link href="/map" style={{ textDecoration: 'none' }}>
            <button type="button" className="btn btn-secondary btn-sm" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
              <Globe2 size={15} style={{ color: 'var(--accent-gold)' }} />
              Ver Mapa Minero
            </button>
          </Link>

          {!driveConnected && (
            <div style={{ 
              padding: '0.75rem 1rem', background: 'rgba(245,158,11,0.06)', 
              border: '1px solid rgba(245,158,11,0.2)', borderRadius: 'var(--radius-md)',
              display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem',
              maxWidth: '100%'
            }}>
              <div style={{ minWidth: 0, flex: 1 }}>
                <p style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--accent-amber)', marginBottom: '0.1rem' }}>
                  Google Drive desconectado
                </p>
                <p style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                  Conéctalo para respaldar tus fotos automáticamente.
                </p>
              </div>
              <a href="/api/auth/google/connect">
                <button className="btn btn-secondary btn-sm" style={{ whiteSpace: 'nowrap' }}>Conectar</button>
              </a>
            </div>
          )}
        </div>
      </div>

      {/* Selector de Pestañas: Mis Ejemplares vs Lista de Deseos */}
      <div style={{ display: 'flex', gap: '0.75rem', marginBottom: '1.75rem', borderBottom: '1px solid var(--border-default)', paddingBottom: '0.75rem' }}>
        <button
          type="button"
          onClick={() => setActiveTab('owned')}
          className={`btn ${activeTab === 'owned' ? 'btn-primary' : 'btn-secondary'}`}
          style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.825rem' }}
        >
          <Layers size={16} />
          <span>Mis Ejemplares</span>
          <span className="badge" style={{ marginLeft: '0.25rem', opacity: 0.9 }}>{ownedItems.length}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('wanted')}
          className={`btn ${activeTab === 'wanted' ? 'btn-primary' : 'btn-secondary'}`}
          style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.825rem' }}
        >
          <Star size={16} fill={activeTab === 'wanted' ? 'currentColor' : 'none'} />
          <span>Lista de Deseos</span>
          <span className="badge" style={{ marginLeft: '0.25rem', opacity: 0.9 }}>{wantedItems.length}</span>
        </button>
      </div>

      {/* Stats */}
      <div style={{
        display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 100px), 1fr))',
        gap: '0.75rem', marginBottom: '2rem',
      }}>
        {activeTab === 'owned' ? [
          { label: 'Especies', value: groupedItems.length, icon: <Gem size={20} />, color: 'var(--accent-purple)' },
          { label: 'Ejemplares', value: filteredItems.length, icon: <Layers size={20} />, color: 'var(--accent-amber)' },
          { label: 'Clases', value: Object.keys(byClass).length, icon: <Sparkles size={20} />, color: 'var(--accent-cyan)' },
        ].map(stat => (
          <div key={stat.label} className="card" style={{ padding: '0.875rem 0.75rem', textAlign: 'center' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '0.35rem', color: stat.color }}>{stat.icon}</div>
            <div style={{ fontSize: '1.5rem', fontWeight: 800, fontFamily: 'Outfit', color: stat.color, lineHeight: 1.1 }}>
              {stat.value}
            </div>
            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
              {stat.label}
            </div>
          </div>
        )) : [
          { label: 'Deseados', value: filteredItems.length, icon: <Star size={20} fill="currentColor" />, color: 'var(--accent-gold)' },
          { label: 'Clases', value: Object.keys(byClass).length, icon: <Sparkles size={20} />, color: 'var(--accent-cyan)' },
        ].map(stat => (
          <div key={stat.label} className="card" style={{ padding: '0.875rem 0.75rem', textAlign: 'center' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '0.35rem', color: stat.color }}>{stat.icon}</div>
            <div style={{ fontSize: '1.5rem', fontWeight: 800, fontFamily: 'Outfit', color: stat.color, lineHeight: 1.1 }}>
              {stat.value}
            </div>
            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
              {stat.label}
            </div>
          </div>
        ))}
      </div>

      {/* Filters */}
      {items.length > 0 && (
        <div className="card-elevated" style={{ padding: '1.25rem', marginBottom: '2rem' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 150px), 1fr))', gap: '1.25rem' }}>
            
            {/* Search & Type (Unified) */}
            <div className="form-group" style={{ gridColumn: '1 / -1', marginBottom: '0.5rem' }}>
              <label htmlFor="collection-search">Buscar en tu colección</label>
              <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
                <div style={{ position: 'relative', flex: '1 1 200px', minWidth: 'min(100%, 200px)' }}>
                  <input
                    id="collection-search"
                    type="search"
                    className="input input-search"
                    placeholder="Nombre, etiqueta, origen o fórmula..."
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                  />
                </div>
                
                <div style={{ display: 'flex', gap: '0.375rem', flexWrap: 'wrap', width: 'auto' }}>
                  <button 
                    type="button"
                    className={`btn btn-sm ${filterType === '' ? 'btn-primary' : 'btn-secondary'}`}
                    style={{ flex: '1 1 auto' }}
                    onClick={() => setFilterType('')}
                  >Todos</button>
                  <button 
                    type="button"
                    className={`btn btn-sm ${filterType === 'mineral' ? 'btn-primary' : 'btn-secondary'}`}
                    style={{ flex: '1 1 auto' }}
                    onClick={() => setFilterType('mineral')}
                  >Minerales</button>
                  <button 
                    type="button"
                    className={`btn btn-sm ${filterType === 'rock' ? 'btn-primary' : 'btn-secondary'}`}
                    style={{ flex: '1 1 auto' }}
                    onClick={() => setFilterType('rock')}
                  >Rocas</button>
                </div>
              </div>
            </div>
            
            {/* Streak Color */}
            <div className="form-group">
              <label htmlFor="filter-streak">Color de Raya</label>
              <select
                id="filter-streak"
                className="input"
                value={filterStreak}
                onChange={e => setFilterStreak(e.target.value)}>
                <option value="">Todos los colores</option>
                <option value="blanca">Blanca</option>
                <option value="negra">Negra</option>
                <option value="gris">Gris</option>
                <option value="roja">Roja</option>
                <option value="marrón">Marrón / Parda</option>
                <option value="amarilla">Amarilla</option>
                <option value="verde">Verde</option>
                <option value="azul">Azul</option>
                <option value="rosa">Rosa</option>
              </select>
            </div>

            {/* Class */}
            <div className="form-group">
              <label htmlFor="filter-class">Clase Mineral</label>
              <select
                id="filter-class"
                className="input"
                value={filterClass}
                onChange={e => setFilterClass(e.target.value)}>
                <option value="">Todas las clases</option>
                {availableClasses.map(cls => (
                  <option key={cls} value={cls}>
                    {MINERAL_CLASS_LABELS[cls] ?? cls}
                  </option>
                ))}
              </select>
            </div>

            {/* System */}
            <div className="form-group">
              <label htmlFor="filter-system">Sistema Cristalino</label>
              <select
                id="filter-system"
                className="input"
                value={filterSystem}
                onChange={e => setFilterSystem(e.target.value)}>
                <option value="">Todos los sistemas</option>
                {VALID_3D_SYSTEMS.map(sys => (
                  <option key={sys} value={sys}>
                    {CRYSTAL_SYSTEM_LABELS[sys] ?? sys}
                  </option>
                ))}
                <option value="Amorphous">Amorfo</option>
              </select>
            </div>

            {/* Dureza Mohs */}
            <div className="form-group" style={{ gridColumn: '1 / -1' }}>
              <label>Dureza Mohs</label>
              <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center' }}>
                <input
                  type="number"
                  min="0" max="10" step="0.5"
                  className="input"
                  placeholder="Mín"
                  value={hardnessMin === '' ? '' : hardnessMin}
                  onChange={e => setHardnessMin(e.target.value ? parseFloat(e.target.value) : '')}
                  style={{ maxWidth: '100px' }}
                />
                <span style={{ color: 'var(--text-muted)' }}>—</span>
                <input
                  type="number"
                  min="0" max="10" step="0.5"
                  className="input"
                  placeholder="Máx"
                  value={hardnessMax === '' ? '' : hardnessMax}
                  onChange={e => setHardnessMax(e.target.value ? parseFloat(e.target.value) : '')}
                  style={{ maxWidth: '100px' }}
                />
                {(hardnessMin !== '' || hardnessMax !== '') && (
                  <button 
                    type="button" 
                    className="btn btn-secondary btn-sm" 
                    onClick={() => { setHardnessMin(''); setHardnessMax('') }}
                  >
                    Limpiar
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Collection / Wishlist grid */}
      {filteredItems.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '4rem', color: 'var(--text-muted)' }}>
          {activeTab === 'owned' ? (
            <>
              <Gem size={48} style={{ color: 'var(--border-strong)', margin: '0 auto 1rem', display: 'block' }} />
              <h3 style={{ marginBottom: '0.75rem' }}>{ownedItems.length === 0 ? 'No tienes ejemplares registrados' : 'No hay resultados'}</h3>
              <p style={{ marginBottom: '1.5rem' }}>{ownedItems.length === 0 ? 'Visita el catálogo para documentar tus primeros ejemplares.' : 'Prueba a cambiar o borrar los filtros de búsqueda.'}</p>
              {ownedItems.length === 0 && (
                <Link href="/catalog">
                  <button className="btn btn-primary btn-lg">Explorar el Catálogo</button>
                </Link>
              )}
            </>
          ) : (
            <>
              <Star size={48} style={{ color: 'var(--border-strong)', margin: '0 auto 1rem', display: 'block' }} />
              <h3 style={{ marginBottom: '0.75rem' }}>{wantedItems.length === 0 ? 'Tu lista de deseos está vacía' : 'No hay resultados'}</h3>
              <p style={{ marginBottom: '1.5rem' }}>{wantedItems.length === 0 ? 'Marca cualquier mineral con el icono de estrella en el catálogo para guardarlo aquí.' : 'Prueba a cambiar o borrar los filtros de búsqueda.'}</p>
              <Link href="/catalog">
                <button className="btn btn-primary btn-lg">Buscar Minerales para Desear</button>
              </Link>
            </>
          )}
        </div>
      ) : activeTab === 'wanted' ? (
        /* Grid de Lista de Deseos */
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 200px), 1fr))',
          gap: '1.25rem',
        }}>
          {filteredItems.map(item => {
            const mineral = item.mineral
            const title = mineral.name_es || mineral.name

            return (
              <div key={item.id} className={`mineral-card ${mineral.is_rock ? 'is-rock-card' : ''}`} style={{ display: 'flex', flexDirection: 'column' }}>
                <Link href={`/mineral/${mineral.id}`} style={{ textDecoration: 'none' }}>
                  <div style={{
                    height: '140px', display: 'flex', alignItems: 'center', justifyContent: 'center',
                    background: 'var(--bg-void)', position: 'relative'
                  }}>
                    {mineral.thumbnail_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={mineral.thumbnail_url}
                        alt={title}
                        referrerPolicy="no-referrer"
                        loading="lazy"
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      />
                    ) : (
                      <div style={{ fontSize: '2.5rem', color: 'var(--text-muted)' }}>{mineral.is_rock ? '⬡' : '◆'}</div>
                    )}
                    <div style={{ position: 'absolute', top: '8px', right: '8px', background: 'rgba(0,0,0,0.6)', borderRadius: 'var(--radius-xs)', padding: '2px 6px' }}>
                      <Star size={14} fill="var(--accent-gold)" color="var(--accent-gold)" />
                    </div>
                  </div>
                </Link>

                <div style={{ padding: '1rem', display: 'flex', flexDirection: 'column', flex: 1, justifyContent: 'space-between' }}>
                  <div>
                    <Link href={`/mineral/${mineral.id}`} style={{ textDecoration: 'none' }}>
                      <h5 style={{ marginBottom: '0.25rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={title}>
                        {title}
                      </h5>
                      {mineral.name_es && mineral.name_es !== mineral.name && (
                        <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontStyle: 'italic', marginBottom: '0.5rem' }}>
                          {mineral.name}
                        </p>
                      )}
                    </Link>

                    {mineral.chemical_formula && (
                      <code
                        className="scientific-mono"
                        style={{ fontSize: '0.72rem', color: 'var(--accent-cyan)', display: 'block', marginBottom: '0.5rem' }}
                        dangerouslySetInnerHTML={{ __html: sanitizeChemicalFormula(mineral.chemical_formula) }}
                      />
                    )}
                  </div>

                  <div style={{ display: 'flex', gap: '0.5rem', marginTop: '1rem' }}>
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      style={{ flex: 1, fontSize: '0.72rem' }}
                      onClick={() => setActiveMineralForAdd(mineral)}
                      title="Registrar ejemplar adquirido"
                    >
                      + Adquirido
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-danger"
                      style={{ padding: '0 0.5rem', fontSize: '0.72rem' }}
                      onClick={() => handleRemoveWanted(item)}
                      title="Quitar de la lista de deseos"
                    >
                      Quitar
                    </button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '2.5rem' }}>
          {groupedItems.map(group => {
            const mineral = group.mineral
            const specimens = group.specimens
            const title = mineral.name_es || mineral.name

            return (
              <div key={mineral.id}>
                {/* Header for the group */}
                <div style={{
                  display: 'flex',
                  alignItems: 'baseline',
                  gap: '0.75rem',
                  marginBottom: '1rem',
                  borderBottom: '1px solid var(--border-subtle)',
                  paddingBottom: '0.5rem'
                }}>
                  <h3 style={{ fontSize: '1.25rem', fontFamily: 'Outfit', fontWeight: 700, color: 'var(--text-primary)' }}>
                    {title}
                  </h3>
                  <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 500 }}>
                    {specimens.length} ejemplar{specimens.length !== 1 ? 'es' : ''}
                  </span>
                </div>

                {/* Specimens grid */}
                <div style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 160px), 1fr))',
                  gap: '1rem',
                }}>
                  {specimens.map(item => {
                    const streakColors = getStreakColors(mineral.streak)

                    return (
                      <Link key={item.id} href={`/collection/${item.id}`} style={{ textDecoration: 'none' }}>
                        <div className={`mineral-card in-collection ${mineral.is_rock ? 'is-rock-card' : ''}`} style={{ cursor: 'pointer', position: 'relative' }}>
                          {streakColors.length > 0 && (
                            <div 
                              style={{
                                position: 'absolute',
                                top: 0,
                                left: 0,
                                bottom: 0,
                                width: '4px',
                                background: streakColors.length === 1 
                                  ? streakColors[0].hex 
                                  : `linear-gradient(to bottom, ${streakColors.map((c, i) => `${c.hex} ${(i / streakColors.length) * 100}%, ${c.hex} ${((i + 1) / streakColors.length) * 100}%`).join(', ')})`,
                                borderRight: streakColors[0].border || 'none',
                                zIndex: 10,
                              }}
                              title={`Color de raya: ${mineral.streak}`}
                            />
                          )}
                          <div style={{
                            height: '120px', display: 'flex', alignItems: 'center', justifyContent: 'center',
                            background: mineral.is_rock 
                              ? 'linear-gradient(135deg, rgba(125,132,145,0.15), rgba(22,22,28,0.5))' 
                              : 'linear-gradient(135deg, rgba(124,58,237,0.1), rgba(6,182,212,0.05))',
                            position: 'relative'
                          }}>
                            {item.primary_photo_url ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={getDriveImageUrl(item.primary_photo_url, 400)}
                                alt={item.specimen_label || mineral.name}
                                referrerPolicy="no-referrer"
                                loading="lazy"
                                style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'center', imageOrientation: 'from-image' }}
                                onError={(e) => {
                                  const target = e.currentTarget
                                  if (mineral.thumbnail_url && target.src !== mineral.thumbnail_url) {
                                    target.src = mineral.thumbnail_url
                                  } else {
                                    target.style.display = 'none'
                                  }
                                }}
                              />
                            ) : mineral.thumbnail_url ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={mineral.thumbnail_url}
                                alt={mineral.name}
                                referrerPolicy="no-referrer"
                                loading="lazy"
                                style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'center', imageOrientation: 'from-image' }}
                              />
                            ) : (
                              <div style={{ fontSize: '2rem', color: 'var(--text-muted)' }}>{mineral.is_rock ? '⬡' : '◆'}</div>
                            )}
                            {mineral.is_rock && (
                              <div style={{
                                position: 'absolute', bottom: '8px', left: '8px',
                                zIndex: 2,
                              }}>
                                <span className="badge badge-rock" style={{ fontSize: '0.6rem', background: 'rgba(22, 22, 28, 0.95)', backdropFilter: 'blur(4px)' }}>
                                  Roca
                                </span>
                              </div>
                            )}
                          </div>
                          <div style={{ padding: '0.875rem' }}>
                            <h5 style={{ marginBottom: '0.125rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={item.specimen_label || title}>
                              {item.specimen_label || title}
                            </h5>
                            {item.specimen_label && (
                              <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontStyle: 'italic', marginBottom: '0.5rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {title}
                              </p>
                            )}
                            {mineral.chemical_formula && (
                              <code 
                                style={{ fontSize: '0.72rem', color: 'var(--accent-cyan)' }}
                                dangerouslySetInnerHTML={{ __html: sanitizeChemicalFormula(mineral.chemical_formula) }}
                              />
                            )}
                            <div style={{ display: 'flex', gap: '0.375rem', marginTop: '0.625rem', flexWrap: 'wrap', alignItems: 'center' }}>
                              {item.quality && (
                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '2px', color: 'var(--accent-amber)' }}>
                                  {[1, 2, 3, 4, 5].map(starNum => (
                                    <Star
                                      key={starNum}
                                      size={10}
                                      fill={starNum <= (item.quality as number) ? 'currentColor' : 'none'}
                                      stroke="currentColor"
                                      style={{ opacity: starNum <= (item.quality as number) ? 1 : 0.3 }}
                                    />
                                  ))}
                                </span>
                              )}
                              {item.acquired_at && (
                                <span className="badge badge-violet" style={{ fontSize: '0.65rem' }}>
                                  {new Date(item.acquired_at as string).getFullYear()}
                                </span>
                              )}
                              {item.origin && (
                                <span
                                  style={{
                                    fontSize: '0.65rem',
                                    color: item.origin_lat != null && item.origin_lng != null ? '#34d399' : 'var(--text-muted)',
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                    whiteSpace: 'nowrap',
                                    maxWidth: '110px',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '2px',
                                  }}
                                  title={item.origin_lat != null && item.origin_lng != null ? `${item.origin} · Ubicado en el Mapa Minero` : item.origin}
                                >
                                  <MapPin
                                    size={10}
                                    style={{
                                      flexShrink: 0,
                                      color: item.origin_lat != null && item.origin_lng != null ? '#34d399' : undefined,
                                    }}
                                  /> {item.origin}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </Link>
                    )
                  })}

                  {/* Tarjeta para registrar un nuevo ejemplar */}
                  <div
                    onClick={() => setActiveMineralForAdd(mineral)}
                    style={{
                      borderRadius: 'var(--radius-lg)',
                      border: '2px dashed var(--border-default)',
                      background: 'rgba(255,255,255,0.01)',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: 'pointer',
                      gap: '0.5rem',
                      padding: '2rem 1rem',
                      minHeight: '210px',
                      transition: 'all var(--transition-base)',
                    }}
                    onMouseEnter={e => {
                      const t = e.currentTarget as HTMLDivElement
                      t.style.borderColor = 'var(--accent-purple)'
                      t.style.background = 'rgba(124,58,237,0.03)'
                    }}
                    onMouseLeave={e => {
                      const t = e.currentTarget as HTMLDivElement
                      t.style.borderColor = 'var(--border-default)'
                      t.style.background = 'rgba(255,255,255,0.01)'
                    }}
                  >
                    <Plus size={28} style={{ color: 'var(--text-muted)' }} />
                    <span style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-secondary)' }}>Añadir Ejemplar</span>
                    <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>de {title}</span>
                  </div>

                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Modal para añadir ejemplar desde la colección */}
      {activeMineralForAdd && (
        <AddSpecimenModal
          isOpen={true}
          onClose={() => setActiveMineralForAdd(null)}
          onSave={handleSaveSpecimen}
          mineralName={activeMineralForAdd.name_es || activeMineralForAdd.name}
        />
      )}
    </div>
  )
}
