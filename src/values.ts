import type { CombatStat } from './types.js'

export type Side = 'unit' | 'foe'

/** An amount, evaluated for the owner of the skill. */
export type Value = { terms: Term[]; max?: number; min?: number }
type Term =
  | { type: 'const'; value: number }
  | {
      type: 'stat'
      percent: number
      of: { who: Side; stat: CombatStat | 'hp' }[]
      /** Read the stats shown before combat instead of the in-combat ones. */
      visible: boolean
    }
  | {
      type: 'count'
      side: 'allies' | 'foes'
      within?: number
      rows?: number
      times: number
    }
  | { type: 'damage_taken'; percent: number }
  | { type: 'max_cooldown'; times: number }
  | { type: 'total'; what: 'bonuses' | 'penalties'; who: Side; times: number }
  /** The bonus or penalty on the stat being changed; with `within`, the highest among nearby allies. */
  | {
      type: 'same_stat'
      what: 'bonuses' | 'penalties'
      who: Side
      percent: number
      within?: number
      self: boolean
    }
  | { type: 'statuses'; positive: boolean; who: Side; times: number }

const STAT = '(?:HP|Atk|Spd|Def|Res)'
const PATTERNS: [RegExp, (m: RegExpMatchArray) => Term][] = [
  [/^(\d+)$/, (m) => ({ type: 'const', value: Number(m[1]) })],
  [
    new RegExp(
      `^(?:(\\d+)% of )?(unit|foe)'s (${STAT})( at start of combat)?$`,
    ),
    (m) => ({
      type: 'stat',
      percent: Number(m[1] ?? 100),
      of: [{ who: m[2] as Side, stat: stat(m[3]!) }],
      visible: !!m[4],
    }),
  ],
  [
    new RegExp(
      `^(?:(\\d+)% of )?the greater of (unit|foe)'s (${STAT}) or (${STAT})( at start of combat)?$`,
    ),
    (m) => ({
      type: 'stat',
      percent: Number(m[1] ?? 100),
      of: [
        { who: m[2] as Side, stat: stat(m[3]!) },
        { who: m[2] as Side, stat: stat(m[4]!) },
      ],
      visible: !!m[5],
    }),
  ],
  [
    new RegExp(
      `^(?:(\\d+)% of )?the greater of unit's or foe's (${STAT})( at start of combat)?$`,
    ),
    (m) => ({
      type: 'stat',
      percent: Number(m[1] ?? 100),
      of: [
        { who: 'unit', stat: stat(m[2]!) },
        { who: 'foe', stat: stat(m[2]!) },
      ],
      visible: !!m[3],
    }),
  ],
  [
    /^number of (allies|foes) within (\d+) rows or \2 columns centered on unit(?: × (\d+))?$/,
    (m) => ({
      type: 'count',
      side: m[1] as 'allies' | 'foes',
      rows: Number(m[2]),
      times: Number(m[3] ?? 1),
    }),
  ],
  [
    /^number of (allies|foes) within (\d+) spaces of unit(?: × (\d+))?$/,
    (m) => ({
      type: 'count',
      side: m[1] as 'allies' | 'foes',
      within: Number(m[2]),
      times: Number(m[3] ?? 1),
    }),
  ],
  [
    /^(\d+)% of damage dealt to unit$/,
    (m) => ({ type: 'damage_taken', percent: Number(m[1]) }),
  ],
  [
    /^unit's max Special cooldown count value(?: × (\d+))?$/,
    (m) => ({ type: 'max_cooldown', times: Number(m[1] ?? 1) }),
  ],
  [
    /^total (bonuses|penalties) on (unit|foe)(?: × (\d+))?$/,
    (m) => ({
      type: 'total',
      what: m[1] as 'bonuses' | 'penalties',
      who: m[2] as Side,
      times: Number(m[3] ?? 1),
    }),
  ],
  // the text also says "excluding stat bonuses", see `parseValue`
  [
    /^number of 【?(Bonus|Penalty)】? effects active on (unit|foe)(?: × (\d+))?$/,
    (m) => ({
      type: 'statuses',
      positive: m[1] === 'Bonus',
      who: m[2] as Side,
      times: Number(m[3] ?? 1),
    }),
  ],
]

/** Amounts which differ for each stat. */
const SAME_STAT_PATTERNS: [
  RegExp,
  (m: RegExpMatchArray, target: Side) => Term,
][] = [
  [
    /^(?:(\d+)% of )?current (bonus|penalty) on each of (unit|foe)'s stats(?: × (\d+))?$/,
    (m) => ({
      type: 'same_stat',
      what: m[2] === 'bonus' ? 'bonuses' : 'penalties',
      who: m[3] as Side,
      percent: Number(m[1] ?? 100) * Number(m[4] ?? 1),
      self: true,
    }),
  ],
  [
    /^(?:any )?current (bonus|penalty) on each of those stats(?: × (\d+))?$/,
    (m, target) => ({
      type: 'same_stat',
      what: m[1] === 'bonus' ? 'bonuses' : 'penalties',
      who: target,
      percent: 100 * Number(m[2] ?? 1),
      self: true,
    }),
  ],
  [
    /^highest (bonus|penalty) on each stat between (unit and )?allies within (\d+) spaces of unit$/,
    (m) => ({
      type: 'same_stat',
      what: m[1] === 'bonus' ? 'bonuses' : 'penalties',
      who: 'unit',
      percent: 100,
      within: Number(m[3]),
      self: !!m[2],
    }),
  ],
  [
    /^highest (bonus|penalty) on each stat between target and foes within (\d+) spaces of target$/,
    (m, target) => ({
      type: 'same_stat',
      what: m[1] === 'bonus' ? 'bonuses' : 'penalties',
      who: target,
      percent: 100,
      within: Number(m[2]),
      self: true,
    }),
  ],
]

function stat(name: string): CombatStat | 'hp' {
  return name.toLowerCase() as CombatStat | 'hp'
}

/**
 * Read a value node of feh-skill-effects; null when it is not understood. `target`: whose stats change, when
 * the amount may differ for each stat.
 */
export function parseValue(raw: unknown, target?: Side): Value | null {
  if (typeof raw === 'number') return { terms: [{ type: 'const', value: raw }] }
  if (typeof raw !== 'object' || raw === null) return null
  const node = raw as Record<string, unknown>
  if (Array.isArray(node.notes) && node.notes.length > 0) return null
  const limits: { max?: number; min?: number } = {}
  if (typeof node.max === 'number') limits.max = node.max
  if (typeof node.min === 'number') limits.min = node.min

  if (typeof node.percent === 'number') {
    if (node.of !== 'unit' && node.of !== 'foe') return null
    return {
      terms: [
        {
          type: 'stat',
          percent: node.percent,
          of: [{ who: node.of, stat: node.stat as CombatStat | 'hp' }],
          visible: false,
        },
      ],
      ...limits,
    }
  }
  if (typeof node.expr !== 'string') return null
  let expr = node.expr.replace(/ when Special triggers$/, '')
  if (/^number of 【?(Bonus|Penalty)/.test(expr)) {
    // without this text, a stat bonus could count as an effect
    const excluded = /,? excluding stat (bonuses|penalties),?/
    if (!excluded.test(expr)) return null
    expr = expr.replace(excluded, '')
  }
  // "A × 3, + 5", "5 + A", "A - 4"
  const pieces = expr.split(/,? ([+-]) /)
  const terms: Term[] = []
  for (let i = 0; i < pieces.length; i += 2) {
    const term = parseTerm(pieces[i]!.trim(), target)
    if (!term) return null
    if (pieces[i - 1] === '-') {
      if (term.type !== 'const') return null
      term.value = -term.value
    }
    terms.push(term)
  }
  return { terms, ...limits }
}

function parseTerm(text: string, target?: Side): Term | null {
  for (const [pattern, build] of target ? SAME_STAT_PATTERNS : []) {
    const match = text.match(pattern)
    if (match) return build(match, target!)
  }
  for (const [pattern, build] of PATTERNS) {
    const match = text.match(pattern)
    if (match) return build(match)
  }
  return null
}

export interface ValueContext {
  stat(who: Side, stat: CombatStat | 'hp', visible: boolean): number
  count(term: {
    side: 'allies' | 'foes'
    within?: number
    rows?: number
  }): number
  total(who: Side, what: 'bonuses' | 'penalties'): number
  sameStat(term: {
    what: 'bonuses' | 'penalties'
    who: Side
    within?: number
    self: boolean
  }): number
  statuses(who: Side, positive: boolean): number
  damageTaken: number
  maxCooldown: number
}

/** The amount in hundredths: the fractions of several effects add up before the game rounds. */
export function evaluate(value: Value, ctx: ValueContext): number {
  let sum = 0
  for (const term of value.terms) sum += evaluateTerm(term, ctx)
  if (value.max !== undefined) sum = Math.min(sum, value.max * 100)
  if (value.min !== undefined) sum = Math.max(sum, value.min * 100)
  return sum
}

function evaluateTerm(term: Term, ctx: ValueContext): number {
  switch (term.type) {
    case 'const':
      return term.value * 100
    case 'stat': {
      const best = Math.max(
        ...term.of.map(({ who, stat }) => ctx.stat(who, stat, term.visible)),
      )
      return best * term.percent
    }
    case 'count':
      return ctx.count(term) * term.times * 100
    case 'damage_taken':
      return ctx.damageTaken * term.percent
    case 'max_cooldown':
      return ctx.maxCooldown * term.times * 100
    case 'total':
      return ctx.total(term.who, term.what) * term.times * 100
    case 'same_stat':
      return ctx.sameStat(term) * term.percent
    case 'statuses':
      return ctx.statuses(term.who, term.positive) * term.times * 100
  }
}

/** Integer arithmetic: 0.7 × 10 must not give 6. */
export function percentOf(value: number, percent: number): number {
  return Math.trunc((value * percent) / 100)
}
