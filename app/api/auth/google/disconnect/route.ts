/**
 * app/api/auth/google/disconnect/route.ts
 * Desconecta la cuenta de Google Drive de manera segura.
 * 1. Valida origen (CSRF defensa en profundidad).
 * 2. Verifica que el usuario tenga una sesión de Supabase activa y aplica rate limit.
 * 3. Revoca el refresh_token ante Google OAuth 2.0.
 * 4. Actualiza `google_drive_connected = false` y elimina la fila en `user_google_tokens`.
 */

import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { revokeGoogleToken } from '@/lib/google/auth'
import { decryptToken } from '@/lib/security/crypto'
import { checkRateLimit, verifySameOrigin } from '@/lib/security/validation'

export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    if (!verifySameOrigin(req)) {
      return NextResponse.json({ error: 'Origen no permitido' }, { status: 403 })
    }

    // 1. Verificar sesión activa
    const supabase = await createClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()

    if (authError || !user) {
      return NextResponse.json({ error: 'No autenticado' }, { status: 401 })
    }

    const limit = checkRateLimit(`disconnect:${user.id}`, 10, 60_000)
    if (!limit.allowed) {
      return NextResponse.json(
        { error: 'Demasiadas peticiones. Inténtalo de nuevo más tarde.' },
        { status: 429, headers: { 'Retry-After': String(limit.retryAfterSec) } },
      )
    }

    // 2. Leer y revocar el token actual en Google antes de eliminarlo
    const adminSupabase = createAdminClient()
    const { data: tokenData } = await (adminSupabase
      .from('user_google_tokens') as any)
      .select('refresh_token')
      .eq('user_id', user.id)
      .maybeSingle()

    if (tokenData?.refresh_token) {
      try {
        const { token } = decryptToken(tokenData.refresh_token)
        await revokeGoogleToken(token)
      } catch (revokeErr) {
        console.warn('[Disconnect API] Could not decrypt/revoke token:', revokeErr)
      }
    }

    // 3. Actualizar user_profiles
    const { error: profileError } = await (supabase
      .from('user_profiles') as any)
      .update({
        google_drive_connected: false,
        updated_at: new Date().toISOString(),
      })
      .eq('id', user.id)

    if (profileError) {
      console.error('[Disconnect API] Profile update error:', profileError)
      return NextResponse.json({ error: 'Error al desconectar el perfil' }, { status: 500 })
    }

    // 4. Eliminar de forma segura el token con privilegios de administrador
    const { error: tokenError } = await (adminSupabase
      .from('user_google_tokens') as any)
      .delete()
      .eq('user_id', user.id)

    if (tokenError) {
      console.error('[Disconnect API] Token delete error:', tokenError)
    }

    return NextResponse.json({ success: true })
  } catch (err) {
    console.error('[Disconnect API Error]:', err)
    return NextResponse.json({ error: 'Error al desconectar Google Drive' }, { status: 500 })
  }
}
