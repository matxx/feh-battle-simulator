/** Rival Domains: fortresses, camps, and the brigades whose heroes come back. */
import type { Effect } from './compile.js'
import { spacesOf, terrainAt } from './terrain.js'
import { standIn, type Moment } from './structures.js'
import type {
  Base,
  BattleMap,
  BattleState,
  DomainsState,
  Position,
  Team,
  UnitState,
} from './types.js'
import { distance } from './world.js'

const TURN_LIMIT = 10
/** From the terrains of the game files: hits, and HP restored at the start of a turn. */
const HITS: Record<Base['kind'], number> = { fortress: 3, camp: 2 }
const HEALING = 10
const NAMES: Record<Base['kind'], string> = {
  fortress: 'Fortress',
  camp: 'Camp',
}

/** The fortresses and the camps of a map, or nothing on the other maps. */
export function createDomains(map: BattleMap): DomainsState | undefined {
  const bases = spacesOf(map, (p) => !!terrainAt(map, p).base).map(
    (at): Base => {
      const { kind, team } = terrainAt(map, at).base!
      return { at, kind, team, hp: HITS[kind] }
    },
  )
  return bases.length > 0 ? { bases, turnLimit: TURN_LIMIT } : undefined
}

/** The base of the foes which can be hit on this space. */
export const foeBase = (
  { domains }: BattleState,
  team: Team,
  at: Position,
): Base | undefined =>
  domains?.bases.find(
    (b) => b.team !== team && b.hp > 0 && distance(b.at, at) === 0,
  )

/** One hit: a camp changes sides after the last one, a fortress ends the battle. */
export function hitBase(state: BattleState, base: Base, team: Team) {
  const { kind, at } = base
  base.hp--
  if (base.hp > 0) return
  if (kind === 'fortress') {
    state.domains!.winner ??= team
    return
  }
  base.team = team
  base.hp = HITS.camp
  state.map.terrain[at.y]![at.x] = `${team}_camp`
}

/** What the bases of the team whose turn starts restore, for `runMoment`. */
export function baseMoments(state: BattleState): Moment[] {
  return (state.domains?.bases ?? [])
    .filter(({ team, hp }) => team === state.phase && hp > 0)
    .flatMap(({ kind, at }) => {
      const guest = state.units.find(
        (u) =>
          u.hp > 0 && u.team === state.phase && distance(u.position, at) === 0,
      )
      if (!guest) return []
      const effect: Effect = {
        type: 'heal',
        target: { who: 'giver', id: guest.id },
        value: { formula: HEALING },
      }
      return standIn(state, NAMES[kind], at, [effect])
    })
}

/** The spaces where the heroes of a team come back: its fortress, then around it, from the top and the right. */
export function deploySpaces(
  { domains, map }: BattleState,
  team: Team,
): Position[] {
  const fortresses = (domains?.bases ?? []).filter(
    (b) => b.team === team && b.kind === 'fortress' && b.hp > 0,
  )
  return fortresses.flatMap(({ at }) =>
    spacesOf(map, (p) => distance(p, at) <= 1).sort(
      (a, b) => distance(a, at) - distance(b, at) || b.y - a.y || b.x - a.x,
    ),
  )
}

/** Fortresses, camps and the spaces next to them. */
export const isWarpSpace = (map: BattleMap, p: Position): boolean =>
  spacesOf(map, (q) => !!terrainAt(map, q).base && distance(p, q) <= 1).length >
  0

/** Where the bases let a unit warp: around those of its team, from around another one. */
export function baseWarps(
  map: BattleMap,
  { team, position }: Pick<UnitState, 'team' | 'position'>,
): Position[] {
  const own = spacesOf(map, (p) => terrainAt(map, p).base?.team === team)
  const here = own.filter((at) => distance(at, position) <= 1)
  return own
    .filter((at) => here.some((from) => distance(from, at) > 0))
    .flatMap((at) => spacesOf(map, (p) => distance(p, at) <= 1))
}
