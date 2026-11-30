import { expect, type APIRequestContext, type Page, type Request } from '@playwright/test'
import { appearanceBody, catalogue, checkChanges, defaultPreferences } from '../src/demo/appearanceRules'
import type { Role } from '../src/lib/api'
import type { Preferences } from '../src/theme/appearance'
import tokens from '../src/theme/tokens.json' with { type: 'json' }

export interface MockServer {
  patches: Record<string, unknown>[]
}

/**
 * Mock the API. `wins: null` means signed out. PATCH /api/me/appearance checks the body with the server's
 * rules (shared with the demo, in src/demo/appearanceRules.ts) and records what was sent.
 */
export async function mockApi(
  page: Page,
  opts: { wins: number | null; prefs?: Partial<Preferences>; losses?: number; getDelayMs?: number; role?: Role; onboarded?: boolean },
): Promise<MockServer> {
  const server: MockServer = { patches: [] }
  let prefs: Preferences = { ...defaultPreferences(), ...opts.prefs }
  const signedIn = opts.wins !== null
  const wins = opts.wins ?? 0

  await page.route('**/api/**', async (route) => {
    const req: Request = route.request()
    const path = new URL(req.url()).pathname
    const json = (status: number, body: unknown) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })

    if (path === '/api/me') {
      if (!signedIn) return json(401, { error: 'unauthenticated' })
      return json(200, {
        id: 1, discordId: '1', username: 'tester', displayName: 'Tester', avatarUrl: '', onboarded: opts.onboarded ?? true,
        region: 'EU', games: ['012', 'nt'], gameIds: {}, rankedWins: wins, role: opts.role ?? 'player',
      })
    }
    if (path === '/api/me/appearance') {
      if (!signedIn) return json(401, { error: 'unauthenticated' })
      if (req.method() === 'PATCH') {
        const changes = req.postDataJSON() as Record<string, unknown>
        server.patches.push(changes)
        const checked = checkChanges(changes, wins)
        if (!checked.ok) return json(checked.status, checked.body)
        prefs = { ...prefs, ...checked.changes }
      } else if (opts.getDelayMs) {
        await new Promise((r) => setTimeout(r, opts.getDelayMs))
      }
      return json(200, appearanceBody(wins, opts.losses ?? 0, prefs))
    }
    if (path === '/api/queue') return json(200, { queue: null, match: null, searching: { '012': 0, nt: 0 } })
    if (path === '/api/rewards') return json(200, catalogue())
    return json(404, { error: 'not_found' })
  })
  return server
}

/** Shows the signed-in player this interface. Register it after mockApi: the last route registered answers first. */
export async function inInterface(page: Page, ui: Preferences['interface'], mode: Preferences['rift_mode'] = 'chaos') {
  const prefs: Preferences = { ...defaultPreferences(), interface: ui, rift_mode: mode }
  await page.route('**/api/me/appearance', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(appearanceBody(60, 0, prefs)) }),
  )
}

export const WINDOW_KEYS = Object.keys(tokens.classic.windows)

/** "Chaos mode" or "Cosmos mode", as GLOSSARY.md writes them, for test titles. */
export const modeName = (mode: string) => `${mode[0].toUpperCase()}${mode.slice(1)} mode`

/**
 * The Discord feedback URL the suite expects the dev server to have been started with.
 * playwright.config.ts sets it, but a dev server already running on the port is reused as it is,
 * so check that server's build has the URL and fail with the cause if it doesn't.
 */
export async function feedbackUrlServed(request: APIRequestContext): Promise<string> {
  const url = process.env.VITE_DISCORD_FEEDBACK_URL!
  const source = await (await request.get('/src/lib/links.ts')).text()
  expect(
    source.includes(JSON.stringify(url)),
    `The dev server on this port was started without VITE_DISCORD_FEEDBACK_URL=${url}. ` +
      'Playwright reused it, so its environment was not set. Stop that server, or start it with the variable.',
  ).toBe(true)
  return url
}
