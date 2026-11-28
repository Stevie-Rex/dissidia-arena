/**
 * The demo's fake server: answers the site's /api calls in the browser, with no Flask, database or Discord.
 *
 * Only src/lib/api.ts loads this, and only in demo mode (`npm run demo`), so a normal build leaves it out.
 * State lives in memory like a real server's: what a PATCH changes, the next GET returns. A reload starts fresh.
 * Bodies, error bodies and status codes follow the Flask routes; anything not built yet is a 404.
 */
import type { Me, QueueState } from '../lib/api'
import type { Preferences } from '../theme/appearance'
import { appearanceBody, catalogue, checkChanges, defaultPreferences } from './appearanceRules'

const GAMES: string[] = ['012', 'nt']
const REGIONS: string[] = ['NA', 'EU', 'JP', 'SA', 'OCE']
const MAX_GAME_ID_LEN = 64

/** Enough ranked wins for Classic and the first few windows, with Garden (30) and the rest still to earn. */
const WINS = 27
const LOSSES = 11

const state = {
  signedIn: true,
  me: {
    id: 1,
    discordId: '100000000000000001',
    username: 'master',
    displayName: 'The Master',
    avatarUrl: '',
    onboarded: true,
    region: 'EU',
    games: ['012', 'nt'],
    gameIds: { '012': 'Master', nt: 'Master#0001' },
    rankedWins: WINS,
    role: 'master',
  } satisfies Me as Me,
  preferences: defaultPreferences() as Preferences,
  searching: { '012': 3, nt: 2 },
}

type Reply = { status: number; body?: unknown }

const ok = (body: unknown): Reply => ({ status: 200, body })
const unauthenticated: Reply = { status: 401, body: { error: 'unauthenticated', message: 'sign in first' } }
const notFound: Reply = { status: 404, body: { error: 'not_found', message: 'not in the demo yet' } }
const notJson: Reply = { status: 415, body: { error: 'unsupported_media_type', message: 'expected application/json' } }

/** PATCH /api/me, as routes/me.py: every field is checked before any is saved. */
function updateMe(data: Record<string, unknown>): Reply {
  const errors: Record<string, string> = {}
  const next = { ...state.me }
  if ('games' in data) {
    const games = data.games
    if (!Array.isArray(games) || games.length === 0 || games.some((g) => !GAMES.includes(g as string))) {
      errors.games = `must be a non-empty list of ['012', 'nt']`
    } else {
      next.games = [...new Set(games as Me['games'])].sort()
    }
  }
  if ('region' in data) {
    if (!REGIONS.includes(data.region as string)) errors.region = `must be one of ['NA', 'EU', 'JP', 'SA', 'OCE']`
    else next.region = data.region as Me['region']
  }
  if ('gameIds' in data) {
    const ids = data.gameIds
    const valid =
      typeof ids === 'object' &&
      ids !== null &&
      !Array.isArray(ids) &&
      Object.entries(ids).every(([k, v]) => GAMES.includes(k) && typeof v === 'string' && v.length <= MAX_GAME_ID_LEN)
    if (!valid) errors.gameIds = `must map ['012', 'nt'] to strings up to ${MAX_GAME_ID_LEN} chars`
    else next.gameIds = Object.fromEntries(Object.entries(ids as Record<string, string>).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v))
  }
  if ('onboarded' in data) next.onboarded = Boolean(data.onboarded)
  if (Object.keys(errors).length) return { status: 400, body: { error: 'validation', fields: errors } }
  state.me = next
  return ok(state.me)
}

function route(method: string, path: string, body: unknown): Reply {
  const url = new URL(path, 'http://demo')
  const key = `${method} ${url.pathname}`

  // Public routes.
  if (key === 'GET /rewards') return ok(catalogue())
  if (key === 'POST /auth/logout') {
    state.signedIn = false
    return { status: 204 }
  }

  // Everything else needs a signed-in player, as @login_required does.
  const known = ['GET /me', 'PATCH /me', 'GET /me/appearance', 'PATCH /me/appearance', 'GET /queue']
  if (!known.includes(key)) return notFound
  if (!state.signedIn) return unauthenticated

  switch (key) {
    case 'GET /me':
      return ok(state.me)
    case 'PATCH /me':
      if (body === undefined) return { status: 415, body: { error: 'expected application/json' } }
      return updateMe(typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {})
    case 'GET /me/appearance':
      return ok(appearanceBody(WINS, LOSSES, state.preferences))
    case 'PATCH /me/appearance': {
      if (body === undefined) return notJson
      const checked = checkChanges(body, WINS)
      if (!checked.ok) return { status: checked.status, body: checked.body }
      state.preferences = { ...state.preferences, ...checked.changes }
      return ok(appearanceBody(WINS, LOSSES, state.preferences))
    }
    case 'GET /queue':
      return ok({ queue: null, match: null, searching: { ...state.searching }, disputes: [] } satisfies QueueState)
  }
  return notFound
}

/**
 * Answer a JSON request as the server would, as a real Response so api.ts reads it the same way.
 * The body round-trips through JSON, so the app can't reach into the fake server's state.
 */
export async function demoFetch(method: string, path: string, body?: unknown): Promise<Response> {
  const reply = route(method, path, body === undefined ? undefined : JSON.parse(JSON.stringify(body)))
  if (reply.status === 204) return new Response(null, { status: 204 })
  return new Response(JSON.stringify(reply.body), { status: reply.status, headers: { 'Content-Type': 'application/json' } })
}

/** The one non-JSON POST (screenshots). No upload route is in the demo yet, so the file goes unread. */
export async function demoUpload(path: string, _file: File): Promise<Response> {
  return demoFetch('POST', path)
}
