import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { getSafeRedirectPath } from '@/lib/security/validation'

/**
 * Auth callback handler — Supabase redirige aquí tras confirmar el email.
 * Intercambia el code por una sesión activa y redirige al catálogo.
 */
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url)
  const code = searchParams.get('code')
  const safeNext = getSafeRedirectPath(searchParams.get('next'), '/catalog')
  const error = searchParams.get('error')
  const errorDescription = searchParams.get('error_description')

  if (error) {
    console.error('[Auth Callback Error]:', error, errorDescription)
    return NextResponse.redirect(new URL('/auth/login?error=auth_callback_failed', origin))
  }

  if (code) {
    const supabase = await createClient()
    const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code)

    if (exchangeError) {
      console.error('[Code Exchange Error]:', exchangeError.message)
      return NextResponse.redirect(new URL('/auth/login?error=invalid_link', origin))
    }
  }

  return NextResponse.redirect(new URL(safeNext, origin))
}
