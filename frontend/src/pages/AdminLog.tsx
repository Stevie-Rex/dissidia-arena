import { useEffect, useId, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import RoleGate from "../components/RoleGate";
import { Avatar, Btn, Card, Sub } from "../components/ui";
import {
  MAX_REASON,
  api,
  errorMessage,
  type AdminLogEntry,
  type AdminLogPage,
} from "../lib/api";
import { FIELD, cx } from "../lib/format";
import { useApp } from "../state/AppState";

/** A badge's colour, as approved in lab round 2: claims in Cosmos blue, Rulings gold, closing green, removals red. */
type Tone = "cosmos" | "gold" | "win" | "chaos";

/** Each action's badge label and colour, in the order the Action filter lists them. */
const ACTIONS: Record<string, { label: string; tone: Tone }> = {
  claim: { label: "Claim", tone: "cosmos" },
  release_claim: { label: "Release", tone: "cosmos" },
  take_over_claim: { label: "Take over", tone: "cosmos" },
  ruling: { label: "Ruling", tone: "gold" },
  replay_not_finished: { label: "Replay not finished", tone: "gold" },
  close_help_request: { label: "Close", tone: "win" },
  auto_confirm: { label: "Auto-confirm", tone: "win" },
  void_match: { label: "Void", tone: "chaos" },
  purge_screenshots: { label: "Screenshot purge", tone: "chaos" },
  appoint_admin: { label: "Appoint", tone: "win" },
  remove_admin: { label: "Remove", tone: "chaos" },
  step_down: { label: "Step down", tone: "chaos" },
};
const TONE: Record<Tone, string> = {
  cosmos: "[--badge:var(--color-crystal)]",
  gold: "[--badge:var(--color-gold)]",
  win: "[--badge:var(--color-win)]",
  chaos: "[--badge:var(--color-chaos)]",
};
/** Text in the badge's colour on a faint tint of it, as in the lab. */
const BADGE =
  "inline-block whitespace-nowrap rounded border border-[color-mix(in_srgb,var(--badge)_55%,var(--color-card))] bg-[color-mix(in_srgb,var(--badge)_10%,var(--color-card))] px-1.5 text-xs font-semibold text-(--badge)";
/** The Admin filter's value for system actions, as the API takes it. */
const SYSTEM = "system";
const LINK = "font-semibold text-gold-note hover:text-crystal-soft";

/** The Admin panel's Log tab: the Admin log. */
export default function AdminLog() {
  return (
    <RoleGate allow={["admin", "master"]} who="Admins">
      <AdminArea />
    </RoleGate>
  );
}

function AdminArea() {
  const { user } = useApp();
  return (
    <div className="flex flex-col gap-6">
      <p className="m-0 max-w-2xl text-sm text-muted">
        Every Admin, Master and system action, with the reason given. Nobody can
        edit or delete an entry.
      </p>
      <LogList />
      {user?.role === "admin" && <StepDown />}
    </div>
  );
}

/** The log, a page at a time. The filters and page live in the address and run on the server, across the whole log. */
function LogList() {
  const [params, setParams] = useSearchParams();
  const action = params.get("action") ?? "";
  const actor = params.get("actor") ?? "";
  const page = Math.max(1, Number(params.get("page")) || 1);
  // The loaded page, with the filters it was loaded under.
  const [loaded, setLoaded] = useState<{
    filters: string;
    data: AdminLogPage;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Listing every Admin is Master-only, so the Admin filter offers the actors seen in the entries loaded so far.
  const [seenActors, setSeenActors] = useState<Record<string, string>>({});
  const id = useId();
  const filters = JSON.stringify([action, actor]);
  const data = loaded?.data;
  // After a filter changes, the old page stays on show until the new one arrives; its page numbers don't apply.
  const stale = loaded?.filters !== filters;

  useEffect(() => {
    let current = true;
    api.adminLog(page, { action, actor }).then(
      (d) => {
        if (!current) return;
        setLoaded({ filters: JSON.stringify([action, actor]), data: d });
        setError(null);
        const names = d.entries.flatMap((e) =>
          e.actor ? [[String(e.actor.id), e.actor.displayName] as const] : [],
        );
        setSeenActors((s) => ({ ...s, ...Object.fromEntries(names) }));
      },
      (e) => current && setError(errorMessage(e)),
    );
    return () => {
      current = false;
    };
  }, [page, action, actor]);

  /** Changes a filter or the page. A new filter starts again at page 1. */
  const setQuery = (changes: Record<string, string>) =>
    setParams((p) => {
      const next = new URLSearchParams(p);
      if (!("page" in changes)) next.delete("page");
      for (const [k, v] of Object.entries(changes)) {
        if (v) next.set(k, v);
        else next.delete(k);
      }
      return next;
    });

  // An actor picked from the address before any of their entries loaded still needs an option.
  const unseen =
    actor && actor !== SYSTEM && !seenActors[actor]
      ? { [actor]: `Player #${actor}` }
      : {};
  const actors = Object.entries({ ...unseen, ...seenActors }).sort(
    ([, a], [, b]) => a.localeCompare(b),
  );
  const filtered = !!(action || actor);

  return (
    <section
      aria-label="Admin log entries"
      className="@container flex flex-col gap-3"
    >
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex min-w-0 flex-[1_1_10rem] flex-col gap-1 sm:flex-[0_1_13rem]">
          <label htmlFor={`${id}-action`} className="text-xs font-semibold">
            Action
          </label>
          <select
            id={`${id}-action`}
            value={action}
            onChange={(e) => setQuery({ action: e.target.value })}
            className={FIELD}
          >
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
          <select
            id={`${id}-actor`}
            value={actor}
            onChange={(e) => setQuery({ actor: e.target.value })}
            className={FIELD}
          >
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
          <Btn
            variant="ghost"
            disabled={stale || data.page <= 1}
            onClick={() => setQuery({ page: String(data.page - 1) })}
          >
            Newer
          </Btn>
          <Sub>Page {data.page}</Sub>
          <Btn
            variant="ghost"
            disabled={stale || !data.hasMore}
            onClick={() => setQuery({ page: String(data.page + 1) })}
          >
            Older
          </Btn>
        </nav>
      )}
    </section>
  );
}

/** The day ("21 Nov", with the year when it isn't this year) and the time ("12:00") of an entry. */
const logTime = (iso: string) => {
  const d = new Date(iso);
  const day = d.toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    ...(d.getFullYear() !== new Date().getFullYear() && { year: "numeric" }),
  });
  return {
    day,
    time: d.toLocaleTimeString(undefined, {
      hour: "2-digit",
      minute: "2-digit",
    }),
  };
};

/**
 * One entry: the time, who acted, the action, what it acted on and the reason, in that order at every width. On a wide
 * panel they are five columns; on a narrow one the time, actor and badge make the first line and the target and reason
 * flow onto the next.
 */
function LogRow({ entry }: { entry: AdminLogEntry }) {
  const action = ACTIONS[entry.action] ?? {
    label: entry.action,
    tone: "cosmos" as const,
  };
  const { helpRequestId } = entry.details;
  // A match never disputed has no page an Admin can open, so it is named without a link.
  const casePage =
    typeof helpRequestId === "number"
      ? `/admin/help-requests/${helpRequestId}`
      : entry.hasCase
        ? `/admin/cases/${entry.matchId}`
        : null;
  const player =
    entry.target && entry.target.id !== entry.actor?.id ? entry.target : null;
  const { day, time } = logTime(entry.at);
  return (
    <li className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 border-b border-line px-2.5 py-2 text-sm last:border-b-0 @3xl:grid-cols-[7.5rem_minmax(0,10rem)_8.5rem_minmax(0,10rem)_minmax(0,1fr)] @3xl:items-start @3xl:gap-x-3 @3xl:px-3">
      <time
        dateTime={entry.at}
        className="text-xs leading-tight text-muted @3xl:pt-1"
      >
        <span className="block whitespace-nowrap @3xl:inline">{day}</span>
        <span className="@3xl:before:content-[',_']">{time}</span>
      </time>
      <span className="flex min-w-0 items-center gap-1.5">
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
        <span
          className={cx(
            "wrap-anywhere",
            entry.actor ? "font-semibold" : "text-muted",
          )}
        >
          {entry.actor?.displayName ?? "System"}
        </span>
      </span>
      <span className="@3xl:pt-0.5">
        <span className={cx(BADGE, TONE[action.tone])}>{action.label}</span>
      </span>
      <span className="col-span-full flex min-w-0 flex-wrap items-baseline gap-x-2 @3xl:contents">
        {(entry.matchId !== null || player) && (
          <span className="flex min-w-0 flex-wrap gap-x-2 @3xl:pt-0.5">
            {entry.matchId !== null &&
              (casePage ? (
                <Link to={casePage} className={cx(LINK, "whitespace-nowrap")}>
                  Match #{entry.matchId}
                </Link>
              ) : (
                <span className="whitespace-nowrap">Match #{entry.matchId}</span>
              ))}
            {player && (
              <Link
                to={`/players/${player.id}`}
                className={cx(LINK, "wrap-anywhere")}
              >
                {player.displayName}
              </Link>
            )}
          </span>
        )}
        <p className="m-0 min-w-0 wrap-anywhere whitespace-pre-wrap text-fg-dim @3xl:col-start-5 @3xl:pt-0.5">
          {entry.reason}
        </p>
      </span>
    </li>
  );
}

function StepDown() {
  const { stepDown } = useApp();
  const navigate = useNavigate();
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const id = useId();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!reason.trim()) return setError("Say why you are stepping down.");
    setBusy(true);
    try {
      await stepDown(reason.trim());
      navigate("/");
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <section
      aria-labelledby={`${id}-title`}
      className="da-card flex max-w-xl flex-col gap-3"
    >
      <h2 id={`${id}-title`} className="m-0 text-lg font-semibold">
        Step down
      </h2>
      <p className="m-0 text-sm text-muted">
        You lose Admin access straight away. Your past Rulings stand, and the
        Master can appoint you again later.
      </p>
      <form onSubmit={submit} className="flex flex-col gap-2" noValidate>
        <label htmlFor={`${id}-reason`} className="text-sm font-semibold">
          Why are you stepping down?
        </label>
        <textarea
          id={`${id}-reason`}
          value={reason}
          onChange={(e) => {
            setReason(e.target.value);
            setError(null);
          }}
          rows={2}
          maxLength={MAX_REASON}
          aria-describedby={error ? `${id}-error` : undefined}
          aria-invalid={error ? true : undefined}
          className={FIELD}
        />
        {error && (
          <span
            id={`${id}-error`}
            role="alert"
            className="text-xs text-chaos-soft"
          >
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
  );
}
