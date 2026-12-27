import { clearSessionCookie, isSameOrigin, json } from '../_lib/session.js'

export function POST(request: Request): Response {
  if (!isSameOrigin(request)) return json({ error: 'Forbidden' }, 403)
  return json({ owner: false }, 200, { 'Set-Cookie': clearSessionCookie(), 'Cache-Control': 'no-store' })
}
