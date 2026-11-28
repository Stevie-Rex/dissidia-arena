/**
 * The server's appearance and reward rules (backend/app/rewards.py), for the fakes that stand in for it:
 * the demo server in this folder and the Playwright mock in e2e/mock.ts. The app itself never imports this.
 *
 * Unlocks follow ranked wins here. On the real server they are granted when a match settles and kept after,
 * which comes to the same thing for a fake whose win count never goes down.
 */
import {
  DEFAULT_PREFERENCES,
  REWARDS,
  RGB_MAX,
  requiredReward,
  rewardStatus,
  type Appearance,
  type LockedBody,
  type PreferenceField,
  type Preferences,
} from '../theme/appearance'

/** The values each preference accepts (rewards.ALLOWED). window_rgb is checked separately. */
const ALLOWED: Record<Exclude<PreferenceField, 'window_rgb'>, string[]> = {
  interface: ['rift', 'classic'],
  window_theme: ['classic', 'crystal', 'magitek', 'midgar', 'garden', 'gaia', 'spira', 'ivalice', 'custom'],
  menu_font: ['auto', 'bit16', 'bit8', 'story', 'modern'],
  cursor: ['glove', 'arrow'],
  rift_mode: ['chaos', 'cosmos'],
}

export const defaultPreferences = (): Preferences => ({ ...DEFAULT_PREFERENCES, window_rgb: [...DEFAULT_PREFERENCES.window_rgb] })

/** Reward keys earned at this many ranked wins, in ladder order (rewards.rewards_for_wins). */
export const rewardsForWins = (wins: number) => REWARDS.filter((r) => wins >= r.goal).map((r) => r.key)

/** The public reward catalogue: body of GET /api/rewards. */
export const catalogue = () => ({ rewards: REWARDS.map(({ key, name, goal, unlocks }) => ({ key, name, goal, unlocks })) })

/** Body of GET/PATCH /api/me/appearance (rewards.appearance). */
export function appearanceBody(wins: number, losses: number, preferences: Preferences): Appearance {
  const unlocks = rewardsForWins(wins)
  const rewards = rewardStatus(wins, unlocks)
  return { preferences, ranked_wins: wins, ranked_losses: losses, unlocks, rewards, next: rewards.find((r) => !r.unlocked) ?? null }
}

/** 403 body for a locked value (rewards.locked_body). */
export function lockedBody(reward: string, wins: number): LockedBody {
  const r = REWARDS.find((x) => x.key === reward)!
  const remaining = Math.max(0, r.goal - wins)
  return {
    error: 'locked',
    message: `${r.name} unlocks at ${r.goal} ranked wins (${remaining} to go)`,
    reward,
    goal: r.goal,
    remaining,
  }
}

export type Checked =
  | { ok: true; changes: Partial<Preferences> }
  | { ok: false; status: 400 | 403; body: Record<string, unknown> }

/**
 * Check a PATCH /api/me/appearance body as rewards.validate_changes does: shape first (400), so a bad value is
 * always a 400 whatever else is sent, then locks (403). A refused body changes nothing.
 */
export function checkChanges(changes: unknown, wins: number): Checked {
  if (typeof changes !== 'object' || changes === null || Array.isArray(changes) || Object.keys(changes).length === 0) {
    return { ok: false, status: 400, body: { error: 'empty', message: 'send at least one preference' } }
  }
  const clean: Record<string, unknown> = {}
  for (const [field, value] of Object.entries(changes)) {
    if (field === 'window_rgb') {
      if (!Array.isArray(value) || value.length !== 3 || !value.every((c) => Number.isInteger(c) && c >= 0 && c <= RGB_MAX)) {
        return {
          ok: false,
          status: 400,
          body: { error: 'invalid', field, message: `window_rgb must be three integers from 0 to ${RGB_MAX}` },
        }
      }
      clean[field] = [...value]
    } else if (Object.hasOwn(ALLOWED, field)) {
      const allowed = ALLOWED[field as keyof typeof ALLOWED]
      if (typeof value !== 'string' || !allowed.includes(value)) {
        const sorted = [...allowed].sort().map((v) => `'${v}'`)
        return { ok: false, status: 400, body: { error: 'invalid', field, message: `${field} must be one of [${sorted.join(', ')}]` } }
      }
      clean[field] = value
    } else {
      return { ok: false, status: 400, body: { error: 'unknown_field', field, message: `unknown preference '${field}'` } }
    }
  }
  const unlocked = rewardsForWins(wins)
  for (const [field, value] of Object.entries(clean)) {
    const reward = requiredReward(field as PreferenceField, value)
    if (reward && !unlocked.includes(reward)) return { ok: false, status: 403, body: { ...lockedBody(reward, wins) } }
  }
  return { ok: true, changes: clean as Partial<Preferences> }
}
