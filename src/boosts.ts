/** The stats a hero gets from other things than its growth: attire, items, supports, blessings. */
import { ALLY_BOOSTS } from './ally-boosts.js'
import type { Hero } from './data.js'
import { growthError } from './growth.js'
import {
  ELEMENTS,
  STATS,
  SUPPORT_RANKS,
  type Build,
  type Element,
  type Stat,
  type Stats,
  type SupportRank,
} from './types.js'

const all = (n: number): Stats => ({ hp: n, atk: n, spd: n, def: n, res: n })

const SUPPORT: Record<SupportRank, Stats> = {
  C: { hp: 3, atk: 0, spd: 0, def: 0, res: 2 },
  B: { hp: 4, atk: 0, spd: 0, def: 2, res: 2 },
  A: { hp: 4, atk: 0, spd: 2, def: 2, res: 2 },
  S: { hp: 5, atk: 2, spd: 2, def: 2, res: 2 },
  'S+': { hp: 7, atk: 2, spd: 2, def: 2, res: 2 },
}

/** What a Legendary or a Mythic Hero gives: HP, and one of the other stats. */
const LEGENDARY: Stats = { hp: 3, atk: 2, spd: 3, def: 4, res: 4 }
const MYTHIC: Stats = { hp: 5, atk: 3, spd: 4, def: 5, res: 5 }
const GIVEN = new Map(
  STATS.flatMap((stat) =>
    ALLY_BOOSTS[stat].map((id): [string, Stat] => [id, stat]),
  ),
)

export function add(...parts: Partial<Stats>[]): Stats {
  const result = all(0)
  for (const part of parts)
    for (const stat of STATS) result[stat] += part[stat] ?? 0
  return result
}

/** What the game does not allow in a build, or null. */
export function buildError(hero: Hero, build: Build): string | null {
  const error = growthError(hero, build)
  if (error) return error
  const { resplendent, essence, vignettes = 0, support, blessing } = build
  if (resplendent && !hero.hasResplendent)
    return `${hero.name} has no Resplendent attire`
  if (essence && hero.isAided)
    return `${hero.name} already has the stats of an Aide's Essence`
  if (
    !Number.isInteger(vignettes) ||
    vignettes < 0 ||
    vignettes > hero.maxVignettes
  )
    return `Vignettes of ${hero.name} go from 0 to ${hero.maxVignettes}, not ${vignettes}`
  if (support !== undefined && !SUPPORT_RANKS.includes(support))
    return `unknown support rank: ${support}`
  if (blessing !== undefined && !ELEMENTS.includes(blessing))
    return `unknown element: ${blessing}`
  if (blessing !== undefined && hero.element)
    return `${hero.name} cannot receive a blessing`
  return null
}

/** Those of the hero alone, wherever it fights. */
export function ownBoosts(hero: Hero, build: Build): Stats {
  return add(
    all(build.resplendent ? 2 : 0),
    all(build.essence || hero.isAided ? 1 : 0),
    all(2 * ((build.vignettes ?? 0) + (hero.isVista ? 1 : 0))),
    build.support ? SUPPORT[build.support] : {},
  )
}

/** What a hero gets from another one of its team in these seasons. */
export function allyBoost(
  hero: Hero,
  blessing: Element | undefined,
  ally: Hero,
  seasons: readonly Element[],
): Partial<Stats> {
  const { element, kind } = ally
  const other = GIVEN.get(ally.id)
  if (!other || !element || !seasons.includes(element)) return {}
  if (hero.element) {
    // one of the two is Legendary, the other one is Mythic or Chosen
    const kinds = [hero.kind, kind]
    if (
      hero.kind === kind ||
      !kinds.includes('legendary') ||
      hero.element === element ||
      !seasons.includes(hero.element)
    )
      return {}
  } else if (blessing !== element) return {}
  const given = kind === 'mythic' ? MYTHIC : LEGENDARY
  return { hp: given.hp, [other]: given[other] }
}
