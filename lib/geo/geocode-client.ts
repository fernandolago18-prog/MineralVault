import type { Continent } from '@/types/database'

export interface GeocodedPlace {
  id: string
  label: string
  subtitle: string
  lat: number
  lng: number
  country: string | null
  region: string | null
  municipality: string | null
  continent: Continent | null
  placeType: string
}

/**
 * Busca pueblos, ciudades, provincias y zonas genéricas a través del endpoint autenticado /api/geo/search.
 */
export async function searchGenericPlaces(
  query: string,
  signal?: AbortSignal
): Promise<GeocodedPlace[]> {
  const trimmed = query.trim()
  if (trimmed.length < 2) return []

  const res = await fetch(`/api/geo/search?q=${encodeURIComponent(trimmed)}`, {
    method: 'GET',
    signal,
  })
  if (!res.ok) return []

  const data = (await res.json()) as { results?: GeocodedPlace[] }
  return Array.isArray(data.results) ? data.results : []
}

/**
 * Resuelve automáticamente la mejor coincidencia geográfica para un texto libre
 * (pueblo, ciudad, comarca, provincia o país). Nunca lanza excepciones.
 */
export async function geocodeGenericOrigin(
  query: string,
  timeoutMs = 2800
): Promise<GeocodedPlace | null> {
  const trimmed = query.trim()
  if (trimmed.length < 2) return null

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const results = await searchGenericPlaces(trimmed, controller.signal)
    return results[0] ?? null
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}
