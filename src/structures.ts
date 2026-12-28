/** What the structures of Aether Raids do by themselves. The numbers by level come from the game files. */
import type { Effect, Rule, When } from './compile.js'
import type { Database, Hero } from './data.js'
import { inFlowerOrder } from './growth.js'
import {
  COMBAT_STATS,
  type BattleSetup,
  type BattleState,
  type Element,
  type Position,
  type RaidSetup,
  type RaidState,
  type RaidStructure,
  type Stats,
  type Team,
  type UnitSetup,
  type UnitState,
} from './types.js'
import { distance, type World } from './world.js'

const upTo = (levels: number, from: number) =>
  Array.from({ length: levels }, (_, i) => from + i)

const DAMAGE = [10, 15, 20, 25, 30, 35, 40, 45, 50, 52, 54, 56, 58, 60, 61]
const MOST_HP = [40, 45, 50, 55, 60, 65, 70, 75, 80, 82, 84, 86, 88, 90, 91, 92]
const SCHOOLS: Record<string, string> = {
  'Infantry School': 'Infantry',
  'Armor School': 'Armored',
  'Cavalry School': 'Cavalry',
  'Flier School': 'Flying',
}
/** The value of each level: damage, healing, most HP, penalty, last turn, or the level itself. */
const POWER: Record<string, number[]> = {
  Fortress: upTo(5, 1),
  'Bolt Tower': DAMAGE,
  'Healing Tower': [...DAMAGE, 62],
  'Panic Manor': MOST_HP,
  'Tactics Room': MOST_HP,
  Catapult: upTo(16, 1),
  ...Object.fromEntries(
    Object.keys(SCHOOLS).map((name) => [name, upTo(16, 2)]),
  ),
  'Bright Shrine': upTo(15, 2),
  'Dark Shrine': upTo(15, 2),
  'Safety Fence': upTo(2, 1),
  "Duo's Hindrance": upTo(5, 3),
  "Duo's Indulgence": upTo(5, 3),
}

/** The turn when a Bolt Tower strikes, and when a Calling Circle works. */
const BOLT_TURN = 3
export const CALL_TURN = 3
const FORTRESS_STATS = 4

export const CIRCLE = 'Calling Circle'
/** Without `(O)` or `(D)`. */
export const baseName = ({ name }: RaidStructure): string =>
  name.replace(/ \([OD]\)$/, '')

/** Those a side can place, with their name in the game; `levels`: the highest one, 1 when the level changes nothing. */
export const RAID_STRUCTURES: (Pick<RaidStructure, 'name' | 'side' | 'kind'> & {
  levels: number
})[] = (['offense', 'defense'] as const).flatMap((side) => {
  const suffix = side === 'offense' ? '(O)' : '(D)'
  const only =
    side === 'offense'
      ? ['Safety Fence (O)', "Duo's Indulgence", 'Escape Ladder (O)']
      : ["Duo's Hindrance"]
  const both = Object.keys(POWER).filter(
    (name) => name !== 'Safety Fence' && !name.startsWith("Duo's"),
  )
  const names = [...both.map((name) => `${name} ${suffix}`), ...only]
  return [
    ...[...names, `${CIRCLE} ${suffix}`].map((name) => ({
      name,
      side,
      levels: POWER[name.replace(/ \([OD]\)$/, '')]?.length ?? 1,
    })),
    ...(side === 'defense'
      ? ['Aether Fountain', 'Aether Amphorae'].map((name) => ({
          name,
          side,
          kind: 'resource' as const,
          levels: 1,
        }))
      : []),
  ]
})

export const teamOf = ({ side }: RaidStructure): Team =>
  side === 'offense' ? 'player' : 'enemy'

const levelOf = (s: RaidStructure): number =>
  s.level ?? POWER[baseName(s)]?.length ?? 1
const powerOf = (s: RaidStructure): number =>
  POWER[baseName(s)]![levelOf(s) - 1]!

export function hasLevel(s: RaidStructure): boolean {
  const levels = POWER[baseName(s)]
  return s.level === undefined || !levels || levels[s.level - 1] !== undefined
}

const standing = (
  raid: Pick<RaidState, 'structures'> | undefined,
  team: Team,
  name: string,
): RaidStructure | undefined =>
  raid?.structures.find((s) => teamOf(s) === team && baseName(s) === name)

/** What the higher Fortress gives to its team. Without the one of the other team, nothing to compare. */
export function fortressStats(
  raid: RaidSetup | undefined,
  team: Team,
): Partial<Stats> {
  const { structures = [] } = raid ?? {}
  const own = standing({ structures }, team, 'Fortress')
  const other = standing(
    { structures },
    team === 'player' ? 'enemy' : 'player',
    'Fortress',
  )
  if (!own || !other) return {}
  const value = FORTRESS_STATS * Math.max(0, levelOf(own) - levelOf(other))
  return Object.fromEntries(COMBAT_STATS.map((stat) => [stat, value]))
}

/** The columns and rows around a structure; without `rows`, the whole columns. */
function isWithin(
  { at }: RaidStructure,
  p: Position,
  columns: number,
  rows?: [number, number],
): boolean {
  const dy = p.y - at.y
  return (
    Math.abs(p.x - at.x) <= (columns - 1) / 2 &&
    (!rows || (dy >= rows[0] && dy <= rows[1]))
  )
}

/** What a structure does to the units at the start of a turn of its team, on this state. */
function effectsOf(w: World, s: RaidStructure): Effect[] {
  const team = teamOf(s)
  const isOffense = s.side === 'offense'
  const foes = w.living.filter((u) => u.team !== team)
  const area = (columns: number) => (u: UnitState) =>
    isWithin(s, u.position, columns, isOffense ? undefined : [-3, 3])
  const target = ({ id }: UnitState) => ({ who: 'giver' as const, id })
  const lower = (
    units: UnitState[],
    stats: readonly ('atk' | 'spd' | 'def' | 'res')[],
  ) =>
    units.map((u): Effect => ({
      type: 'visible_stats',
      target: target(u),
      stats: [...stats],
      value: { formula: powerOf(s) },
      kind: 'penalty',
    }))
  const inflict = (units: UnitState[], status: string) =>
    units
      .filter((u) => u.hp <= powerOf(s))
      .map((u): Effect => ({
        type: 'status',
        target: target(u),
        status,
        positive: false,
      }))
  const highest = (stats: ['atk', 'spd'] | ['def', 'res']) => {
    const total = (u: UnitState) => {
      const shown = w.visibleStats(u)
      return shown[stats[0]] + shown[stats[1]]
    }
    const most = Math.max(...foes.map(total))
    return lower(
      foes.filter((u) => total(u) === most),
      stats,
    )
  }

  const name = baseName(s)
  const school = SCHOOLS[name]
  if (school)
    return lower(
      foes.filter(
        (u) => w.hero(u).moveType === school && isWithin(s, u.position, 3),
      ),
      COMBAT_STATS,
    )
  switch (name) {
    case 'Bolt Tower':
      if (w.turn !== BOLT_TURN) return []
      return foes.filter(area(3)).map((u) => ({
        type: 'hurt',
        target: target(u),
        value: { formula: powerOf(s) },
      }))
    case 'Healing Tower':
      return w.living
        .filter(
          (u) =>
            u.team === team &&
            isWithin(s, u.position, 5, isOffense ? [0, 2] : [-2, 2]),
        )
        .map((u) => ({
          type: 'heal',
          target: target(u),
          value: { formula: powerOf(s) },
        }))
    case 'Panic Manor':
      return inflict(foes.filter(area(3)), 'Panic')
    case 'Tactics Room':
      return inflict(
        foes
          .filter(area(isOffense ? 1 : 3))
          .filter((u) =>
            ['Bow', 'Dagger', 'Tome', 'Staff'].includes(w.hero(u).weapon),
          ),
        'Gravity',
      )
    case 'Bright Shrine':
      return highest(['atk', 'spd'])
    case 'Dark Shrine':
      return highest(['def', 'res'])
    default:
      return []
  }
}

/** What acts at a moment outside combat: `rules` instead of those of the unit. */
export interface Moment {
  unit: UnitState
  when: When
  foe?: UnitState
  rules?: Rule[]
}

/** A structure as a unit with these effects, for `runMoment`. */
export function standIn(
  state: BattleState,
  name: string,
  at: Position,
  effects: Effect[],
): Moment[] {
  const model = state.units.find((u) => u.team === state.phase)
  if (!model) return []
  const when = 'turn_start'
  return [
    {
      unit: {
        ...structuredClone(model),
        id: name,
        name,
        skills: {},
        emblemSkill: null,
        duoSkill: null,
        chosenPower: false,
        partner: null,
        position: at,
        hp: 1,
        positiveStatuses: [],
        negativeStatuses: [],
        usedThisTurn: [],
      },
      when,
      rules: effects.map((effect) => ({ skillId: name, when, if: [], effect })),
    },
  ]
}

/** What the structures of the team whose turn starts do. */
export function structureMoments(state: BattleState, w: World): Moment[] {
  return (state.raid?.structures ?? [])
    .filter((s) => teamOf(s) === state.phase)
    .flatMap((s) => standIn(state, s.name, s.at, effectsOf(w, s)))
}

/** What the Catapult of the team whose turn starts destroys. */
export function catapultTargets(
  { raid, phase }: BattleState,
  canBeDestroyed: (s: RaidStructure) => boolean,
): { by: string; gone: RaidStructure[] } | null {
  const catapult = standing(raid, phase, 'Catapult')
  if (!catapult) return null
  return {
    by: catapult.name,
    gone: raid!.structures.filter(
      (s) =>
        s.side !== catapult.side &&
        (s.kind ?? 'structure') === 'structure' &&
        s.at.x === catapult.at.x &&
        canBeDestroyed(s) &&
        levelOf(s) <= levelOf(catapult),
    ),
  }
}

/** The Safety Fence which ends the turn of the defenders; `isInDanger`: in the danger area of a defender. */
export function closedFence(
  { raid, turn, phase, units }: BattleState,
  isInDanger: (raider: UnitState) => boolean,
): RaidStructure | null {
  const fence = standing(raid, 'player', 'Safety Fence')
  if (!fence || phase !== 'enemy' || turn > powerOf(fence)) return null
  const raiders = units.filter((u) => u.hp > 0 && u.team === 'player')
  return raiders.every(
    (u) => isWithin(fence, u.position, 7, [0, 1]) || !isInDanger(u),
  )
    ? fence
    : null
}

/** Whether Duo's Hindrance stops the Duo and Harmonized Skills of the raiders. */
export function isHindered(
  { raid, turn, units }: BattleState,
  { team }: UnitState,
): boolean {
  const cage = standing(raid, 'enemy', "Duo's Hindrance")
  return (
    team === 'player' &&
    !!cage &&
    turn <= powerOf(cage) &&
    units.some((u) => u.hp > 0 && u.team === 'enemy' && u.duoSkill !== null)
  )
}

/** Whether Duo's Indulgence works for the unit: the first skill used has a second use, on a later turn. */
export function isIndulged(
  { raid, turn }: BattleState,
  { id, team }: UnitState,
): boolean {
  const statue = standing(raid, 'player', "Duo's Indulgence")
  if (team !== 'player' || !statue || turn > powerOf(statue)) return false
  const { firstDuo } = raid!
  return (
    !!firstDuo &&
    firstDuo.unit === id &&
    !firstDuo.again &&
    turn > firstDuo.turn
  )
}

/** To call after each Duo or Harmonized Skill, `wasUsed` telling whether it needed Duo's Indulgence. */
export function recordDuo(
  { raid, turn }: BattleState,
  { id, team }: UnitState,
  wasUsed: boolean,
) {
  if (!raid || team !== 'player') return
  if (wasUsed) raid.firstDuo = { ...raid.firstDuo!, again: true }
  else raid.firstDuo ??= { unit: id, turn }
}

/** The elements of the Mythic Heroes which call the reinforcement of each team. */
const CALLERS: Record<Team, Element[]> = {
  player: ['Light', 'Astra'],
  enemy: ['Dark', 'Anima'],
}

/** The hero of a Calling Circle, where it comes and the stats it gets for the merges of a Mythic Hero. */
export function called(
  setup: BattleSetup,
  team: Team,
  db: Database,
): { unit: UnitSetup; stats: Stats; by: string } | string | null {
  const { aetherRaids: raid, seasons = [] } = setup
  const slot = raid?.reinforcements?.[team === 'player' ? 'offense' : 'defense']
  if (!raid || !slot) return null
  const structures = raid.structures ?? []
  const circle = standing({ structures }, team, CIRCLE)
  if (!circle) return 'a reinforcement needs the Calling Circle of its team'
  if (raid.chaos) return 'no reinforcement comes in Chaos season'
  const inSeason = (element?: Element) => !!element && seasons.includes(element)
  const calls = (hero: Hero) =>
    !!hero.callsReinforcements &&
    inSeason(hero.element) &&
    CALLERS[team].includes(hero.element!)
  const callers = setup[team].filter(({ heroId }) => calls(db.hero(heroId)))
  if (callers.length === 0)
    return `a reinforcement needs a ${CALLERS[team].join(' or ')} Mythic Hero in season, of version 9.0.0 or later`
  const hero = db.hero(slot.heroId)
  const { blessing } = slot.build ?? {}
  const isSeasonal =
    hero.kind === 'legendary'
      ? inSeason(hero.element)
      : [hero.kind === 'mythic' ? hero.element : undefined, blessing].some(
          (e) => inSeason(e) && CALLERS[team].includes(e!),
        )
  if (!isSeasonal)
    return `${hero.name} cannot be a reinforcement in this season`
  const merges = Math.max(...callers.map(({ build }) => build?.merges ?? 0))
  return {
    unit: { ...slot, position: { ...circle.at } },
    stats: inFlowerOrder(hero, slot.build ?? {}, 2 * merges),
    by: circle.name,
  }
}

/** The free space nearest to a Calling Circle. */
export function arrival(
  { raid }: BattleState,
  from: Position,
  free: Position[],
): Position | null {
  const isTrapped = (p: Position) =>
    raid?.traps.some((t) => !t.spent && distance(t.at, p) === 0)
  return (
    free
      .filter((p) => !isTrapped(p))
      .sort((a, b) => distance(a, from) - distance(b, from))[0] ?? null
  )
}
