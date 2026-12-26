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

/** Without skills. */
export function grow(
  hero: Pick<Hero, 'level1' | 'growthRates'>,
  build: Build = {},
): Stats {
  const { merges = 0, dragonflowers = 0, boon, bane, ascended } = build
  const traits = (stat: Stat) => Number(stat === boon) - Number(stat === bane)

  // the ascended boon changes neither the order of the merges nor the one of the Dragonflowers
  const order = [...STATS].sort(
    (a, b) =>
      hero.level1[b] + traits(b) - (hero.level1[a] + traits(a)) ||
      STATS.indexOf(a) - STATS.indexOf(b),
  )
  const flowers: Stat[] = ['hp', ...order.filter((stat) => stat !== 'hp')]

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
  for (let i = 0; i < dragonflowers; i++)
    result[flowers[i % STATS.length]!] += 1
  return result
}

/** From level 1 to 40 at 5★; in whole numbers, as 0.79 + 0.07 × 5 is not exact. */
function growth(rate: number): number {
  return Math.trunc((39 * Math.trunc((rate * 114) / 100)) / 100)
}
