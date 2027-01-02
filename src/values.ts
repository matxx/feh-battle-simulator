/** Computed amounts: the `formula` trees of feh-data-builder, described in its docs/design.md. */
import type { Condition, Op, Target } from './compile.js'
import type { CombatStat, Stat } from './types.js'

export type Side = 'unit' | 'foe'
export type Kind = 'bonuses' | 'penalties'

/** An amount, evaluated for the owner of the skill. */
export interface Value {
  formula: Formula
  max?: number
  min?: number
  /** Also counts for a Special triggered before combat. */
  aoe?: boolean
}

export type Formula =
  | number
  | { type: 'sum' | 'product' | 'greatest' | 'least'; items: Formula[] }
  | { type: 'percent'; percent: Formula; of: Formula }
  | {
      type: 'stat'
      who: Side
      stat: Stat
      /** Default: the in-combat stats once they are known. */
      at?: 'start' | 'current'
    }
  /** Spaces between the two units. */
  | { type: 'distance' }
  | {
      type: 'difference'
      stat: CombatStat
      start: boolean
      /** 0 when this side has less. */
      positive: Side | false
    }
  /** Rounded down. */
  | { type: 'quotient'; of: Formula; by: number }
  /** How many of them are met. */
  | { type: 'conditions'; items: Condition[] }
  /** The HP of the unit of the area with the `nth` lowest ones; 0 without so many units. */
  | { type: 'nth_lowest_hp'; nth: number; among: Target }
  /** Different movement types in the area. */
  | { type: 'move_types'; among: Target }
  /** The number of the turn. */
  | { type: 'turn' }
  /** `battle`: as the battle starts, without what allies give. */
  | { type: 'max_hp'; who: Side; battle: boolean }
  /** `total_damage_taken`: what is missing from the HP of all of them. */
  | { type: 'count' | 'titles' | 'total_damage_taken'; target: Target }
  /** Different statuses active on the map. */
  | { type: 'status_types' }
  /** `among`: the highest one of an area. */
  | { type: 'great_talent'; stats: CombatStat[]; of?: Side; among?: Target }
  /** The Great Talent of the stat being changed, or the highest one of an area. */
  | { type: 'each_talent'; of?: Side; among?: Target }
  /** `among`: those of all the units of an area. */
  | { type: 'statuses'; positive: boolean; of: Side[]; among?: Target }
  | {
      type: 'total'
      kind: Kind
      of: Side[]
      /** The unit of the area with the highest total. */
      among?: Target
      /** The sum of this many units of the area, those with the highest totals. */
      top?: number
      stat?: CombatStat
      /** The sum of these ones only. */
      stats?: CombatStat[]
    }
  /** The bonus or penalty on the stat being changed. */
  | { type: 'each'; kind: Kind; who?: Side; among?: Target }
  | { type: 'spaces_moved'; who: Side | 'initiator' }
  | {
      type:
        | 'max_cooldown'
        | 'cooldown'
        | 'damage_taken'
        | 'strikes'
        | 'dragonflowers'
      who: Side
      /** The cooldown at the start of the combat. */
      start?: boolean
    }
  /** The highest value of the stat being changed in an area, minus the one of the unit. */
  | { type: 'ally_advantage'; among: Target }
  /** The stat being changed, the highest one of an area, at the start of the combat. */
  | { type: 'ally_stat'; among: Target }
  /** The defensive ones still standing, in Aether Raids. */
  | { type: 'structures' }
  /** By the team of the unit, during this phase. */
  | { type: 'foes_defeated' }
  /** Combats before this one, of anybody during this phase. */
  | { type: 'combats' }
  /** From the attacks of the foe which triggered the Special of the unit, since its last attack. */
  | { type: 'damage_reduced' }
  /** The stats of the unit, at the start of the combat, which are at most the ones of the foe + `plus`. */
  | { type: 'stats_reached'; stats: Stat[]; plus: number }
  | { type: 'level' }
  /** By the Assist just used. */
  | { type: 'hp_restored' }
  /** Read by the owner of a skill which concerns another unit: see `bind` in world.ts. */
  | { type: 'by_giver'; formula: Formula }
  /** Read from the giver: one amount for each stat which changes. */
  | { type: 'per_stat'; values: Record<CombatStat, number> }
  /** X, Y or Z: the first case whose condition is met. */
  | { type: 'variable'; cases: { if?: Condition; value: Value }[] }

type Raw = Record<string, unknown>

/** What a value needs from the clause it is in. */
export interface ValueReader {
  variables: Record<string, Raw>
  /** The stat compared by the condition of the clause. */
  compared?: CombatStat
  /** Whether this condition compares the stats of the start of combat. */
  comparedAtStart?: boolean
  /** The side which has more, when this can change between the condition and the effect: nothing then. */
  comparedPositive?: Side
  /** Whose stats the effect changes. */
  changed?: Side
  target(node: Raw): Target | null
  /** `inCombat`: a comparison of stats which is read in combat, whatever the timing. */
  condition(node: Raw, inCombat?: boolean): Condition
}

/** Read an amount; null when a part of it is not understood. */
export function parseValue(raw: unknown, reader: ValueReader): Value | null {
  if (typeof raw === 'number') return { formula: raw }
  if (typeof raw === 'string')
    return wrap(parseFormula({ variable: raw }, reader), reader)
  if (!isRaw(raw) || raw.formula === undefined) return null
  if (Array.isArray(raw.notes) && raw.notes.length > 0) return null
  return wrap(parseFormula(raw.formula, reader), reader, raw)
}

const isRaw = (node: unknown): node is Raw =>
  typeof node === 'object' && node !== null && !Array.isArray(node)

function wrap(
  formula: Formula | null,
  reader: ValueReader,
  limits: Raw = {},
): Value | null {
  if (formula === null) return null
  if (isRaw(limits.treated_as)) {
    const { treated_as: replaced, ...rest } = limits
    const { if: when, value } = replaced as { if: Raw; value: number }
    const condition = reader.condition(when)
    if (hasUnknown(condition)) return null
    const cases = [
      { if: condition, value: { formula: value } },
      { value: wrap(formula, reader, rest)! },
    ]
    return { formula: { type: 'variable', cases } }
  }
  return {
    formula,
    ...(typeof limits.max === 'number' && { max: limits.max }),
    ...(typeof limits.min === 'number' && { min: limits.min }),
    ...(limits.aoe === true && { aoe: true }),
  }
}

const side = (who: unknown): Side | null =>
  who === 'unit' || who === 'foe'
    ? who
    : // for an ally, the group already put it in the place of the unit
      who === 'unit_or_ally'
      ? 'unit'
      : null
const kindOf = (name: unknown): Kind =>
  name === 'bonus' ? 'bonuses' : 'penalties'

function parseFormula(node: unknown, reader: ValueReader): Formula | null {
  if (typeof node === 'number') return node
  if (!isRaw(node)) return null
  const known = <T extends Formula>(...parts: unknown[]) => ({
    then: (build: () => T): T | null =>
      parts.some((p) => p === null) ? null : build(),
  })
  const among = () =>
    node.among ? reader.target(node.among as Raw) : undefined

  for (const type of ['sum', 'product', 'greatest', 'least'] as const) {
    if (!(type in node)) continue
    const items = (node[type] as unknown[]).map((n) => parseFormula(n, reader))
    return items.some((i) => i === null)
      ? null
      : { type, items: items as Formula[] }
  }
  if ('percent' in node) {
    const percent = parseFormula(node.percent, reader)
    const of = parseFormula(node.term, reader)
    return percent === null || of === null
      ? null
      : { type: 'percent', percent, of }
  }
  if ('quotient' in node) {
    const [term, by] = node.quotient as [unknown, number]
    const of = parseFormula(term, reader)
    return of === null ? null : { type: 'quotient', of, by }
  }
  if ('conditions' in node) {
    const items = (node.conditions as Raw[]).map((c) => reader.condition(c))
    return items.some(hasUnknown) ? null : { type: 'conditions', items }
  }
  if ('nth_lowest_hp' in node) {
    const area = among()
    const nth = node.nth_lowest_hp as number
    return area ? { type: 'nth_lowest_hp', nth, among: area } : null
  }
  if ('move_types' in node) {
    const area = among()
    return area ? { type: 'move_types', among: area } : null
  }
  if ('turn' in node) return { type: 'turn' }
  if ('max_hp' in node) {
    const who = side(node.max_hp)
    return who && { type: 'max_hp', who, battle: node.at === 'start_of_battle' }
  }
  if ('variable' in node) return variable(node.variable as string, reader)
  if ('difference' in node) {
    const stat =
      node.difference === 'compared' ? reader.compared : node.difference
    if (stat === undefined || stat === 'hp') return null
    return {
      type: 'difference',
      stat: stat as CombatStat,
      start:
        node.at === 'start_of_combat' ||
        (node.difference === 'compared' && !!reader.comparedAtStart),
      positive:
        node.min === 0
          ? 'unit'
          : (node.difference === 'compared' && reader.comparedPositive) ||
            false,
    }
  }
  if ('by_giver' in node) {
    const formula = parseFormula(node.by_giver, reader)
    return formula === null ? null : { type: 'by_giver', formula }
  }
  if ('count' in node) {
    if ((node.count as Raw).who === 'structures') return { type: 'structures' }
    const target = reader.target(node.count as Raw)
    return target && { type: 'count', target }
  }
  if ('ally_advantage' in node) {
    const target = reader.target(node.ally_advantage as Raw)
    return target && reader.changed
      ? { type: 'ally_advantage', among: target }
      : null
  }
  if ('ally_stat' in node) {
    const target = reader.target(node.ally_stat as Raw)
    return target && reader.changed
      ? { type: 'ally_stat', among: target }
      : null
  }
  if ('foes_defeated' in node) return { type: 'foes_defeated' }
  if ('combats' in node) return { type: 'combats' }
  if ('damage_reduced' in node) return { type: 'damage_reduced' }
  if (node.level === 'unit') return { type: 'level' }
  if ('stats_reached' in node)
    return {
      type: 'stats_reached',
      stats: node.stats_reached as Stat[],
      plus: node.plus as number,
    }
  if ('distance' in node) return { type: 'distance' }
  if ('hp_restored' in node) return { type: 'hp_restored' }
  if ('status_types' in node) return { type: 'status_types' }
  if ('titles' in node) {
    const target = reader.target(node.titles as Raw)
    return target && { type: 'titles', target }
  }
  if ('total_damage_taken' in node) {
    const target = reader.target(node.total_damage_taken as Raw)
    return target && { type: 'total_damage_taken', target }
  }
  if (node.great_talent === 'each') {
    const area = among()
    const of = side(node.of)
    if (!reader.changed || area === null || (!area && !of)) return null
    return { type: 'each_talent', ...(area ? { among: area } : { of: of! }) }
  }
  if ('great_talent' in node) {
    const area = among()
    const of = side(node.of)
    if (area === null || (!area && !of)) return null
    return {
      type: 'great_talent',
      stats: node.great_talent as CombatStat[],
      ...(area ? { among: area } : { of: of! }),
    }
  }
  if ('statuses' in node) {
    const of = ((node.of ?? []) as unknown[]).map(side)
    const area = among()
    return known(area, ...of).then(() => ({
      type: 'statuses',
      positive: node.statuses === 'bonus',
      of: of as Side[],
      ...(area && { among: area }),
    }))
  }
  if ('total' in node) {
    const of = ((node.of ?? []) as unknown[]).map(side)
    const area = among()
    return known(area, ...of).then(() => ({
      type: 'total',
      kind: kindOf(node.total),
      of: of as Side[],
      ...(area && { among: area }),
      ...(node.top !== undefined && { top: node.top as number }),
      ...(node.stat !== undefined && { stat: node.stat as CombatStat }),
      ...(node.stats !== undefined && { stats: node.stats as CombatStat[] }),
    }))
  }
  if ('each' in node) {
    const who = node.of === 'changed' ? (reader.changed ?? null) : side(node.of)
    const area = among()
    // an area is only read where stats change one by one
    if (!reader.changed || area === null || (!area && !who)) return null
    return {
      type: 'each',
      kind: kindOf(node.each),
      ...(area ? { among: area } : { who: who! }),
    }
  }
  if ('stat' in node) {
    const who = side(node.of)
    if (!who) return null
    const at = { start_of_combat: 'start', current: 'current' } as const
    return {
      type: 'stat',
      who,
      stat: node.stat as Stat,
      ...(node.at !== undefined && { at: at[node.at as keyof typeof at] }),
    }
  }
  if ('spaces_moved' in node)
    return {
      type: 'spaces_moved',
      who: node.spaces_moved as Side | 'initiator',
    }
  for (const type of [
    'max_cooldown',
    'cooldown',
    'damage_taken',
    'strikes',
    'dragonflowers',
  ] as const) {
    if (!(type in node)) continue
    const who = side(node[type])
    return (
      who && {
        type,
        who,
        ...(node.at === 'start_of_combat' && { start: true }),
      }
    )
  }
  return null
}

/** The side which has more when this comparison is true. */
export const greater = ({ who, other, op }: Raw): Side =>
  (['<', '≤'].includes(op as string) ? other : who) === 'foe' ? 'foe' : 'unit'

/** "If unit's Def > foe's Def": what the difference "between stats" which follows is about. */
const comparesStats = (test?: Raw): boolean =>
  test?.type === 'stat_compare' && test.stat !== 'hp' && !test.plus

/** Whether an effect uses the difference in combat between the compared stats, itself or through its variables. */
export function readsCompared(
  node: unknown,
  variables: Record<string, unknown>,
  seen: string[] = [],
): boolean {
  // the texts to show are not references
  const text = JSON.stringify(node, (key, value) =>
    key === 'expr' ||
    key === 'text' ||
    // the one from the start of combat goes with a comparison of that moment
    (value?.difference === 'compared' && value.at === 'start_of_combat')
      ? undefined
      : key === 'cases'
        ? // the difference of these cases is about their own comparison
          (value as Raw[]).filter((c) => !comparesStats(c.if as Raw))
        : value,
  )
  return (
    text.includes('"difference":"compared"') ||
    Object.entries(variables).some(
      ([name, value]) =>
        !seen.includes(name) &&
        text.includes(`"${name}"`) &&
        readsCompared(value, variables, [...seen, name]),
    )
  )
}

function variable(name: string, reader: ValueReader): Formula | null {
  const definition = reader.variables[name]
  if (!definition) return null
  const { [name]: _self, ...others } = reader.variables
  const inner = { ...reader, variables: others }
  const count = definition.count
    ? parseFormula({ count: definition.count }, inner)
    : undefined
  if (count === null) return null

  const cases: { if?: Condition; value: Value }[] = []
  for (const raw of definition.cases as Raw[]) {
    // "for unit, X = 10; for allies, X = 5": chosen before, with the group
    if (raw.for) return null
    // "if unit's Def > foe's Def, X = ... + difference between stats × 4"
    const compare = raw.if as Raw | undefined
    const own = comparesStats(compare)
    const value = parseValue(raw.value, {
      ...inner,
      ...(own && { compared: compare!.stat as CombatStat }),
      ...(own &&
        inner.comparedPositive && { comparedPositive: greater(compare!) }),
    })
    if (!value) return null
    if (!raw.if) {
      cases.push({ value })
      continue
    }
    const test = raw.if as Raw
    // compared at the same moment as the difference it is about
    const inCombat =
      own && !inner.comparedAtStart && readsCompared(raw.value, others)
    const condition: Condition =
      count === undefined
        ? inner.condition(test, inCombat)
        : {
            type: 'value',
            value: { formula: count },
            op: test.op as Op,
            than: test.value as number,
          }
    if (hasUnknown(condition)) return null
    cases.push({ if: condition, value })
  }
  const limited = wrap({ type: 'variable', cases }, reader, definition)!
  if (limited.max === undefined && limited.min === undefined)
    return limited.formula
  return { type: 'variable', cases: [{ value: limited }] }
}

export function hasUnknown(c: Condition): boolean {
  if (c.type === 'unknown') return true
  return (c.type === 'any' || c.type === 'all') && c.items.some(hasUnknown)
}

/** What a formula reads of the battle; every amount is a whole number. */
export interface ValueContext {
  stat(who: Side, stat: Stat, at?: 'start' | 'current'): number
  difference(stat: CombatStat, start: boolean): number
  distance(): number
  count(target: Target): number
  structures(): number
  titles(target: Target): number
  totalDamageTaken(target: Target): number
  statusTypes(): number
  perStat(values: Record<CombatStat, number>): number
  nthLowestHp(among: Target, nth: number): number
  moveTypes(among: Target): number
  greatTalent(who: Side, stat: CombatStat): number
  greatestTalent(among: Target, stats: CombatStat[]): number
  eachTalent(who?: Side, among?: Target): number
  statuses(who: Side, positive: boolean): number
  /** Of all the units together. */
  statusesAmong(among: Target, positive: boolean): number
  turn(): number
  maxHp(who: Side, battle: boolean): number
  total(who: Side, kind: Kind, stat?: CombatStat): number
  /** `top`: the sum of the highest ones, so many of them. */
  highestTotal(
    among: Target,
    kind: Kind,
    stats?: CombatStat[],
    top?: number,
  ): number
  each(kind: Kind, who?: Side, among?: Target): number
  spacesMoved(who: Side | 'initiator'): number
  maxCooldown(who: Side): number
  cooldown(who: Side, start?: boolean): number
  /** What is missing from its HP. */
  damageTaken(who: Side, start?: boolean): number
  allyAdvantage(among: Target): number
  allyStat(among: Target): number
  foesDefeated(): number
  combats(): number
  damageReduced(): number
  /** Attacks made so far in the combat. */
  strikes(who: Side): number
  dragonflowers(who: Side): number
  level(): number
  hpRestored(): number
  check(condition: Condition): boolean | undefined
}

/** The amount in hundredths, for the caller to round. */
export function evaluate(value: Value, ctx: ValueContext): number {
  let result = run(value.formula, ctx)
  if (value.max !== undefined) result = Math.min(result, value.max * 100)
  if (value.min !== undefined) result = Math.max(result, value.min * 100)
  return result
}

function run(node: Formula, ctx: ValueContext): number {
  if (typeof node === 'number') return Math.round(node * 100)
  switch (node.type) {
    case 'sum':
      return node.items.reduce<number>((sum, item) => sum + run(item, ctx), 0)
    case 'greatest':
      return Math.max(...node.items.map((item) => run(item, ctx)))
    case 'least':
      return Math.min(...node.items.map((item) => run(item, ctx)))
    case 'product':
      return node.items.reduce<number>(
        (product, item) => Math.trunc((product * whole(item, ctx)) / 100),
        100,
      )
    case 'percent':
      return Math.trunc(
        (whole(node.of, ctx) * whole(node.percent, ctx)) / 10_000,
      )
    case 'quotient':
      return Math.trunc(run(node.of, ctx) / node.by)
    case 'conditions':
      return node.items.filter((c) => ctx.check(c) === true).length * 100
    case 'nth_lowest_hp':
      return ctx.nthLowestHp(node.among, node.nth) * 100
    case 'move_types':
      return ctx.moveTypes(node.among) * 100
    case 'turn':
      return ctx.turn() * 100
    case 'max_hp':
      return ctx.maxHp(node.who, node.battle) * 100
    case 'variable': {
      const found = node.cases.find((c) => !c.if || ctx.check(c.if) === true)
      return found ? evaluate(found.value, ctx) : 0
    }
    case 'stat':
      return ctx.stat(node.who, node.stat, node.at) * 100
    case 'difference': {
      const more = ctx.difference(node.stat, node.start)
      if (!node.positive) return Math.abs(more) * 100
      return Math.max(0, node.positive === 'unit' ? more : -more) * 100
    }
    case 'distance':
      return ctx.distance() * 100
    case 'count':
      return ctx.count(node.target) * 100
    case 'structures':
      return ctx.structures() * 100
    // a unit reads its own skill
    case 'by_giver':
      return run(node.formula, ctx)
    case 'per_stat':
      return ctx.perStat(node.values) * 100
    case 'hp_restored':
      return ctx.hpRestored() * 100
    case 'status_types':
      return ctx.statusTypes() * 100
    case 'titles':
      return ctx.titles(node.target) * 100
    case 'total_damage_taken':
      return ctx.totalDamageTaken(node.target) * 100
    case 'great_talent':
      if (node.among) return ctx.greatestTalent(node.among, node.stats) * 100
      return (
        node.stats.reduce(
          (sum, stat) => sum + ctx.greatTalent(node.of!, stat),
          0,
        ) * 100
      )
    case 'each_talent':
      return ctx.eachTalent(node.of, node.among) * 100
    case 'statuses':
      if (node.among) return ctx.statusesAmong(node.among, node.positive) * 100
      return (
        node.of.reduce(
          (sum, who) => sum + ctx.statuses(who, node.positive),
          0,
        ) * 100
      )
    case 'total':
      return (
        (node.among
          ? ctx.highestTotal(
              node.among,
              node.kind,
              node.stats ?? (node.stat && [node.stat]),
              node.top,
            )
          : node.of.reduce(
              (sum, who) =>
                sum +
                (node.stats
                  ? node.stats.reduce(
                      (n, stat) => n + ctx.total(who, node.kind, stat),
                      0,
                    )
                  : ctx.total(who, node.kind, node.stat)),
              0,
            )) * 100
      )
    case 'each':
      return ctx.each(node.kind, node.who, node.among) * 100
    case 'spaces_moved':
      return ctx.spacesMoved(node.who) * 100
    case 'max_cooldown':
      return ctx.maxCooldown(node.who) * 100
    case 'cooldown':
      return ctx.cooldown(node.who, node.start) * 100
    case 'damage_taken':
      return ctx.damageTaken(node.who, node.start) * 100
    case 'ally_stat':
      return ctx.allyStat(node.among) * 100
    case 'ally_advantage':
      return ctx.allyAdvantage(node.among) * 100
    case 'foes_defeated':
      return ctx.foesDefeated() * 100
    case 'combats':
      return ctx.combats() * 100
    case 'damage_reduced':
      return ctx.damageReduced() * 100
    case 'strikes':
      return ctx.strikes(node.who) * 100
    case 'level':
      return ctx.level() * 100
    case 'stats_reached':
      return (
        node.stats.filter((stat) => {
          const [own, other] = (['unit', 'foe'] as const).map((who) =>
            stat === 'hp'
              ? ctx.maxHp(who, false)
              : ctx.stat(who, stat, 'start'),
          )
          return own! <= other! + node.plus
        }).length * 100
      )
    case 'dragonflowers':
      return ctx.dragonflowers(node.who) * 100
  }
}

/** "50% of X", "X × 5": X is a whole number. */
function whole(node: Formula, ctx: ValueContext): number {
  const value = run(node, ctx)
  return typeof node === 'object' && node.type === 'variable'
    ? Math.trunc(value / 100) * 100
    : value
}

/** Integer arithmetic: 0.7 × 10 must not give 6. */
export function percentOf(value: number, percent: number): number {
  return Math.trunc((value * percent) / 100)
}
