/**
 * The Admin side of the demo's fake server: cases, Claims, Rulings, Help requests, Voids, the Admin log and
 * the Admins. Each function follows its namesake in backend/app (cases.py, admin.py, admin_log.py,
 * lifecycle.py), with the same checks in the same order and the same error codes, so the demo refuses
 * whatever the real site refuses. They work on the sample data in place; server.ts routes requests to them.
 */
import type {
  AdminInfo,
  AdminLogEntry,
  AdminLogFilters,
  AdminLogPage,
  Case,
  CaseClaim,
  CaseListRow,
  CasePlayer,
  CaseSummary,
  DisputeRecord,
  HelpRecord,
  HelpRequestCase,
  HelpRequestSummary,
  Match,
  MatchStatus,
  PlayerRef,
  PlayerResult,
  Role,
  RulingOutcome,
  Screenshot,
  Side,
} from '../lib/api'
import type { DemoClaim, DemoHelpRequest, DemoMatch, DemoPlayer, DemoScreenshot, SampleData } from './fixtures'
import { VISITOR_ID } from './fixtures'

// The server's limits. Copied, not imported: a value import from api.ts would load the demo switch with it.
const MAX_REASON = 2000
const MAX_HELP_MESSAGE = 500
const OPEN_STATUSES: MatchStatus[] = ['pending', 'active', 'reported']
export const LOG_PAGE_SIZE = 50
const SEARCH_LIMIT = 20
const REPLAY_HOURS = 48
const HELP_WINDOW_DAYS = 90
const OUTCOMES: RulingOutcome[] = ['uphold', 'overturn', 'replay', 'void']

/** The rules modules' MatchmakingError: answered as { error: code, message, fields? } with its status. */
export class Refused extends Error {
  code: string
  status: number
  fields?: Record<string, string>
  constructor(code: string, message: string, status = 409, fields?: Record<string, string>) {
    super(message)
    this.code = code
    this.status = status
    this.fields = fields
  }
}

export interface DemoState extends SampleData {
  /** Screenshot URLs by screenshot ID (made by the server, so this module stays plain data). */
  screenshotUrls: Map<number, string>
}

type Viewer = DemoPlayer
type AnyCase = DemoMatch | DemoHelpRequest

const nowIso = () => new Date().toISOString()
const isHelp = (c: AnyCase): c is DemoHelpRequest => 'matchId' in c

// ---------------------------------------------------------------- players and roles

export function role(user: DemoPlayer): Role {
  if (user.id === VISITOR_ID) return 'master'
  return user.adminSince !== null ? 'admin' : 'player'
}
const isMaster = (user: DemoPlayer) => role(user) === 'master'

function player(s: DemoState, id: number | null): DemoPlayer | null {
  return id === null ? null : (s.players.find((p) => p.id === id) ?? null)
}
const ref = (s: DemoState, id: number | null): PlayerRef | null => {
  const p = player(s, id)
  return p && { id: p.id, displayName: p.displayName }
}
const nameOf = (s: DemoState, id: number) => player(s, id)!.displayName

function findMatch(s: DemoState, id: number): DemoMatch | null {
  return s.matches.find((m) => m.id === id) ?? null
}
const matchOf = (s: DemoState, c: AnyCase) => (isHelp(c) ? findMatch(s, c.matchId)! : c)
const playedIn = (m: DemoMatch, user: Viewer) => user.id === m.a || user.id === m.b

/** admin.require_reason: every Admin and Master action needs one, for the Admin log. */
function requireReason(reason: unknown): string {
  const r = typeof reason === 'string' ? reason.trim() : ''
  if (!r) throw new Refused('reason_required', 'give a reason', 400)
  if (r.length > MAX_REASON) throw new Refused('validation', 'reason is too long', 400, { reason: `must be at most ${MAX_REASON} characters` })
  return r
}

function requireStatus(m: DemoMatch, ...statuses: string[]) {
  if (!statuses.includes(m.status)) throw new Refused('bad_status', `match is ${m.status}`)
}

const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v)

// ---------------------------------------------------------------- the Admin log

function record(
  s: DemoState,
  action: string,
  reason: string,
  more: { actor?: DemoPlayer | null; matchId?: number | null; targetId?: number | null; details?: Record<string, unknown> } = {},
) {
  s.log.push({
    id: s.log.length ? s.log[s.log.length - 1].id + 1 : 1,
    actorId: more.actor?.id ?? null,
    action,
    matchId: more.matchId ?? null,
    targetId: more.targetId ?? null,
    reason,
    details: more.details ?? {},
    at: nowIso(),
  })
}

/** An action on a case: a Help request's entries carry its ID. */
function recordCase(s: DemoState, c: AnyCase, action: string, reason: string, actor: DemoPlayer, targetId: number | null = null, details: Record<string, unknown> = {}) {
  record(s, action, reason, {
    actor,
    matchId: matchOf(s, c).id,
    targetId,
    details: isHelp(c) ? { helpRequestId: c.id, ...details } : details,
  })
}

/** admin_log.page: newest first, 50 a page, pages from 1. The filters apply before paging; actor is a player's ID, or "system". */
export function logPage(s: DemoState, n: number, { action, actor }: AdminLogFilters = {}): AdminLogPage {
  const newest = [...s.log]
    .filter((e) => (!action || e.action === action) && (!actor || String(e.actorId ?? 'system') === actor))
    .sort((x, y) => y.id - x.id)
  const rows = newest.slice((n - 1) * LOG_PAGE_SIZE, n * LOG_PAGE_SIZE + 1)
  const entries: AdminLogEntry[] = rows.slice(0, LOG_PAGE_SIZE).map((e) => ({
    id: e.id,
    actor: e.actorId === null ? null : (ref(s, e.actorId) ?? { id: e.actorId, displayName: 'Unknown player' }),
    action: e.action,
    matchId: e.matchId,
    hasCase: s.matches.some((m) => m.id === e.matchId && wasDisputed(m)),
    target: e.targetId === null ? null : (ref(s, e.targetId) ?? { id: e.targetId, displayName: 'Unknown player' }),
    reason: e.reason,
    details: e.details,
    at: e.at,
  }))
  return { entries, page: n, hasMore: rows.length > LOG_PAGE_SIZE }
}

// ---------------------------------------------------------------- Admins

const playerDict = (p: DemoPlayer): PlayerResult => ({
  id: p.id,
  discordId: p.discordId,
  username: p.username,
  displayName: p.displayName,
  avatarUrl: '',
  role: role(p),
})

/** Current Admins, longest-serving first. Never the Master. */
export function admins(s: DemoState): AdminInfo[] {
  return s.players
    .filter((p) => p.adminSince !== null && !isMaster(p))
    .sort((x, y) => x.adminSince!.localeCompare(y.adminSince!) || x.id - y.id)
    .map((p) => ({ ...playerDict(p), since: p.adminSince! }))
}

/** Players whose username or display name contains q, any case. */
export function searchPlayers(s: DemoState, q: string): PlayerResult[] {
  const needle = q.trim().toLowerCase()
  if (!needle) return []
  return s.players
    .filter((p) => p.username.toLowerCase().includes(needle) || p.displayName.toLowerCase().includes(needle))
    .sort((x, y) => x.username.localeCompare(y.username) || x.id - y.id)
    .slice(0, SEARCH_LIMIT)
    .map(playerDict)
}

function existingUser(s: DemoState, userId: unknown): DemoPlayer {
  const p = isInt(userId) ? player(s, userId) : null
  if (!p) throw new Refused('not_found', 'no player with that ID has signed in or used the bot', 404)
  return p
}

export function appoint(s: DemoState, master: DemoPlayer, userId: unknown, reason: unknown) {
  const r = requireReason(reason)
  const user = existingUser(s, userId)
  if (isMaster(user)) throw new Refused('forbidden', 'the Master already has every Admin power', 403)
  if (user.adminSince !== null) throw new Refused('already_admin', 'that player is already an Admin')
  user.adminSince = nowIso()
  record(s, 'appoint_admin', r, { actor: master, targetId: user.id })
}

export function removeAdmin(s: DemoState, master: DemoPlayer, userId: number, reason: unknown) {
  const r = requireReason(reason)
  const user = existingUser(s, userId)
  if (isMaster(user)) throw new Refused('forbidden', "the Master can't be removed", 403)
  if (user.adminSince === null) throw new Refused('not_admin', "that player isn't an Admin")
  user.adminSince = null
  record(s, 'remove_admin', r, { actor: master, targetId: user.id })
  releaseAll(s, user, master, 'Released automatically: the Admin was removed.')
}

export function stepDown(s: DemoState, user: DemoPlayer, reason: unknown) {
  const r = requireReason(reason)
  if (isMaster(user)) throw new Refused('forbidden', "the Master can't step down", 403)
  user.adminSince = null
  record(s, 'step_down', r, { actor: user, targetId: user.id })
  releaseAll(s, user, user, 'Released automatically: the Admin stepped down.')
}

/** An Admin leaving the role lets go of every open Claim. */
function releaseAll(s: DemoState, user: DemoPlayer, actor: DemoPlayer, why: string) {
  const held: AnyCase[] = [
    ...s.matches.filter((m) => m.claim?.byId === user.id && m.status === 'disputed'),
    ...s.helpRequests.filter((h) => h.claim?.byId === user.id && h.closed === null),
  ]
  for (const c of held) {
    c.claim = null
    recordCase(s, c, 'release_claim', why, actor, user.id, { automatic: true })
  }
}

// ---------------------------------------------------------------- Claims

function requireOpen(c: AnyCase) {
  if (isHelp(c)) {
    if (c.closed !== null) throw new Refused('already_closed', 'this Help request is already closed')
    return
  }
  if (c.ruling !== null) throw new Refused('already_ruled', 'this case already has a Ruling')
  requireStatus(c, 'disputed')
}

/** No Admin acts on their own match. The Master can. */
function forbidOwnMatch(s: DemoState, c: AnyCase, user: Viewer) {
  if (playedIn(matchOf(s, c), user) && !isMaster(user)) throw new Refused('own_match', 'you played in this match', 403)
}

const holdsClaim = (c: AnyCase, user: Viewer) => c.claim?.byId === user.id
const setClaim = (c: AnyCase, user: Viewer | null) => {
  c.claim = user && { byId: user.id, at: nowIso() }
}

function canAct(s: DemoState, c: AnyCase, user: Viewer) {
  if (isHelp(c) ? c.closed !== null : c.status !== 'disputed') return false
  return isMaster(user) || (holdsClaim(c, user) && !playedIn(matchOf(s, c), user))
}

export type CaseAction = 'claim' | 'release' | 'takeover'

export function caseAction(s: DemoState, c: AnyCase, user: Viewer, action: CaseAction) {
  if (action === 'claim') claim(s, c, user)
  else if (action === 'release') release(s, c, user)
  else takeOver(s, c, user)
}

function claim(s: DemoState, c: AnyCase, user: Viewer) {
  requireOpen(c)
  forbidOwnMatch(s, c, user)
  if (holdsClaim(c, user)) return
  if (c.claim !== null) throw new Refused('already_claimed', 'another Admin is handling this case')
  setClaim(c, user)
  recordCase(s, c, 'claim', 'Claimed the case.', user)
}

function release(s: DemoState, c: AnyCase, user: Viewer) {
  requireOpen(c)
  if (c.claim === null || !(holdsClaim(c, user) || isMaster(user))) {
    throw new Refused('not_claimed_by_you', "you don't hold the Claim on this case", 403)
  }
  const holder = c.claim.byId
  setClaim(c, null)
  recordCase(s, c, 'release_claim', 'Released the Claim.', user, holder)
}

/** The Master only (the route is master_required). */
function takeOver(s: DemoState, c: AnyCase, master: Viewer) {
  if (!isMaster(master)) throw new Refused('forbidden', "you don't have access to this", 403)
  requireOpen(c)
  if (holdsClaim(c, master)) return
  const holder = c.claim?.byId ?? null
  setClaim(c, master)
  recordCase(s, c, 'take_over_claim', 'Took over the case.', master, holder)
}

// ---------------------------------------------------------------- Rulings

const winsNeeded = () => 2 // every ranked match is Bo3

function score(m: DemoMatch, corrections: Record<number, number> = {}): Record<number, number> {
  const out = { [m.a]: 0, [m.b]: 0 }
  for (const g of m.games) out[corrections[g.n] ?? g.winner] += 1
  return out
}

function seriesWinner(m: DemoMatch, corrections: Record<number, number> = {}): number | null {
  const sc = score(m, corrections)
  if (sc[m.a] >= winsNeeded()) return m.a
  if (sc[m.b] >= winsNeeded()) return m.b
  return null
}

function post(m: DemoMatch, text: string) {
  m.messages.push({ id: Math.max(0, ...m.messages.map((x) => x.id)) + 1, from: null, text, at: nowIso() })
}

function replayChoices(m: DemoMatch) {
  const games = m.games.map((g) => g.n).sort((x, y) => x - y)
  if (seriesWinner(m) === null) games.push(games.length + 1)
  const disputed = [...(m.dispute?.games ?? [])].sort((x, y) => x - y).filter((n) => games.includes(n))
  return { games, default: disputed[0] ?? games[0] }
}

function complete(m: DemoMatch, message: string) {
  requireStatus(m, 'reported', 'disputed')
  const winner = seriesWinner(m)
  if (winner === null) throw new Refused('no_series_winner', 'nobody has won this series')
  m.status = 'completed'
  m.winner = winner
  m.finishedAt = nowIso()
  post(m, message)
}

function settleVoid(m: DemoMatch, message: string) {
  requireStatus(m, ...OPEN_STATUSES, 'disputed')
  m.status = 'voided'
  m.winner = null
  m.finishedAt = nowIso()
  post(m, message)
}

function corrections(m: DemoMatch, games: unknown): Record<number, number> {
  const reported = m.games.map((g) => g.n)
  const valid =
    Array.isArray(games) &&
    games.length > 0 &&
    games.every(
      (g) => typeof g === 'object' && g !== null && isInt(g.n) && reported.includes(g.n) && isInt(g.winner) && [m.a, m.b].includes(g.winner),
    ) &&
    new Set(games.map((g) => g.n)).size === games.length
  if (!valid) {
    throw new Refused('validation', 'correct the winner of one or more reported games', 400, {
      games: `give each corrected game once, from [${reported.join(', ')}], won by one of the players`,
    })
  }
  return Object.fromEntries((games as { n: number; winner: number }[]).map((g) => [g.n, g.winner]))
}

/** lifecycle.rule, then cases.rule's Claim release and log entry. */
export function rule(s: DemoState, m: DemoMatch, user: Viewer, outcome: unknown, reason: unknown, games: unknown, fromGame: unknown) {
  requireOpen(m)
  forbidOwnMatch(s, m, user)
  if (!(holdsClaim(m, user) || isMaster(user))) throw new Refused('not_claimed_by_you', 'Claim the case before giving a Ruling', 403)
  if (!OUTCOMES.includes(outcome as RulingOutcome)) {
    throw new Refused('validation', 'invalid Ruling', 400, { outcome: `must be one of ['uphold', 'overturn', 'replay', 'void']` })
  }
  const r = requireReason(reason)
  const done: Record<string, unknown> = {}
  if (outcome === 'uphold') {
    complete(m, 'Ruling: the reported result stands.')
  } else if (outcome === 'overturn') {
    const fixed = corrections(m, games)
    const winner = seriesWinner(m, fixed)
    if (winner === null) throw new Refused('no_series_winner', 'nobody wins with these corrections: choose Replay')
    if (winner === seriesWinner(m)) {
      throw new Refused('validation', 'the reported winner still wins: choose Uphold', 400, { games: "these corrections don't change the winner" })
    }
    const changes = []
    for (const g of m.games) {
      if ((fixed[g.n] ?? g.winner) !== g.winner) {
        changes.push({ n: g.n, from: g.winner, to: fixed[g.n] })
        g.winner = fixed[g.n]
      }
    }
    complete(m, 'Ruling: the result is overturned.')
    done.corrections = changes
  } else if (outcome === 'replay') {
    const choices = replayChoices(m)
    const from = fromGame === undefined || fromGame === null ? choices.default : fromGame
    if (!isInt(from) || !choices.games.includes(from)) {
      throw new Refused('validation', 'pick the game to replay from', 400, { fromGame: `must be one of [${choices.games.join(', ')}]` })
    }
    const busy = s.matches.find((x) => x.id !== m.id && OPEN_STATUSES.includes(x.status) && [x.a, x.b].some((p) => p === m.a || p === m.b))
    if (busy) {
      const who = [busy.a, busy.b].find((p) => p === m.a || p === m.b)!
      throw new Refused('player_busy', `${nameOf(s, who)} is in another match. Rule once it's over.`)
    }
    m.games = m.games.filter((g) => g.n < from)
    m.status = 'active'
    m.winner = m.reportedBy = m.finishedAt = null
    m.replayUnfinished = false
    done.fromGame = from
    done.deadline = new Date(Date.now() + REPLAY_HOURS * 3_600_000).toISOString()
    post(m, `Ruling: replay from game ${from}. Finish the match within ${REPLAY_HOURS} hours.`)
  } else {
    settleVoid(m, 'Ruling: the match is void. It counts for no one.')
  }
  m.ruling = { outcome: outcome as RulingOutcome, reason: r, at: nowIso(), byId: user.id }
  const claimedBy = m.claim?.byId ?? null
  setClaim(m, null)
  record(s, 'ruling', r, { actor: user, matchId: m.id, details: { outcome, winnerId: m.winner, claimedById: claimedBy, ...done } })
}

/**
 * lifecycle._auto_confirm, which the server's worker runs: a reported result nobody confirmed or disputed by its
 * deadline stands. The demo has no worker, so the server runs this before each request.
 */
export function advance(s: DemoState) {
  for (const m of s.matches.filter((x) => x.status === 'reported' && x.confirmDeadline && Date.parse(x.confirmDeadline) <= Date.now())) {
    complete(m, 'Result confirmed automatically after 2 hours.')
    m.confirmDeadline = null
    const sc = score(m)
    const loser = m.winner === m.a ? m.b : m.a
    record(s, 'auto_confirm', "The opponent didn't confirm or dispute the reported result within 2 hours.", {
      matchId: m.id,
      targetId: m.reportedBy === m.a ? m.b : m.a,
      details: { winnerId: m.winner, reportedById: m.reportedBy, score: `${sc[m.winner!]}-${sc[loser]}` },
    })
  }
}

/** cases.void_open: an Admin Voids a match that is still open. Not a Ruling. */
export function voidOpen(s: DemoState, m: DemoMatch, user: Viewer, reason: unknown) {
  requireStatus(m, ...OPEN_STATUSES)
  forbidOwnMatch(s, m, user)
  const r = requireReason(reason)
  const previous = m.status
  settleVoid(m, 'An Admin voided this match. It counts for no one.')
  record(s, 'void_match', r, { actor: user, matchId: m.id, details: { from: previous } })
}

export function closeHelpRequest(s: DemoState, h: DemoHelpRequest, user: Viewer, reason: unknown) {
  requireOpen(h)
  forbidOwnMatch(s, h, user)
  if (!(holdsClaim(h, user) || isMaster(user))) throw new Refused('not_claimed_by_you', 'Claim the request before closing it', 403)
  const r = requireReason(reason)
  const claimedBy = h.claim?.byId ?? null
  h.closed = { byId: user.id, at: nowIso(), reason: r }
  setClaim(h, null)
  recordCase(s, h, 'close_help_request', r, user, null, { claimedById: claimedBy })
}

// ---------------------------------------------------------------- finding cases

const wasDisputed = (m: DemoMatch) => m.status === 'disputed' || m.dispute?.reason != null || m.ruling !== null

export function findCase(s: DemoState, id: number): DemoMatch {
  const m = findMatch(s, id)
  if (!m || !wasDisputed(m)) throw new Refused('not_found', 'case not found', 404)
  return m
}

export function findHelpRequest(s: DemoState, id: number): DemoHelpRequest {
  const h = s.helpRequests.find((x) => x.id === id)
  if (!h) throw new Refused('not_found', 'help request not found', 404)
  return h
}

export function findAnyMatch(s: DemoState, id: number): DemoMatch {
  const m = findMatch(s, id)
  if (!m) throw new Refused('not_found', 'match not found', 404)
  return m
}

// ---------------------------------------------------------------- what the Admins see

function claimDict(s: DemoState, claim: DemoClaim | null, viewer: Viewer): CaseClaim | null {
  return claim && { by: ref(s, claim.byId)!, at: claim.at, byYou: claim.byId === viewer.id }
}

function summary(s: DemoState, m: DemoMatch, viewer: Viewer): CaseSummary {
  return {
    kind: 'dispute',
    matchId: m.id,
    game: m.game,
    platform: m.platform,
    players: [nameOf(s, m.a), nameOf(s, m.b)],
    disputedAt: m.disputedAt,
    replayNotFinished: m.status === 'disputed' && m.replayUnfinished,
    claim: claimDict(s, m.claim, viewer),
  }
}

function helpSummary(s: DemoState, h: DemoHelpRequest, viewer: Viewer): HelpRequestSummary {
  const m = findMatch(s, h.matchId)!
  return {
    kind: 'help',
    helpRequestId: h.id,
    matchId: m.id,
    game: m.game,
    platform: m.platform,
    players: [nameOf(s, m.a), nameOf(s, m.b)],
    message: h.message,
    askedBy: ref(s, h.by)!,
    askedAt: h.at,
    claim: claimDict(s, h.claim, viewer),
  }
}

/** Open Disputed matches and Help requests, oldest first. */
export function caseList(s: DemoState, viewer: Viewer): CaseListRow[] {
  const rows: [string | null, CaseListRow][] = [
    ...s.matches.filter((m) => m.status === 'disputed').map((m): [string | null, CaseListRow] => [m.disputedAt, summary(s, m, viewer)]),
    ...s.helpRequests.filter((h) => h.closed === null).map((h): [string | null, CaseListRow] => [h.at, helpSummary(s, h, viewer)]),
  ]
  rows.sort(([x], [y]) => (x === null ? -1 : y === null ? 1 : x.localeCompare(y)))
  return rows.map(([, row]) => row)
}

function casePlayer(s: DemoState, m: DemoMatch, id: number): CasePlayer {
  const p = player(s, id)!
  return { id, displayName: p.displayName, avatarUrl: '', region: p.region, gameId: p.gameIds[m.game] ?? null }
}

function screenshotDict(s: DemoState, shot: DemoScreenshot): Screenshot {
  return { id: shot.id, url: shot.removed ? null : (s.screenshotUrls.get(shot.id) ?? null), at: shot.at, round: shot.round, removed: shot.removed }
}

function disputeRecord(s: DemoState, user: number): DisputeRecord {
  const disputes: DisputeRecord['disputes'] = s.matches
    .filter((m) => m.endedBy === user && wasDisputed(m))
    .map((m) => ({ matchId: m.id, game: m.game, at: m.disputedAt, outcome: m.ruling?.outcome ?? null }))
  for (const m of s.matches.filter((x) => x.earlierDisputes.length && (x.a === user || x.b === user))) {
    for (const d of m.earlierDisputes.filter((x) => x.by === user)) {
      disputes.push({ matchId: m.id, game: m.game, at: d.at, outcome: d.ruling?.outcome ?? null })
    }
  }
  disputes.sort((x, y) => (y.at ?? '').localeCompare(x.at ?? '') || y.matchId - x.matchId)
  const outcomes: DisputeRecord['outcomes'] = {}
  for (const d of disputes) outcomes[d.outcome ?? 'pending'] = (outcomes[d.outcome ?? 'pending'] ?? 0) + 1
  return { filed: disputes.length, outcomes, disputes }
}

/** screenshots.for_admins: every Screenshot on the match, keyed by the player who uploaded it. */
function screenshotsForAdmins(s: DemoState, m: DemoMatch) {
  const shots: Record<string, Screenshot[]> = {}
  for (const shot of m.screenshots) (shots[shot.by] ??= []).push(screenshotDict(s, shot))
  return shots
}

/** cases._help_statements: what each player asked on this match, oldest first. */
function helpStatements(s: DemoState, shown: DemoHelpRequest, m: DemoMatch): HelpRequestCase['statements'] {
  const said = (user: number) =>
    s.helpRequests
      .filter((h) => h.matchId === m.id && h.by === user)
      .sort((x, y) => x.at.localeCompare(y.at) || x.id - y.id)
      .map((h) => ({ helpRequestId: h.id, text: h.message, at: h.at, current: h.id === shown.id }))
  return { [m.a]: said(m.a), [m.b]: said(m.b) }
}

/** cases.help_record: Help requests a player filed on any match, newest first. */
function helpRecord(s: DemoState, user: number): HelpRecord {
  const requests = s.helpRequests
    .filter((h) => h.by === user)
    .sort((x, y) => y.at.localeCompare(x.at) || y.id - x.id)
    .map((h) => ({ helpRequestId: h.id, matchId: h.matchId, game: findMatch(s, h.matchId)!.game, at: h.at, closedAt: h.closed?.at ?? null }))
  return { asked: requests.length, open: requests.filter((r) => r.closedAt === null).length, requests }
}

/** The case page (cases.case_dict). */
export function caseDict(s: DemoState, m: DemoMatch, viewer: Viewer): Case {
  const sc = score(m)
  return {
    ...summary(s, m, viewer),
    status: m.status,
    players: [casePlayer(s, m, m.a), casePlayer(s, m, m.b)],
    score: [sc[m.a], sc[m.b]],
    winsNeeded: winsNeeded(),
    reportedBy: m.reportedBy,
    winner: m.winner,
    games: m.games.map((g) => ({ ...g, details: { ...g.details } })),
    dispute: {
      games: m.dispute?.games ?? [],
      reason: m.dispute?.reason ?? null,
      by: m.endedBy,
      statements: Object.fromEntries(Object.entries(m.statements)),
      round: m.earlierDisputes.length,
      screenshots: screenshotsForAdmins(s, m),
    },
    messages: m.messages.map((x) => ({ ...x })),
    earlierDisputes: m.earlierDisputes.map((d) => ({
      games: d.games,
      reason: d.reason,
      by: d.by,
      at: d.at,
      statements: d.statements,
      ruling: d.ruling && { outcome: d.ruling.outcome, reason: d.ruling.reason, at: d.ruling.at, by: ref(s, d.ruling.byId) },
    })),
    records: { [m.a]: disputeRecord(s, m.a), [m.b]: disputeRecord(s, m.b) },
    ruling: m.ruling && { outcome: m.ruling.outcome, reason: m.ruling.reason, at: m.ruling.at, by: ref(s, m.ruling.byId) },
    replayFrom: replayChoices(m),
    playedIn: playedIn(m, viewer),
    canAct: canAct(s, m, viewer),
  }
}

/** The Help request page (cases.help_case_dict). */
export function helpCaseDict(s: DemoState, h: DemoHelpRequest, viewer: Viewer): HelpRequestCase {
  const m = findMatch(s, h.matchId)!
  const sc = score(m)
  return {
    ...helpSummary(s, h, viewer),
    match: {
      id: m.id,
      status: m.status,
      players: [casePlayer(s, m, m.a), casePlayer(s, m, m.b)],
      score: [sc[m.a], sc[m.b]],
      winsNeeded: winsNeeded(),
      winner: m.winner,
      games: m.games.map(({ n, winner, reportedBy }) => ({ n, winner, reportedBy })),
      messages: m.messages.map((x) => ({ ...x })),
      createdAt: m.createdAt,
      finishedAt: m.finishedAt,
      canVoid: OPEN_STATUSES.includes(m.status) && (isMaster(viewer) || !playedIn(m, viewer)),
    },
    closed: h.closed && { by: ref(s, h.closed.byId), at: h.closed.at, reason: h.closed.reason },
    playedIn: playedIn(m, viewer),
    canAct: canAct(s, h, viewer),
    statements: helpStatements(s, h, m),
    screenshots: screenshotsForAdmins(s, m),
    records: { [m.a]: helpRecord(s, m.a), [m.b]: helpRecord(s, m.b) },
  }
}

// ---------------------------------------------------------------- what a player sees of their own match

const openRequest = (s: DemoState, m: DemoMatch, viewer: Viewer) => s.helpRequests.find((h) => h.matchId === m.id && h.by === viewer.id && h.closed === null)

function askable(m: DemoMatch) {
  if (OPEN_STATUSES.includes(m.status)) return true
  return m.status === 'completed' && m.finishedAt !== null && Date.now() - new Date(m.finishedAt).getTime() < HELP_WINDOW_DAYS * 86_400_000
}

/** GET /matches/:id (matchmaking.match_dict), seen from the viewer's side. Participants only. */
export function matchDict(s: DemoState, m: DemoMatch, viewer: Viewer): Match {
  if (!playedIn(m, viewer)) throw new Refused('not_found', 'match not found', 404)
  const [me, opp] = viewer.id === m.a ? [m.a, m.b] : [m.b, m.a]
  const rel = (id: number | null): Side | null => (id === null ? null : id === me ? 'you' : 'opponent')
  const side = (id: number) => {
    const p = player(s, id)!
    return { id, displayName: p.displayName, avatarUrl: '', region: p.region, gameId: p.gameIds[m.game] ?? null, accepted: true }
  }
  const sc = score(m)
  const round = m.earlierDisputes.length
  const showDispute = m.dispute !== null && (m.status === 'disputed' || m.dispute.reason !== null || m.ruling?.outcome === 'replay')
  const help = openRequest(s, m, viewer)
  return {
    id: m.id,
    game: m.game,
    mode: '1v1',
    bestOf: 3,
    platform: m.platform,
    region: m.region,
    status: m.status,
    acceptDeadline: m.createdAt,
    confirmDeadline: m.status === 'reported' ? m.confirmDeadline : null,
    replayDeadline: null,
    replayNotFinished: m.status === 'disputed' && m.replayUnfinished,
    createdAt: m.createdAt,
    finishedAt: m.finishedAt,
    host: rel(m.a)!,
    you: side(me),
    opponent: side(opp),
    winsNeeded: winsNeeded(),
    score: { you: sc[me], opponent: sc[opp] },
    games: m.games.map((g) => ({ n: g.n, winner: rel(g.winner)!, reportedBy: rel(g.reportedBy)!, details: { ...g.details } })),
    winner: rel(m.winner),
    reportedBy: rel(m.reportedBy),
    endedBy: rel(m.endedBy),
    dispute: showDispute
      ? {
          round,
          games: m.dispute!.games,
          reason: m.dispute!.reason,
          by: rel(m.endedBy),
          statements: { you: m.statements[me] ?? null, opponent: m.statements[opp] ?? null },
          screenshots: {
            you: m.screenshots.filter((x) => x.round === round && x.by === me).map((x) => screenshotDict(s, x)),
            opponent: m.screenshots.filter((x) => x.round === round && x.by === opp).map((x) => screenshotDict(s, x)),
          },
        }
      : null,
    ruling: m.ruling && { outcome: m.ruling.outcome, reason: m.ruling.reason, at: m.ruling.at },
    messages: m.messages.map((x) => ({ id: x.id, from: x.from === null ? 'system' : rel(x.from)!, text: x.text, at: x.at })),
    canAskAdmin: askable(m) && !help,
    helpRequest: help ? { id: help.id, message: help.message, at: help.at } : null,
    rewardsUnlocked: [],
  }
}

/** POST /matches/:id/help (help_requests.ask): the "Ask an Admin" button on the visitor's own matches. */
export function askAdmin(s: DemoState, m: DemoMatch, viewer: Viewer, message: unknown) {
  if (!playedIn(m, viewer)) throw new Refused('not_found', 'match not found', 404)
  if (!askable(m)) throw new Refused('help_unavailable', 'you can ask an Admin about a match that is open or was completed in the last 90 days')
  if (openRequest(s, m, viewer)) throw new Refused('help_already_asked', "an Admin hasn't closed your last request on this match yet")
  const text = typeof message === 'string' ? message.trim() : ''
  if (!text || text.length > MAX_HELP_MESSAGE) {
    throw new Refused('validation', 'say what you need help with', 400, { message: `must be 1-${MAX_HELP_MESSAGE} characters` })
  }
  s.helpRequests.push({ id: Math.max(0, ...s.helpRequests.map((h) => h.id)) + 1, matchId: m.id, by: viewer.id, message: text, at: nowIso(), claim: null, closed: null })
}
