/**
 * app/api/drive/delete/route.ts
 * Elimina, marca como principal o rota fotos de especímenes en servidor.
 *
 * DELETE Body JSON: { photoId: string }
 * PATCH  Body JSON: { photoId: string, collectionId: string, action?: 'primary' | 'rotate' }
 *
 * SEGURIDAD:
 * - Verifica mismo origen (CSRF defensa en profundidad) y rate limit.
 * - Solo el propietario puede operar (verificado explícitamente + pertenencia a collectionId).
 * - Valida drive_file_id y descifra refresh_token antes de llamar a Drive.
 */

import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { refreshAccessToken }        from '@/lib/google/auth'
import { deleteFileFromDrive }       from '@/lib/google/drive'
import { decryptToken }              from '@/lib/security/crypto'
import {
  checkRateLimit,
  isValidDriveFileId,
  isValidUuid,
  verifySameOrigin,
} from '@/lib/security/validation'

export const dynamic = 'force-dynamic'

export async function DELETE(req: NextRequest): Promise<NextResponse> {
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

    const limit = checkRateLimit(`drive-del:${user.id}`, 30, 60_000)
    if (!limit.allowed) {
      return NextResponse.json(
        { error: 'Demasiadas peticiones. Espera un momento.' },
        { status: 429, headers: { 'Retry-After': String(limit.retryAfterSec) } },
      )
    }

    // ── 2. Parsear body ──────────────────────────────────────────────────────
    const { photoId } = await req.json() as { photoId?: string }

    if (!photoId || !isValidUuid(photoId)) {
      return NextResponse.json({ error: 'Parámetro photoId inválido o ausente' }, { status: 400 })
    }

    // ── 3. Obtener la foto y verificar propiedad ─────────────────────────────
    const { data: photo, error: photoError } = await (supabase
      .from('specimen_photos') as any)
      .select('id, drive_file_id, collection_id, is_primary, user_id')
      .eq('id', photoId)
      .eq('user_id', user.id)
      .single()

    if (photoError || !photo) {
      return NextResponse.json(
        { error: 'Foto no encontrada o sin permiso.' },
        { status: 403 },
      )
    }

    // ── 4. Obtener refresh_token y borrar de Drive ───────────────────────────
    const adminSupabase = createAdminClient()
    const { data: tokenData } = await (adminSupabase
      .from('user_google_tokens') as any)
      .select('refresh_token')
      .eq('user_id', user.id)
      .maybeSingle()

    if (tokenData?.refresh_token && isValidDriveFileId(photo.drive_file_id)) {
      try {
        const { token: refreshToken } = decryptToken(tokenData.refresh_token)
        const accessToken = await refreshAccessToken(refreshToken)
        await deleteFileFromDrive(accessToken, photo.drive_file_id)
      } catch (driveErr) {
        console.warn('[Drive Delete] Failed to delete from Drive:', driveErr)
      }
    }

    // ── 5. Eliminar registro de specimen_photos vía adminSupabase ────────────
    const { error: deleteError } = await (adminSupabase
      .from('specimen_photos') as any)
      .delete()
      .eq('id', photoId)
      .eq('user_id', user.id)

    if (deleteError) {
      throw new Error(`Error al eliminar foto de BD: ${deleteError.message}`)
    }

    // ── 6. Si era la foto principal → promover la siguiente ──────────────────
    if (photo.is_primary) {
      const { data: remainingPhotos } = await (adminSupabase
        .from('specimen_photos') as any)
        .select('id, drive_thumb_url')
        .eq('collection_id', photo.collection_id)
        .eq('user_id', user.id)
        .order('created_at', { ascending: true })
        .limit(1)

      if (remainingPhotos && remainingPhotos.length > 0) {
        const nextPhoto = remainingPhotos[0]
        await (adminSupabase
          .from('specimen_photos') as any)
          .update({ is_primary: true })
          .eq('id', nextPhoto.id)
          .eq('user_id', user.id)

        await (supabase
          .from('user_collection') as any)
          .update({ primary_photo_url: nextPhoto.drive_thumb_url })
          .eq('id', photo.collection_id)
          .eq('user_id', user.id)
      } else {
        await (supabase
          .from('user_collection') as any)
          .update({ primary_photo_url: null })
          .eq('id', photo.collection_id)
          .eq('user_id', user.id)
      }
    }

    return NextResponse.json({ success: true })

  } catch (err) {
    console.error('[Drive Delete Error]:', err)
    return NextResponse.json({ error: 'Error interno al eliminar la foto' }, { status: 500 })
  }
}

// ─── Marcar como foto principal o rotar 90° ───────────────────────────────────
// PATCH /api/drive/delete  (body: { photoId, collectionId, action?: 'primary' | 'rotate' })

export async function PATCH(req: NextRequest): Promise<NextResponse> {
  try {
    if (!verifySameOrigin(req)) {
      return NextResponse.json({ error: 'Origen no permitido' }, { status: 403 })
    }

    const supabase = await createClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()

    if (authError || !user) {
      return NextResponse.json({ error: 'No autenticado' }, { status: 401 })
    }

    const limit = checkRateLimit(`drive-patch:${user.id}`, 60, 60_000)
    if (!limit.allowed) {
      return NextResponse.json(
        { error: 'Demasiadas peticiones. Espera un momento.' },
        { status: 429, headers: { 'Retry-After': String(limit.retryAfterSec) } },
      )
    }

    const { photoId, collectionId, action = 'primary' } = await req.json() as {
      photoId?: string
      collectionId?: string
      action?: 'primary' | 'rotate'
    }

    if (!photoId || !collectionId || !isValidUuid(photoId) || !isValidUuid(collectionId)) {
      return NextResponse.json({ error: 'Parámetros inválidos o incompletos' }, { status: 400 })
    }

    if (action !== 'primary' && action !== 'rotate') {
      return NextResponse.json({ error: 'Acción no permitida' }, { status: 400 })
    }

    // Verificar propiedad y pertenencia exacta al ejemplar (collectionId)
    const { data: photo } = await (supabase
      .from('specimen_photos') as any)
      .select('id, drive_file_id, drive_thumb_url, is_primary')
      .eq('id', photoId)
      .eq('collection_id', collectionId)
      .eq('user_id', user.id)
      .single()

    if (!photo) {
      return NextResponse.json({ error: 'Foto no encontrada' }, { status: 403 })
    }

    const adminSupabase = createAdminClient()

    if (action === 'rotate') {
      if (!isValidDriveFileId(photo.drive_file_id)) {
        return NextResponse.json({ error: 'Identificador de imagen inválido' }, { status: 400 })
      }

      const currentUrl = typeof photo.drive_thumb_url === 'string' ? photo.drive_thumb_url : ''
      const rotMatch = currentUrl.match(/-r(90|180|270)$/)
      const currentDeg = rotMatch ? parseInt(rotMatch[1], 10) : 0
      const nextDeg = (currentDeg + 90) % 360
      const newThumbUrl = `https://lh3.googleusercontent.com/d/${photo.drive_file_id}=w400${nextDeg > 0 ? `-r${nextDeg}` : ''}`

      const { error: rotateError } = await (adminSupabase
        .from('specimen_photos') as any)
        .update({ drive_thumb_url: newThumbUrl })
        .eq('id', photoId)
        .eq('collection_id', collectionId)
        .eq('user_id', user.id)

      if (rotateError) {
        throw new Error(`Error al rotar foto: ${rotateError.message}`)
      }

      if (photo.is_primary) {
        await (supabase
          .from('user_collection') as any)
          .update({ primary_photo_url: newThumbUrl, updated_at: new Date().toISOString() })
          .eq('id', collectionId)
          .eq('user_id', user.id)
      }

      return NextResponse.json({ success: true, drive_thumb_url: newThumbUrl, rotation: nextDeg })
    }

    // Desmarcar todas las fotos del espécimen
    await (adminSupabase
      .from('specimen_photos') as any)
      .update({ is_primary: false })
      .eq('collection_id', collectionId)
      .eq('user_id', user.id)

    // Marcar la nueva principal
    await (adminSupabase
      .from('specimen_photos') as any)
      .update({ is_primary: true })
      .eq('id', photoId)
      .eq('collection_id', collectionId)
      .eq('user_id', user.id)

    // Actualizar thumbnail en user_collection
    await (supabase
      .from('user_collection') as any)
      .update({ primary_photo_url: photo.drive_thumb_url, updated_at: new Date().toISOString() })
      .eq('id', collectionId)
      .eq('user_id', user.id)

    return NextResponse.json({ success: true })

  } catch (err) {
    console.error('[Set Primary / Rotate Error]:', err)
    return NextResponse.json({ error: 'Error al actualizar la foto' }, { status: 500 })
  }
}
