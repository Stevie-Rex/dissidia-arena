import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import type { Role } from '../src/lib/api'
import { mockApi } from './mock'

const json = (body: unknown, status = 200) => ({ status, contentType: 'application/json', body: JSON.stringify(body) })
const nav = (page: Page) => page.getByRole('navigation', { name: 'Main' })

const ashe = { id: 7, discordId: '7', username: 'ashe', displayName: 'Ashe', avatarUrl: '', role: 'player' }
const kefka = { id: 8, discordId: '8', username: 'kefka', displayName: 'Kefka', avatarUrl: '', role: 'admin', since: '2026-11-01T10:00:00Z' }

const LOG = {
  entries: [
    { id: 2, actor: { id: 1, displayName: 'Tester' }, action: 'appoint_admin', matchId: null, hasCase: false, target: { id: 8, displayName: 'Kefka' },
      reason: 'Runs the NT community', details: {}, at: '2026-11-21T12:00:00Z' },
    { id: 1, actor: null, action: 'auto_confirm', matchId: 42, hasCase: false, target: { id: 2, displayName: 'Rival' },
      reason: "The opponent didn't confirm or dispute within 2 hours.", details: {}, at: '2026-11-21T11:00:00Z' },
    { id: 0, actor: null, action: 'purge_screenshots', matchId: 30, hasCase: true, target: null,
      reason: 'Deleted 2 dispute screenshots, 90 days after the final Ruling.', details: { count: 2 }, at: '2026-11-20T11:00:00Z' },
  ],
  page: 1,
  hasMore: true,
}

/** The query of each Admin log request since the last signedInAs. */
let logQueries: Record<string, string>[] = []

/** Signed in with this role; records what the admin pages send. */
async function signedInAs(page: Page, role: Role) {
  await mockApi(page, { wins: 0, role })
  const sent: { method: string; path: string; body: unknown }[] = []
  logQueries = []
  let admins = [kefka]
  await page.route('**/api/admin/**', (r) => {
    const req = r.request()
    const url = new URL(req.url())
    const path = url.pathname
    if (req.method() !== 'GET') sent.push({ method: req.method(), path, body: req.postDataJSON() })
    if (path === '/api/admin/log') {
      // Filters like the server's: by action, and by actor ID or "system".
      const q = Object.fromEntries(url.searchParams)
      logQueries.push(q)
      const entries = LOG.entries.filter(
        (e) => (!q.action || e.action === q.action) && (!q.actor || String(e.actor?.id ?? 'system') === q.actor),
      )
      const filtered = q.action || q.actor
      return r.fulfill(json({ entries, page: Number(q.page), hasMore: !filtered && q.page === '1' }))
    }
    if (path === '/api/admin/admins' && req.method() === 'POST') {
      admins = [...admins, { ...ashe, role: 'admin', since: '2026-11-21T12:00:00Z' }]
      return r.fulfill(json({ admins }, 201))
    }
    if (path === '/api/admin/admins') return r.fulfill(json({ admins }))
    if (path.startsWith('/api/admin/admins/')) {
      admins = admins.filter((a) => `/api/admin/admins/${a.id}/remove` !== path)
      return r.fulfill(json({ admins }))
    }
    if (path === '/api/admin/players') return r.fulfill(json({ players: [ashe, kefka] }))
    if (path === '/api/admin/step-down') return r.fulfill(json({ id: 1, displayName: 'Tester', role: 'player', onboarded: true, games: ['012', 'nt'], gameIds: {}, region: 'EU', rankedWins: 0 }))
    return r.fulfill(json({ error: 'not_found' }, 404))
  })
  return sent
}

test('the sidebar shows Admin to Admins and the Master, and Admins to the Master only', async ({ page }) => {
  for (const [role, admin, master] of [['player', 0, 0], ['admin', 1, 0], ['master', 1, 1]] as const) {
    await signedInAs(page, role)
    await page.goto('/rewards')
    await expect(nav(page).getByRole('link', { name: 'Rewards' })).toBeVisible()
    await expect(nav(page).getByRole('link', { name: 'Admin', exact: true })).toHaveCount(admin)
    await expect(nav(page).getByRole('link', { name: 'Cases', exact: true })).toHaveCount(admin)
    await expect(nav(page).getByRole('link', { name: 'Admin log', exact: true })).toHaveCount(admin)
    await expect(nav(page).getByRole('link', { name: 'Admins', exact: true })).toHaveCount(master)
    await page.unrouteAll()
  }
  await signedInAs(page, 'master')
  await page.goto('/rewards')
  await nav(page).getByRole('link', { name: 'Admins', exact: true }).click()
  await expect(page).toHaveURL(/\/admin\/admins$/) // changed: the Admins tab replaced the Master panel page
  await expect(nav(page).getByRole('link', { name: 'Admins', exact: true })).toHaveAttribute('aria-current', 'page')
  await nav(page).getByRole('link', { name: 'Admin log', exact: true }).click()
  await expect(page).toHaveURL(/\/admin\/log$/)
  await expect(nav(page).getByRole('link', { name: 'Admin log', exact: true })).toHaveAttribute('aria-current', 'page')
})

test('the Classic command menu lists Admin for Admins and the Master, and no Master panel', async ({ page }) => {
  // changed: the Master panel command is gone; the Master reaches the Admins tab through Admin
  for (const [role, admin] of [['player', 0], ['admin', 1], ['master', 1]] as const) {
    await mockApi(page, { wins: 10, role, prefs: { interface: 'classic' } })
    await page.goto('/rewards')
    await expect(nav(page).getByRole('button', { name: 'Rewards' })).toBeVisible()
    await expect(nav(page).getByRole('button', { name: 'Admin', exact: true })).toHaveCount(admin)
    await expect(nav(page).getByRole('button', { name: 'Master panel' })).toHaveCount(0)
    await page.unrouteAll()
  }
})

test('Admins read the Admin log, page by page', async ({ page }) => {
  await signedInAs(page, 'admin')
  await page.goto('/admin/log')
  const entries = page.getByRole('region', { name: 'Admin log entries' })
  await expect(entries.getByRole('listitem')).toHaveCount(3)
  // changed: compact rows with the actor, an action badge and a link to the target, in place of a sentence
  const [appoint, confirm, purge] = [0, 1, 2].map((i) => entries.getByRole('listitem').nth(i))
  await expect(appoint).toContainText('Tester')
  await expect(appoint).toContainText('Appoint')
  await expect(appoint.getByRole('link', { name: 'Kefka' })).toHaveAttribute('href', '/players/8')
  await expect(appoint).toContainText('Runs the NT community')
  await expect(confirm).toContainText('System')
  await expect(confirm).toContainText('Auto-confirm')
  await expect(confirm).toContainText('Match #42')
  await expect(confirm.getByRole('link', { name: 'Match #42' })).toHaveCount(0) // never disputed, so no case page
  await expect(purge.getByRole('link', { name: 'Match #30' })).toHaveAttribute('href', '/admin/cases/30')
  await expect(purge.getByRole('link')).toHaveCount(1) // no target player
  expect((await new AxeBuilder({ page }).include('main').analyze()).violations).toEqual([])

  await page.getByRole('button', { name: 'Older' }).click()
  await expect(page.getByText('Page 2')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Older' })).toBeDisabled()
})

test('Admins filter the Admin log by action and by Admin, on the server', async ({ page }) => {
  await signedInAs(page, 'admin')
  await page.goto('/admin/log')
  const entries = page.getByRole('region', { name: 'Admin log entries' }).getByRole('listitem')
  await expect(entries).toHaveCount(3)
  await page.getByRole('button', { name: 'Older' }).click()
  await expect(page.getByText('Page 2')).toBeVisible()

  const action = page.getByLabel('Action')
  const actor = page.getByLabel('Admin', { exact: true })
  // The Admin filter offers the actors seen so far, plus System; listing every Admin is Master-only.
  await expect(actor.getByRole('option')).toHaveText(['All Admins', 'System', 'Tester'])

  await action.selectOption({ label: 'Auto-confirm' })
  await expect(entries).toHaveCount(1)
  await expect(entries.first()).toContainText('Match #42')
  expect(logQueries.at(-1)).toEqual({ page: '1', action: 'auto_confirm' }) // a new filter starts at page 1

  await actor.selectOption({ label: 'Tester' })
  await expect(page.getByText('No log entries match these filters.')).toBeVisible()
  expect(logQueries.at(-1)).toEqual({ page: '1', action: 'auto_confirm', actor: '1' })
  await expect(actor.getByRole('option')).toHaveText(['All Admins', 'System', 'Tester']) // still offered with no rows

  await action.selectOption({ label: 'All actions' })
  await expect(entries).toHaveCount(1)
  await expect(entries.first()).toContainText('Appoint')
  expect(logQueries.at(-1)).toEqual({ page: '1', actor: '1' })

  await actor.selectOption({ label: 'System' })
  await expect(entries).toHaveCount(2)
  expect(logQueries.at(-1)).toEqual({ page: '1', actor: 'system' })
  expect((await new AxeBuilder({ page }).include('main').analyze()).violations).toEqual([])

  await page.reload() // the filters live in the address, so they survive a reload and the back button
  await expect(actor).toHaveValue('system')
  await expect(entries).toHaveCount(2)
})

test('the Admin log pages wait for the entries of the chosen filters', async ({ page }) => {
  await signedInAs(page, 'admin')
  let answer = () => {}
  const held = new Promise<void>((resolve) => (answer = resolve))
  await page.route('**/api/admin/log?*action=*', async (r) => {
    await held
    await r.fallback()
  })
  await page.goto('/admin/log')
  const older = page.getByRole('button', { name: 'Older' })
  await expect(older).toBeEnabled()

  await page.getByLabel('Action').selectOption({ label: 'Auto-confirm' })
  await expect(older).toBeDisabled() // the rows on show are still the unfiltered ones
  answer()
  await expect(older).toHaveCount(0) // one page of matches
})

test('the Admin log stays readable at phone width', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 })
  await signedInAs(page, 'admin')
  await page.goto('/admin/log')
  const first = page.getByRole('region', { name: 'Admin log entries' }).getByRole('listitem').first()
  await expect(first.getByRole('link', { name: 'Kefka' })).toBeVisible()
  await expect(first.getByText('Runs the NT community')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375) // no sideways scrolling
  expect((await new AxeBuilder({ page }).include('main').analyze()).violations).toEqual([])
})

test('an Admin steps down with a reason and loses the Admin link', async ({ page }) => {
  const sent = await signedInAs(page, 'admin')
  await page.goto('/admin/log')
  const stepDown = page.getByRole('region', { name: 'Step down' })
  await stepDown.getByRole('button', { name: 'Step down' }).click()
  await expect(stepDown.getByRole('alert')).toHaveText('Say why you are stepping down.')
  expect(sent).toEqual([])

  await stepDown.getByLabel('Why are you stepping down?').fill('Taking a break')
  await stepDown.getByRole('button', { name: 'Step down' }).click()
  await expect(page).toHaveURL(/\/$/)
  expect(sent).toEqual([{ method: 'POST', path: '/api/admin/step-down', body: { reason: 'Taking a break' } }])
  await expect(nav(page).getByRole('link', { name: 'Admin', exact: true })).toHaveCount(0)
})

test('the Master does not see a step-down form', async ({ page }) => {
  await signedInAs(page, 'master')
  await page.goto('/admin/log')
  await expect(page.getByRole('region', { name: 'Admin log entries' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Step down' })).toHaveCount(0)
})

test('the Master appoints and removes Admins, each with a reason', async ({ page }) => {
  const sent = await signedInAs(page, 'master')
  await page.goto('/admin/admins') // changed: the Admins tab replaced the Master panel page
  const admins = page.getByRole('region', { name: 'Current Admins' }) // changed: the panel header took the page title, so the list names itself
  await expect(admins.getByText('Kefka', { exact: true })).toBeVisible()
  const search = await page.getByRole('search').boundingBox()
  expect(search!.y).toBeLessThan((await admins.boundingBox())!.y) // the appoint search sits above the list
  expect((await new AxeBuilder({ page }).include('main').analyze()).violations).toEqual([])

  await page.getByLabel('Search players by Discord name').fill('a')
  await page.getByRole('button', { name: 'Search' }).click()
  const results = page.getByRole('list', { name: 'Search results' })
  await expect(results.getByRole('listitem').nth(1)).toContainText('Already an Admin')

  await results.getByRole('button', { name: 'Appoint Ashe' }).click()
  const form = page.getByRole('form', { name: 'Appoint Ashe' })
  await form.getByRole('button', { name: 'Appoint Ashe' }).click()
  await expect(form.getByRole('alert')).toContainText('Give a reason')
  expect((await new AxeBuilder({ page }).include('main').analyze()).violations).toEqual([])
  await form.getByLabel('Why are you appointing Ashe?').fill('Trusted 012 regular')
  await form.getByRole('button', { name: 'Appoint Ashe' }).click()
  await expect(admins.getByText('Ashe', { exact: true })).toBeVisible()
  await expect(results.getByRole('listitem').first()).toContainText('Already an Admin')

  await admins.getByRole('button', { name: 'Remove Kefka' }).click()
  await page.getByLabel('Why are you removing Kefka?').fill('Inactive')
  await page.getByRole('form', { name: 'Remove Kefka' }).getByRole('button', { name: 'Remove Kefka' }).click()
  await expect(admins.getByText('Kefka', { exact: true })).toHaveCount(0)

  expect(sent).toEqual([
    { method: 'POST', path: '/api/admin/admins', body: { userId: 7, reason: 'Trusted 012 regular' } },
    { method: 'POST', path: '/api/admin/admins/8/remove', body: { reason: 'Inactive' } },
  ])
})

test('players and Admins see "Not available" on pages that are not theirs', async ({ page }) => {
  await signedInAs(page, 'player')
  await page.goto('/admin')
  await expect(page.getByRole('heading', { name: 'Not available' })).toBeVisible()
  await expect(page.getByText('This page is only for Admins.')).toBeVisible()
  await page.unrouteAll()

  await signedInAs(page, 'admin')
  await page.goto('/admin/admins') // changed: the Admins tab replaced the Master panel page
  await expect(page.getByText('This page is only for the Master.')).toBeVisible()
})

test('the Admin panel shows the Admins tab to the Master only, and /master leads to it', async ({ page }) => {
  for (const [role, count] of [['admin', 0], ['master', 1]] as const) {
    await signedInAs(page, role)
    await page.goto('/admin/log')
    const tabs = page.getByRole('navigation', { name: 'Admin area' })
    await expect(tabs.getByRole('link', { name: 'Log', exact: true })).toHaveAttribute('aria-current', 'page')
    await expect(tabs.getByRole('link', { name: 'Admins', exact: true })).toHaveCount(count)
    await page.unrouteAll()
  }
  await signedInAs(page, 'master')
  await page.goto('/master')
  await expect(page).toHaveURL(/\/admin\/admins$/)
  const adminTabs = page.getByRole('navigation', { name: 'Admin area' })
  await expect(adminTabs.getByRole('link', { name: 'Admins', exact: true })).toHaveAttribute('aria-current', 'page')
  expect((await new AxeBuilder({ page }).include('main').analyze()).violations).toEqual([])
})
