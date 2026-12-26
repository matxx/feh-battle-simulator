/** Made by scripts/ally-boosts.mjs, do not edit. */
import type { CombatStats } from './types.js'

/** What an Entwined Hero, or its Bouquet, adds to the Ally Support of both partners. */
export const ENTWINED_BOOSTS: Record<string, Partial<CombatStats>> = {
  PID_つながりカイ: { def: 2, res: 2 },
  PID_つながりサカタクミ: { spd: 2, def: 2 },
  PID_つながりニニアン: { spd: 2, res: 2 },
  PID_アシュ2味方: { atk: 2, def: 2 },
  PID_シャロン22025味方: { atk: 2, spd: 2 },
  PID_シャロン2味方: { atk: 2, spd: 2 },
}
