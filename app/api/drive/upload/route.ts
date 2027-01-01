/**
 * app/api/drive/upload/route.ts
 * Sube una foto de espécimen a Google Drive y registra el metadato en Supabase.
 *
 * Flujo:
 * 1. Valida sesión Supabase y que el collectionItem pertenece al usuario (RLS implícito).
 * 2. Recupera el refresh_token del usuario desde user_profiles.
 * 3. Obtiene un access_token fresco con el refresh_token.
 * 4. Busca o crea la carpeta raíz "MineralVault" y la subcarpeta del mineral.
 * 5. Sube el archivo a Drive (server-side multipart).
 * 6. Inserta el registro en specimen_photos.
 * 7. Si es la primera foto, actualiza primary_photo_url en user_collection.
 *
 * SEGURIDAD:
 * - Solo authenticated (Supabase JWT verificado).
 * - El refresh_token y client_secret nunca llegan al cliente.
 * - Límite de tamaño: 10 MB por foto.
 * - Tipos MIME permitidos: image/jpeg, image/png, image/webp, image/heic.
 */

import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { refreshAccessToken }        from '@/lib/google/auth'
import {
  getOrCreateRootFolder,
  getOrCreateMineralFolder,
  uploadFileToDrive,
  makeFilePublic,
  buildThumbnailUrl,
} from '@/lib/google/drive'
import { decryptToken, encryptToken, hasEncryptionKey } from '@/lib/security/crypto'
import {
  checkRateLimit,
  detectImageMimeFromBytes,
  isValidDriveFileId,
  isValidUuid,
  verifySameOrigin,
} from '@/lib/security/validation'

export const dynamic = 'force-dynamic'

// Límites
const MAX_FILE_SIZE_MB = 10
const MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024
const MAX_CAPTION_LENGTH = 500
const MAX_FILENAME_LENGTH = 255
const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
])

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    if (!verifySameOrigin(req)) {
      return NextResponse.json({ error: 'Origen no permitido' }, { status: 403 })
    }

    // ── 1. Verificar sesión ──────────────────────────────────────────────────
    const supabase = await createClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()

    if (authError || !user) {
      return NextResponse.json({ error: 'No autenticado' }, { status: 401 })
    }

    const limit = checkRateLimit(`upload:${user.id}`, 30, 60_000)
    if (!limit.allowed) {
      return NextResponse.json(
        { error: 'Has alcanzado el límite temporal de subidas. Espera un momento.' },
        { status: 429, headers: { 'Retry-After': String(limit.retryAfterSec) } },
      )
    }

    // ── 2. Parsear FormData ──────────────────────────────────────────────────
    const formData     = await req.formData()
    const file         = formData.get('file')         as File | null
    const collectionId = formData.get('collectionId') as string | null
    const mineralNameInput = formData.get('mineralName') as string | null
    const caption      = formData.get('caption')      as string | null

    if (!file || !collectionId) {
      return NextResponse.json(
        { error: 'Faltan parámetros obligatorios: file, collectionId' },
        { status: 400 },
      )
    }

    if (!isValidUuid(collectionId)) {
      return NextResponse.json(
        { error: 'Identificador de ejemplar inválido' },
        { status: 400 },
      )
    }

    // ── 3. Validar tamaño y firma binaria real del archivo ───────────────────
    if (file.type && !ALLOWED_MIME_TYPES.has(file.type)) {
      return NextResponse.json(
        { error: 'Tipo de archivo no permitido. Usa JPEG, PNG, WebP o HEIC.' },
        { status: 400 },
      )
    }

    if (file.size <= 0 || file.size > MAX_FILE_SIZE_BYTES) {
      return NextResponse.json(
        { error: `El archivo debe ser válido y no superar ${MAX_FILE_SIZE_MB} MB.` },
        { status: 400 },
      )
    }

    const fileBuffer = await file.arrayBuffer()
    if (fileBuffer.byteLength <= 0 || fileBuffer.byteLength > MAX_FILE_SIZE_BYTES) {
      return NextResponse.json(
        { error: `El archivo debe ser válido y no superar ${MAX_FILE_SIZE_MB} MB.` },
        { status: 400 },
      )
    }

    const detectedMime = detectImageMimeFromBytes(fileBuffer)
    if (!detectedMime) {
      return NextResponse.json(
        { error: 'El archivo no corresponde a una imagen válida (JPEG, PNG, WebP o HEIC).' },
        { status: 400 },
      )
    }

    // ── 4. Verificar propiedad del collectionItem y obtener mineral real ─────
    const { data: collectionItem, error: collectionError } = await (supabase
      .from('user_collection') as any)
      .select('id, user_id, primary_photo_url, mineral:mineral_id(name)')
      .eq('id', collectionId)
      .eq('user_id', user.id)
      .single()

    if (collectionError || !collectionItem) {
      return NextResponse.json(
        { error: 'Espécimen no encontrado o no tienes permiso.' },
        { status: 403 },
      )
    }

    const resolvedMineralName: string =
      (collectionItem.mineral?.name && String(collectionItem.mineral.name).trim()) ||
      (mineralNameInput?.trim().slice(0, 100) || 'Specimen')

    // ── 5. Obtener refresh_token del usuario ─────────────────────────────────
    const { data: profile, error: profileError } = await (supabase
      .from('user_profiles') as any)
      .select('google_drive_connected')
      .eq('id', user.id)
      .single()

    if (profileError || !profile?.google_drive_connected) {
      return NextResponse.json(
        { error: 'Google Drive no conectado. Ve a Ajustes para conectar tu cuenta.' },
        { status: 400 },
      )
    }

    const adminSupabase = createAdminClient()
    const { data: tokenData, error: tokenError } = await (adminSupabase
      .from('user_google_tokens') as any)
      .select('refresh_token')
      .eq('user_id', user.id)
      .single()

    if (tokenError || !tokenData?.refresh_token) {
      return NextResponse.json(
        { error: 'Google Drive no conectado o credenciales corruptas. Reconecta en Ajustes.' },
        { status: 400 },
      )
    }

    const { token: refreshToken, wasPlaintext } = decryptToken(tokenData.refresh_token)

    // Migración progresiva: re-cifrar tokens antiguos en texto plano al usarse
    if (wasPlaintext && hasEncryptionKey()) {
      try {
        await (adminSupabase.from('user_google_tokens') as any)
          .update({
            refresh_token: encryptToken(refreshToken),
            updated_at: new Date().toISOString(),
          })
          .eq('user_id', user.id)
      } catch (reEncryptErr) {
        console.warn('[Drive Upload] No se pudo re-cifrar refresh_token legacy:', reEncryptErr)
      }
    }

    // ── 6. Obtener access_token fresco ───────────────────────────────────────
    let accessToken: string
    try {
      accessToken = await refreshAccessToken(refreshToken)
    } catch (tokenErr) {
      const msg = tokenErr instanceof Error ? tokenErr.message : String(tokenErr)
      if (msg.includes('invalid_grant')) {
        console.warn(`[Drive Upload] Refresh token expired/invalid for user ${user.id}. Resetting connection status.`)
        
        // Desconectar en perfil para que la UI pida reconectar
        await (supabase.from('user_profiles') as any)
          .update({ google_drive_connected: false, updated_at: new Date().toISOString() })
          .eq('id', user.id)

        await (adminSupabase.from('user_google_tokens') as any)
          .delete()
          .eq('user_id', user.id)

        return NextResponse.json(
          {
            error: 'Tu sesión de Google Drive ha expirado. Por favor, vuelve a conectar tu cuenta en Ajustes.',
            code: 'GOOGLE_TOKEN_EXPIRED',
          },
          { status: 401 },
        )
      }
      throw tokenErr
    }

    // ── 7. Buscar / crear estructura de carpetas en Drive ────────────────────
    const rootFolderId    = await getOrCreateRootFolder(accessToken)
    const mineralFolderId = await getOrCreateMineralFolder(accessToken, rootFolderId, resolvedMineralName)

    // ── 8. Subir archivo a Drive ─────────────────────────────────────────────
    const safeOriginalName = (file.name || 'image.jpg').slice(0, MAX_FILENAME_LENGTH)
    const driveFilename    = `${Date.now()}_${safeOriginalName.replace(/[^a-zA-Z0-9._-]/g, '_')}`

    const driveFile = await uploadFileToDrive(
      accessToken,
      mineralFolderId,
      fileBuffer,
      detectedMime,
      driveFilename,
    )

    if (!isValidDriveFileId(driveFile.id)) {
      throw new Error('Google Drive devolvió un ID de archivo inesperado')
    }

    // Hacer el archivo público para lectura (requerido para los thumbnails e imágenes)
    try {
      await makeFilePublic(accessToken, driveFile.id)
    } catch (permErr) {
      console.warn('[Drive Permission Warning]: No se pudo hacer público el archivo', permErr)
    }

    // ── 9. Contar fotos existentes (¿es la primera?) ─────────────────────────
    const { count: existingPhotosCount } = await (adminSupabase
      .from('specimen_photos') as any)
      .select('id', { count: 'exact', head: true })
      .eq('collection_id', collectionId)
      .eq('user_id', user.id)

    const isPrimary = (existingPhotosCount ?? 0) === 0

    // ── 10. Insertar registro en specimen_photos vía adminSupabase ───────────
    const thumbUrl = buildThumbnailUrl(driveFile.id)
    const viewUrl  = driveFile.webViewLink && driveFile.webViewLink.startsWith('https://')
      ? driveFile.webViewLink
      : `https://drive.google.com/file/d/${driveFile.id}/view`

    const { data: photo, error: photoInsertError } = await (adminSupabase
      .from('specimen_photos') as any)
      .insert({
        collection_id:  collectionId,
        user_id:        user.id,
        drive_file_id:  driveFile.id,
        drive_view_url: viewUrl,
        drive_thumb_url: thumbUrl,
        filename:       safeOriginalName,
        caption:        caption?.trim().slice(0, MAX_CAPTION_LENGTH) || null,
        is_primary:     isPrimary,
      })
      .select()
      .single()

    if (photoInsertError) {
      throw new Error(`Error al guardar foto en BD: ${photoInsertError.message}`)
    }

    // ── 11. Si es la primera foto → actualizar primary_photo_url ─────────────
    if (isPrimary) {
      await (supabase
        .from('user_collection') as any)
        .update({ primary_photo_url: thumbUrl, updated_at: new Date().toISOString() })
        .eq('id', collectionId)
        .eq('user_id', user.id)
    }

    return NextResponse.json({ photo }, { status: 201 })

  } catch (err) {
    console.error('[Drive Upload Error]:', err)
    return NextResponse.json({ error: 'Error interno al subir la imagen' }, { status: 500 })
  }
}
