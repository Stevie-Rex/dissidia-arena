"""
The Admin log (see GLOSSARY.md): who acted, the action, an optional match and target player,
the reason, structured details, and the time.

Append-only by construction: this module can add entries and read them, and nothing else.
Like matchmaking.py, it works on the current db.session and leaves committing to the caller,
so an entry lands in the same transaction as the action it records.
"""

from sqlalchemy import select

from . import clock
from .extensions import db
from .models import AdminLogEntry, Match, User

PAGE_SIZE = 50
SYSTEM = "system"  # the actor filter for system actions, which have no actor


def record(
    action: str,
    reason: str,
    *,
    actor: User | None = None,
    match_id: int | None = None,
    target_id: int | None = None,
    details: dict | None = None,
) -> None:
    """Append an entry. actor=None is a system action."""
    db.session.add(
        AdminLogEntry(
            actor_id=actor.id if actor else None,
            action=action,
            match_id=match_id,
            target_id=target_id,
            reason=reason,
            details=details or {},
            created_at=clock.now(),
        )
    )


def entries(
    limit: int = PAGE_SIZE, offset: int = 0, *, action: str | None = None, actor: int | str | None = None
) -> list[dict]:
    """Entries newest first, with the actor's and target's names and whether the match has a case
    page (one query each for the names and the matches). action narrows them to one action; actor to
    one player's ID, or SYSTEM for system actions."""
    q = select(AdminLogEntry).order_by(AdminLogEntry.id.desc()).limit(limit).offset(offset)
    if action is not None:
        q = q.where(AdminLogEntry.action == action)
    if actor == SYSTEM:
        q = q.where(AdminLogEntry.actor_id.is_(None))
    elif actor is not None:
        q = q.where(AdminLogEntry.actor_id == actor)
    rows = list(db.session.scalars(q))
    ids = {uid for e in rows for uid in (e.actor_id, e.target_id) if uid is not None}
    names = {
        u.id: u.display_name or u.username for u in db.session.scalars(select(User).where(User.id.in_(ids)))
    } if ids else {}
    match_ids = {e.match_id for e in rows if e.match_id is not None}
    cased = set(
        db.session.scalars(select(Match.id).where(Match.id.in_(match_ids), Match.was_disputed()))
    ) if match_ids else set()
    return [_entry_dict(e, names, cased) for e in rows]


def page(n: int, *, action: str | None = None, actor: int | str | None = None) -> dict:
    """One page of the log, newest first. Pages count from 1. The filters apply before paging."""
    rows = entries(PAGE_SIZE + 1, (n - 1) * PAGE_SIZE, action=action, actor=actor)
    return {"entries": rows[:PAGE_SIZE], "page": n, "hasMore": len(rows) > PAGE_SIZE}


def _entry_dict(e: AdminLogEntry, names: dict[int, str], cased: set[int]) -> dict:
    def ref(uid: int | None) -> dict | None:
        return None if uid is None else {"id": uid, "displayName": names.get(uid, "Unknown player")}

    return {
        "id": e.id,
        "actor": ref(e.actor_id),  # null for a system action
        "action": e.action,
        "matchId": e.match_id,
        "hasCase": e.match_id in cased,  # false for a match never disputed, which has no case page
        "target": ref(e.target_id),
        "reason": e.reason,
        "details": e.details,
        "at": clock.iso(e.created_at),
    }
