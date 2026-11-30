/**
 * The demo's sample data: players, matches, cases and the Admin log, as the database would hold them.
 *
 * Plain data, apart from the request handlers in cases.ts and server.ts. Players are referred to by ID, as the
 * tables do; the handlers turn rows into the shapes in src/lib/api.ts. Every name is invented, every Discord ID
 * is a placeholder, and avatars are left empty so the site draws initials. Times are minutes before `now`, so
 * "12 min ago" stays true whatever day the demo runs.
 */
import type { GameId, Region } from '../data/mock'
import type { DisputeStatement, GameDetails, MatchStatus, RulingOutcome } from '../lib/api'

export const VISITOR_ID = 1

export interface DemoPlayer {
  id: number
  discordId: string
  username: string
  displayName: string
  region: Region
  games: GameId[]
  gameIds: Partial<Record<GameId, string>>
  /** When they became an Admin, or null. The Master (the visitor) is never stored as one. */
  adminSince: string | null
}

export interface DemoGame {
  n: number
  winner: number
  reportedBy: number
  details: GameDetails
}

export interface DemoMessage {
  id: number
  /** null for a system message. */
  from: number | null
  text: string
  at: string
}

/** A sample screenshot: a small drawn card, not a game capture. url is filled in by the server. */
export interface DemoScreenshot {
  id: number
  by: number
  round: number
  at: string
  removed: boolean
  caption: string
}

export interface DemoRuling {
  outcome: RulingOutcome
  reason: string
  at: string
  byId: number
}

export interface DemoEarlierDispute {
  games: number[]
  reason: string | null
  by: number | null
  at: string | null
  statements: Record<string, DisputeStatement>
  ruling: DemoRuling | null
}

export interface DemoClaim {
  byId: number
  at: string
}

export interface DemoMatch {
  id: number
  game: GameId
  platform: string
  region: Region
  status: MatchStatus
  /** Player A (the host) and player B. */
  a: number
  b: number
  games: DemoGame[]
  winner: number | null
  reportedBy: number | null
  /** Who disputed, declined or left. */
  endedBy: number | null
  createdAt: string
  finishedAt: string | null
  disputedAt: string | null
  replayUnfinished: boolean
  /** While reported: when the result confirms itself unless the opponent confirms or disputes first. */
  confirmDeadline: string | null
  /** The live dispute's games and reason (null on a match that was never disputed). */
  dispute: { games: number[]; reason: string | null } | null
  statements: Record<number, DisputeStatement>
  screenshots: DemoScreenshot[]
  earlierDisputes: DemoEarlierDispute[]
  ruling: DemoRuling | null
  claim: DemoClaim | null
  messages: DemoMessage[]
}

export interface DemoHelpRequest {
  id: number
  matchId: number
  by: number
  message: string
  at: string
  claim: DemoClaim | null
  closed: { byId: number; at: string; reason: string } | null
}

export interface DemoLogEntry {
  id: number
  actorId: number | null
  action: string
  matchId: number | null
  targetId: number | null
  reason: string
  details: Record<string, unknown>
  at: string
}

export interface SampleData {
  players: DemoPlayer[]
  matches: DemoMatch[]
  helpRequests: DemoHelpRequest[]
  log: DemoLogEntry[]
}

const MIN = 1
const HOUR = 60
const DAY = 24 * HOUR

// [id, display name, region, games, admin since (minutes ago) or null]
const PEOPLE: [number, string, Region, GameId[], number | null][] = [
  [VISITOR_ID, 'The Master', 'EU', ['012', 'nt'], null],
  [2, 'Rook', 'EU', ['012', 'nt'], 120 * DAY],
  [3, 'Vespera', 'NA', ['nt'], 90 * DAY],
  [4, 'Tallis Grey', 'OCE', ['012'], 21 * DAY],
  [5, 'Ember Quill', 'NA', ['012'], null],
  [6, 'Kaito Ren', 'JP', ['012', 'nt'], null],
  [7, 'Mira Solberg', 'EU', ['nt'], null],
  [8, 'Juno Hart', 'NA', ['nt'], null],
  [9, 'Sable Wynn', 'EU', ['012'], null],
  [10, 'Orrin Vale', 'SA', ['012'], null],
  [11, 'Pia Castell', 'EU', ['012', 'nt'], null],
  [12, 'Dax Moreau', 'NA', ['012', 'nt'], null],
  [13, 'Lumi Arkko', 'EU', ['nt'], null],
  [14, 'Teo Brandt', 'EU', ['nt'], null],
  [15, 'Nadia Fenn', 'OCE', ['012'], null],
  [16, 'Caspian Roe', 'NA', ['012'], null],
  [17, 'Hana Mori', 'JP', ['nt'], null],
  [18, 'Rafa Lindo', 'SA', ['nt'], null],
  [19, 'Bram Okafor', 'NA', ['nt'], null],
  [20, 'Selene Marsh', 'EU', ['012'], null],
  [21, 'Hollis Pike', 'NA', ['012', 'nt'], null],
  // Former Admins: one removed, one stepped down. Their names stay in the Admin log.
  [22, 'Wren Adair', 'EU', ['012'], null],
  [23, 'Ilse Varga', 'EU', ['nt'], null],
]

const CHARACTERS: Record<GameId, string[]> = {
  '012': ['Cloud', 'Tifa', 'Squall', 'Laguna', 'Lightning', 'Kain', 'Tidus', 'Yuna', 'Vaan', 'Gabranth', 'Kefka', 'Jecht', 'Zidane', 'Bartz'],
  nt: ['Noctis', "Y'shtola", 'Ramza', 'Ace', 'Vayne', 'Cloud', 'Terra', 'Kain', 'Lightning', 'Sephiroth', 'Zidane', 'Squall'],
}
const HELPERS: Record<GameId, string[]> = {
  '012': ['Aerith', 'Kuja', 'Yuna', 'Shantotto', 'Prishe', 'Gilgamesh'],
  nt: ['Ifrit', 'Shiva', 'Ramuh', 'Odin', 'Bahamut', 'Alexander', 'Leviathan'],
}
const STAGES: Record<GameId, string[]> = {
  '012': ["Order's Sanctuary", "Kefka's Tower", "Dream's End", 'Crystal World', 'Lunar Subterrane', 'Empyreal Paradox'],
  nt: ['Insomnia', 'Midgar', 'Pandaemonium', 'Alexandria', 'Eden', 'Phantom Train'],
}

/** A game's details, picked from the rosters by a seed so the data is the same on every load. */
function details(game: GameId, seed: number): GameDetails {
  const pick = (list: string[], k: number) => list[(seed * 5 + k * 3) % list.length]
  return { character: pick(CHARACTERS[game], 1), helper: pick(HELPERS[game], 2), stage: pick(STAGES[game], 0) }
}

/** The sample data, with every time `minutes` before `now`. */
export function sampleData(now: number): SampleData {
  const at = (minutesAgo: number) => new Date(now - minutesAgo * 60_000).toISOString()

  const players: DemoPlayer[] = PEOPLE.map(([id, displayName, region, games, adminAgo]) => ({
    id,
    discordId: `1000000000000000${String(id).padStart(2, '0')}`,
    username: id === VISITOR_ID ? 'master' : displayName.toLowerCase().replace(/[^a-z]/g, ''),
    displayName,
    region,
    games,
    gameIds:
      id === VISITOR_ID
        ? { '012': 'Master', nt: 'Master#0001' }
        : Object.fromEntries(games.map((g) => [g, g === '012' ? displayName.split(' ')[0] : `${displayName.replace(/\W/g, '')}_${id}`])),
    adminSince: adminAgo === null ? null : at(adminAgo),
  }))

  let messageId = 1
  let shotId = 1
  const say = (from: number | null, text: string, minutesAgo: number): DemoMessage => ({ id: messageId++, from, text, at: at(minutesAgo) })
  const shot = (by: number, caption: string, minutesAgo: number, round = 0): DemoScreenshot => ({
    id: shotId++,
    by,
    round,
    at: at(minutesAgo),
    removed: false,
    caption,
  })
  const statement = (text: string, minutesAgo: number): DisputeStatement => ({ text, updatedAt: at(minutesAgo) })

  /** Games of a Bo3 from a list of winners, with a reporter (default player A) and details. */
  const played = (game: GameId, seed: number, winners: number[], reportedBy: number): DemoGame[] =>
    winners.map((winner, i) => ({ n: i + 1, winner, reportedBy, details: details(game, seed + i) }))

  const name = (id: number) => players.find((p) => p.id === id)!.displayName
  const winsLine = (n: number, winner: number, reporter: number) => `Game ${n}: ${name(winner)} wins (reported by ${name(reporter)}).`

  /** A settled or open match with no dispute. */
  function plain(
    id: number,
    game: GameId,
    platform: string,
    a: number,
    b: number,
    winners: number[],
    status: MatchStatus,
    minutesAgo: number,
    chat: [number | null, string][] = [],
    reporter = a,
  ): DemoMatch {
    const start = minutesAgo + 25
    const games = played(game, id, winners, reporter)
    const winner = status === 'completed' || status === 'reported' ? winners[winners.length - 1] : null
    const messages = [
      // A chat of three or more lines ends after the games, with the GG.
      ...chat.map(([from, text], i) => say(from, text, chat.length >= 3 && i === chat.length - 1 ? minutesAgo + 2 : start - 2 - i)),
      ...games.map((g, i) => say(null, winsLine(g.n, g.winner, g.reportedBy), start - 8 - i * 6)),
    ]
    if (status === 'completed') messages.push(say(null, 'Result confirmed.', minutesAgo))
    if (status === 'voided') messages.push(say(null, 'An Admin voided this match. It counts for no one.', minutesAgo))
    return {
      id,
      game,
      platform,
      region: players.find((p) => p.id === a)!.region,
      status,
      a,
      b,
      games,
      winner,
      reportedBy: winner === null ? null : reporter,
      endedBy: null,
      createdAt: at(start),
      finishedAt: ['completed', 'voided', 'cancelled'].includes(status) ? at(minutesAgo) : null,
      disputedAt: null,
      replayUnfinished: false,
      confirmDeadline: status === 'reported' ? at(minutesAgo - 2 * HOUR) : null,
      dispute: null,
      statements: {},
      screenshots: [],
      earlierDisputes: [],
      ruling: null,
      claim: null,
      messages,
    }
  }

  /** A Disputed match: b reported the 2-1 (or 2-0) win, a disputed some games. */
  function disputed(
    id: number,
    game: GameId,
    platform: string,
    a: number,
    b: number,
    winners: number[],
    disputedGames: number[],
    reason: string,
    statements: [string, string],
    minutesAgo: number,
    chat: [number | null, string][],
  ): DemoMatch {
    const m = plain(id, game, platform, a, b, winners, 'reported', minutesAgo + 10, chat, b)
    m.status = 'disputed'
    m.confirmDeadline = null
    m.endedBy = a
    m.disputedAt = m.finishedAt = at(minutesAgo)
    m.dispute = { games: disputedGames, reason }
    m.statements = { [a]: statement(statements[0], minutesAgo - 1), [b]: statement(statements[1], Math.max(1, minutesAgo - 4)) }
    m.messages.push(say(null, 'Result disputed. An Admin will review it.', minutesAgo))
    return m
  }

  /** A match an Admin has already ruled on, for dispute records and the Admin log. */
  function ruled(
    id: number,
    game: GameId,
    a: number,
    b: number,
    winners: number[],
    outcome: RulingOutcome,
    byId: number,
    reason: string,
    minutesAgo: number,
  ): DemoMatch {
    const m = disputed(id, game, game === '012' ? 'PPSSPP' : 'PC', a, b, winners, [winners.length], 'They were lagging on purpose in the last game.', [
      'The last game was unplayable, they were teleporting.',
      'Connection was fine on my end. Clean win.',
    ], minutesAgo + 3 * HOUR, [])
    m.ruling = { outcome, reason, at: at(minutesAgo), byId }
    m.finishedAt = at(minutesAgo)
    if (outcome === 'void') {
      m.status = 'voided'
      m.winner = null
      m.messages.push(say(null, 'Ruling: the match is void. It counts for no one.', minutesAgo))
    } else if (outcome === 'overturn') {
      // The fixtures give these a 2-1 win, so correcting the last game hands the series to player A.
      m.games[m.games.length - 1].winner = a
      m.winner = a
      m.status = 'completed'
      m.messages.push(say(null, 'Ruling: the result is overturned.', minutesAgo))
    } else if (outcome === 'replay') {
      // Replayed, and the Replay settled with the same winner.
      m.status = 'completed'
      m.messages.push(say(null, `Ruling: replay from game ${m.games.length}. Finish the match within 48 hours.`, minutesAgo))
      m.messages.push(say(null, 'Result confirmed.', minutesAgo - 90))
    } else {
      m.status = 'completed'
      m.messages.push(say(null, 'Ruling: the reported result stands.', minutesAgo))
    }
    return m
  }

  /** Older ruled cases, so the Admin log runs to a second page. Each was a 2-1 win reported by player B. */
  function olderCases(): DemoMatch[] {
    const pairs: [number, number][] = [[6, 9], [7, 14], [10, 20], [11, 12], [13, 17], [15, 21], [16, 9], [18, 8], [19, 13], [12, 5], [14, 18], [20, 6], [8, 7], [21, 10]]
    const outcomes: RulingOutcome[] = ['uphold', 'uphold', 'overturn', 'void', 'uphold', 'replay']
    const reasons: Record<RulingOutcome, string> = {
      uphold: 'Footage backs up the reported result.',
      overturn: 'The reporter marked the wrong winner for game 3; corrected from the footage.',
      replay: 'A disconnect cut the deciding game short. Replay it.',
      void: 'Neither player could show what happened. Voided.',
    }
    // Each Admin's time in the role, in days ago (see the appoint, remove and step-down rows below).
    const terms: [number, number, number][] = [[2, 120, 0], [3, 90, 0], [4, 21, 0], [22, 100, 30], [23, 60, 40]]
    return pairs.map(([a, b], i) => {
      const game: GameId = players.find((p) => p.id === a)!.games.includes('012') && players.find((p) => p.id === b)!.games.includes('012') ? '012' : 'nt'
      const outcome = outcomes[i % outcomes.length]
      const daysAgo = 20 + i * 6
      const serving = terms.filter(([, from, to]) => daysAgo < from && daysAgo > to).map(([id]) => id)
      return ruled(900 + i, game, a, b, [b, a, b], outcome, serving[i % serving.length], reasons[outcome], daysAgo * DAY)
    })
  }

  const matches: DemoMatch[] = [
    // The visitor's own matches: Match details opens these (/match/live?match=<id>).
    plain(1001, '012', 'PPSSPP', VISITOR_ID, 6, [VISITOR_ID, 6, VISITOR_ID], 'completed', 2 * HOUR, [
      [6, 'Host is up, joining now.'],
      [VISITOR_ID, 'Ready when you are. Good luck!'],
      [6, 'GG, that last round was close.'],
    ]),
    plain(1002, 'nt', 'PC', 8, VISITOR_ID, [8, 8], 'completed', 30 * HOUR, [
      [8, 'Lobby password is the usual one.'],
      [VISITOR_ID, 'In. Let\'s go.'],
    ]),
    plain(1003, '012', 'PPSSPP', VISITOR_ID, 9, [VISITOR_ID], 'voided', 4 * DAY, [
      [9, 'Sorry, my emulator keeps crashing on load.'],
      [VISITOR_ID, 'No worries, I\'ll ask for it to be voided.'],
    ]),
    // Settled matches between other players, across both games.
    plain(1004, '012', 'PPSSPP', 5, 10, [5, 5], 'completed', 5 * HOUR, [[10, 'Hosting from SA, tell me if the ping is bad.']]),
    plain(1005, 'nt', 'PS4', 7, 13, [13, 7, 13], 'completed', 9 * HOUR, [[7, 'Added you on PSN.']]),
    plain(1006, 'nt', 'PC', 14, 17, [14, 14], 'completed', 20 * HOUR),
    plain(1007, '012', 'PPSSPP', 15, 16, [16, 15, 15], 'completed', 2 * DAY, [[16, 'Rematch next week?']]),
    plain(1008, 'nt', 'PC', 18, 19, [19, 19], 'completed', 3 * DAY),
    plain(1009, '012', 'PPSSPP', 20, 21, [21, 20, 20], 'completed', 5 * DAY),
    plain(1013, '012', 'PPSSPP', 11, 20, [11, 20, 11], 'completed', 2 * DAY, [[20, 'GG']]),
    plain(1014, 'nt', 'PS4', 12, 17, [], 'cancelled', 6 * HOUR),
    plain(1015, 'nt', 'PC', 11, 18, [11], 'voided', 3 * DAY),
    // Already ruled, so the Disputed players have dispute records.
    ruled(1010, '012', 5, 10, [10, 5, 10], 'uphold', 2, 'The replay shows no lag in game 3. The result stands.', 9 * DAY),
    ruled(1011, '012', 5, 11, [11, 5, 11], 'overturn', 3, 'Game 3 ended on a desync; the footage shows Ember Quill ahead.', 6 * DAY),
    ruled(1012, 'nt', 12, 14, [14, 14], 'void', 2, 'Both players were on different patch versions. Nobody could have won fairly.', 4 * DAY),
    ruled(1016, 'nt', 19, 8, [8, 19, 8], 'uphold', 3, 'No evidence of a disconnect. Upheld.', 12 * DAY),
    ruled(1017, '012', 9, 15, [15, 15], 'uphold', 4, 'Footage confirms both wins.', 8 * DAY),
    ruled(1018, 'nt', 13, 7, [7, 13, 7], 'replay', 2, 'Game 3 was cut short by a server outage. Replay it.', 11 * DAY),
    ruled(1019, '012', 16, 21, [21, 21], 'uphold', 4, 'The stage was agreed in chat beforehand. The result stands.', 15 * DAY),
    ...olderCases(),
    // The open Disputed matches: the case list.
    disputed(
      2001, '012', 'PPSSPP', 5, 6, [6, 5, 6], [3],
      'Kaito paused the emulator in game 3 when I had them on low HP, then resumed after my combo dropped.',
      [
        'Game 3 froze for about four seconds right as I started the HP attack. That was not a lag spike, the timer stopped. My screenshot shows the frozen frame.',
        'I did not pause anything. My netplay window showed a resync, which happens on long-distance matches. The screenshot shows the resync notice.',
      ],
      12 * MIN,
      [[6, 'Hosting, room is up.'], [5, 'Joining.'], [5, 'Did you just pause?'], [6, 'No, it resynced on my end.']],
    ),
    disputed(
      2002, 'nt', 'PS4', 7, 13, [13, 13], [1, 2],
      'Lumi used a summon glitch in both games that the community agreed not to use in ranked.',
      [
        'The Odin glitch was banned in the ranked rules post. They used it twice, it is in both of my screenshots.',
        'It is not a glitch, it is how the summon works. Nothing in the ranked rules page names it.',
      ],
      3 * HOUR,
      [[13, 'GG'], [7, 'You know that summon trick is banned, right?']],
    ),
    disputed(
      2003, 'nt', 'PC', 8, 19, [19, 19], [2],
      'Bram reported game 2 as his win, but I won it.',
      [
        'I won game 2 with a last-second HP attack. Bram reported it as his before I could check, which ended the match 2-0.',
        'Game 2 was mine, the replay on my side shows a trade where I landed first.',
      ],
      26 * HOUR,
      [[19, 'gg'], [8, 'Wait, game 2 was mine?']],
    ),
    disputed(
      2005, '012', 'PPSSPP', 20, 21, [21, 21], [1],
      'Hollis was on a different stage setting than we agreed in chat.',
      [
        'We agreed on Dream\'s End and Hollis loaded Kefka\'s Tower for game 1, which I only noticed after.',
        'Selene agreed to the stage once it loaded. They only raised it after losing.',
      ],
      40 * MIN,
      [[20, 'Dream\'s End?'], [21, 'Sure'], [20, 'That isn\'t Dream\'s End...']],
    ),
    disputed(
      2006, 'nt', 'PC', 14, 17, [17, 14, 17], [3],
      'Hana disconnected in game 3 and the win was given to her on reconnect.',
      [
        'The match dropped in game 3 when I was ahead by two HP bars. When we reconnected the game counted her win.',
        'Teo\'s connection dropped, not mine. The game counted the result itself.',
      ],
      5 * HOUR,
      [[17, 'Reconnecting...'], [14, 'That should not count.']],
    ),
  ]

  // A Replay that was disputed again: the first dispute and its Replay Ruling are kept as an earlier dispute.
  const replayed = disputed(
    2004, '012', 'PPSSPP', 15, 16, [16, 16], [2],
    'Caspian lagged out on purpose in the replayed game 2 whenever I started a combo.',
    [
      'Every time I started a bravery combo in the Replay, Caspian\'s character froze and warped. My screenshot shows the lag meter.',
      'My connection was bad that night, I said so in chat. I did not do it on purpose and I still won the round.',
    ],
    2 * DAY,
    [[15, 'Ready for the Replay?'], [16, 'Yes, hosting now. My wifi is shaky tonight.']],
  )
  replayed.earlierDisputes = [
    {
      games: [2],
      reason: 'Game 2 desynced and the emulator gave Caspian the win.',
      by: 15,
      at: at(3 * DAY),
      statements: {
        15: statement('The netplay desync gave Caspian the round. My screenshot shows the desync warning.', 3 * DAY - 10),
        16: statement('I saw no desync. The win was clean.', 3 * DAY - 30),
      },
      ruling: { outcome: 'replay', reason: 'The desync warning is clear. Replay game 2.', at: at(2 * DAY + 5 * HOUR), byId: 3 },
    },
  ]
  // Played and disputed 3 days ago, ruled a Replay, replayed and disputed again 2 days ago.
  replayed.createdAt = at(3 * DAY + HOUR)
  replayed.messages = [
    say(null, winsLine(1, 16, 16), 3 * DAY + 40),
    say(null, winsLine(2, 16, 16), 3 * DAY + 20),
    say(null, 'Result disputed. An Admin will review it.', 3 * DAY),
    say(null, 'Ruling: replay from game 2. Finish the match within 48 hours.', 2 * DAY + 5 * HOUR),
    say(15, 'Ready for the Replay?', 2 * DAY + 40),
    say(16, 'Yes, hosting now. My wifi is shaky tonight.', 2 * DAY + 38),
    say(null, winsLine(2, 16, 16), 2 * DAY + 15),
    say(null, 'Result disputed. An Admin will review it.', 2 * DAY),
  ]
  matches.push(replayed)

  // Open matches that Help requests are about.
  matches.push(
    plain(3001, '012', 'PPSSPP', 10, 12, [10], 'active', 20 * MIN, [
      [10, 'Room is up.'],
      [10, 'Are you there? It has been 20 minutes.'],
    ]),
    plain(3002, 'nt', 'PS4', 18, 11, [11, 11], 'reported', 90 * MIN, [[11, 'GG, reported.']], 11),
  )

  // Screenshots: both sides of 2001, Mira on 2002, an earlier-dispute one on 2004, and both sides of 1011,
  // which is already Ruled and has Help requests.
  const byId = (id: number) => matches.find((m) => m.id === id)!
  byId(2001).screenshots = [shot(5, 'Game 3 · frozen frame · timer stopped at 41', 11), shot(6, 'Game 3 · netplay resync notice', 8), shot(5, 'Game 3 · result screen', 10)]
  byId(2002).screenshots = [shot(7, 'Game 1 · Odin summon glitch', 3 * HOUR - 5), shot(7, 'Game 2 · Odin summon glitch again', 3 * HOUR - 6)]
  byId(2004).screenshots = [shot(15, 'Game 2 · desync warning', 3 * DAY - 12, 0), shot(15, 'Replayed game 2 · lag meter', 2 * DAY - 3, 1)]
  byId(1011).screenshots = [shot(5, 'Game 3 · result screen', 6 * DAY + 2 * HOUR), shot(11, 'Game 3 · desync notice', 6 * DAY + HOUR)]

  // Claims on the open cases: 2002 and 2006 by the visitor, 2003 by Rook, 2004 by Vespera. 2001 and 2005 are Unclaimed.
  byId(2002).claim = { byId: VISITOR_ID, at: at(2 * HOUR) }
  byId(2006).claim = { byId: VISITOR_ID, at: at(4 * HOUR) }
  byId(2003).claim = { byId: 2, at: at(20 * HOUR) }
  byId(2004).claim = { byId: 3, at: at(30 * HOUR) }

  const helpRequests: DemoHelpRequest[] = [
    { id: 1, matchId: 3001, by: 10, message: 'My opponent accepted the match but has not joined the room or replied for 20 minutes.', at: at(18 * MIN), claim: null, closed: null },
    {
      id: 2,
      matchId: 1013,
      by: 20,
      message: 'I found a clip after the match showing Pia using a speed cheat in game 3. Link is in my profile.',
      at: at(7 * HOUR),
      claim: { byId: 4, at: at(6 * HOUR) },
      closed: null,
    },
    {
      id: 3,
      matchId: 3002,
      by: 18,
      message: 'Pia reported 2-0 but game 2 was mine. I can\'t dispute until the result is final?',
      at: at(75 * MIN),
      claim: { byId: VISITOR_ID, at: at(60 * MIN) },
      closed: null,
    },
    {
      id: 4,
      matchId: 1006,
      by: 17,
      message: 'Can an Admin check my opponent\'s Steam ID? It did not match the one on the site.',
      at: at(19 * HOUR),
      claim: null,
      closed: { byId: 2, at: at(15 * HOUR), reason: 'Checked with both players: Teo changed their Steam name last week. Nothing wrong.' },
    },
    // Both players of Ruled match 1011 asked about it. Player 11 also asked about 3002, as its second player.
    {
      id: 5,
      matchId: 1011,
      by: 5,
      message: 'I have a longer clip of game 3 that the Ruling did not cover. Can someone look again?',
      at: at(2 * DAY + 3 * HOUR),
      claim: { byId: VISITOR_ID, at: at(2 * DAY + HOUR) },
      closed: null,
    },
    {
      id: 6,
      matchId: 1011,
      by: 11,
      message: 'Ember keeps messaging me about this match after the Ruling. Please ask them to stop.',
      at: at(4 * DAY + 22 * HOUR),
      claim: null,
      closed: { byId: 2, at: at(4 * DAY + 18 * HOUR), reason: 'Spoke to Ember Quill. The Ruling stands and the messages have stopped.' },
    },
    { id: 7, matchId: 3002, by: 11, message: 'Rafa says game 2 was theirs, but my result screen shows my win. Please check it.', at: at(10 * MIN), claim: null, closed: null },
  ]

  // The Admin log, oldest first; ids are given in that order.
  const rows: Omit<DemoLogEntry, 'id'>[] = []
  const log = (minutesAgo: number, actorId: number | null, action: string, reason: string, more: Partial<DemoLogEntry> = {}) =>
    rows.push({ actorId, action, matchId: null, targetId: null, details: {}, ...more, reason, at: at(minutesAgo) })

  log(120 * DAY, VISITOR_ID, 'appoint_admin', 'Has run the EU weeklies for two years. Trusted by everyone.', { targetId: 2 })
  log(100 * DAY, VISITOR_ID, 'appoint_admin', 'Needed EU cover for disputes.', { targetId: 22 })
  log(90 * DAY, VISITOR_ID, 'appoint_admin', 'NA cover, and knows NT inside out.', { targetId: 3 })
  log(60 * DAY, VISITOR_ID, 'appoint_admin', 'Volunteered to help with NT cases.', { targetId: 23 })
  log(40 * DAY, 23, 'step_down', 'Not enough time with the new job. Happy to come back later.', { targetId: 23 })
  log(30 * DAY, VISITOR_ID, 'remove_admin', 'Inactive for two months.', { targetId: 22 })
  log(21 * DAY, VISITOR_ID, 'appoint_admin', 'OCE cover, so cases there don\'t wait overnight.', { targetId: 4 })

  // Every ruled match: Claim, sometimes a release or takeover, then the Ruling.
  for (const m of matches.filter((x) => x.ruling)) {
    const r = m.ruling!
    const rulingAt = (now - new Date(r.at).getTime()) / 60_000
    if (m.id === 1016) {
      log(rulingAt + 3 * HOUR, 4, 'claim', 'Claimed the case.', { matchId: m.id })
      log(rulingAt + 2 * HOUR, 4, 'release_claim', 'Released the Claim.', { matchId: m.id, targetId: 4 })
    }
    if (m.id === 1019) {
      log(rulingAt + 2 * HOUR, 2, 'claim', 'Claimed the case.', { matchId: m.id })
      log(rulingAt + 60, VISITOR_ID, 'take_over_claim', 'Took over the case.', { matchId: m.id, targetId: 2 })
      log(rulingAt + 30, VISITOR_ID, 'release_claim', 'Released the Claim.', { matchId: m.id, targetId: VISITOR_ID })
    }
    log(rulingAt + 45, r.byId, 'claim', 'Claimed the case.', { matchId: m.id })
    const details: Record<string, unknown> = { outcome: r.outcome, winnerId: r.outcome === 'replay' ? null : m.winner, claimedById: r.byId }
    if (r.outcome === 'overturn') details.corrections = [{ n: m.games.length, from: m.b, to: m.a }]
    if (r.outcome === 'replay') Object.assign(details, { fromGame: m.games.length, deadline: at(rulingAt - 48 * HOUR) })
    log(rulingAt, r.byId, 'ruling', r.reason, { matchId: m.id, details })
  }
  // 2004's first dispute: its Replay Ruling.
  log(3 * DAY - 60, 3, 'claim', 'Claimed the case.', { matchId: 2004 })  // the first dispute
  log(2 * DAY + 5 * HOUR, 3, 'ruling', 'The desync warning is clear. Replay game 2.', {
    matchId: 2004,
    details: { outcome: 'replay', winnerId: null, claimedById: 3, fromGame: 2, deadline: at(5 * HOUR) },
  })

  // Results that confirmed themselves when the loser didn't respond.
  for (const m of matches.filter((x) => x.status === 'completed' && !x.ruling && x.id !== 1001 && x.id !== 1002)) {
    const wins = m.games.filter((g) => g.winner === m.winner).length
    log((now - new Date(m.finishedAt!).getTime()) / 60_000, null, 'auto_confirm', "The opponent didn't confirm or dispute the reported result within 2 hours.", {
      matchId: m.id,
      targetId: m.reportedBy === m.a ? m.b : m.a,
      details: { winnerId: m.winner, reportedById: m.reportedBy, score: `${wins}-${m.games.length - wins}` },
    })
    const confirmed = m.messages.find((msg) => msg.text === 'Result confirmed.')!
    confirmed.text = 'Result confirmed automatically after 2 hours.'
    // The worker confirms within seconds of the deadline: move the match earlier so its last game was
    // reported exactly 2 hours before the confirmation.
    const lastGame = Math.max(...m.messages.filter((msg) => msg.from === null && msg.text.startsWith('Game ')).map((msg) => Date.parse(msg.at)))
    const shift = 2 * HOUR * 60_000 - (Date.parse(confirmed.at) - lastGame)
    const earlier = (iso: string) => new Date(Date.parse(iso) - shift).toISOString()
    for (const msg of m.messages) if (msg !== confirmed) msg.at = earlier(msg.at)
    m.createdAt = earlier(m.createdAt)
  }
  log(4 * DAY - 10, VISITOR_ID, 'void_match', 'Sable\'s emulator kept crashing on load; neither of us could play.', { matchId: 1003, details: { from: 'active' } })
  log(3 * DAY, 2, 'void_match', 'Rafa Lindo vanished after game 1 and never came back.', { matchId: 1015, details: { from: 'active' } })
  const oldest = byId(913)
  const closedAgo = (now - new Date(oldest.finishedAt!).getTime()) / 60_000
  oldest.screenshots = [shot(oldest.a, 'Game 3 · result screen', closedAgo + 4 * HOUR), shot(oldest.b, 'Game 3 · result screen', closedAgo + 3 * HOUR)]
  for (const old of oldest.screenshots) old.removed = true
  log(closedAgo - 90 * DAY, null, 'purge_screenshots', 'Deleted 2 dispute screenshots, 90 days after the case closed.', { matchId: 913, details: { count: 2 } })

  // Help requests 4 and 6, claimed and closed by Rook.
  log(17 * HOUR, 2, 'claim', 'Claimed the case.', { matchId: 1006, details: { helpRequestId: 4 } })
  log(15 * HOUR, 2, 'close_help_request', helpRequests[3].closed!.reason, { matchId: 1006, details: { helpRequestId: 4, claimedById: 2 } })
  log(4 * DAY + 19 * HOUR, 2, 'claim', 'Claimed the case.', { matchId: 1011, details: { helpRequestId: 6 } })
  log(4 * DAY + 18 * HOUR, 2, 'close_help_request', helpRequests[5].closed!.reason, { matchId: 1011, details: { helpRequestId: 6, claimedById: 2 } })
  log(2 * DAY + HOUR, VISITOR_ID, 'claim', 'Claimed the case.', { matchId: 1011, details: { helpRequestId: 5 } })

  // The Claims that are open now, and a released one that made room for them.
  log(30 * HOUR, 3, 'claim', 'Claimed the case.', { matchId: 2004 })
  log(22 * HOUR, 4, 'claim', 'Claimed the case.', { matchId: 2003 })
  log(21 * HOUR, 4, 'release_claim', 'Released the Claim.', { matchId: 2003, targetId: 4 })
  log(20 * HOUR, 2, 'claim', 'Claimed the case.', { matchId: 2003 })
  log(6 * HOUR, 4, 'claim', 'Claimed the case.', { matchId: 1013, details: { helpRequestId: 2 } })
  log(5 * HOUR, 2, 'claim', 'Claimed the case.', { matchId: 2006 })
  log(4 * HOUR, VISITOR_ID, 'take_over_claim', 'Took over the case.', { matchId: 2006, targetId: 2 })
  log(2 * HOUR, VISITOR_ID, 'claim', 'Claimed the case.', { matchId: 2002 })
  log(60 * MIN, VISITOR_ID, 'claim', 'Claimed the case.', { matchId: 3002, details: { helpRequestId: 3 } })

  // Chat in time order, numbered in that order.
  let n = 1
  for (const m of matches) {
    m.messages.sort((x, y) => x.at.localeCompare(y.at))
    for (const msg of m.messages) msg.id = n++
  }

  rows.sort((x, y) => x.at.localeCompare(y.at))
  return { players, matches, helpRequests, log: rows.map((r, i) => ({ id: i + 1, ...r })) }
}
