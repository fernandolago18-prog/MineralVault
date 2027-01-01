import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import type { Continent } from '@/types/database'
import { inferContinentFromCountry, isValidLatLng } from '@/lib/geo/continents'

interface NominatimAddress {
  village?: string
  town?: string
  city?: string
  municipality?: string
  county?: string
  state_district?: string
  state?: string
  province?: string
  region?: string
  country?: string
  country_code?: string
}

interface NominatimItem {
  place_id?: number
  osm_id?: number
  lat?: string
  lon?: string
  name?: string
  display_name?: string
  type?: string
  addresstype?: string
  address?: NominatimAddress
}

const ISO2_TO_CONTINENT: Record<string, Continent> = {
  // Europe
  ad: 'Europe', al: 'Europe', at: 'Europe', ba: 'Europe', be: 'Europe', bg: 'Europe', by: 'Europe',
  ch: 'Europe', cz: 'Europe', de: 'Europe', dk: 'Europe', ee: 'Europe', es: 'Europe', fi: 'Europe',
  fr: 'Europe', gb: 'Europe', gr: 'Europe', hr: 'Europe', hu: 'Europe', ie: 'Europe', is: 'Europe',
  it: 'Europe', li: 'Europe', lt: 'Europe', lu: 'Europe', lv: 'Europe', mc: 'Europe', md: 'Europe',
  me: 'Europe', mk: 'Europe', mt: 'Europe', nl: 'Europe', no: 'Europe', pl: 'Europe', pt: 'Europe',
  ro: 'Europe', rs: 'Europe', ru: 'Europe', se: 'Europe', si: 'Europe', sk: 'Europe', sm: 'Europe',
  ua: 'Europe', va: 'Europe', xk: 'Europe',
  // Africa
  ao: 'Africa', bf: 'Africa', bi: 'Africa', bj: 'Africa', bw: 'Africa', cd: 'Africa', cf: 'Africa',
  cg: 'Africa', ci: 'Africa', cm: 'Africa', cv: 'Africa', dj: 'Africa', dz: 'Africa', eg: 'Africa',
  eh: 'Africa', er: 'Africa', et: 'Africa', ga: 'Africa', gh: 'Africa', gm: 'Africa', gn: 'Africa',
  gq: 'Africa', gw: 'Africa', ke: 'Africa', km: 'Africa', lr: 'Africa', ls: 'Africa', ly: 'Africa',
  ma: 'Africa', mg: 'Africa', ml: 'Africa', mr: 'Africa', mu: 'Africa', mw: 'Africa', mz: 'Africa',
  na: 'Africa', ne: 'Africa', ng: 'Africa', rw: 'Africa', sc: 'Africa', sd: 'Africa', sl: 'Africa',
  sn: 'Africa', so: 'Africa', ss: 'Africa', st: 'Africa', sz: 'Africa', td: 'Africa', tg: 'Africa',
  tn: 'Africa', tz: 'Africa', ug: 'Africa', za: 'Africa', zm: 'Africa', zw: 'Africa',
  // North America
  ag: 'North America', bb: 'North America', bs: 'North America', bz: 'North America', ca: 'North America',
  cr: 'North America', cu: 'North America', dm: 'North America', do: 'North America', gd: 'North America',
  gl: 'North America', gt: 'North America', hn: 'North America', ht: 'North America', jm: 'North America',
  kn: 'North America', lc: 'North America', mx: 'North America', ni: 'North America', pa: 'North America',
  pr: 'North America', sv: 'North America', tt: 'North America', us: 'North America', vc: 'North America',
  // South America
  ar: 'South America', bo: 'South America', br: 'South America', cl: 'South America', co: 'South America',
  ec: 'South America', gy: 'South America', pe: 'South America', py: 'South America', sr: 'South America',
  uy: 'South America', ve: 'South America',
  // Asia
  ae: 'Asia', af: 'Asia', am: 'Asia', az: 'Asia', bd: 'Asia', bh: 'Asia', bn: 'Asia', bt: 'Asia',
  cn: 'Asia', cy: 'Asia', ge: 'Asia', id: 'Asia', il: 'Asia', in: 'Asia', iq: 'Asia', ir: 'Asia',
  jo: 'Asia', jp: 'Asia', kg: 'Asia', kh: 'Asia', kp: 'Asia', kr: 'Asia', kw: 'Asia', kz: 'Asia',
  la: 'Asia', lb: 'Asia', lk: 'Asia', mm: 'Asia', mn: 'Asia', my: 'Asia', np: 'Asia', om: 'Asia',
  ph: 'Asia', pk: 'Asia', ps: 'Asia', qa: 'Asia', sa: 'Asia', sg: 'Asia', sy: 'Asia', th: 'Asia',
  tj: 'Asia', tl: 'Asia', tm: 'Asia', tr: 'Asia', tw: 'Asia', uz: 'Asia', vn: 'Asia', ye: 'Asia',
  // Oceania
  au: 'Oceania', fj: 'Oceania', fm: 'Oceania', ki: 'Oceania', mh: 'Oceania', nc: 'Oceania',
  nr: 'Oceania', nz: 'Oceania', pg: 'Oceania', pw: 'Oceania', sb: 'Oceania', to: 'Oceania',
  tv: 'Oceania', vu: 'Oceania', ws: 'Oceania',
  // Antarctica
  aq: 'Antarctica',
}

function inferContinent(country: string | null, iso2?: string | null): Continent | null {
  const fromName = inferContinentFromCountry(country)
  if (fromName) return fromName
  if (iso2) return ISO2_TO_CONTINENT[iso2.toLowerCase()] ?? null
  return null
}

function buildPlaceParts(item: NominatimItem) {
  const addr = item.address ?? {}
  const municipality =
    addr.village ||
    addr.town ||
    addr.city ||
    addr.municipality ||
    addr.county ||
    null
  const region = addr.state || addr.province || addr.region || addr.state_district || null
  const country = addr.country || null

  const primary = municipality || region || item.name || (item.display_name?.split(',')[0]?.trim() ?? '')
  const parts: string[] = []
  if (primary) parts.push(primary)
  if (region && region.toLowerCase() !== primary.toLowerCase()) parts.push(region)
  if (country && country.toLowerCase() !== primary.toLowerCase() && country.toLowerCase() !== (region ?? '').toLowerCase()) {
    parts.push(country)
  }
  const label = parts.join(', ') || item.display_name || primary
  const subtitle = [region, country].filter(Boolean).join(' · ') || item.display_name || ''

  return { label, subtitle, municipality, region, country }
}

/**
 * Búsqueda autenticada de pueblos, ciudades, provincias y zonas genéricas vía Nominatim (OSM).
 * Permite geolocalizar minerales cuya procedencia exacta no es una mina catalogada.
 */
export async function GET(request: NextRequest) {
  try {
    const supabase = await createClient()
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser()

    if (authError || !user) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
    }

    const rawQuery = request.nextUrl.searchParams.get('q') ?? ''
    const cleanQuery = rawQuery.replace(/[\u0000-\u001f\u007f]/g, ' ').trim()

    if (cleanQuery.length < 2) {
      return NextResponse.json({ results: [] }, { headers: { 'Cache-Control': 'private, max-age=60' } })
    }
    if (cleanQuery.length > 120) {
      return NextResponse.json({ error: 'Consulta demasiado larga' }, { status: 400 })
    }

    const url = new URL('https://nominatim.openstreetmap.org/search')
    url.searchParams.set('format', 'jsonv2')
    url.searchParams.set('addressdetails', '1')
    url.searchParams.set('limit', '6')
    url.searchParams.set('accept-language', 'es')
    url.searchParams.set('q', cleanQuery)

    const upstream = await fetch(url.toString(), {
      headers: {
        'User-Agent': 'MineralVault/1.0 (Atlas Minero)',
        'Accept-Language': 'es,en;q=0.7',
      },
      signal: AbortSignal.timeout(4500),
      next: { revalidate: 300 },
    })

    if (!upstream.ok) {
      return NextResponse.json({ results: [] }, { headers: { 'Cache-Control': 'private, max-age=60' } })
    }

    const rawData = (await upstream.json()) as NominatimItem[]
    if (!Array.isArray(rawData)) {
      return NextResponse.json({ results: [] })
    }

    const results = rawData
      .map(item => {
        const lat = Number(item.lat)
        const lng = Number(item.lon)
        if (!isValidLatLng(lat, lng)) return null

        const { label, subtitle, municipality, region, country } = buildPlaceParts(item)
        if (!label) return null

        const continent = inferContinent(country, item.address?.country_code)

        return {
          id: String(item.place_id ?? item.osm_id ?? `${lat.toFixed(5)}_${lng.toFixed(5)}`),
          label,
          subtitle,
          lat: Number(lat.toFixed(6)),
          lng: Number(lng.toFixed(6)),
          country,
          region,
          municipality,
          continent,
          placeType: item.addresstype || item.type || 'place',
        }
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)

    return NextResponse.json(
      { results },
      { headers: { 'Cache-Control': 'private, max-age=300' } }
    )
  } catch {
    return NextResponse.json({ results: [] }, { headers: { 'Cache-Control': 'private, max-age=60' } })
  }
}
