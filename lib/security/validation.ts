/**
 * lib/security/validation.ts
 * Utilidades centralizadas de validación y defensa en profundidad.
 * Compartibles entre cliente y servidor (sin dependencias de Node.js).
 */

const ALLOWED_REDIRECT_PREFIXES = [
  '/catalog',
  '/collection',
  '/mineral',
  '/map',
  '/settings',
]

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const DRIVE_FILE_ID_REGEX = /^[A-Za-z0-9_-]{10,128}$/

/**
 * Valida que una ruta de redirección sea estrictamente interna y pertenezca
 * a un prefijo permitido de la aplicación (prevención de Open Redirect).
 */
export function getSafeRedirectPath(
  raw: string | null | undefined,
  fallback = '/catalog',
): string {
  if (!raw || typeof raw !== 'string') return fallback
  const trimmed = raw.trim()
  if (!trimmed) return fallback

  // Rechazar caracteres de control, barras dobles o contrabarras
  if (
    !trimmed.startsWith('/') ||
    trimmed.startsWith('//') ||
    trimmed.startsWith('/\\') ||
    /[\r\n\0]/.test(trimmed) ||
    trimmed.includes('\\')
  ) {
    return fallback
  }

  try {
    const base = 'http://localhost'
    const parsed = new URL(trimmed, base)
    if (parsed.origin !== base) return fallback

    const isAllowed = ALLOWED_REDIRECT_PREFIXES.some(
      prefix => parsed.pathname === prefix || parsed.pathname.startsWith(`${prefix}/`),
    )
    if (!isAllowed) return fallback

    return `${parsed.pathname}${parsed.search}`
  } catch {
    return fallback
  }
}

/**
 * Valida que una URL externa utilice estrictamente http: o https:
 * (prevención de esquemas peligrosos como javascript: o data:).
 */
export function getSafeHttpUrl(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== 'string') return null
  const trimmed = raw.trim()
  if (!trimmed) return null

  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null
    }
    return parsed.toString()
  } catch {
    return null
  }
}

/**
 * Valida un ID de archivo/carpeta de Google Drive.
 */
export function isValidDriveFileId(id: string | null | undefined): id is string {
  if (!id || typeof id !== 'string') return false
  return DRIVE_FILE_ID_REGEX.test(id)
}

/**
 * Valida un UUID estándar.
 */
export function isValidUuid(id: string | null | undefined): id is string {
  if (!id || typeof id !== 'string') return false
  return UUID_REGEX.test(id)
}

/**
 * Defensa CSRF en profundidad para endpoints mutantes (POST/PATCH/DELETE).
 * Verifica cabeceras Origin / Referer / Sec-Fetch-Site contra el host actual
 * y NEXT_PUBLIC_APP_URL.
 */
export function verifySameOrigin(req: Request): boolean {
  const secFetchSite = req.headers.get('sec-fetch-site')?.toLowerCase()
  if (secFetchSite === 'cross-site') {
    return false
  }

  const allowedOrigins = new Set<string>()
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host')
  if (host) {
    const primaryHost = host.split(',')[0].trim()
    if (primaryHost) {
      allowedOrigins.add(`https://${primaryHost}`)
      allowedOrigins.add(`http://${primaryHost}`)
    }
  }

  const appUrl = process.env.NEXT_PUBLIC_APP_URL
  if (appUrl) {
    try {
      allowedOrigins.add(new URL(appUrl).origin)
    } catch {
      // Ignorar URL malformada en entorno
    }
  }

  const origin = req.headers.get('origin')
  if (origin) {
    return allowedOrigins.has(origin)
  }

  const referer = req.headers.get('referer')
  if (referer) {
    try {
      return allowedOrigins.has(new URL(referer).origin)
    } catch {
      return false
    }
  }

  return secFetchSite === 'same-origin'
}

export type AllowedImageMime =
  | 'image/jpeg'
  | 'image/png'
  | 'image/webp'
  | 'image/heic'
  | 'image/heif'

/**
 * Detecta el tipo MIME real de una imagen a partir de sus magic bytes.
 * Devuelve null si el binario no coincide con JPEG, PNG, WebP o HEIC/HEIF.
 */
export function detectImageMimeFromBytes(buffer: ArrayBuffer): AllowedImageMime | null {
  if (buffer.byteLength < 12) return null
  const bytes = new Uint8Array(buffer, 0, Math.min(buffer.byteLength, 32))

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg'
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png'
  }

  // WebP: RIFF....WEBP
  const ascii = (start: number, end: number) =>
    String.fromCharCode(...bytes.slice(start, end))

  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') {
    return 'image/webp'
  }

  // HEIC / HEIF (ISO BMFF): ....ftyp<brand>
  if (ascii(4, 8) === 'ftyp') {
    const brand = ascii(8, 12).toLowerCase()
    if (brand === 'heic' || brand === 'heix' || brand === 'hevc' || brand === 'hevx') {
      return 'image/heic'
    }
    if (brand === 'mif1' || brand === 'msf1' || brand === 'heif') {
      return 'image/heif'
    }
  }

  return null
}

// ─── Rate limiting ligero en memoria por instancia ───────────────────────────

interface RateLimitEntry {
  count: number
  resetAt: number
}

const rateLimitStore = new Map<string, RateLimitEntry>()
const MAX_RATE_LIMIT_ENTRIES = 1000

/**
 * Limita la frecuencia de peticiones por clave en una ventana deslizante fija.
 * Nota: en serverless actúa por instancia; complementa a Vercel Firewall / Upstash.
 */
export function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number,
): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now()

  // Limpieza lazy si el almacén crece demasiado
  if (rateLimitStore.size > MAX_RATE_LIMIT_ENTRIES) {
    for (const [k, entry] of rateLimitStore.entries()) {
      if (entry.resetAt <= now) {
        rateLimitStore.delete(k)
      }
    }
  }

  const existing = rateLimitStore.get(key)
  if (!existing || existing.resetAt <= now) {
    rateLimitStore.set(key, { count: 1, resetAt: now + windowMs })
    return { allowed: true, retryAfterSec: 0 }
  }

  if (existing.count >= maxRequests) {
    const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000))
    return { allowed: false, retryAfterSec }
  }

  existing.count += 1
  return { allowed: true, retryAfterSec: 0 }
}
