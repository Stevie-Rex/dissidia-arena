/**
 * The demo's fake server: answers the site's /api calls in the browser, with no Flask, database or Discord.
 *
 * Only src/lib/api.ts loads this, and only in demo mode (`npm run demo`), so a normal build leaves it out.
 * State lives in memory like a real server's: what a POST or PATCH changes, the next GET returns. A reload
 * starts fresh. Bodies, error bodies and status codes follow the Flask routes; anything not built yet is a 404.
 * The sample data is in fixtures.ts and the Admin rules in cases.ts.
 */
import type { Me, QueueState } from '../lib/api'
import type { Preferences } from '../theme/appearance'
import { appearanceBody, catalogue, checkChanges, defaultPreferences } from './appearanceRules'
import * as cases from './cases'
import { Refused, role, type DemoState } from './cases'
import { VISITOR_ID, sampleData } from './fixtures'
import { screenshotUrl } from './screenshots'

const GAMES: string[] = ['012', 'nt']
const REGIONS: string[] = ['NA', 'EU', 'JP', 'SA', 'OCE']
const MAX_GAME_ID_LEN = 64

/** Enough ranked wins for Classic and the first few windows, with Garden (30) and the rest still to earn. */
const WINS = 27
const LOSSES = 11

type Reply = { status: number; body?: unknown }

const ok = (body: unknown): Reply => ({ status: 200, body })
const unauthenticated: Reply = { status: 401, body: { error: 'unauthenticated', message: 'sign in first' } }
const notFound: Reply = { status: 404, body: { error: 'not_found', message: 'not in the demo yet' } }
const notJson: Reply = { status: 415, body: { error: 'unsupported_media_type', message: 'expected application/json' } }
const forbidden = () => new Refused('forbidden', "you don't have access to this", 403)

/** Routes past the public ones that this server answers, so the rest are a 404 whether or not you're signed in. */
const KNOWN = new RegExp(
  '^/(' +
    [
      'me',
      'me/appearance',
      'queue',
      'matches/\\d+(/help)?',
      'admin/(cases|log|players|admins|step-down)',
      'admin/disputes/\\d+(/(claim|release|takeover|ruling))?',
      'admin/help-requests/\\d+(/(claim|release|takeover|close))?',
      'admin/matches/\\d+/void',
      'admin/admins/\\d+/remove',
    ].join('|') +
    ')$',
)

/**
 * A fresh fake server: the sample data with times relative to `now`, and the visitor signed in as the Master.
 * The site makes one per page load; the tests make one each.
 */
export function createDemoServer(now = Date.now()) {
  const data: DemoState = { ...sampleData(now), screenshotUrls: new Map() }
  for (const m of data.matches) for (const shot of m.screenshots) data.screenshotUrls.set(shot.id, screenshotUrl(shot.id, shot.caption))
  const visitor = data.players.find((p) => p.id === VISITOR_ID)!

  const state = {
    signedIn: true,
    me: {
      id: VISITOR_ID,
      discordId: visitor.discordId,
      username: visitor.username,
      displayName: visitor.displayName,
      avatarUrl: '',
      onboarded: true,
      region: visitor.region,
      games: [...visitor.games],
      gameIds: { ...visitor.gameIds },
      rankedWins: WINS,
      role: role(visitor),
    } satisfies Me as Me,
    preferences: defaultPreferences() as Preferences,
    searching: { '012': 3, nt: 2 },
  }

  /** PATCH /api/me, as routes/me.py: every field is checked before any is saved. */
  function updateMe(body: Record<string, unknown>): Reply {
    const errors: Record<string, string> = {}
    const next = { ...state.me }
    if ('games' in body) {
      const games = body.games
      if (!Array.isArray(games) || games.length === 0 || games.some((g) => !GAMES.includes(g as string))) {
        errors.games = `must be a non-empty list of ['012', 'nt']`
      } else {
        next.games = [...new Set(games as Me['games'])].sort()
      }
    }
    if ('region' in body) {
      if (!REGIONS.includes(body.region as string)) errors.region = `must be one of ['NA', 'EU', 'JP', 'SA', 'OCE']`
      else next.region = body.region as Me['region']
    }
    if ('gameIds' in body) {
      const ids = body.gameIds
      const valid =
        typeof ids === 'object' &&
        ids !== null &&
        !Array.isArray(ids) &&
        Object.entries(ids).every(([k, v]) => GAMES.includes(k) && typeof v === 'string' && v.length <= MAX_GAME_ID_LEN)
      if (!valid) errors.gameIds = `must map ['012', 'nt'] to strings up to ${MAX_GAME_ID_LEN} chars`
      else next.gameIds = Object.fromEntries(Object.entries(ids as Record<string, string>).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v))
    }
    if ('onboarded' in body) next.onboarded = Boolean(body.onboarded)
    if (Object.keys(errors).length) return { status: 400, body: { error: 'validation', fields: errors } }
    state.me = next
    // The Admin pages read the player row, as the server's do.
    Object.assign(visitor, { region: next.region, games: [...next.games], gameIds: { ...next.gameIds } })
    return ok(state.me)
  }

  /** The visitor's own matches and the Admin routes. Flask's order: role, then the JSON body, then the rules. */
  function matchOrAdmin(method: string, path: string, params: URLSearchParams, body: unknown): Reply | null {
    const isMaster = role(visitor) === 'master'
    const isAdmin = role(visitor) !== 'player'
    const need = (allowed: boolean) => {
      if (!allowed) throw forbidden()
    }
    const json = () => {
      if (body === undefined) throw new Refused('unsupported_media_type', 'expected application/json', 415)
      return (typeof body === 'object' && body !== null && !Array.isArray(body) ? body : {}) as Record<string, unknown>
    }
    let m: RegExpMatchArray | null

    if (method === 'GET' && (m = path.match(/^\/matches\/(\d+)$/))) {
      return ok(cases.matchDict(data, cases.findAnyMatch(data, Number(m[1])), visitor))
    }
    if (method === 'POST' && (m = path.match(/^\/matches\/(\d+)\/help$/))) {
      const { message } = json()
      const match = cases.findAnyMatch(data, Number(m[1]))
      cases.askAdmin(data, match, visitor, message)
      return ok(cases.matchDict(data, match, visitor))
    }

    if (method === 'GET' && path === '/admin/cases') {
      need(isAdmin)
      return ok({ cases: cases.caseList(data, visitor) })
    }
    if (method === 'GET' && (m = path.match(/^\/admin\/disputes\/(\d+)$/))) {
      need(isAdmin)
      return ok(cases.caseDict(data, cases.findCase(data, Number(m[1])), visitor))
    }
    if (method === 'POST' && (m = path.match(/^\/admin\/disputes\/(\d+)\/(claim|release|takeover|ruling)$/))) {
      need(m[2] === 'takeover' ? isMaster : isAdmin)
      const b = m[2] === 'ruling' ? json() : {}
      const match = cases.findCase(data, Number(m[1]))
      if (m[2] === 'ruling') cases.rule(data, match, visitor, b.outcome, b.reason, b.games, b.fromGame)
      else cases.caseAction(data, match, visitor, m[2] as cases.CaseAction)
      return ok(cases.caseDict(data, match, visitor))
    }
    if (method === 'POST' && (m = path.match(/^\/admin\/matches\/(\d+)\/void$/))) {
      need(isAdmin)
      const { reason } = json()
      const match = cases.findAnyMatch(data, Number(m[1]))
      cases.voidOpen(data, match, visitor, reason)
      return ok(cases.caseDict(data, match, visitor))
    }
    if (method === 'GET' && (m = path.match(/^\/admin\/help-requests\/(\d+)$/))) {
      need(isAdmin)
      return ok(cases.helpCaseDict(data, cases.findHelpRequest(data, Number(m[1])), visitor))
    }
    if (method === 'POST' && (m = path.match(/^\/admin\/help-requests\/(\d+)\/(claim|release|takeover|close)$/))) {
      need(m[2] === 'takeover' ? isMaster : isAdmin)
      const b = m[2] === 'close' ? json() : {}
      const help = cases.findHelpRequest(data, Number(m[1]))
      if (m[2] === 'close') cases.closeHelpRequest(data, help, visitor, b.reason)
      else cases.caseAction(data, help, visitor, m[2] as cases.CaseAction)
      return ok(cases.helpCaseDict(data, help, visitor))
    }
    if (method === 'GET' && path === '/admin/log') {
      need(isAdmin)
      const n = Math.max(1, Number.parseInt(params.get('page') ?? '1', 10) || 1)
      const actor = params.get('actor') || undefined
      if (actor && actor !== 'system' && !/^[0-9]{1,10}$/.test(actor)) {
        const why = 'actor must be a player ID or system'
        throw new Refused('validation', why, 400, { actor: why })
      }
      return ok(cases.logPage(data, n, { action: params.get('action') ?? undefined, actor }))
    }
    if (method === 'POST' && path === '/admin/step-down') {
      need(isAdmin)
      cases.stepDown(data, visitor, json().reason)
      state.me = { ...state.me, role: role(visitor) }
      return ok(state.me)
    }
    if (method === 'GET' && path === '/admin/players') {
      need(isMaster)
      return ok({ players: cases.searchPlayers(data, params.get('q') ?? '') })
    }
    if (method === 'GET' && path === '/admin/admins') {
      need(isMaster)
      return ok({ admins: cases.admins(data) })
    }
    if (method === 'POST' && path === '/admin/admins') {
      need(isMaster)
      const { userId, reason } = json()
      cases.appoint(data, visitor, userId, reason)
      return { status: 201, body: { admins: cases.admins(data) } }
    }
    if (method === 'POST' && (m = path.match(/^\/admin\/admins\/(\d+)\/remove$/))) {
      need(isMaster)
      cases.removeAdmin(data, visitor, Number(m[1]), json().reason)
      return ok({ admins: cases.admins(data) })
    }
    return null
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
    if (!KNOWN.test(url.pathname)) return notFound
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

    try {
      cases.advance(data)
      return matchOrAdmin(method, url.pathname, url.searchParams, body) ?? notFound
    } catch (e) {
      if (!(e instanceof Refused)) throw e
      return { status: e.status, body: { error: e.code, message: e.message, ...(e.fields ? { fields: e.fields } : {}) } }
    }
  }

  return {
    /**
     * Answer a JSON request as the server would, as a real Response so api.ts reads it the same way.
     * The body round-trips through JSON, so the app can't reach into the fake server's state.
     */
    async fetch(method: string, path: string, body?: unknown): Promise<Response> {
      const reply = route(method, path, body === undefined ? undefined : JSON.parse(JSON.stringify(body)))
      if (reply.status === 204) return new Response(null, { status: 204 })
      return new Response(JSON.stringify(reply.body), { status: reply.status, headers: { 'Content-Type': 'application/json' } })
    },
  }
}

/** The page's server, made when demo mode loads this module, so the sample times are relative to page load. */
const server = createDemoServer()

export function demoFetch(method: string, path: string, body?: unknown): Promise<Response> {
  return server.fetch(method, path, body)
}

/** The one non-JSON POST (screenshots). No upload route is in the demo yet, so the file goes unread. */
export async function demoUpload(path: string, _file: File): Promise<Response> {
  return demoFetch('POST', path)
}
