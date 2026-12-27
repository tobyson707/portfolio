import crypto from 'node:crypto'

/**
 * Owner session for the sketchbook editor: a small signed cookie set after "Sign in with Vercel".
 *
 * Environment:
 * - SESSION_SECRET: long random string used to sign the cookie
 * - SKETCHBOOK_OWNERS: comma-separated Vercel usernames, emails or user ids allowed to edit
 */

const COOKIE = 'sb_owner'
const MAX_AGE = 60 * 60 * 24 * 7 // a week

type Session = { sub: string; name: string; exp: number }

function secret(): string {
  const value = process.env.SESSION_SECRET
  if (!value || value.length < 32) throw new Error('SESSION_SECRET is missing or shorter than 32 characters')
  return value
}

function sign(data: string): string {
  return crypto.createHmac('sha256', secret()).update(data).digest('base64url')
}

export function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get('cookie') ?? ''
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=')
    if (key === name) return decodeURIComponent(rest.join('='))
  }
  return null
}

export function cookie(name: string, value: string, maxAge: number): string {
  return `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`
}

export function sessionCookie(sub: string, name: string): string {
  const payload = Buffer.from(JSON.stringify({ sub, name, exp: Date.now() + MAX_AGE * 1000 } satisfies Session)).toString('base64url')
  return cookie(COOKIE, `${payload}.${sign(payload)}`, MAX_AGE)
}

export function clearSessionCookie(): string {
  return cookie(COOKIE, '', 0)
}

/** The signed-in owner, or null */
export function getSession(request: Request): Session | null {
  const raw = readCookie(request, COOKIE)
  if (!raw) return null
  const [payload, signature] = raw.split('.')
  if (!payload || !signature) return null
  const expected = Buffer.from(sign(payload))
  const given = Buffer.from(signature)
  if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) return null
  const session = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as Session
  return session.exp > Date.now() ? session : null
}

/** Whether a Vercel user (from the userinfo endpoint) is on the owner list */
export function isOwner(user: { sub?: string; email?: string; preferred_username?: string }): boolean {
  const owners = (process.env.SKETCHBOOK_OWNERS ?? '')
    .split(',')
    .map((v) => v.trim().toLowerCase())
    .filter(Boolean)
  if (owners.length === 0) return false
  return [user.sub, user.email, user.preferred_username].some((v) => !!v && owners.includes(v.toLowerCase()))
}

/** Writes must come from this site: SameSite=Lax already blocks most cross-site requests, this closes the rest */
export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get('origin')
  if (!origin) return false
  return new URL(origin).host === new URL(request.url).host
}

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } })
}
