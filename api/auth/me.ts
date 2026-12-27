import { getSession, json } from '../_lib/session.js'

/** Whether this browser holds an owner session */
export function GET(request: Request): Response {
  const session = getSession(request)
  return json(session ? { owner: true, name: session.name } : { owner: false }, 200, { 'Cache-Control': 'no-store' })
}
