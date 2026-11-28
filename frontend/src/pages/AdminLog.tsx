import { useEffect, useId, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import RoleGate from '../components/RoleGate'
import { Avatar, Btn, Card, Sub } from '../components/ui'
import { MAX_REASON, api, errorMessage, type AdminLogEntry, type AdminLogPage } from '../lib/api'
import { FIELD, cx } from '../lib/format'
import { useApp } from '../state/AppState'

type Kind = 'case' | 'decision' | 'removal' | 'other'

/** Each action's badge label and colour, in the order the Action filter lists them. */
const ACTIONS: Record<string, { label: string; kind: Kind }> = {
  claim: { label: 'Claim', kind: 'case' },
  release_claim: { label: 'Release', kind: 'case' },
  take_over_claim: { label: 'Take over', kind: 'case' },
  ruling: { label: 'Ruling', kind: 'decision' },
  close_help_request: { label: 'Close', kind: 'decision' },
  auto_confirm: { label: 'Auto-confirm', kind: 'decision' },
  void_match: { label: 'Void', kind: 'removal' },
  purge_screenshots: { label: 'Screenshot purge', kind: 'removal' },
  replay_not_finished: { label: 'Replay not finished', kind: 'other' },
  appoint_admin: { label: 'Appoint', kind: 'other' },
  remove_admin: { label: 'Remove', kind: 'removal' },
  step_down: { label: 'Step down', kind: 'other' },
}
const BADGE: Record<Kind, string> = {
  case: 'border-crystal-soft text-crystal-soft',
  decision: 'border-gold-note text-gold-note',
  removal: 'border-chaos-soft text-chaos-soft',
  other: 'border-line-strong text-fg',
}
/** The Admin filter's value for system actions, as the API takes it. */
const SYSTEM = 'system'
const LINK = 'font-semibold text-gold-note hover:text-crystal-soft'

/** The Admin panel's Log tab: the Admin log. */
export default function AdminLog() {
  return (
    <RoleGate allow={['admin', 'master']} who="Admins">
      <AdminArea />
    </RoleGate>
  )
}

function AdminArea() {
  const { user } = useApp()
  return (
    <div className="flex flex-col gap-6">
      <p className="m-0 max-w-2xl text-sm text-muted">
        Every Admin, Master and system action, with the reason given. Nobody can edit or delete an entry.
      </p>
      <LogList />
      {user?.role === 'admin' && <StepDown />}
    </div>
  )
}

/** The log, a page at a time. The filters and page live in the address and run on the server, across the whole log. */
function LogList() {
  const [params, setParams] = useSearchParams()
  const action = params.get('action') ?? ''
  const actor = params.get('actor') ?? ''
  const page = Math.max(1, Number(params.get('page')) || 1)
  const [data, setData] = useState<AdminLogPage | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Listing every Admin is Master-only, so the Admin filter offers the actors seen in the entries loaded so far.
  const [seen, setSeen] = useState<Record<string, string>>({})
  const id = useId()

  useEffect(() => {
    let current = true
    api.adminLog(page, { action, actor }).then(
      (d) => {
        if (!current) return
        setData(d)
        setError(null)
        const names = d.entries.flatMap((e) => (e.actor ? [[String(e.actor.id), e.actor.displayName] as const] : []))
        setSeen((s) => ({ ...s, ...Object.fromEntries(names) }))
      },
      (e) => current && setError(errorMessage(e)),
    )
    return () => {
      current = false
    }
  }, [page, action, actor])

  /** Changes a filter or the page. A new filter starts again at page 1. */
  const update = (changes: Record<string, string>) =>
    setParams((p) => {
      const next = new URLSearchParams(p)
      if (!('page' in changes)) next.delete('page')
      for (const [k, v] of Object.entries(changes)) {
        if (v) next.set(k, v)
        else next.delete(k)
      }
      return next
    })

  // An actor picked from the address before any of their entries loaded still needs an option.
  const unseen = actor && actor !== SYSTEM && !seen[actor] ? { [actor]: `Player #${actor}` } : {}
  const actors = Object.entries({ ...unseen, ...seen }).sort(([, a], [, b]) => a.localeCompare(b))
  const filtered = !!(action || actor)

  return (
    <section aria-label="Admin log entries" className="@container flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex min-w-0 flex-[1_1_10rem] flex-col gap-1 sm:flex-[0_1_13rem]">
          <label htmlFor={`${id}-action`} className="text-xs font-semibold">
            Action
          </label>
          <select id={`${id}-action`} value={action} onChange={(e) => update({ action: e.target.value })} className={FIELD}>
            <option value="">All actions</option>
            {Object.entries(ACTIONS).map(([value, a]) => (
              <option key={value} value={value}>
                {a.label}
              </option>
            ))}
          </select>
        </div>
        <div className="flex min-w-0 flex-[1_1_10rem] flex-col gap-1 sm:flex-[0_1_13rem]">
          <label htmlFor={`${id}-actor`} className="text-xs font-semibold">
            Admin
          </label>
          <select id={`${id}-actor`} value={actor} onChange={(e) => update({ actor: e.target.value })} className={FIELD}>
            <option value="">All Admins</option>
            <option value={SYSTEM}>System</option>
            {actors.map(([value, name]) => (
              <option key={value} value={value}>
                {name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error ? (
        <p role="alert" className="m-0 text-sm text-chaos-soft">
          {error}
        </p>
      ) : !data ? (
        <Sub>Loading…</Sub>
      ) : data.entries.length === 0 ? (
        filtered ? (
          <Sub>No log entries match these filters.</Sub>
        ) : (
          <Card>
            <p className="m-0 text-sm">Nothing logged yet.</p>
          </Card>
        )
      ) : (
        <ol className="m-0 list-none rounded border border-line p-0">
          {data.entries.map((e) => (
            <LogRow key={e.id} entry={e} />
          ))}
        </ol>
      )}

      {data && !error && (data.page > 1 || data.hasMore) && (
        <nav aria-label="Admin log pages" className="flex items-center gap-3">
          <Btn variant="ghost" disabled={data.page <= 1} onClick={() => update({ page: String(data.page - 1) })}>
            Newer
          </Btn>
          <Sub>Page {data.page}</Sub>
          <Btn variant="ghost" disabled={!data.hasMore} onClick={() => update({ page: String(data.page + 1) })}>
            Older
          </Btn>
        </nav>
      )}
    </section>
  )
}

/** "21 Nov, 12:00", with the year when it isn't this year. */
const when = (iso: string) => {
  const d = new Date(iso)
  return d.toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    ...(d.getFullYear() !== new Date().getFullYear() && { year: 'numeric' }),
    hour: '2-digit',
    minute: '2-digit',
  })
}

/**
 * One entry: the time, who acted, the action and what it acted on, then the reason. On a wide panel they sit in
 * columns on one line; on a narrow one the badge, actor and time lead, and the target and reason wrap below.
 */
function LogRow({ entry }: { entry: AdminLogEntry }) {
  const action = ACTIONS[entry.action] ?? { label: entry.action, kind: 'other' as const }
  const helpRequestId = entry.details.helpRequestId
  const player = entry.target && entry.target.id !== entry.actor?.id ? entry.target : null
  return (
    <li className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 border-b border-line px-3 py-2 text-sm last:border-b-0 @3xl:grid-cols-[7.5rem_minmax(0,10rem)_8.5rem_minmax(0,10rem)_minmax(0,1fr)] @3xl:items-baseline @3xl:gap-x-3">
      <time
        dateTime={entry.at}
        className="col-start-3 row-start-1 whitespace-nowrap text-right text-xs text-muted @3xl:col-start-1 @3xl:text-left"
      >
        {when(entry.at)}
      </time>
      <span className="col-start-2 row-start-1 flex min-w-0 items-center gap-1.5 self-center">
        {entry.actor ? (
          <Avatar name={entry.actor.displayName} size={22} />
        ) : (
          <span
            aria-hidden
            className="inline-flex size-[22px] flex-none items-center justify-center rounded-full border-[1.5px] border-dashed border-line-strong text-[9px] text-muted"
          >
            ◆
          </span>
        )}
        <span className={cx('wrap-anywhere', entry.actor ? 'font-semibold' : 'text-muted')}>
          {entry.actor?.displayName ?? 'System'}
        </span>
      </span>
      <span className="col-start-1 row-start-1 @3xl:col-start-3">
        <span className={cx('inline-block whitespace-nowrap rounded border px-1.5 text-xs font-semibold', BADGE[action.kind])}>
          {action.label}
        </span>
      </span>
      {(entry.matchId !== null || player) && (
        <span className="col-span-full row-start-2 flex min-w-0 flex-wrap gap-x-2 @3xl:col-span-1 @3xl:col-start-4 @3xl:row-start-1">
          {entry.matchId !== null && (
            <Link
              to={typeof helpRequestId === 'number' ? `/admin/help-requests/${helpRequestId}` : `/admin/cases/${entry.matchId}`}
              className={cx(LINK, 'whitespace-nowrap')}
            >
              Match #{entry.matchId}
            </Link>
          )}
          {player && (
            <Link to={`/players/${player.id}`} className={cx(LINK, 'wrap-anywhere')}>
              {player.displayName}
            </Link>
          )}
        </span>
      )}
      <p className="col-span-full m-0 wrap-anywhere whitespace-pre-wrap text-fg-dim @3xl:col-span-1 @3xl:col-start-5 @3xl:row-start-1">
        {entry.reason}
      </p>
    </li>
  )
}

function StepDown() {
  const { stepDown } = useApp()
  const navigate = useNavigate()
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const id = useId()

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!reason.trim()) return setError('Say why you are stepping down.')
    setBusy(true)
    try {
      await stepDown(reason.trim())
      navigate('/')
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <section aria-labelledby={`${id}-title`} className="da-card flex max-w-xl flex-col gap-3">
      <h2 id={`${id}-title`} className="m-0 text-lg font-semibold">
        Step down
      </h2>
      <p className="m-0 text-sm text-muted">
        You lose Admin access straight away. Your past Rulings stand, and the Master can appoint you again later.
      </p>
      <form onSubmit={submit} className="flex flex-col gap-2" noValidate>
        <label htmlFor={`${id}-reason`} className="text-sm font-semibold">
          Why are you stepping down?
        </label>
        <textarea
          id={`${id}-reason`}
          value={reason}
          onChange={(e) => {
            setReason(e.target.value)
            setError(null)
          }}
          rows={2}
          maxLength={MAX_REASON}
          aria-describedby={error ? `${id}-error` : undefined}
          aria-invalid={error ? true : undefined}
          className={FIELD}
        />
        {error && (
          <span id={`${id}-error`} role="alert" className="text-xs text-chaos-soft">
            {error}
          </span>
        )}
        <div>
          <Btn type="submit" variant="chaos" disabled={busy}>
            Step down
          </Btn>
        </div>
      </form>
    </section>
  )
}
