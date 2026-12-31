import { Suspense } from 'react'
import { redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { createClient } from '@/lib/supabase/server'
import type { Mine } from '@/types/database'
import { mergeMinesWithSeed } from '@/lib/geo/sierra-minera-seed'
import MapAtlasClient, { type AtlasSpecimen } from './MapAtlasClient'

export const metadata: Metadata = {
  title: 'Mapa Minero — Atlas de Yacimientos',
  description:
    'Globo terráqueo 3D, mapa mundial por continentes y cartografía detallada de la Sierra Minera de Cartagena–La Unión vinculada a tu colección de minerales.',
}

export default async function MapPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/login')

  // Consultar minas y ejemplares del usuario en paralelo
  const [minesRes, specimensRes] = await Promise.all([
    supabase
      .from('mines')
      .select('*')
      .order('is_featured_zone', { ascending: false })
      .order('name', { ascending: true }),
    supabase
      .from('user_collection')
      .select(`
        *,
        mineral:mineral_id (
          id, name, name_es, chemical_formula,
          thumbnail_url, mineral_class, is_rock
        )
      `)
      .eq('user_id', user.id)
      .eq('status', 'owned')
      .order('created_at', { ascending: false }),
  ])

  let migrationPending = false
  let dbMines: Mine[] = []

  if (minesRes.error) {
    const code = minesRes.error.code ?? ''
    const msg = String(minesRes.error.message ?? '')
    if (
      code === '42P01' ||
      code === 'PGRST205' ||
      /does not exist|schema cache|Could not find the table/i.test(msg)
    ) {
      migrationPending = true
    } else {
      console.error('[MapPage Mines Error]:', minesRes.error.message)
    }
  } else {
    dbMines = ((minesRes.data ?? []) as Mine[]).map(m => ({
      ...m,
      latitude: Number(m.latitude),
      longitude: Number(m.longitude),
    }))
  }

  if (specimensRes.error) {
    console.error('[MapPage Specimens Error]:', specimensRes.error.message)
  }

  const allMines = mergeMinesWithSeed(dbMines)
  const specimens = (specimensRes.data ?? []) as unknown as AtlasSpecimen[]

  return (
    <Suspense fallback={<div className="map-atlas-page"><div className="spinner" /></div>}>
      <MapAtlasClient
        initialMines={allMines}
        specimens={specimens}
        userId={user.id}
        migrationPending={migrationPending}
      />
    </Suspense>
  )
}
