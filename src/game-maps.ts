/** The maps of the game, as feh-data-builder writes them in `maps.json`. */
import { gameMap } from './terrain.js'
import {
  STATS,
  type BattleMap,
  type Position,
  type SkillSet,
  type Slot,
  type Stats,
  type UnitSetup,
} from './types.js'

/** Not the order of `SLOTS`. */
const MAP_SLOTS: Slot[] = [
  'weapon',
  'assist',
  'special',
  'passivea',
  'passiveb',
  'passivec',
  'passivex',
  'sacredseal',
]

type Pair = [x: number, y: number]

export interface GameMapUnit {
  /** `PID_...` of a hero, `EID_...` of an enemy. */
  id: string
  at: Pair
  /** HP/Atk/Spd/Def/Res, without those of its skills. */
  stats: number[]
  /** One for each slot, in the order of `MAP_SLOTS`. */
  skills: (string | null)[]
  rarity: number
  level: number
  /** It is in the team of the player. */
  ally?: boolean
  /** Of its Special at the start, when it is not the usual one. */
  cooldown?: number
  /** It comes at the start of this turn. */
  turn?: number
  /** It comes when other units are defeated, or several times. */
  conditional?: boolean
}

export interface GameMapRow {
  width: number
  height: number
  /** `terrain[y][x]`: indexes in the terrain file of the game. */
  terrain: number[][]
  /** The spaces of the player's team. */
  starts: Pair[]
  /** To win. */
  turns?: number
  /** To survive. */
  defend?: number
  units: GameMapUnit[]
}

export interface ReadMap {
  map: BattleMap
  starts: Position[]
  /** The team the map gives to the player, in the Tactics Drills. */
  player: UnitSetup[]
  enemy: UnitSetup[]
  reinforcements: (UnitSetup & { turn: number })[]
  /** How many units are left out: the engine cannot tell when they come. */
  leftOut: number
}

export function readGameMap(row: GameMapRow): ReadMap {
  const result: ReadMap = {
    map: gameMap(row),
    starts: row.starts.map(([x, y]) => ({ x, y })),
    player: [],
    enemy: [],
    reinforcements: [],
    leftOut: 0,
  }
  for (const unit of row.units) {
    const setup = unitSetup(unit)
    // the reinforcements of a battle are those of the enemy
    if (unit.conditional || (unit.turn && unit.ally)) result.leftOut += 1
    else if (unit.turn)
      result.reinforcements.push({ ...setup, turn: unit.turn })
    else result[unit.ally ? 'player' : 'enemy'].push(setup)
  }
  return result
}

function unitSetup({
  id,
  at: [x, y],
  stats,
  skills,
  cooldown,
}: GameMapUnit): UnitSetup {
  const equipped: SkillSet = {}
  MAP_SLOTS.forEach((slot, i) => {
    const skill = skills[i]
    if (skill) equipped[slot] = skill
  })
  return {
    heroId: id,
    skills: equipped,
    position: { x, y },
    baseStats: Object.fromEntries(
      STATS.map((stat, i) => [stat, stats[i]]),
    ) as unknown as Stats,
    ...(cooldown !== undefined && { cooldown }),
  }
}
