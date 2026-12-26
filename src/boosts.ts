/** The stats a hero gets from other things than its growth: attire, items, supports, blessings. */
import { ALLY_BOOSTS } from './ally-boosts.js'
import type { Hero } from './data.js'
import type { CompiledSkill, Rule } from './compile.js'
import { ENTWINED_BOOSTS } from './entwined-boosts.js'
import { growthError, inFlowerOrder, MAX_MERGES } from './growth.js'
import {
  COMBAT_STATS,
  ELEMENTS,
  STATS,
  SUPPORT_RANKS,
  type BattleSetup,
  type Build,
  type CombatStat,
  type CombatStats,
  type Element,
  type Stat,
  type Stats,
  type SupportRank,
  type Team,
  type UnitState,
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

/** What the game does not allow in a build, or null; `heroes`: to find the Emblem Hero engaged. */
export function buildError(
  hero: Hero,
  build: Build,
  heroes: ReadonlyMap<string, Hero>,
): string | null {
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
  const { engage, bouquet } = build
  if (engage) {
    const { merges = 0 } = engage
    if (!heroes.get(engage.hero)?.emblemSkill)
      return `not an Emblem Hero: ${engage.hero}`
    if (engage.hero === hero.id)
      return `${hero.name} cannot engage with a copy of itself`
    if (!Number.isInteger(merges) || merges < 0 || merges > MAX_MERGES)
      return `merges go from 0 to ${MAX_MERGES}, not ${merges}`
  }
  const { chosenBy } = build
  if (chosenBy) {
    const { merges = 0 } = chosenBy
    if (heroes.get(chosenBy.hero)?.kind !== 'chosen')
      return `not a Chosen Hero: ${chosenBy.hero}`
    if (chosenBy.hero === hero.id)
      return `${hero.name} cannot grant its powers to a copy of itself`
    if (!Number.isInteger(merges) || merges < 0 || merges > MAX_MERGES)
      return `merges go from 0 to ${MAX_MERGES}, not ${merges}`
  }
  if (bouquet !== undefined && !ENTWINED_BOOSTS[bouquet])
    return `not an Entwined Hero: ${bouquet}`
  if (bouquet !== undefined && ENTWINED_BOOSTS[hero.id])
    return `${hero.name} cannot receive a Bouquet`
  return null
}

/** Those of the hero alone, wherever it fights. */
export function ownBoosts(hero: Hero, build: Build): Stats {
  return add(
    all(build.resplendent ? 2 : 0),
    all(build.essence || hero.isAided ? 1 : 0),
    all(2 * ((build.vignettes ?? 0) + (hero.isVista ? 1 : 0))),
    build.support ? SUPPORT[build.support] : {},
    inFlowerOrder(hero, build, build.engage?.merges ?? 0),
    inFlowerOrder(hero, build, build.chosenBy?.merges ?? 0),
  )
}

/** The Entwined Hero whose stats come with the Ally Support of this hero. */
export function entwinedOf(hero: Hero, build: Build): string | null {
  return ENTWINED_BOOSTS[hero.id] ? hero.id : (build.bouquet ?? null)
}

/** What the game does not allow for the Ally Support of two units, or null. */
export function supportError(
  a: UnitState | undefined,
  b: UnitState | undefined,
  rank: SupportRank,
): string | null {
  if (!a || !b || a === b || a.team !== b.team)
    return 'Ally Support is between two units of a team'
  if (a.partner || b.partner) return 'a unit has only one support partner'
  if (!SUPPORT_RANKS.includes(rank)) return `unknown support rank: ${rank}`
  if (rank === 'S+' && !a.entwined && !b.entwined)
    return 'the rank S+ needs an Entwined Hero or a Bouquet'
  return null
}

const PARTNER_STATS: Record<SupportRank, CombatStat[]> = {
  C: ['res'],
  B: ['def', 'res'],
  A: ['spd', 'def', 'res'],
  S: [...COMBAT_STATS],
  'S+': [...COMBAT_STATS],
}

/** What Ally Support gives to both units during combat, at this distance of each other. */
export function partnerBoost(
  rank: SupportRank,
  spaces: number,
  entwined: readonly (string | null)[],
): CombatStats {
  const result: CombatStats = { atk: 0, spd: 0, def: 0, res: 0 }
  // considered as adjacent when Savior puts them on the same space
  const value = rank === 'S+' || spaces <= 1 ? 2 : spaces === 2 ? 1 : 0
  if (value === 0) return result
  for (const stat of PARTNER_STATS[rank]) result[stat] += value
  for (const id of entwined)
    for (const [stat, more] of Object.entries(ENTWINED_BOOSTS[id ?? ''] ?? {}))
      result[stat as CombatStat] += more
  return result
}

/** What a hero gets from another one of its team in these seasons. */
export function allyBoost(
  hero: Hero,
  /** Its own one, and the one of a Chosen Hero. */
  blessings: readonly Element[],
  ally: Hero,
  seasons: readonly Element[],
): Partial<Stats> {
  const { element, kind } = ally
  const other = GIVEN.get(ally.id)
  if (!other || !element || !seasons.includes(element)) return {}
  // Legendary, Mythic and Chosen Heroes get what the other kinds give
  const isOtherKind =
    hero.element !== undefined &&
    hero.kind !== kind &&
    hero.element !== element &&
    seasons.includes(hero.element)
  if (!isOtherKind && !blessings.includes(element)) return {}
  const given = kind === 'mythic' ? MYTHIC : LEGENDARY
  return { hp: given.hp, [other]: given[other] }
}

/** Whether what a Chosen Hero only grants in its season concerns this hero. */
function isInSeason(hero: Hero, chosen: Hero, seasons: readonly Element[]) {
  return (
    seasons.includes(chosen.element!) &&
    (hero.kind !== 'legendary' || hero.element === chosen.element)
  )
}

/** The blessings a hero counts as having. */
export function blessingsOf(
  hero: Hero,
  { blessing }: Build,
  chosen: Hero | null,
  { seasons = [], arena = false }: Pick<BattleSetup, 'seasons' | 'arena'>,
): Element[] {
  const granted =
    arena &&
    chosen &&
    hero.kind !== 'legendary' &&
    isInSeason(hero, chosen, seasons)
  return [
    ...(blessing ? [blessing] : []),
    ...(granted ? [chosen.element!] : []),
  ]
}

/** Whether a hero has the rules of `chosenPower`. */
export function hasChosenPower(
  hero: Hero,
  chosen: Hero | null,
  team: Team,
  { seasons = [], arena = false }: Pick<BattleSetup, 'seasons' | 'arena'>,
): boolean {
  // "only triggers when you are in control, not in defensive battles"
  return (
    arena &&
    team === 'player' &&
    chosen !== null &&
    isInSeason(hero, chosen, seasons)
  )
}

/** What a Chosen Hero grants in Arena: no skill of the game files describes it. */
export function chosenPower(isColorless: boolean): CompiledSkill {
  const id = 'chosen-power'
  const rule = (effect: Rule['effect'], conditions: Rule['if']): Rule => ({
    skillId: id,
    when: 'combat',
    if: conditions,
    effect,
  })
  const advantage: Rule['if'] = [{ type: 'triangle', who: 'unit', value: 1 }]
  const value = { formula: 20 }
  return {
    id,
    name: 'Granted powers',
    slot: 'chosen',
    might: 0,
    range: 0,
    cooldown: null,
    special: 'none',
    assist: null,
    usableIf: [],
    rules: [
      rule({ type: 'damage', value, specialOnly: false }, advantage),
      rule(
        {
          type: 'reduce',
          flat: value,
          strikes: 'all',
          fromSpecial: false,
          aoe: false,
        },
        advantage,
      ),
      ...(isColorless
        ? [rule({ type: 'triangle_advantage', color: 'colorless' }, [])]
        : []),
    ],
    styles: [],
    ignored: [],
  }
}
