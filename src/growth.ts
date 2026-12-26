/** The stats of a hero, from its rarity, level, merges, Dragonflowers and traits. */
import type { Hero } from './data.js'
import { GROWTH_VECTORS } from './growth-vectors.js'
import {
  COMBAT_STATS,
  STATS,
  type Build,
  type Stat,
  type Stats,
} from './types.js'

export const MAX_MERGES = 10
export const MAX_RARITY = 5
export const MAX_LEVEL = 40

/** What the game does not allow in the merges, Dragonflowers and traits, or null. */
export function growthError(hero: Hero, build: Build): string | null {
  const { merges = 0, dragonflowers = 0, boon, bane, ascended } = build
  const { rarity = MAX_RARITY, level = MAX_LEVEL } = build
  const isCount = (n: number, max: number, min = 0) =>
    Number.isInteger(n) && n >= min && n <= max
  if (!isCount(rarity, MAX_RARITY, 1))
    return `the rarity goes from 1 to ${MAX_RARITY}, not ${rarity}`
  if (!isCount(level, MAX_LEVEL, 1))
    return `the level goes from 1 to ${MAX_LEVEL}, not ${level}`
  if (level > 1 && level < MAX_LEVEL && hero.baseVector === undefined)
    return `the stats of ${hero.name} are only known at levels 1 and ${MAX_LEVEL}`
  if (!isCount(merges, MAX_MERGES))
    return `merges go from 0 to ${MAX_MERGES}, not ${merges}`
  if (!isCount(dragonflowers, hero.maxDragonflowers))
    return `Dragonflowers of ${hero.name} go from 0 to ${hero.maxDragonflowers}, not ${dragonflowers}`
  for (const stat of [boon, bane, ascended])
    if (stat !== undefined && !STATS.includes(stat))
      return `unknown stat: ${stat}`
  if ((boon === undefined) !== (bane === undefined))
    return 'a boon comes with a bane'
  if (boon !== undefined && boon === bane)
    return 'the boon and the bane are different stats'
  if (boon !== undefined && boon === ascended)
    return 'the boon and the ascended boon are different stats'
  return null
}

type Growth = Pick<Hero, 'level1' | 'growthRates' | 'baseVector'>

/** The stats from the highest at 5★ level 1, whatever the rarity and level of the hero. */
function statOrder(hero: Growth, { boon, bane }: Build): Stat[] {
  const read = (stat: Stat) =>
    hero.level1[stat] + Number(stat === boon) - Number(stat === bane)
  return [...STATS].sort(
    (a, b) => read(b) - read(a) || STATS.indexOf(a) - STATS.indexOf(b),
  )
}

/** +1 to HP, then to the other stats in their order, again and again: Dragonflowers, merges of an Emblem Hero. */
export function inFlowerOrder(
  hero: Growth,
  build: Build,
  times: number,
): Stats {
  const order = statOrder(hero, build).filter((stat) => stat !== 'hp')
  const flowers: Stat[] = ['hp', ...order]
  const result: Stats = { hp: 0, atk: 0, spd: 0, def: 0, res: 0 }
  for (let i = 0; i < times; i++) result[flowers[i % STATS.length]!] += 1
  return result
}

/** Without skills. */
export function grow(hero: Growth, build: Build = {}): Stats {
  const { merges = 0, dragonflowers = 0, boon, bane, ascended } = build
  const { rarity = MAX_RARITY, level = MAX_LEVEL } = build
  const start = level1At(hero, rarity)
  const traits = (stat: Stat) => Number(stat === boon) - Number(stat === bane)

  // the ascended boon changes neither the order of the merges nor the one of the Dragonflowers
  const order = statOrder(hero, build)
  const flowers = inFlowerOrder(hero, build, dragonflowers)

  const result = {} as Stats
  for (const stat of STATS) {
    const flaw = merges > 0 && stat === bane ? 1 : 0
    const steps = traits(stat) + flaw + Number(stat === ascended)
    result[stat] =
      start[stat] + steps + growth(hero, stat, 5 * steps, rarity, level)
  }
  for (let i = 0; i < 2 * merges; i++) result[order[i % STATS.length]!] += 1
  if (merges > 0 && boon === undefined)
    for (const stat of order.filter((s) => s !== ascended).slice(0, 3))
      result[stat] += 1
  for (const stat of STATS) result[stat] += flowers[stat]
  return result
}

/**
 * Neutral, level 1. Each even rarity raises the two highest stats besides HP, each odd one HP and the other two.
 */
function level1At({ level1 }: Growth, rarity: number): Stats {
  const highest: Stat[] = [...COMBAT_STATS]
    .sort((a, b) => level1[b] - level1[a])
    .slice(0, 2)
  const result = {} as Stats
  for (const stat of STATS) {
    const lost = ((highest.includes(stat) ? 5 : 6) - rarity) / 2
    result[stat] = level1[stat] - Math.floor(lost)
  }
  return result
}

const LEVEL_UPS = MAX_LEVEL - 1
const VECTOR_OFFSETS: Stats = { hp: -35, atk: -28, spd: -21, def: -14, res: -7 }

/** The points gained since level 1; in whole numbers, as 0.79 + 0.07 × 5 is not exact. */
function growth(
  hero: Growth,
  stat: Stat,
  /** What the traits add to the growth rate. */
  more: number,
  rarity: number,
  level: number,
): number {
  if (level === 1) return 0
  const rate = Math.trunc(
    ((hero.growthRates[stat] + more) * (79 + 7 * rarity)) / 100,
  )
  const total = Math.trunc((LEVEL_UPS * rate) / 100)
  if (level === MAX_LEVEL) return total

  const { baseVector } = hero
  if (baseVector === undefined) throw new Error('unknown growth vectors')
  const vectors = GROWTH_VECTORS[total % LEVEL_UPS]!
  const id = 3 * hero.level1[stat] + VECTOR_OFFSETS[stat] + rate + baseVector
  const { length } = vectors
  const vector = vectors[((id % length) + length) % length]!
  // over 39 points: one at each level, and the vector gives the others
  let points = Math.trunc(total / LEVEL_UPS) * (level - 1)
  // no bitwise operators, limited to 32 bits
  for (let l = 2; l <= level; l++) points += Math.trunc(vector / 2 ** l) % 2
  return points
}
