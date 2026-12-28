/** The spaces of a map. Costs and defense are those of the game files (`SRPG/Move`, `SRPG/Terrain`). */
import type { Base, BattleMap, MoveType, Position, Terrain } from './types.js'

interface TerrainInfo {
  /** Movement spent to enter the space, null when the unit cannot. */
  cost: Record<MoveType, number | null>
  /** Added to the Def and Res of the unit standing there, in percent. */
  defense: number
  /** What is left after a hit, for the structures which break. */
  broken?: Terrain
  /** Only the units of this team can enter it. */
  base?: Pick<Base, 'kind' | 'team'>
}

const costs = (
  Infantry: number | null,
  Armored: number | null,
  Cavalry: number | null,
  Flying: number | null,
) => ({ Infantry, Armored, Cavalry, Flying })
const PLAIN = costs(1, 1, 1, 1)
const FOREST = costs(2, 1, null, 1)
const TRENCH = costs(1, 1, 3, 1)
const FLYING = costs(null, null, null, 1)
const NONE = costs(null, null, null, null)

const base = (kind: Base['kind'], team: Base['team']): TerrainInfo => ({
  cost: PLAIN,
  defense: 30,
  base: { kind, team },
})

export const TERRAINS: Record<Terrain, TerrainInfo> = {
  plain: { cost: PLAIN, defense: 0 },
  forest: { cost: FOREST, defense: 0 },
  trench: { cost: TRENCH, defense: 0 },
  mountain: { cost: FLYING, defense: 0 },
  water: { cost: FLYING, defense: 0 },
  wall: { cost: NONE, defense: 0 },
  breakable: { cost: NONE, defense: 0, broken: 'plain' },
  breakable_2: { cost: NONE, defense: 0, broken: 'breakable' },
  defensive: { cost: PLAIN, defense: 30 },
  defensive_forest: { cost: FOREST, defense: 30 },
  defensive_trench: { cost: TRENCH, defense: 30 },
  player_fortress: base('fortress', 'player'),
  enemy_fortress: base('fortress', 'enemy'),
  player_camp: base('camp', 'player'),
  enemy_camp: base('camp', 'enemy'),
}

/** By `index` in the terrain file of the game. The others are only in modes which are not simulated. */
const GAME_TERRAINS: Record<number, Terrain> = {
  0: 'plain',
  1: 'plain',
  2: 'plain',
  3: 'forest',
  4: 'mountain',
  5: 'water',
  6: 'water',
  7: 'water',
  8: 'wall',
  9: 'breakable',
  10: 'breakable_2',
  11: 'breakable',
  12: 'breakable_2',
  13: 'breakable',
  14: 'breakable_2',
  15: 'plain',
  16: 'defensive',
  17: 'defensive_forest',
  18: 'defensive',
  19: 'breakable',
  20: 'breakable_2',
  21: 'wall',
  22: 'trench',
  23: 'trench',
  24: 'defensive_trench',
  25: 'defensive_trench',
  26: 'water',
  27: 'player_fortress',
  28: 'enemy_fortress',
  29: 'player_camp',
  30: 'enemy_camp',
  35: 'plain',
  36: 'plain',
  37: 'plain',
  38: 'plain',
  39: 'forest',
}

/** The `field` of a map of the game (`SRPGMap` of feh-assets-json). */
export function gameMap(field: {
  width: number
  height: number
  terrain: number[][]
}): BattleMap {
  return {
    width: field.width,
    height: field.height,
    terrain: field.terrain.map((row) =>
      row.map((index) => {
        const terrain = GAME_TERRAINS[index]
        if (!terrain) throw new Error(`unknown terrain: ${index}`)
        return terrain
      }),
    ),
  }
}

export function isOnMap(map: BattleMap, { x, y }: Position): boolean {
  return (
    Number.isInteger(x) &&
    Number.isInteger(y) &&
    x >= 0 &&
    y >= 0 &&
    x < map.width &&
    y < map.height
  )
}

/** Every space of the map which passes the test. */
export function spacesOf(
  map: BattleMap,
  test: (p: Position) => boolean,
): Position[] {
  const found: Position[] = []
  for (let y = 0; y < map.height; y++)
    for (let x = 0; x < map.width; x++) if (test({ x, y })) found.push({ x, y })
  return found
}

export function terrainAt(map: BattleMap, { x, y }: Position): TerrainInfo {
  return TERRAINS[map.terrain[y]![x]!]
}
