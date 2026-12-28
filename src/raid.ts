/** Aether Raids: the structures and the traps of the map. What the structures do is in structures.ts. */
import { baseName, CIRCLE, hasLevel } from './structures.js'
import type {
  BattleMap,
  BattleSetup,
  Position,
  RaidState,
  RaidStructure,
  RaidTrap,
  TrapKind,
} from './types.js'
import { distance } from './world.js'

const TURN_LIMIT = 7

/** By level, from the game files: the damage of a Bolt Trap, the most HP the others work on. */
const TRAP_POWER: Record<TrapKind, number[]> = {
  Bolt: [10, 20, 30, 40, 50],
  Heavy: [40, 45, 50, 55, 60],
  Hex: [40, 45, 50, 55, 60, 65],
}
export const TRAP_LEVELS = Object.fromEntries(
  Object.entries(TRAP_POWER).map(([kind, levels]) => [kind, levels.length]),
) as Record<TrapKind, number>
/** Around the trap, for both teams. */
export const TRAP_REACH: Record<TrapKind, number> = {
  Bolt: 3,
  Heavy: 2,
  Hex: 0,
}

export const trapLevel = ({ kind, level }: RaidTrap): number =>
  level ?? TRAP_POWER[kind].length
export const trapPower = (trap: RaidTrap): number =>
  TRAP_POWER[trap.kind][trapLevel(trap) - 1]!

export const canBeDestroyed = ({ name }: RaidStructure): boolean =>
  !/^(Fortress|Escape Ladder|Calling Circle)\b/.test(name)

/** Why these structures and traps cannot be on the map. */
function raidError(raid: RaidState, map: BattleMap): string | null {
  const spaces = [...raid.structures, ...raid.traps].map(({ at }) => at)
  const isFree = ({ x, y }: Position) =>
    x >= 0 && y >= 0 && map.terrain[y]?.[x] === 'plain'
  if (!spaces.every(isFree))
    return 'a structure or a trap needs a plain space of the map'
  if (spaces.some((p, i) => spaces.slice(i + 1).some((q) => !distance(p, q))))
    return 'two structures or traps are on the same space'
  if (raid.traps.some((trap) => trapPower(trap) === undefined))
    return 'a trap has no such level'
  const wrong = raid.structures.find((s) => !hasLevel(s))
  if (wrong) return `${wrong.name} has no level ${wrong.level}`
  return null
}

/** Puts the structures on the map; returns the error, if any. */
export function createRaid(
  { aetherRaids, seasons = [] }: BattleSetup,
  map: BattleMap,
): { raid?: RaidState; error?: string | null } {
  if (!aetherRaids) return {}
  const { chaos, structures = [], traps = [] } = structuredClone(aetherRaids)
  const raid: RaidState = {
    seasons: chaos ? [...seasons, 'Chaos'] : [...seasons],
    turnLimit: TURN_LIMIT,
    structures,
    traps,
  }
  const error = raidError(raid, map)
  if (error) return { error }
  for (const structure of structures) {
    // the units can stand on it
    if (baseName(structure) === CIRCLE) continue
    const { x, y } = structure.at
    map.terrain[y]![x] = canBeDestroyed(structure) ? 'breakable' : 'wall'
  }
  return { raid }
}

/** The structures a skill destroys, by their name or by where they are. */
export function razed(
  { structures }: RaidState,
  which: string,
  from: Position,
): RaidStructure[] {
  const targets = structures.filter(
    (s) => s.side === 'offense' && canBeDestroyed(s),
  )
  if (which === 'offensive in same column')
    return targets.filter(({ at }) => at.x === from.x)
  if (which === 'nearest offensive') {
    const nearest = Math.min(...targets.map(({ at }) => distance(at, from)))
    return targets.filter(({ at }) => distance(at, from) === nearest)
  }
  return targets.filter(({ name }) => name === which)
}
