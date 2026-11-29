import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import type { Role } from '../src/lib/api'
import { inInterface, mockApi } from './mock'

// Seen from the signed-in tester (id 1), whose opponent (id 2) has stopped answering.
const json = (body: unknown, status = 200) => ({ status, contentType: 'application/json', body: JSON.stringify(body) })
const player = (id: number, displayName: string) => ({ id, displayName, avatarUrl: '', region: 'EU', gameId: `id${id}`, accepted: true })

function activeMatch(overrides: Record<string, unknown> = {}) {
  return {
    id: 42, game: 'nt', mode: '1v1', bestOf: 3, platform: 'PS4', region: 'EU', status: 'active',
    acceptDeadline: '2026-11-21T10:00:00Z', createdAt: '2026-11-21T10:00:00Z', finishedAt: null, confirmDeadline: null,
    replayDeadline: null, host: 'you', you: player(1, 'Tester'), opponent: player(2, 'Rival'), winsNeeded: 2,
    score: { you: 0, opponent: 0 }, games: [], winner: null, reportedBy: null, endedBy: null, dispute: null,
    rewardsUnlocked: [], messages: [], canAskAdmin: true, helpRequest: null,
    ...overrides,
  }
}

/** The match room with this match current, recording what the page sends. */
async function inRoom(page: Page, match: Record<string, unknown>, askStatus = 201) {
  await mockApi(page, { wins: 0 })
  const sent: { path: string; body: unknown }[] = []
  let current = match
  await page.route('**/api/queue', (r) => r.fulfill(json({ queue: null, match: current, searching: { '012': 0, nt: 0 }, disputes: [] })))
  await page.route('**/api/matches/42**', (r) => {
    const req = r.request()
    if (req.method() === 'POST') {
      sent.push({ path: new URL(req.url()).pathname, body: req.postDataJSON() })
      if (askStatus !== 201)
        return r.fulfill(json({ error: 'help_unavailable', message: 'You can only ask about open or recent matches.' }, askStatus))
      current = { ...current, canAskAdmin: false, helpRequest: { id: 5, message: req.postDataJSON().message, at: '2026-11-21T11:00:00Z' } }
    }
    return r.fulfill(json(current))
  })
  await page.goto('/match/live')
  return sent
}

test('a player asks an Admin about their match, and sees that it was sent', async ({ page }) => {
  const sent = await inRoom(page, activeMatch())
  await page.getByRole('button', { name: 'Ask an Admin' }).click()

  const form = page.getByRole('form', { name: 'Ask an Admin' })
  await form.getByRole('button', { name: 'Send to the Admins' }).click()
  await expect(form.getByRole('alert')).toHaveText('Say what you need help with.')
  expect(sent).toEqual([])
  expect((await new AxeBuilder({ page }).include('form[aria-label="Ask an Admin"]').analyze()).violations).toEqual([])

  await form.getByLabel('What do you need help with?').fill('  Rival left and is not answering.  ')
  await form.getByRole('button', { name: 'Send to the Admins' }).click()

  const done = page.getByRole('region', { name: 'Help request' })
  await expect(done).toContainText('An Admin will look at this match.')
  await expect(done).toContainText('Rival left and is not answering.')
  expect(sent).toEqual([{ path: '/api/matches/42/help', body: { message: 'Rival left and is not answering.' } }])
  await expect(page.getByRole('button', { name: 'Ask an Admin' })).toHaveCount(0)
  expect((await new AxeBuilder({ page }).include('[aria-label="Help request"]').analyze()).violations).toEqual([])
})

test('there is no Ask an Admin button when the server says the match is out of reach', async ({ page }) => {
  await inRoom(page, activeMatch({ status: 'disputed', canAskAdmin: false }))
  await expect(page.getByRole('button', { name: 'Ask an Admin' })).toHaveCount(0)
})

test('a refused request shows the reason and keeps the form open', async ({ page }) => {
  await inRoom(page, activeMatch(), 409)
  await page.getByRole('button', { name: 'Ask an Admin' }).click()
  await page.getByLabel('What do you need help with?').fill('Help please')
  await page.getByRole('button', { name: 'Send to the Admins' }).click()
  await expect(page.getByText('You can only ask about open or recent matches.')).toBeVisible()
  await expect(page.getByRole('form', { name: 'Ask an Admin' })).toBeVisible()
})

// ---------------------------------------------------------------- the Admins' side

const ref = (id: number, displayName: string) => ({ id, displayName })
const asked = {
  kind: 'help', helpRequestId: 5, matchId: 42, game: 'nt', platform: 'PS4', players: ['Tester', 'Rival'],
  message: 'Rival left and is not answering.', askedBy: ref(1, 'Tester'), askedAt: '2026-11-21T11:00:00Z', claim: null,
}

const said = (helpRequestId: number, text: string, current = false) => ({ helpRequestId, text, at: '2026-11-21T11:00:00Z', current })
const filed = (helpRequestId: number, matchId: number, game: string, closedAt: string | null = null) =>
  ({ helpRequestId, matchId, game, at: '2026-11-21T11:00:00Z', closedAt })

function helpPage(overrides: Record<string, unknown> = {}) {
  return {
    ...asked, closed: null, playedIn: false, canAct: false,
    statements: { 1: [said(5, 'Rival left and is not answering.', true)], 2: [] },
    screenshots: {},
    records: { 1: { asked: 1, open: 1, requests: [filed(5, 42, 'nt')] }, 2: { asked: 0, open: 0, requests: [] } },
    match: {
      id: 42, status: 'active', players: [
        { id: 1, displayName: 'Tester', avatarUrl: '', region: 'EU', gameId: 'id1' },
        { id: 2, displayName: 'Rival', avatarUrl: '', region: 'EU', gameId: 'id2' },
      ],
      score: [0, 0], winsNeeded: 2, winner: null, games: [], createdAt: '2026-11-21T10:00:00Z', finishedAt: null, canVoid: true,
      messages: [{ id: 1, from: 2, text: 'brb', at: '2026-11-21T10:30:00Z' }],
    },
    ...overrides,
  }
}

async function asAdmin(page: Page, role: Role, start: Record<string, unknown>) {
  await mockApi(page, { wins: 0, role })
  const sent: { path: string; body: unknown }[] = []
  let current = start
  await page.route('**/api/admin/**', (r) => {
    const req = r.request()
    const path = new URL(req.url()).pathname
    if (path === '/api/admin/cases') return r.fulfill(json({ cases: [{ ...current, claim: current.claim }] }))
    if (req.method() === 'POST') {
      sent.push({ path, body: req.postDataJSON() })
      if (path.endsWith('/claim')) current = { ...current, claim: { by: ref(9, 'Admin'), at: new Date().toISOString(), byYou: true }, canAct: true }
      if (path.endsWith('/close'))
        current = { ...current, canAct: false, claim: null, closed: { by: ref(9, 'Admin'), at: '2026-11-21T12:00:00Z', reason: req.postDataJSON().reason } }
      if (path.endsWith('/void')) current = { ...current, match: { ...(current.match as object), status: 'voided', canVoid: false } }
    }
    return r.fulfill(json(current))
  })
  return sent
}

test('Help requests sit in the case list and open their own page', async ({ page }) => {
  await asAdmin(page, 'admin', helpPage())
  await page.goto('/admin')
  const link = page.getByRole('region', { name: 'Open cases' }).getByRole('link', { name: 'Match #42', exact: true }) // changed: the case list is a table
  await expect(link).toBeVisible()
  await expect(page.getByText('Rival left and is not answering.')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Open cases' }).locator('tbody tr')).toContainText('Unclaimed') // changed: Unclaimed is also a filter chip
  expect((await new AxeBuilder({ page }).include('main').analyze()).violations).toEqual([])
  await link.click()
  await expect(page).toHaveURL(/\/admin\/help-requests\/5$/)
})

test('an Admin claims a Help request, Voids its stuck match, and closes it with a reason', async ({ page }) => {
  const sent = await asAdmin(page, 'admin', helpPage())
  await page.goto('/admin/help-requests/5')
  await expect(page.getByRole('button', { name: 'Close request' })).toBeDisabled() // changed: the form stays beside the evidence, greyed out until the Claim

  await page.getByRole('button', { name: 'Claim', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Request status' })).toContainText('You hold the Claim on this request.')

  await page.getByRole('button', { name: 'Void match' }).click()
  await expect(page.getByRole('alert')).toHaveText('Give a reason.')
  await page.getByLabel('Reason (goes in the Admin log)').fill('Rival never came back.')
  await page.getByRole('button', { name: 'Void match' }).click()
  await expect(page.getByRole('region', { name: 'Match', exact: true })).toContainText('Voided')
  await expect(page.getByRole('region', { name: 'Request status' })).toContainText('match Voided')
  await expect(page.getByRole('button', { name: 'Void match' })).toHaveCount(0)

  await page.getByLabel(/^Reason \(pass it to the Master/).fill('Voided it. Passing the no-show to the Master.')
  await page.getByRole('button', { name: 'Close request' }).click()
  await expect(page.getByRole('region', { name: 'Request status' })).toContainText('Passing the no-show to the Master.')

  expect(sent).toEqual([
    { path: '/api/admin/help-requests/5/claim', body: null },
    { path: '/api/admin/matches/42/void', body: { reason: 'Rival never came back.' } },
    { path: '/api/admin/help-requests/5/close', body: { reason: 'Voided it. Passing the no-show to the Master.' } },
  ])
  expect((await new AxeBuilder({ page }).include('main').analyze()).violations).toEqual([])
})

test('an Admin who played in the match is told so and cannot Claim', async ({ page }) => {
  await asAdmin(page, 'admin', helpPage({ playedIn: true, match: { ...helpPage().match, canVoid: false } }))
  await page.goto('/admin/help-requests/5')
  await expect(page.getByRole('region', { name: 'Request status' })).toContainText('You played in this match.')
  for (const name of ['Claim', 'Void match', 'Close request']) await expect(page.getByRole('button', { name })).toHaveCount(0)
})

const holding = { claim: { by: ref(9, 'Admin'), at: '2026-11-21T11:30:00Z', byYou: true }, canAct: true }
const closeReason = (page: Page) => page.getByLabel(/^Reason \(pass it to the Master/)
const voidReason = (page: Page) => page.getByLabel('Reason (goes in the Admin log)')

test('close and Void drafts survive a reload, each gone once its own action succeeds', async ({ page }) => {
  await asAdmin(page, 'admin', helpPage(holding))
  await page.goto('/admin/help-requests/5')
  await closeReason(page).fill('Passing the no-show to the Master.')
  await voidReason(page).fill('Rival never came back.')
  await page.reload()
  await expect(closeReason(page)).toHaveValue('Passing the no-show to the Master.')
  await expect(voidReason(page)).toHaveValue('Rival never came back.')

  await page.getByRole('button', { name: 'Void match' }).click()
  await expect(page.getByRole('region', { name: 'Match', exact: true })).toContainText('Voided')
  await expect(closeReason(page)).toHaveValue('Passing the no-show to the Master.') // the other draft stays
  await page.getByRole('button', { name: 'Close request' }).click()
  await expect(page.getByRole('region', { name: 'Request status' })).toContainText('Closed')

  // Serve the request open again, with a match that can be Voided: both forms must start empty.
  await page.route('**/api/admin/help-requests/5', (r) => r.fulfill(json(helpPage(holding))))
  await page.reload()
  await expect(closeReason(page)).toHaveValue('')
  await expect(voidReason(page)).toHaveValue('')
})

test('a failed action keeps the draft', async ({ page }) => {
  await asAdmin(page, 'admin', helpPage(holding))
  await page.route('**/api/admin/help-requests/5/close', (r) =>
    r.fulfill(json({ error: 'already_closed', message: 'this Help request is already closed' }, 409)),
  )
  await page.goto('/admin/help-requests/5')
  await closeReason(page).fill('Passing the no-show to the Master.')
  await page.getByRole('button', { name: 'Close request' }).click()
  await expect(page.getByRole('alert')).toContainText('already closed')
  await page.reload()
  await expect(closeReason(page)).toHaveValue('Passing the no-show to the Master.')
})

test('a Help request reads in order, with the close and Void forms beside it', async ({ page }) => {
  await asAdmin(page, 'admin', helpPage())
  await page.goto('/admin/help-requests/5')
  const summary = page.getByRole('region', { name: 'Request status' })
  for (const text of ['Help', 'NT · PS4', 'Tester vs Rival', 'Help requested', 'Unclaimed']) await expect(summary).toContainText(text)
  await expect(page.getByRole('main').getByRole('heading', { level: 2 })).toHaveText([
    /Help request: Match #42.*Tester vs Rival/, 'Match', 'Statements', 'Screenshots', 'Match chat', 'Help request records',
    'Close or void',
  ])
  const side = page.getByRole('region', { name: 'Close or void' })
  await expect(side).toContainText('Claim this request to close it.')
  await expect(closeReason(page)).toBeDisabled()
  await expect(voidReason(page)).toBeEnabled() // a Void never needed the Claim
  expect((await new AxeBuilder({ page }).include('main').analyze()).violations).toEqual([])
})

// A tiny picture for the Screenshot thumbnails.
const PICTURE = 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90"><rect width="160" height="90"/></svg>'
const shot = (id: number, removed = false) => ({ id, url: removed ? null : PICTURE, at: '2026-11-20T10:00:00Z', round: 0, removed })

/** A Help request whose page has something in every section: both players have asked, here and elsewhere. */
function fullHelpPage(overrides: Record<string, unknown> = {}) {
  return helpPage({
    statements: {
      1: [said(3, 'The room never opened.'), said(5, 'Rival left and is not answering.', true)],
      2: [said(4, 'My connection dropped, I am still here.')],
    },
    screenshots: { 1: [shot(1), shot(2, true)], 2: [shot(3)] },
    records: {
      1: { asked: 3, open: 1, requests: [filed(5, 42, 'nt'), filed(3, 42, 'nt', '2026-11-20T12:00:00Z'), filed(1, 17, '012', '2026-11-01T12:00:00Z')] },
      2: { asked: 1, open: 0, requests: [filed(4, 42, 'nt', '2026-11-21T11:30:00Z')] },
    },
    ...overrides,
  })
}

const section = (page: Page, name: string) => page.getByRole('region', { name, exact: true })
const axe = async (page: Page) => expect((await new AxeBuilder({ page }).include('main').analyze()).violations).toEqual([])

for (const ui of ['rift', 'classic'] as const) {
  const open = async (page: Page, start: Record<string, unknown>) => {
    await asAdmin(page, 'admin', start)
    await inInterface(page, ui)
    await page.goto('/admin/help-requests/5')
    await expect(page.locator('html')).toHaveAttribute('data-interface', ui)
  }

  test(`Statements show what both players said, marking this request (${ui})`, async ({ page }) => {
    await open(page, fullHelpPage())
    const statements = section(page, 'Statements')
    await expect(statements.getByRole('heading', { level: 3 })).toHaveText(['Tester', 'Rival'])
    await expect(statements.getByRole('listitem')).toHaveText([
      /The room never opened\./,
      /Rival left and is not answering\..*This request/,
      /My connection dropped, I am still here\./,
    ])
    await expect(statements.getByText('This request')).toHaveCount(1)
    await axe(page)
  })

  test(`a player who never asked for help is said to have no statement (${ui})`, async ({ page }) => {
    await open(page, helpPage())
    await expect(section(page, 'Statements')).toContainText("Rival hasn't asked for help on this match.")
    await axe(page)
  })

  test(`Screenshots show each player's images, with a placeholder for a deleted one (${ui})`, async ({ page }) => {
    await open(page, fullHelpPage())
    const screenshots = section(page, 'Screenshots')
    await expect(screenshots.getByRole('heading', { level: 3 })).toHaveText(['Tester', 'Rival'])
    await expect(screenshots.getByRole('img', { name: 'Screenshot 1 from Tester' })).toBeVisible()
    await expect(screenshots.getByRole('img', { name: 'Screenshot 1 from Rival' })).toBeVisible()
    await expect(screenshots.getByText('Screenshot removed after 90 days')).toBeVisible()
    await expect(screenshots.getByRole('img')).toHaveCount(2)
    await axe(page)
  })

  test(`a match with no Screenshots says so (${ui})`, async ({ page }) => {
    await open(page, helpPage())
    await expect(section(page, 'Screenshots')).toContainText('No Screenshots attached.')
    await expect(section(page, 'Screenshots').getByRole('heading', { level: 3 })).toHaveCount(0)
    await axe(page)
  })

  test(`Help request records sum up each player and link to their other requests (${ui})`, async ({ page }) => {
    await open(page, fullHelpPage())
    const records = section(page, 'Help request records')
    await expect(records).toContainText('Asked for help 3 times, 1 still open.')
    await expect(records).toContainText('Asked for help 1 time.')
    const links = records.getByRole('link')
    await expect(links).toHaveText(['Match #42 · Dissidia NT · Closed', 'Match #17 · Dissidia 012 Duodecim · Closed', 'Match #42 · Dissidia NT · Closed'])
    // Every request but the one being looked at, which is 5.
    expect(await links.evaluateAll((all) => all.map((a) => a.getAttribute('href')))).toEqual([
      '/admin/help-requests/3', '/admin/help-requests/1', '/admin/help-requests/4',
    ])
    await axe(page)
  })

  test(`a player who never asked for help has an empty record (${ui})`, async ({ page }) => {
    await open(page, helpPage())
    const records = section(page, 'Help request records')
    await expect(records).toContainText('Asked for help 1 time, 1 still open.')
    await expect(records).toContainText('Has never asked for help.')
    await expect(records.getByRole('link')).toHaveCount(0)
    await axe(page)
  })
}

test('following a record opens that request', async ({ page }) => {
  await asAdmin(page, 'admin', fullHelpPage())
  await page.route('**/api/admin/help-requests/1', (r) =>
    r.fulfill(json(fullHelpPage({ helpRequestId: 1, matchId: 17, match: { ...helpPage().match, id: 17 } }))),
  )
  await page.goto('/admin/help-requests/5')
  await section(page, 'Help request records').getByRole('link', { name: /Match #17/ }).click()
  await expect(page).toHaveURL(/\/admin\/help-requests\/1$/)
  await expect(page.getByRole('heading', { name: /Help request: Match #17/ })).toBeVisible()
})

test.describe('a Help request at phone width', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  for (const ui of ['rift', 'classic'] as const) {
    test(`reads without sideways scrolling, the Close or void panel clear of the sections (${ui})`, async ({ page }) => {
      const long = 'Unbroken' + 'x'.repeat(80)
      await asAdmin(page, 'admin', fullHelpPage({ ...holding, statements: { 1: [said(5, long, true)], 2: [said(4, long)] } }))
      await inInterface(page, ui)
      await page.goto('/admin/help-requests/5')
      const last = section(page, 'Help request records')
      await expect(last).toBeVisible()
      const sideways = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      expect(await sideways()).toBe(0)
      for (const name of ['Match', 'Statements', 'Screenshots', 'Match chat', 'Help request records']) {
        const box = (await section(page, name).boundingBox())!
        expect(box.x, name).toBeGreaterThanOrEqual(0)
        expect(box.x + box.width, name).toBeLessThanOrEqual(390)
      }

      // At the end of the case the panel rests under the last section, hiding none of it.
      const panel = section(page, 'Close or void')
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
      await expect(page.getByRole('button', { name: 'Close or void' })).toBeInViewport({ ratio: 1 })
      await expect.poll(async () => {
        const records = (await last.boundingBox())!
        return records.y + records.height - (await panel.boundingBox())!.y
      }).toBeLessThanOrEqual(0)

      // Opened, it takes the lower part of the window and the page still has no sideways scroll.
      await page.getByRole('button', { name: 'Close or void' }).click()
      await expect(closeReason(page)).toBeVisible()
      expect(await sideways()).toBe(0)
      await axe(page)
    })
  }
})

test('on desktop the close and Void forms stay usable with the evidence scrolled to the bottom', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  const base = helpPage(holding)
  await asAdmin(page, 'admin', { ...base, match: { ...base.match,
    messages: Array.from({ length: 40 }, (_, i) => ({ id: i + 1, from: 2, text: `Message ${i + 1}`, at: '2026-11-21T10:30:00Z' })) },
    statements: { 1: [said(5, 'Rival left and is not answering. '.repeat(15), true)], 2: [] } })
  await page.goto('/admin/help-requests/5')
  const last = page.getByRole('region', { name: 'Help request records' })
  await expect(last).toBeVisible() // loaded, so there is something to scroll
  await expect(last).not.toBeInViewport()
  // A web font arriving late can shorten the page, which would move a window scrolled to its end.
  await page.evaluate(() => document.fonts.ready)
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  await expect(last).toBeInViewport()
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0)
  await expect(page.getByRole('region', { name: 'Close or void' })).toBeInViewport({ ratio: 1 })
  const scrolled = await page.evaluate(() => window.scrollY)
  for (const name of ['Close request', 'Void match']) {
    await page.getByRole('button', { name }).scrollIntoViewIfNeeded()
    await expect(page.getByRole('button', { name })).toBeInViewport({ ratio: 1 })
  }
  expect(await page.evaluate(() => window.scrollY)).toBe(scrolled)
})
