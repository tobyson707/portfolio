import crypto from 'node:crypto'
import { cookie } from '../_lib/session.js'

/**
 * Starts "Sign in with Vercel" (OAuth 2.0 authorization code flow with PKCE).
 * Environment: VERCEL_APP_CLIENT_ID
 */
export function GET(request: Request): Response {
  const clientId = process.env.VERCEL_APP_CLIENT_ID
  if (!clientId) return new Response('Sign in is not set up: VERCEL_APP_CLIENT_ID is missing', { status: 500 })

  const url = new URL(request.url)
  const state = crypto.randomBytes(32).toString('base64url')
  const nonce = crypto.randomBytes(32).toString('base64url')
  const verifier = crypto.randomBytes(43).toString('hex')
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url')
  // Only same-site paths, so the redirect can't be pointed elsewhere
  const back = url.searchParams.get('return') ?? '/'
  const returnTo = back.startsWith('/') && !back.startsWith('//') ? back : '/'

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: `${url.origin}/api/auth/callback`,
    state,
    nonce,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    response_type: 'code',
    scope: 'openid email profile',
  })

  const headers = new Headers({ Location: `https://vercel.com/oauth/authorize?${params}` })
  const tenMinutes = 10 * 60
  headers.append('Set-Cookie', cookie('oauth_state', state, tenMinutes))
  headers.append('Set-Cookie', cookie('oauth_nonce', nonce, tenMinutes))
  headers.append('Set-Cookie', cookie('oauth_verifier', verifier, tenMinutes))
  headers.append('Set-Cookie', cookie('oauth_return', returnTo, tenMinutes))
  return new Response(null, { status: 302, headers })
}
