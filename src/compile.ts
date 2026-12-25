/**
 * Translate the parsed descriptions of feh-skill-effects into rules the engine executes.
 *
 * Nothing is guessed: a part without an exact translation goes to `ignored`, with its text.
 */
import type { RawSkill, RawSkillEffects } from './data.js'
import { parseValue, type Side, type Value } from './values.js'
import {
  STATS,
  type CombatStat,
  type IgnoredEffect,
  type Stat,
  type Stats,
} from './types.js'

export interface Target {
  who: 'unit' | 'foe' | 'allies' | 'foes' | 'nearest_foes'
  include?: Side
  within?: number
  rows?: number
  cardinal?: boolean
  /** With `nearest_foes`: also the foes at this distance of them. */
  splash?: number
  /** Center of the area, default `unit`. */
  of?: Side
}

export type Op = '≥' | '≤' | '=' | '>' | '<'
export type Condition =
  | { type: 'all' | 'any'; items: Condition[] }
  | { type: 'unknown' }
  | { type: 'initiates'; who: Side }
  | { type: 'hp_percent'; who: Side; op: Op; value: number }
  | { type: 'hp_full'; who: Side; full: boolean }
  | {
      type: 'stat_compare'
      who: Side
      stat: Stat
      op: Op
      other: Side
      otherStat: Stat
      plus: number
      /** Compare the stats shown before combat. */
      visible: boolean
    }
  | { type: 'range'; who: Side; range: number }
  | { type: 'distance'; spaces: number }
  | {
      type: 'near'
      who: Side
      side: 'ally' | 'foe'
      within?: number
      rows?: number
      negated: boolean
      hp?: { op: Op; value: number }
    }
  | { type: 'adjacent_allies'; op: Op; value: number }
  | { type: 'only_beast_dragon_adjacent' }
  | { type: 'status_active'; who: Side; status: string }
  | { type: 'has'; who: Side; what: 'bonuses' | 'penalties' }
  | { type: 'transformed'; who: Side }
  | { type: 'weapon'; who: Side; weapons: string[]; negated: boolean }
  | { type: 'move'; who: Side; move: string }
  | { type: 'foe_kind'; kinds: string[] }
  | { type: 'triangle'; who: Side; value: 1 | -1 }
  | { type: 'turn'; parity?: 0 | 1; turn?: number }
  | { type: 'special_ready'; who: Side }
  | { type: 'special_ready_or_triggered'; who: Side | 'unit_or_foe' }
  | { type: 'special_triggered'; who: Side }
  | { type: 'cooldown_max'; who: Side }
  | { type: 'max_cooldown'; who: Side; op: Op; value: number }
  | { type: 'can_follow_up'; who: Side }
  | { type: 'moved_and_initiates'; who: Side | 'either' }
  | { type: 'attacked'; who: Side }
  | { type: 'can_trigger_special'; who: Side }

export type Strikes = 'all' | 'first' | 'follow_up' | 'second_onward'

export type Effect =
  | { type: 'permanent_stats'; stats: Partial<Stats> }
  | {
      type: 'combat_stats'
      target: Target
      stats: CombatStat[]
      value: Value
      sign: 1 | -1
    }
  | {
      type: 'visible_stats'
      target: Target
      stats: CombatStat[]
      value: Value
      kind: 'bonus' | 'penalty'
    }
  | { type: 'status'; target: Target; status: string; positive: boolean }
  | { type: 'max_cooldown'; value: number }
  | {
      type: 'cooldown'
      target: Target
      value: number
      before?: { who: Side; strike: 'first' | 'follow_up' }
    }
  | {
      type: 'charge'
      who: Side
      value: number
      during: 'any' | 'own_attack' | 'foe_attack'
    }
  | {
      type: 'neutralize_stats'
      what: 'bonuses' | 'penalties'
      who: Side
      stats: CombatStat[]
    }
  | {
      type: 'neutralize'
      what:
        | 'follow_up_blockers'
        | 'unit_follow_up_prevention'
        | 'foe_follow_up_guarantee'
        | 'unit_special_charge_penalty'
        | 'foe_special_charge_bonus'
        | 'special_charge_effects'
        | 'unit_counter_prevention'
    }
  | { type: 'damage'; value: Value; specialOnly: boolean }
  | { type: 'ignore_reduction' }
  | { type: 'pierce_reduction'; percent: number }
  | {
      type: 'reduce'
      percent?: number
      flat?: Value
      strikes: Strikes
      fromSpecial: boolean
      aoe: boolean
      uses?: number
    }
  | { type: 'dodge'; multiplier: number; stat: CombatStat }
  | { type: 'follow_up'; who: Side; value: 1 | -1 }
  | { type: 'follow_up_threshold'; value: number }
  | { type: 'attacks_twice'; who: Side }
  | { type: 'counter_any_range' }
  | { type: 'prevent_counter'; who: Side }
  | { type: 'prevent_special'; who: Side }
  | { type: 'prevent_heal'; who: Side }
  | { type: 'vantage' }
  | { type: 'desperation' }
  | { type: 'disable_priority_change' }
  | { type: 'effective'; against: string[] }
  | { type: 'neutralize_effective'; against: string[] }
  | { type: 'lower_def_res' }
  | { type: 'target_res' }
  | { type: 'disable_lower_def_res' }
  | { type: 'triangle_advantage'; color: string }
  | { type: 'phantom_stat'; who: Side; stat: CombatStat; value: number }
  | { type: 'heal'; target: Target; value: Value }
  | { type: 'hurt'; target: Target; value: Value }
  | { type: 'hurt_before_combat'; who: Side; value: number }
  | { type: 'survive' }
  | { type: 'staff_full_damage' }
  | { type: 'transform' }
  // the main effect of a Special
  | { type: 'special_defense_percent'; percent: number }
  | { type: 'special_damage_percent'; percent: number }
  | { type: 'special_drain'; percent: number }
  | { type: 'special_aoe'; percent: number }
  | { type: 'special_shield'; percent: number }

export type When =
  | 'passive'
  | 'turn_start'
  | 'phase_start'
  | 'foe_phase_start'
  | 'after_action'
  | 'combat'
  | 'on_special'
  | 'on_hit'
  | 'would_die'
  | 'after_combat'

export interface Rule {
  skillId: string
  when: When
  if: Condition[]
  effect: Effect
  /** "For allies within 2 spaces...": who has the effect instead of the owner. For foes, their opponent has it. */
  group?: Target
}

export type SpecialKind = 'offensive' | 'defensive' | 'aoe' | 'none'

export interface CompiledSkill {
  id: string
  name: string
  slot: string
  might: number
  range: number
  cooldown: number | null
  special: SpecialKind
  rules: Rule[]
  /** `area`: may concern the combats of other units. */
  ignored: (Omit<IgnoredEffect, 'unit'> & { area?: boolean })[]
}

type Node = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

const ALL_COMBAT: CombatStat[] = ['atk', 'spd', 'def', 'res']

const TIMINGS: Record<string, { when: When[]; if?: Condition }> = {
  start_of_turn: { when: ['turn_start'] },
  start_of_odd_turn: { when: ['turn_start'], if: { type: 'turn', parity: 1 } },
  start_of_even_turn: { when: ['turn_start'], if: { type: 'turn', parity: 0 } },
  start_of_turn_1: { when: ['turn_start'], if: { type: 'turn', turn: 1 } },
  start_of_turn_and_after_action: { when: ['turn_start', 'after_action'] },
  after_action: { when: ['after_action'] },
  start_of_phase: { when: ['phase_start'] },
  start_of_player_phase: { when: ['turn_start'] },
  start_of_enemy_phase: { when: ['foe_phase_start'] },
  start_of_combat: { when: ['combat'] },
  combat: { when: ['combat'] },
  after_combat: { when: ['after_combat'] },
  special_triggers: { when: ['on_special'] },
}

const CHARGE_MOMENTS: Record<string, 'any' | 'own_attack' | 'foe_attack'> = {
  attack: 'any',
  unit_attack: 'own_attack',
  foe_attack: 'foe_attack',
}

/** Effects on the map: no direct part in a combat. */
const MAP_EFFECTS = new Set([
  'another_action',
  'extra_movement',
  'obstruct',
  'warp',
  'pass',
  're_enable_canto',
  'guidance',
  'gravity',
  'swap',
  'move_away',
  'duo_reset',
  'harmonized_reset',
  'cooldown_frozen',
])
/** Conditions met outside combat, for skills used on the map. */
const MAP_CONDITIONS = new Set([
  'assist_used',
  'staff_heal',
  'refresh_used',
  'canto_triggers',
  'canto_triggered',
  'duo_used',
  'aether_raids_defense',
  'aether_raids_attack',
  'aether_raids_defense_transform',
  'savior',
])

const HARMLESS_NOTES = [
  /^excluding area-of-effect Specials$/,
  /^"?first attack"? normally means/,
  /^from skills like Fortify, Rally, etc\.?$/,
  /^otherwise, unit reverts$/,
  /^excluding unit$/,
  /^even if foe initiates combat, unit attacks twice$/,
  /^triggers even if 0 damage is dealt\.?$/i,
  /^cannot exceed (the )?foe's maximum Special cooldown\.?$/i,
  /^max \d+%$/,
  /^Higher-scoring opponents will appear/,
]

/** Notes which change an effect: without a typed form, the effect is not executed. */
const CHANGING_NOTES = /\b(max|min) \d|\b(once|twice) per (combat|turn)/i

export function compileSkill(
  raw: RawSkill,
  entry: RawSkillEffects | undefined,
): CompiledSkill {
  const skill: CompiledSkill = {
    id: raw.id,
    name: raw.name,
    slot: raw.category,
    might: raw.might ?? 0,
    range: raw.range ?? 0,
    cooldown: raw.category === 'special' ? (raw.cd ?? null) : null,
    special: 'none',
    rules: [],
    ignored: [],
  }
  // the descriptions do not state it: a melee weapon refined for an effect gives HP+3
  if (raw.category === 'weapon' && raw.refine_kind && raw.range === 1) {
    skill.rules.push({
      skillId: raw.id,
      when: 'passive',
      if: [],
      effect: { type: 'permanent_stats', stats: { hp: 3 } },
    })
  }
  if (entry) new Compiler(skill, entry.effects as CompilerInput).run()
  if (skill.special === 'none' && skill.slot === 'special') {
    skill.special = specialKind(skill.rules)
  }
  return skill
}

/** Run a status from its definition. Panic is not here: it changes the bonuses themselves, see World. */
export function compileStatus(name: string, body: unknown[]): CompiledSkill {
  const status: CompiledSkill = {
    id: name,
    name,
    slot: 'status',
    might: 0,
    range: 0,
    cooldown: null,
    special: 'none',
    rules: [],
    ignored: [],
  }
  if (name !== 'Panic') new Compiler(status, { body: [body as Node[]] }).run()
  return status
}

function specialKind(rules: Rule[]): SpecialKind {
  const has = (type: Effect['type']) =>
    rules.some((rule) => rule.effect.type === type)
  if (has('special_aoe')) return 'aoe'
  if (has('special_shield')) return 'defensive'
  if (
    has('special_defense_percent') ||
    has('special_damage_percent') ||
    has('special_drain') ||
    rules.some((r) => r.effect.type === 'damage' && r.when === 'on_special')
  )
    return 'offensive'
  return 'none'
}

interface Context {
  timing?: string
  scope?: string
  conditions: Node[]
  notes: Node[]
  group?: Target
}

interface CompilerInput {
  body: Node[][]
  glossary?: Record<string, Node[]>
}

class Compiler {
  constructor(
    private skill: CompiledSkill,
    private input: CompilerInput,
  ) {}

  run() {
    for (const paragraph of this.input.body) {
      for (const sentence of paragraph) {
        this.clause(sentence, { conditions: [], notes: [] })
      }
    }
  }

  private ignore(node: Node, kind: IgnoredEffect['kind'] = 'combat') {
    this.skill.ignored.push({
      skillId: this.skill.id,
      skill: this.skill.name,
      text: describe(node),
      kind,
      ...((this.inGroup || concernsOthers(node)) && { area: true }),
    })
  }

  private inGroup = false

  private clause(node: Node, parent: Context) {
    if (node.rule) {
      this.rule(node, parent)
      return
    }
    if (node.style !== undefined) {
      this.ignore(node)
      return
    }
    if (node.for) {
      this.group(node, parent)
      return
    }
    const ctx: Context = {
      timing: node.timing ?? parent.timing,
      scope: node.scope ?? parent.scope,
      conditions: node.if ? [...parent.conditions, node.if] : parent.conditions,
      notes: [...parent.notes, ...(node.notes ?? [])],
      group: parent.group,
    }
    if (!node.effects) {
      // a sentence of another shape, such as a skill given to other units
      if (Object.keys(node).some((key) => key !== 'notes')) this.ignore(node)
      for (const note of node.notes ?? []) this.note(note)
      return
    }
    for (const effect of node.effects as Node[]) {
      if (effect.effects) this.clause(effect, ctx)
      else this.effect(effect, ctx)
    }
    for (const also of (node.also ?? []) as Node[]) {
      this.clause(also, { ...ctx, notes: parent.notes })
    }
    for (const note of node.notes ?? []) this.note(note)
  }

  /** A sentence known by a name: how a skill works, rather than an effect. */
  private rule(node: Node, ctx: Context) {
    if (node.rule === 'text') this.note(node)
    if (node.rule !== 'staff_full_damage') return
    if (ctx.conditions.length > 0 || ctx.group) this.ignore({ text: node.rule })
    else
      this.skill.rules.push({
        skillId: this.skill.id,
        when: 'combat',
        if: [],
        effect: { type: 'staff_full_damage' },
      })
  }

  /** "For allies within 2 spaces of unit, ...": the rest, as the skill of each unit of the group. */
  private group(node: Node, parent: Context) {
    const { for: area, ...rest } = node
    const group = target(area)
    const clause =
      group &&
      (group.who === 'allies' || group.who === 'foes') &&
      group.of === undefined &&
      !parent.group &&
      // conditions on the owner, which is not in this combat
      parent.conditions.length === 0
        ? asMember(rest, group.who)
        : null
    if (!clause) {
      this.ignore(node)
      return
    }
    this.inGroup = true
    this.clause(clause, { ...parent, group: group! })
    this.inGroup = false
  }

  private note(note: Node | string) {
    const text = typeof note === 'string' ? note : note.text
    if (text === undefined || HARMLESS_NOTES.some((p) => p.test(text))) return
    this.ignore({ text }, 'note')
  }

  private effect(raw: Node, parent: Context) {
    // what the target clause also tells: a condition, a moment
    const { when: given, scope: moment, ...who } = raw.target ?? {}
    const node: Node = raw.target ? { ...raw, target: who } : raw
    if (moment !== undefined) node.scope ??= moment
    const ctx: Context = given
      ? { ...parent, conditions: [...parent.conditions, given] }
      : parent
    // how to read the amount of the previous sentence
    if (INDEPENDENT.includes(node.type)) return
    if (node.type === 'keyword' && !ctx.group) {
      const definition = this.input.glossary?.[node.keyword]
      if (
        definition &&
        !/"type":"(text|keyword)"/.test(JSON.stringify(definition))
      ) {
        for (const sentence of definition) this.clause(sentence, ctx)
        return
      }
    }
    const scope: string | undefined = node.scope ?? ctx.scope
    const ignore = (kind?: IgnoredEffect['kind']) =>
      this.ignore(
        ctx.conditions.length > 0 ? { if: ctx.conditions, effect: node } : node,
        kind,
      )
    if (MAP_EFFECTS.has(node.type) || isMapKeyword(node)) return ignore('map')
    if (ctx.conditions.some((c) => mentions(c, MAP_CONDITIONS)))
      return ignore('map')

    // conditions which are moments: "when unit deals damage", "if foe would reduce unit's HP to 0"
    let trigger: When | undefined
    const atoms: Node[] = []
    for (const condition of ctx.conditions.flatMap(flattenAll)) {
      const own = condition.who === undefined || condition.who === 'unit'
      if (condition.type === 'deals_damage' && own) trigger = 'on_hit'
      else if (condition.type === 'would_die' && own) trigger = 'would_die'
      else if (condition.type === 'special_triggers' && own)
        trigger = 'on_special'
      // "If a skill compares unit's Spd to a foe's...": what a phantom stat is for
      else if (condition.type === 'stat_check' && node.type === 'phantom_stat')
        continue
      else atoms.push(condition)
    }
    // the target of an attack; for other actions, such as assists, it is not the foe
    if (
      (ctx.timing === 'after_combat' || scope === 'after_combat') &&
      this.skill.slot !== 'assist' &&
      node.target
    ) {
      node.target = { ...node.target }
      if (node.target.of === 'target') node.target.of = 'foe'
      if (node.target.include === 'target') node.target.include = 'foe'
    }
    const visible = ctx.timing === 'start_of_combat'
    const conditions = atoms.map((atom) => condition(atom, visible))
    if (conditions.some((c) => c.type === 'unknown')) return ignore()

    let timing: { when: When[]; if?: Condition } | undefined
    if (ctx.timing) {
      timing = TIMINGS[ctx.timing]
      if (!timing) return ignore('map')
    } else {
      timing = { when: ['combat'] }
    }
    if (scope === 'after_combat' && timing.when[0] === 'combat')
      timing = { when: ['after_combat'] }
    if (trigger) {
      if (timing.when[0] !== 'combat' && timing.when[0] !== 'on_special')
        return ignore()
      timing = { when: [trigger] }
    }
    if (timing.if) conditions.push(timing.if)
    if (ctx.group && !GROUP_MOMENTS.includes(timing.when[0]!)) return ignore()

    const notes = [...ctx.notes, ...((node.notes ?? []) as Node[])]
    const effects = this.translate(node, {
      scope,
      timing: ctx.timing,
      when: timing.when[0]!,
      conditions: atoms,
      notes: notes.map((n) => (typeof n === 'string' ? n : (n.text ?? ''))),
    })
    if (!effects) return ignore()
    if (
      notes.some((n) => n.text !== undefined && CHANGING_NOTES.test(n.text)) &&
      node.type !== 'dodge'
    )
      return ignore()
    // the parts of a condition the engine cannot check: true only when another part of an "or" is
    if (conditions.some(hasUnknown)) ignore('note')
    for (const note of (node.notes ?? []) as Node[]) this.note(note)

    for (const { effect, when } of effects) {
      for (const moment of when ? [when] : timing.when) {
        if (!allowed(effect, moment)) {
          ignore()
          return
        }
        this.skill.rules.push({
          skillId: this.skill.id,
          when: moment,
          if: conditions,
          effect,
          ...(ctx.group && { group: ctx.group }),
        })
      }
    }
  }

  private translate(
    node: Node,
    ctx: {
      scope?: string
      timing?: string
      when: When
      conditions: Node[]
      notes: string[]
    },
  ): { effect: Effect; when?: When }[] | null {
    const one = (effect: Effect | null, when?: When) =>
      effect && [{ effect, when }]
    const isSpecial = this.skill.slot === 'special'
    const plain = !ctx.timing && !ctx.scope && ctx.when === 'combat'

    switch (node.type) {
      case 'stats':
        if (!plain || ctx.conditions.length > 0) return null
        return one(permanent([node]), 'passive')

      case 'grant':
      case 'inflict':
        return this.grant(node, ctx.when)

      case 'special_cooldown':
        return one({ type: 'max_cooldown', value: node.value }, 'passive')

      case 'cooldown_count': {
        const value = node.value
        const to = target(node.target ?? { who: 'unit' })
        if (typeof value !== 'number' || !to) return null
        if (ctx.scope === 'before_first_attack') {
          if (to.who !== 'unit' && to.who !== 'foe') return null
          return one({
            type: 'cooldown',
            target: to,
            value,
            before: { who: to.who, strike: 'first' },
          })
        }
        if (node.before === undefined) {
          return ctx.when === 'combat'
            ? null
            : one({ type: 'cooldown', target: to, value })
        }
        const before = /^(unit|foe)'s first (attack|follow-up attack)$/.exec(
          node.before,
        )
        if (!before) return null
        return one({
          type: 'cooldown',
          target: to,
          value,
          before: {
            who: before[1] as Side,
            strike: before[2] === 'attack' ? 'first' : 'follow_up',
          },
        })
      }

      case 'special_charge':
        return this.charge(node)

      case 'neutralize':
        return one(neutralize(node))

      case 'damage':
      case 'special_damage': {
        const value = parseValue(node.value)
        if (!value) return null
        // in a Special, "boosts damage by" and "deals +X damage" have the same node without a timing
        if (isSpecial && node.type === 'damage' && plain) return null
        return one({
          type: 'damage',
          value,
          specialOnly: node.type === 'special_damage',
        })
      }

      // "foe suffers +10 damage"
      case 'damage_taken': {
        const value = parseValue(node.value)
        if (!value || node.who !== 'foe') return null
        return one({ type: 'damage', value, specialOnly: false })
      }

      case 'pierce_damage_reduction':
        return one({ type: 'pierce_reduction', percent: node.percent })

      case 'damage_reduction':
        return one(this.reduction(node, ctx))

      case 'dodge': {
        const compare = ctx.conditions.find(
          (c) => c.type === 'stat_compare' && c.stat !== 'hp',
        )
        if (!compare) return null
        return one({
          type: 'dodge',
          multiplier: node.multiplier,
          stat: compare.stat,
        })
      }

      case 'follow_up':
        return one({ type: 'follow_up', who: node.who, value: 1 })
      case 'prevent_follow_up':
        return one({ type: 'follow_up', who: node.who, value: -1 })
      case 'follow_up_threshold':
      case 'attacks_twice':
      case 'counter_any_range':
      case 'vantage':
      case 'desperation':
      case 'disable_priority_change':
      case 'lower_def_res':
      case 'target_res':
      case 'disable_lower_def_res':
      case 'survive':
      case 'transform':
      case 'effective':
      case 'phantom_stat':
        return one(node as Effect)
      // "grants advantage against, and inflicts disadvantage on": the same thing twice
      case 'triangle_advantage':
      case 'triangle_disadvantage':
        return one({ type: 'triangle_advantage', color: node.color })
      case 'prevent_counter':
      case 'prevent_special':
      case 'prevent_heal':
        if (node.who !== 'unit' && node.who !== 'foe') return null
        return one({ type: node.type, who: node.who })

      case 'heal':
      case 'fixed_damage': {
        const to = target(node.target ?? { who: 'unit' })
        const value = parseValue(node.value)
        if (!to || !value) return null
        return one({
          type: node.type === 'heal' ? 'heal' : 'hurt',
          target: to,
          value,
        })
      }
      case 'precombat_damage':
        if (node.target?.who !== 'foe' && node.target?.who !== 'unit')
          return null
        return one({
          type: 'hurt_before_combat',
          who: node.target.who,
          value: node.value,
        })

      case 'special_defense_percent':
      case 'special_damage_percent':
      case 'special_drain':
        return isSpecial
          ? one({ type: node.type, percent: node.percent }, 'on_special')
          : null
      case 'special_aoe':
        return isSpecial
          ? one({ type: 'special_aoe', percent: node.percent }, 'passive')
          : null
      default:
        return null
    }
  }

  private grant(node: Node, when: When) {
    const effects: { effect: Effect; when?: When }[] = []
    const permanents = (node.items as Node[]).filter(
      (i) => i.type === 'permanent_stats',
    )
    if (permanents.length > 0) {
      if (node.target?.who !== 'unit' || Object.keys(node.target).length > 1)
        return null
      const effect = permanent(permanents)
      if (!effect) return null
      effects.push({ effect, when: 'passive' })
    }
    for (const item of node.items as Node[]) {
      if (item.type === 'permanent_stats') continue
      const to = target(node.target)
      if (!to) return null
      if (item.type === 'status') {
        if (permanents.length > 0) {
          this.ignore({ text: item.status }, 'map')
          continue
        }
        if (when === 'combat') return null
        effects.push({
          effect: {
            type: 'status',
            target: to,
            status: item.status,
            positive: node.type === 'grant',
          },
        })
        continue
      }
      const value = parseValue(
        item.value,
        item.type === 'stat_change' && (to.who === 'unit' || to.who === 'foe')
          ? to.who
          : undefined,
      )
      if (!value || item.stats.includes('hp')) return null
      const formula = typeof item.value === 'object'
      if (item.type === 'stat_change') {
        effects.push({
          effect: {
            type: 'combat_stats',
            target: to,
            stats: item.stats,
            value,
            sign: formula && node.type === 'inflict' ? -1 : 1,
          },
        })
      } else {
        if (when === 'combat' || node.additional) return null
        effects.push({
          effect: {
            type: 'visible_stats',
            target: to,
            stats: item.stats,
            value,
            kind: item.type,
          },
        })
      }
    }
    return effects
  }

  private charge(node: Node) {
    const who = node.target?.who
    if (typeof node.value !== 'number' || (who !== 'unit' && who !== 'foe'))
      return null
    const during = CHARGE_MOMENTS[node.per]
    if (!during) return null
    return [
      { effect: { type: 'charge', who, value: node.value, during } as Effect },
    ]
  }

  private reduction(
    node: Node,
    ctx: {
      when: When
      timing?: string
      scope?: string
      conditions: Node[]
      notes: string[]
    },
  ): Effect | null {
    const from = String(node.from).replace(/\s+/g, ' ')
    // Buckler, Pavise... : the Special itself
    if (this.skill.slot === 'special' && !ctx.timing && !ctx.scope) {
      if (typeof node.percent !== 'number') return null
      if (from === "an adjacent foe's attack") {
        return { type: 'special_shield', percent: node.percent }
      }
      if (
        from === "foe's attack" &&
        ctx.conditions.length === 1 &&
        ctx.conditions[0]!.type === 'distance'
      )
        return { type: 'special_shield', percent: node.percent }
      return null
    }
    const aoe =
      /^attacks( during combat)? and from area-of- ?effect Specials/.test(from)
    const source = aoe ? 'attacks' : from.replace(/ during combat$/, '')
    const strikes: Record<string, Strikes> = {
      attacks: 'all',
      "foe's attack": 'all',
      "foe's attacks": 'all',
      "foe's Specials": 'all',
      "foe's first attack": 'first',
      "foe's follow-up attack": 'follow_up',
      "foe's second attack onward": 'second_onward',
    }
    const kind = strikes[source]
    if (!kind) return null
    const amount: { percent?: number; flat?: Value } = {}
    if (node.percent !== undefined) {
      if (typeof node.percent !== 'number') return null
      amount.percent = node.percent
    } else {
      const value = parseValue(node.value)
      if (!value) return null
      amount.flat = value
    }
    return {
      type: 'reduce',
      ...amount,
      strikes: kind,
      fromSpecial: source === "foe's Specials",
      aoe,
      ...(node.uses && { uses: node.uses }),
    }
  }
}

function permanent(nodes: Node[]): Effect | null {
  const stats: Partial<Stats> = {}
  for (const node of nodes) {
    if (typeof node.value !== 'number') return null
    for (const stat of node.stats as Stat[]) {
      if (!STATS.includes(stat)) return null
      stats[stat] = (stats[stat] ?? 0) + node.value
    }
  }
  return { type: 'permanent_stats', stats }
}

function neutralize(node: Node): Effect | null {
  switch (node.what) {
    case 'bonuses':
    case 'penalties':
      if (node.who !== 'unit' && node.who !== 'foe') return null
      return {
        type: 'neutralize_stats',
        what: node.what,
        who: node.who,
        stats: node.stats ?? ALL_COMBAT,
      }
    case 'effective':
      return { type: 'neutralize_effective', against: node.against }
    case 'foe_non_special_damage_reduction':
      return { type: 'ignore_reduction' }
    case 'follow_up_blockers':
    case 'unit_follow_up_prevention':
    case 'foe_follow_up_guarantee':
    case 'unit_special_charge_penalty':
    case 'foe_special_charge_bonus':
    case 'special_charge_effects':
    case 'unit_counter_prevention':
      return { type: 'neutralize', what: node.what }
    default:
      return null
  }
}

const TARGET_KEYS = new Set([
  'who',
  'include',
  'within',
  'rows',
  'columns',
  'cardinal',
  'map',
  'of',
  'splash',
])

function target(node: Node): Target | null {
  if (!['unit', 'foe', 'allies', 'foes', 'nearest_foes'].includes(node.who))
    return null
  if (Object.keys(node).some((key) => !TARGET_KEYS.has(key))) return null
  if (node.of !== undefined && node.of !== 'unit' && node.of !== 'foe')
    return null
  if (node.include && node.include !== 'unit' && node.include !== 'foe')
    return null
  // the whole map: an area without limits
  const { columns: _columns, map: _map, ...rest } = node
  return rest as Target
}

/** Moments when the engine runs each effect; elsewhere it would be silently lost. */
function allowed(effect: Effect, when: When): boolean {
  switch (effect.type) {
    case 'permanent_stats':
    case 'max_cooldown':
    case 'special_aoe':
      return when === 'passive'
    case 'visible_stats':
    case 'status':
      return isMapMoment(when)
    case 'heal':
      return isMapMoment(when) || when === 'on_hit' || when === 'on_special'
    case 'hurt':
      return isMapMoment(when)
    case 'transform':
      return when === 'turn_start'
    case 'cooldown':
      return effect.before ? when === 'combat' : isMapMoment(when)
    case 'damage':
    case 'ignore_reduction':
      return when === 'combat' || when === 'on_special'
    case 'survive':
      return when === 'would_die'
    case 'special_defense_percent':
    case 'special_damage_percent':
    case 'special_drain':
      return when === 'on_special'
    default:
      return when === 'combat'
  }
}

function isMapMoment(when: When): boolean {
  return [
    'turn_start',
    'phase_start',
    'foe_phase_start',
    'after_action',
    'after_combat',
  ].includes(when)
}

/** Sentences such as "calculates each stat bonus independently". */
const INDEPENDENT = ['stat_bonus_independent', 'stat_penalty_independent']

/** Moments of a combat: a group clause is not run at the other ones. */
const GROUP_MOMENTS: When[] = [
  'combat',
  'on_special',
  'on_hit',
  'would_die',
  'after_combat',
]

/** Effects a group of foes may have: the others could be for the owner of the skill. */
const FOE_GROUP_EFFECTS = new Set([
  'grant',
  'inflict',
  'neutralize',
  'pierce_damage_reduction',
  'damage_taken',
  'special_charge',
  'cooldown_count',
  'prevent_follow_up',
  'follow_up',
  'prevent_counter',
  'prevent_heal',
  'fixed_damage',
])
/** Conditions which are about the member of the group even without naming it. */
const MEMBER_CONDITIONS = new Set([
  'special_triggers',
  'special_cooldown_max',
  'odd_turn',
  'even_turn',
])

/**
 * Rewrite a group clause from the point of view of the member in combat: `unit` becomes the ally of the group,
 * or the opponent of the foe of the group. Null when a part could be about the owner of the skill.
 */
function asMember(clause: Node, group: 'allies' | 'foes'): Node | null {
  const allies = group === 'allies'
  const names = allies ? ['ally', 'unit_or_ally'] : []
  const rename = (who: unknown) =>
    names.includes(who as string) ? 'unit' : who
  let certain = true

  const atom = (node: Node): Node => {
    if (node.any) return { ...node, any: node.any.map(atom) }
    if (node.all) return { ...node, all: node.all.map(atom) }
    const known = [...names, 'foe']
    if (
      node.type !== 'text' &&
      !(allies && MEMBER_CONDITIONS.has(node.type)) &&
      (!known.includes(node.who) ||
        (node.other !== undefined && !known.includes(node.other)))
    )
      certain = false
    return {
      ...node,
      ...(node.who !== undefined && { who: rename(node.who) }),
      ...(node.other !== undefined && { other: rename(node.other) }),
    }
  }
  const effect = (node: Node): Node => {
    if (node.effects) return visit(node)
    if (node.type === 'text') return node
    const values = [node.value, ...(node.items ?? []).map((i: Node) => i.value)]
    // "20% of unit's Res": of the owner
    if (
      values.some(
        (v) => typeof v === 'object' && /unit/.test(JSON.stringify(v)),
      )
    )
      certain = false
    const to = node.target?.who
    if (to === 'allies' || to === 'foes') certain = false
    if (!allies) {
      if (!FOE_GROUP_EFFECTS.has(node.type) || to === 'unit') certain = false
      if (['heal', 'cooldown_count', 'fixed_damage'].includes(node.type) && !to)
        certain = false
      if (
        node.type === 'neutralize' &&
        node.who !== 'foe' &&
        !String(node.what).startsWith('foe_')
      )
        certain = false
    }
    // the highest value of several units with this skill: only the charge does it
    if (hasNoStack(node) && node.type !== 'special_charge') certain = false
    return {
      ...node,
      ...(node.who !== undefined && { who: rename(node.who) }),
      ...(node.what === 'ally_counter_prevention' && {
        what: 'unit_counter_prevention',
      }),
      ...(node.before && {
        before: allies
          ? node.before.replace(/^(unit's or ally's|ally's) /, "unit's ")
          : node.before,
      }),
      ...(node.target && {
        target: {
          ...node.target,
          who: rename(to),
          ...(node.target.when && { when: atom(node.target.when) }),
        },
      }),
    }
  }
  const visit = (node: Node): Node => {
    if (node.for) certain = false
    const effects = (node.effects ?? []) as Node[]
    if (hasNoStack(node) && !effects.some((e) => e.type === 'special_charge'))
      certain = false
    return {
      ...node,
      ...(node.if && { if: atom(node.if) }),
      ...(node.effects && { effects: effects.map(effect) }),
      ...(node.also && { also: node.also.map(visit) }),
    }
  }
  const result = visit(clause)
  return certain ? result : null
}

function hasNoStack(node: Node): boolean {
  return (node.notes ?? []).some((n: Node) => n.type === 'no_stack')
}

/** Whether an effect may change the combat of units other than the owner. */
function concernsOthers(node: Node): boolean {
  const who = [node.for, node.gain, node.target, node.effect?.target].map(
    (t) => t?.who,
  )
  return who.includes('allies') || who.includes('foes')
}

const isSide = (who: unknown): who is Side => who === 'unit' || who === 'foe'

function condition(node: Node, visible: boolean): Condition {
  const unknown: Condition = { type: 'unknown' }
  if (node.notes?.length && node.type !== 'potent_check') {
    const texts = (node.notes as (Node | string)[]).map((n) =>
      typeof n === 'string' ? n : (n.text ?? ''),
    )
    if (texts.some((t) => !HARMLESS_NOTES.some((p) => p.test(t))))
      return unknown
  }
  if (node.any) {
    const items = (node.any as Node[]).map((n) => condition(n, visible))
    return items.every((i) => i.type === 'unknown')
      ? unknown
      : { type: 'any', items }
  }
  if (node.all) {
    const items = (node.all as Node[]).map((n) => condition(n, visible))
    return items.some((i) => i.type === 'unknown')
      ? unknown
      : { type: 'all', items }
  }
  const who = node.who ?? 'unit'
  switch (node.type) {
    case 'initiates':
    case 'special_ready':
    case 'special_triggered':
    case 'can_follow_up':
    case 'attacked':
    case 'can_trigger_special':
      return isSide(who) ? { type: node.type, who } : unknown
    case 'hp_percent':
      return isSide(who)
        ? { type: 'hp_percent', who, op: node.op, value: node.value }
        : unknown
    case 'hp_full':
      return isSide(who) ? { type: 'hp_full', who, full: node.full } : unknown
    case 'stat_compare':
      if (!isSide(who) || !isSide(node.other)) return unknown
      return {
        type: 'stat_compare',
        who,
        stat: node.stat,
        op: node.op,
        other: node.other,
        otherStat: node.other_stat,
        plus: node.plus ?? 0,
        visible: visible && node.at !== 'combat',
      }
    case 'range':
      return isSide(who) ? { type: 'range', who, range: node.range } : unknown
    case 'distance':
      return { type: 'distance', spaces: node.spaces }
    case 'near_ally':
    case 'near_foe':
      if (!isSide(who)) return unknown
      return {
        type: 'near',
        who,
        side: node.type === 'near_ally' ? 'ally' : 'foe',
        within: node.within,
        rows: node.rows,
        negated: node.negated ?? false,
        hp: node.ally_hp,
      }
    case 'adjacent_allies':
      return { type: 'adjacent_allies', op: node.op, value: node.value }
    case 'only_beast_dragon_adjacent':
      return { type: 'only_beast_dragon_adjacent' }
    case 'status_active':
      return isSide(who)
        ? { type: 'status_active', who, status: node.status }
        : unknown
    case 'has_bonuses':
    case 'has_penalties':
      return isSide(who)
        ? {
            type: 'has',
            who,
            what: node.type === 'has_bonuses' ? 'bonuses' : 'penalties',
          }
        : unknown
    case 'transforms':
      return isSide(who) ? { type: 'transformed', who } : unknown
    case 'weapon':
      if (!isSide(who) || !node.weapons.every((w: string) => w in WEAPONS))
        return unknown
      return {
        type: 'weapon',
        who,
        weapons: node.weapons,
        negated: node.negated ?? false,
      }
    case 'move':
      return isSide(who) ? { type: 'move', who, move: node.move } : unknown
    case 'foe_kind':
      return node.kinds.every(isClass)
        ? { type: 'foe_kind', kinds: node.kinds }
        : unknown
    case 'triangle_advantage':
    case 'triangle_disadvantage':
      return isSide(who)
        ? {
            type: 'triangle',
            who,
            value: node.type === 'triangle_advantage' ? 1 : -1,
          }
        : unknown
    case 'odd_turn':
      return { type: 'turn', parity: 1 }
    case 'even_turn':
      return { type: 'turn', parity: 0 }
    case 'special_ready_or_triggered':
      return { type: 'special_ready_or_triggered', who }
    case 'special_cooldown_max':
      return isSide(who) ? { type: 'cooldown_max', who } : unknown
    case 'max_cooldown':
      return isSide(who)
        ? { type: 'max_cooldown', who, op: node.op, value: node.value }
        : unknown
    case 'initiates_after_moving':
      return isSide(who) || who === 'unit or foe'
        ? {
            type: 'moved_and_initiates',
            who: isSide(who) ? who : 'either',
          }
        : unknown
    default:
      return unknown
  }
}

/** Names used by the descriptions => weapon kinds of feh-data. */
export const WEAPONS: Record<string, string[]> = {
  sword: ['Sword'],
  lance: ['Lance'],
  axe: ['Axe'],
  bow: ['Bow'],
  dagger: ['Dagger'],
  staff: ['Staff'],
  magic: ['Tome'],
  dragonstone: ['Breath'],
  dragon: ['Breath'],
  'dragon damage': ['Breath'],
  beast: ['Beast'],
  'beast damage': ['Beast'],
}

const COLORS = ['red', 'blue', 'green', 'colorless']
const MOVES = ['infantry', 'armored', 'cavalry', 'flying']

function isClass(name: string): boolean {
  return (
    name in WEAPONS ||
    COLORS.includes(name) ||
    MOVES.includes(name) ||
    name === 'all weapons' ||
    name === 'colorless bow'
  )
}

/** Whether a unit belongs to a class of the descriptions: `flying`, `dragon`, `colorless bow`... */
export function isOfClass(
  unit: { moveType: string; color: string; weapon: string },
  name: string,
): boolean {
  if (name === 'all weapons') return true
  if (name === 'colorless bow')
    return unit.color === 'Colorless' && unit.weapon === 'Bow'
  if (COLORS.includes(name)) return unit.color.toLowerCase() === name
  if (MOVES.includes(name)) return unit.moveType.toLowerCase() === name
  return WEAPONS[name]?.includes(unit.weapon) ?? false
}

function flattenAll(node: Node): Node[] {
  return node.all && !node.notes
    ? (node.all as Node[]).flatMap(flattenAll)
    : [node]
}

function hasUnknown(c: Condition): boolean {
  if (c.type === 'unknown') return true
  return (c.type === 'any' || c.type === 'all') && c.items.some(hasUnknown)
}

function mentions(node: Node, types: Set<string>): boolean {
  if (types.has(node.type)) return true
  return [...(node.any ?? []), ...(node.all ?? [])].some((n: Node) =>
    mentions(n, types),
  )
}

function isMapKeyword(node: Node): boolean {
  return (
    node.type === 'keyword' &&
    /^(Canto|Pathfinder$|Leap$|Smite$|Shove$|Reposition$|Distant Swap$|Foul Play$)/.test(
      node.keyword,
    )
  )
}

/** A short text for an ignored node. */
function describe(node: Node): string {
  if (typeof node.text === 'string') return node.text
  if (node.any) return node.any.map(describe).join(' or ')
  if (node.all) return node.all.map(describe).join(' and ')
  if (Array.isArray(node.if) && node.effect)
    return `if ${node.if.map(describe).join(' and ')}: ${describe(node.effect)}`
  if (typeof node.type !== 'string') return JSON.stringify(node)
  const { type, notes: _notes, ...fields } = node
  const details = Object.entries(fields).map(
    ([key, value]) =>
      `${key} ${typeof value === 'object' ? JSON.stringify(value) : value}`,
  )
  return [type.replaceAll('_', ' '), details.join(', ')]
    .filter(Boolean)
    .join(': ')
}
