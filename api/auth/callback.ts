import { cookie, isOwner, readCookie, sessionCookie } from '../_lib/session.js'

/**
 * Finishes "Sign in with Vercel": checks state and nonce, swaps the code for tokens, looks the user up,
 * and starts an owner session only for accounts listed in SKETCHBOOK_OWNERS.
 * Environment: VERCEL_APP_CLIENT_ID, VERCEL_APP_CLIENT_SECRET
 */
export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url)
  const returnTo = readCookie(request, 'oauth_return') ?? '/'
  const finish = (outcome: string, extra: string[] = []) => {
    const target = new URL(returnTo, url.origin)
    target.searchParams.set('owner', outcome)
    // Keep the #hash, which reopens the sketchbook the owner signed in from
    const headers = new Headers({ Location: target.pathname + target.search + target.hash })
    for (const name of ['oauth_state', 'oauth_nonce', 'oauth_verifier', 'oauth_return']) {
      headers.append('Set-Cookie', cookie(name, '', 0))
    }
    for (const value of extra) headers.append('Set-Cookie', value)
    return new Response(null, { status: 302, headers })
  }

  const code = url.searchParams.get('code')
  const state = url.searchParams.get('state')
  const storedState = readCookie(request, 'oauth_state')
  const verifier = readCookie(request, 'oauth_verifier')
  if (!code || !state || !storedState || state !== storedState || !verifier) return finish('error')

  const tokenResponse = await fetch('https://api.vercel.com/login/oauth/token', {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: process.env.VERCEL_APP_CLIENT_ID ?? '',
      client_secret: process.env.VERCEL_APP_CLIENT_SECRET ?? '',
      code,
      code_verifier: verifier,
      redirect_uri: `${url.origin}/api/auth/callback`,
    }),
  })
  if (!tokenResponse.ok) {
    console.error('Sign in with Vercel: token exchange failed', tokenResponse.status, await tokenResponse.text())
    return finish('error')
  }
  const tokens = (await tokenResponse.json()) as { access_token: string; id_token: string }

  // The nonce in the ID token must match the one this browser started with
  const idPayload = JSON.parse(Buffer.from(tokens.id_token.split('.')[1] ?? '', 'base64url').toString('utf8')) as { nonce?: string }
  if (!idPayload.nonce || idPayload.nonce !== readCookie(request, 'oauth_nonce')) return finish('error')

  const userResponse = await fetch('https://api.vercel.com/login/oauth/userinfo', {
    headers: { Authorization: `Bearer ${tokens.access_token}` },
  })
  if (!userResponse.ok) return finish('error')
  const user = (await userResponse.json()) as { sub: string; email?: string; name?: string; preferred_username?: string }

  if (!isOwner(user)) return finish('denied')
  return finish('ok', [sessionCookie(user.sub, user.name ?? user.preferred_username ?? 'Owner')])
}
