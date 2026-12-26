/** The stats of a hero at 5★ level 40, from its merges, Dragonflowers and traits. */
import type { Hero } from './data.js'
import { STATS, type Build, type Stat, type Stats } from './types.js'

export const MAX_MERGES = 10

/** What the game does not allow in the merges, Dragonflowers and traits, or null. */
export function growthError(hero: Hero, build: Build): string | null {
  const { merges = 0, dragonflowers = 0, boon, bane, ascended } = build
  const isCount = (n: number, max: number) =>
    Number.isInteger(n) && n >= 0 && n <= max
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

type Growth = Pick<Hero, 'level1' | 'growthRates'>

/** The stats from the highest at level 1. */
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
  const traits = (stat: Stat) => Number(stat === boon) - Number(stat === bane)

  // the ascended boon changes neither the order of the merges nor the one of the Dragonflowers
  const order = statOrder(hero, build)
  const flowers = inFlowerOrder(hero, build, dragonflowers)

  const result = {} as Stats
  for (const stat of STATS) {
    const flaw = merges > 0 && stat === bane ? 1 : 0
    const steps = traits(stat) + flaw + Number(stat === ascended)
    result[stat] =
      hero.level1[stat] + steps + growth(hero.growthRates[stat] + 5 * steps)
  }
  for (let i = 0; i < 2 * merges; i++) result[order[i % STATS.length]!] += 1
  if (merges > 0 && boon === undefined)
    for (const stat of order.filter((s) => s !== ascended).slice(0, 3))
      result[stat] += 1
  for (const stat of STATS) result[stat] += flowers[stat]
  return result
}

/** From level 1 to 40 at 5★; in whole numbers, as 0.79 + 0.07 × 5 is not exact. */
function growth(rate: number): number {
  return Math.trunc((39 * Math.trunc((rate * 114) / 100)) / 100)
}
