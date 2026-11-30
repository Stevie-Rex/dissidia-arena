/**
 * The demo's fake server (src/demo), called the way api.ts calls it. No browser: these check the sample data
 * and that Admin actions follow the server's rules, so the demo never shows what the real site wouldn't allow.
 */
import { expect, test } from '@playwright/test'
import { createDemoServer } from '../src/demo/server'
import type {
  AdminInfo,
  AdminLogPage,
  Case,
  CaseListRow,
  CaseSummary,
  HelpRequestCase,
  HelpRequestSummary,
  Match,
  PlayerResult,
} from '../src/lib/api'

async function call<T>(server: ReturnType<typeof createDemoServer>, method: string, path: string, body?: unknown) {
  const res = await server.fetch(method, path, body)
  return { status: res.status, body: (res.status === 204 ? undefined : await res.json()) as T }
}

test('the case list has a row under every filter chip', async () => {
  const server = createDemoServer()
  const { status, body } = await call<{ cases: CaseListRow[] }>(server, 'GET', '/admin/cases')
  expect(status).toBe(200)
  const cases = body.cases
  expect(cases.filter((c) => c.kind === 'dispute').length).toBeGreaterThanOrEqual(6)
  expect(cases.filter((c) => c.kind === 'help').length).toBeGreaterThanOrEqual(3)
  expect(cases.some((c) => !c.claim)).toBe(true)
  expect(cases.some((c) => c.claim?.byYou)).toBe(true)
  expect(cases.some((c) => c.claim && !c.claim.byYou)).toBe(true)
})

test('a Disputed case has reported games, both statements, Screenshots, chat and dispute records', async () => {
  const server = createDemoServer()
  const disputes = (await call<{ cases: CaseListRow[] }>(server, 'GET', '/admin/cases')).body.cases.filter((c) => c.kind === 'dispute')
  const pages = await Promise.all(disputes.map(async (c) => (await call<Case>(server, 'GET', `/admin/disputes/${c.matchId}`)).body))
  for (const p of pages) {
    expect(p.games.length).toBeGreaterThan(0)
    expect(p.games.every((g) => g.details.character && g.details.stage)).toBe(true)
    expect(Object.keys(p.dispute.statements).sort()).toEqual(p.players.map((x) => String(x.id)).sort())
    expect(p.messages.length).toBeGreaterThan(0)
    expect(Object.keys(p.records).length).toBe(2)
  }
  expect(pages.filter((p) => Object.values(p.dispute.screenshots).flat().length > 0).length).toBeGreaterThanOrEqual(2)
  expect(pages.some((p) => p.earlierDisputes.length > 0)).toBe(true)
  // Someone who disputes a lot shows it in their record.
  expect(pages.some((p) => Object.values(p.records).some((r) => r.filed >= 3))).toBe(true)
  const shot = Object.values(pages.find((p) => Object.keys(p.dispute.screenshots).length)!.dispute.screenshots)[0][0]
  expect(shot.url).toMatch(/^blob:/)
})

/** The newest Admin log entry. */
async function lastLog(server: ReturnType<typeof createDemoServer>) {
  return (await call<AdminLogPage>(server, 'GET', '/admin/log?page=1')).body.entries[0]
}

test('claiming, releasing and taking over a case change the Claim and log it', async () => {
  const server = createDemoServer()
  const list = (await call<{ cases: CaseListRow[] }>(server, 'GET', '/admin/cases')).body.cases
  const unclaimed = list.find((c) => c.kind === 'dispute' && !c.claim)!
  const held = list.find((c) => c.kind === 'dispute' && c.claim && !c.claim.byYou)!

  const claimed = await call<Case>(server, 'POST', `/admin/disputes/${unclaimed.matchId}/claim`)
  expect(claimed.body.claim).toMatchObject({ by: { displayName: 'The Master' }, byYou: true })
  expect(await lastLog(server)).toMatchObject({ action: 'claim', matchId: unclaimed.matchId, actor: { displayName: 'The Master' } })

  const released = await call<Case>(server, 'POST', `/admin/disputes/${unclaimed.matchId}/release`)
  expect(released.body.claim).toBeNull()
  expect(await lastLog(server)).toMatchObject({ action: 'release_claim', matchId: unclaimed.matchId })

  const taken = await call<Case>(server, 'POST', `/admin/disputes/${held.matchId}/takeover`)
  expect(taken.body.claim?.byYou).toBe(true)
  expect(await lastLog(server)).toMatchObject({ action: 'take_over_claim', target: held.claim!.by })

  const after = (await call<{ cases: CaseListRow[] }>(server, 'GET', '/admin/cases')).body.cases
  expect(after.find((c) => c.kind === 'dispute' && c.matchId === held.matchId)!.claim?.byYou).toBe(true)
})

test('a Ruling settles the case, takes it off the list and is logged', async () => {
  const server = createDemoServer()
  const mine = (await call<{ cases: CaseListRow[] }>(server, 'GET', '/admin/cases')).body.cases.find(
    (c): c is CaseSummary => c.kind === 'dispute' && !!c.claim?.byYou,
  )!
  expect((await call(server, 'POST', `/admin/disputes/${mine.matchId}/ruling`, { outcome: 'uphold' })).status).toBe(400)

  const ruled = await call<Case>(server, 'POST', `/admin/disputes/${mine.matchId}/ruling`, { outcome: 'uphold', reason: 'Footage backs it up.' })
  expect(ruled.status).toBe(200)
  expect(ruled.body).toMatchObject({ status: 'completed', ruling: { outcome: 'uphold', by: { displayName: 'The Master' } }, claim: null, canAct: false })
  expect(await lastLog(server)).toMatchObject({ action: 'ruling', matchId: mine.matchId, reason: 'Footage backs it up.' })

  const again = await call<{ error: string }>(server, 'POST', `/admin/disputes/${mine.matchId}/ruling`, { outcome: 'void', reason: 'x' })
  expect(again).toMatchObject({ status: 409, body: { error: 'already_ruled' } })
  const list = (await call<{ cases: CaseListRow[] }>(server, 'GET', '/admin/cases')).body.cases
  expect(list.some((c) => c.kind === 'dispute' && c.matchId === mine.matchId)).toBe(false)
})

test('an Overturn must change the winner, and a Replay sends the match back to be played', async () => {
  const server = createDemoServer()
  const page = (await call<Case>(server, 'GET', '/admin/disputes/2001')).body
  const [a, b] = page.players.map((p) => p.id)
  const keep = await call<{ error: string }>(server, 'POST', '/admin/disputes/2001/ruling', {
    outcome: 'overturn',
    reason: 'x',
    games: [{ n: 1, winner: page.games[0].winner }],
  })
  expect(keep.status).toBe(400)

  const flipped = page.games.map((g) => ({ n: g.n, winner: g.winner === a ? b : a }))
  const overturned = await call<Case>(server, 'POST', '/admin/disputes/2001/ruling', { outcome: 'overturn', reason: 'Footage.', games: flipped })
  expect(overturned.body).toMatchObject({ status: 'completed', ruling: { outcome: 'overturn' } })
  expect(overturned.body.winner).not.toBe(page.winner)

  const replay = await call<Case>(server, 'POST', '/admin/disputes/2002/ruling', { outcome: 'replay', reason: 'Play it again.', fromGame: 2 })
  expect(replay.body).toMatchObject({ status: 'active', ruling: { outcome: 'replay' } })
  expect(replay.body.games.map((g) => g.n)).toEqual([1])
})

test('every open case can be given any Ruling: no player is busy in another match', async () => {
  const list = (await call<{ cases: CaseListRow[] }>(createDemoServer(), 'GET', '/admin/cases')).body.cases
  for (const c of list.filter((x) => x.kind === 'dispute')) {
    const res = await call<Case>(createDemoServer(), 'POST', `/admin/disputes/${c.matchId}/ruling`, { outcome: 'replay', reason: 'Again.' })
    expect(res.status, `Replay on match ${c.matchId}`).toBe(200)
  }
})

test('Help requests can be claimed and closed, and open matches voided, each logged', async () => {
  const server = createDemoServer()
  const list = (await call<{ cases: CaseListRow[] }>(server, 'GET', '/admin/cases')).body.cases
  const help = list.find((c): c is HelpRequestSummary => c.kind === 'help' && !c.claim)!

  const claimed = await call<HelpRequestCase>(server, 'POST', `/admin/help-requests/${help.helpRequestId}/claim`)
  expect(claimed.body.claim?.byYou).toBe(true)
  expect(await lastLog(server)).toMatchObject({ action: 'claim', details: { helpRequestId: help.helpRequestId } })

  expect((await call(server, 'POST', `/admin/help-requests/${help.helpRequestId}/close`, { reason: ' ' })).status).toBe(400)
  const closed = await call<HelpRequestCase>(server, 'POST', `/admin/help-requests/${help.helpRequestId}/close`, {
    reason: 'Spoke to both players.',
  })
  expect(closed.body).toMatchObject({
    closed: { reason: 'Spoke to both players.', by: { displayName: 'The Master' } },
    claim: null,
    canAct: false,
  })
  expect(await lastLog(server)).toMatchObject({ action: 'close_help_request', reason: 'Spoke to both players.' })

  expect(closed.body.match.canVoid).toBe(true)
  const voided = await call<Case>(server, 'POST', `/admin/matches/${closed.body.match.id}/void`, { reason: 'Opponent never showed.' })
  expect(voided.body.status).toBe('voided')
  expect(await lastLog(server)).toMatchObject({ action: 'void_match', matchId: closed.body.match.id, details: { from: 'active' } })

  const after = (await call<{ cases: CaseListRow[] }>(server, 'GET', '/admin/cases')).body.cases
  expect(after.some((c) => c.kind === 'help' && c.helpRequestId === help.helpRequestId)).toBe(false)
  // Voiding is for open matches: a Disputed one gets a Void Ruling instead.
  expect(await call(server, 'POST', '/admin/matches/2001/void', { reason: 'x' })).toMatchObject({ status: 409, body: { error: 'bad_status' } })
})

test('Help request pages have both players\' statements, Screenshots and records that link across matches', async () => {
  const server = createDemoServer()
  const list = (await call<{ cases: CaseListRow[] }>(server, 'GET', '/admin/cases')).body.cases
  const help = list.filter((c): c is HelpRequestSummary => c.kind === 'help')
  const pages = await Promise.all(help.map(async (c) => (await call<HelpRequestCase>(server, 'GET', `/admin/help-requests/${c.helpRequestId}`)).body))
  for (const p of pages) {
    const ids = p.match.players.map((x) => String(x.id)).sort()
    expect(Object.keys(p.statements).sort()).toEqual(ids)
    expect(Object.keys(p.records).sort()).toEqual(ids)
    expect(Object.values(p.statements).flat().filter((x) => x.current).map((x) => x.helpRequestId)).toEqual([p.helpRequestId])
  }
  expect(pages.some((p) => Object.values(p.statements).every((x) => x.length > 0))).toBe(true)
  const shots = pages.flatMap((p) => Object.values(p.screenshots).flat())
  expect(shots.length).toBeGreaterThan(0)
  expect(shots[0].url).toMatch(/^blob:/)
  const records = pages.flatMap((p) => Object.values(p.records))
  expect(records.some((r) => new Set(r.requests.map((x) => x.matchId)).size > 1)).toBe(true)
})

test('the Admin log runs to two pages, with every kind of action and more than one Admin', async () => {
  const server = createDemoServer()
  const first = (await call<AdminLogPage>(server, 'GET', '/admin/log?page=1')).body
  const second = (await call<AdminLogPage>(server, 'GET', '/admin/log?page=2')).body
  expect(first.entries).toHaveLength(50)
  expect(first.hasMore).toBe(true)
  expect(second.entries.length).toBeGreaterThan(0)
  expect(second.entries[0].id).toBeLessThan(first.entries[49].id)
  const all = [...first.entries, ...second.entries]
  const kinds = new Set(all.map((e) => e.action))
  const every = ['ruling', 'claim', 'release_claim', 'take_over_claim', 'void_match', 'close_help_request', 'appoint_admin', 'remove_admin', 'step_down', 'auto_confirm']
  for (const kind of every) expect(kinds, kind).toContain(kind)
  expect(new Set(all.filter((e) => e.actor).map((e) => e.actor!.id)).size).toBeGreaterThanOrEqual(4)
  expect(all.some((e) => e.actor === null)).toBe(true)
  // Every row about a case points at one the demo has.
  for (const e of all.filter((x) => ['claim', 'ruling', 'release_claim', 'take_over_claim'].includes(x.action) && !x.details.helpRequestId)) {
    expect(e.hasCase, `log row ${e.id}`).toBe(true)
  }
  // hasCase says whether the match's case page opens.
  for (const e of all.filter((x) => x.matchId !== null)) {
    expect((await server.fetch('GET', `/admin/disputes/${e.matchId}`)).status, `log row ${e.id}`).toBe(e.hasCase ? 200 : 404)
  }
  expect(all.some((e) => e.matchId !== null && !e.hasCase)).toBe(true)
})

test('the demo log refuses an actor that is not a player ID or system', async () => {
  const server = createDemoServer()
  for (const actor of ['kefka', '-1', '%C2%B2', '9'.repeat(30)]) {
    const res = await call(server, 'GET', `/admin/log?actor=${actor}`)
    expect(res, actor).toMatchObject({ status: 400, body: { error: 'validation', fields: { actor: expect.any(String) } } })
  }
  expect((await call(server, 'GET', '/admin/log?actor=system')).status).toBe(200)
  expect((await call(server, 'GET', '/admin/log?actor=2')).status).toBe(200)
})

test('nobody acts as an Admin outside their time in the role', async () => {
  const server = createDemoServer()
  const pages = await Promise.all([1, 2].map((n) => call<AdminLogPage>(server, 'GET', `/admin/log?page=${n}`)))
  const entries = pages.flatMap((p) => p.body.entries).sort((x, y) => x.id - y.id)
  const serving = new Set<number>()
  for (const e of entries) {
    if (e.action === 'appoint_admin') serving.add(e.target!.id)
    else if (e.action === 'remove_admin' || e.action === 'step_down') serving.delete(e.target!.id)
    else if (e.actor && e.actor.displayName !== 'The Master') expect(serving.has(e.actor.id), `log row ${e.id}: ${e.action} by ${e.actor.displayName}`).toBe(true)
  }
})

test('the Admins tab lists three Admins, finds sample players, and appoints and removes', async () => {
  const server = createDemoServer()
  const admins = (await call<{ admins: AdminInfo[] }>(server, 'GET', '/admin/admins')).body.admins
  expect(admins.map((a) => a.displayName)).toEqual(['Rook', 'Vespera', 'Tallis Grey'])

  const found = (await call<{ players: PlayerResult[] }>(server, 'GET', '/admin/players?q=ka')).body.players
  const kaito = found.find((p) => p.displayName === 'Kaito Ren')!
  expect(kaito.role).toBe('player')

  expect((await call(server, 'POST', '/admin/admins', { userId: kaito.id })).status).toBe(400)
  const appointed = await call<{ admins: AdminInfo[] }>(server, 'POST', '/admin/admins', { userId: kaito.id, reason: 'Runs the JP weeklies.' })
  expect(appointed.status).toBe(201)
  expect(appointed.body.admins.map((a) => a.displayName)).toContain('Kaito Ren')
  expect(await lastLog(server)).toMatchObject({ action: 'appoint_admin', target: { displayName: 'Kaito Ren' } })
  expect((await call(server, 'POST', '/admin/admins', { userId: kaito.id, reason: 'again' })).body).toMatchObject({ error: 'already_admin' })

  // Removing Rook releases their Claim on a case.
  const removed = await call<{ admins: AdminInfo[] }>(server, 'POST', '/admin/admins/2/remove', { reason: 'Inactive.' })
  expect(removed.body.admins.map((a) => a.displayName)).not.toContain('Rook')
  const cases = (await call<{ cases: CaseListRow[] }>(server, 'GET', '/admin/cases')).body.cases
  expect(cases.some((c) => c.claim?.by.displayName === 'Rook')).toBe(false)
  expect(await lastLog(server)).toMatchObject({ action: 'release_claim', details: { automatic: true } })

  // The Master can't step down.
  expect(await call(server, 'POST', '/admin/step-down', { reason: 'tired' })).toMatchObject({ status: 403, body: { error: 'forbidden' } })
})

test("Match details opens the visitor's own sample matches, and no one else's", async () => {
  const server = createDemoServer()
  const own = await call<Match>(server, 'GET', '/matches/1001')
  expect(own.status).toBe(200)
  expect(own.body).toMatchObject({ status: 'completed', you: { displayName: 'The Master' }, winner: 'you' })
  expect(own.body.games.length).toBe(3)
  expect(own.body.messages.some((m) => m.from === 'opponent')).toBe(true)
  expect((await call(server, 'GET', '/matches/2001')).status).toBe(404)
})

test('times are relative to when the demo loads', async () => {
  const now = Date.parse('2031-03-04T05:06:07Z')
  const list = (await call<{ cases: CaseListRow[] }>(createDemoServer(now), 'GET', '/admin/cases')).body.cases
  const ages = list.map((c) => (now - Date.parse(c.kind === 'help' ? c.askedAt : c.disputedAt!)) / 60_000)
  expect(Math.min(...ages)).toBeGreaterThanOrEqual(1)
  expect(Math.min(...ages)).toBeLessThan(30)
  expect(Math.max(...ages)).toBeLessThanOrEqual(3 * 24 * 60)
})

test('the sample players are invented, with placeholder Discord IDs and no outside images', async () => {
  const players = (await call<{ players: PlayerResult[] }>(createDemoServer(), 'GET', '/admin/players?q=e')).body.players
  expect(players.length).toBeGreaterThan(10)
  for (const p of players) {
    expect(p.discordId).toMatch(/^1000000000000000\d\d$/)
    expect(p.avatarUrl).toBe('')
  }
})

test('a reported result nobody answered confirms itself at its deadline, as the server worker does', async () => {
  // Loaded 3 hours ago, so match 3002 (reported 90 minutes before load) is past its 2-hour window.
  const server = createDemoServer(Date.now() - 3 * 60 * 60_000)
  const help = (await call<HelpRequestCase>(server, 'GET', '/admin/help-requests/3')).body
  expect(help.match).toMatchObject({ status: 'completed', canVoid: false })
  expect(await lastLog(server)).toMatchObject({ action: 'auto_confirm', matchId: 3002, actor: null })
  expect(await call(server, 'POST', '/admin/matches/3002/void', { reason: 'x' })).toMatchObject({ status: 409, body: { error: 'bad_status' } })

  // Inside the window, Void is still on offer.
  expect((await call<HelpRequestCase>(createDemoServer(), 'GET', '/admin/help-requests/3')).body.match.canVoid).toBe(true)
})

test('an auto-confirmed result confirmed 2 hours after its last game was reported', async () => {
  // Help request 4 is about match 1006, which confirmed itself; its page shows the match chat.
  const server = createDemoServer()
  const { match } = (await call<HelpRequestCase>(server, 'GET', '/admin/help-requests/4')).body
  const at = (prefix: string) => Date.parse(match.messages.filter((m) => m.from === null && m.text.startsWith(prefix)).at(-1)!.at)
  const confirmedAt = at('Result confirmed automatically')
  // The worker ticks every few seconds, so the result confirms at its deadline: 2 hours after the last game.
  expect(confirmedAt - at('Game ')).toBe(2 * 60 * 60_000)
  const log = (await call<AdminLogPage>(server, 'GET', '/admin/log?page=1')).body.entries
  expect(Date.parse(log.find((e) => e.action === 'auto_confirm' && e.matchId === 1006)!.at)).toBe(confirmedAt)
})

test('routes the demo has not built are a 404 signed in or out', async () => {
  const server = createDemoServer()
  expect((await call(server, 'GET', '/admin/not-built')).status).toBe(404)
  await call(server, 'POST', '/auth/logout')
  expect((await call(server, 'GET', '/admin/not-built')).status).toBe(404)
  expect((await call(server, 'GET', '/admin/cases')).status).toBe(401)
})
