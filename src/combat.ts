/** One combat, from the area-of-effect Special to the last strike. The rules are explained in docs/rules.md. */
import {
  isOfClass,
  type Condition,
  type Effect,
  type Rule,
  type SpecialKind,
} from './compile.js'
import type { Hero } from './data.js'
import {
  COMBAT_STATS,
  type CombatForecast,
  type CombatSide,
  type CombatStat,
  type CombatStats,
  type IgnoredEffect,
  type Strike,
  type UnitState,
} from './types.js'
import type { SaviorUse } from './savior.js'
import { isKnownArea } from './area.js'
import { percentOf, type Side, type Value } from './values.js'
import { distance, type CombatView, type World } from './world.js'

type StrikeKind = 'first' | 'follow_up'
/** `area`: the Special before combat. */
type Moment = StrikeKind | 'second' | 'area' | 'each' | 'each_follow_up'
interface Attack {
  by: Fighter
  kind: StrikeKind
  /** Potent Follow: the percentage of the normal damage. */
  potent?: number
}
type EffectOf<T extends Effect['type']> = Extract<Effect, { type: T }>

interface Fighter {
  unit: UnitState
  hero: Hero
  rules: Rule[]
  /** The rules by moment and type of effect. */
  index: Map<string, Rule[]>
  special: SpecialKind
  hp: number
  /** HP the "during combat" conditions read: after an area-of-effect Special, before the strikes. */
  startHp: number
  cooldown: number | null
  maxCooldown: number
  readyAtStart: boolean
  stats: CombatStats | null
  visible: CombatStats
  phantom: CombatStats
  neutralized: Record<'bonuses' | 'penalties', Set<CombatStat>>
  triangle: -1 | 0 | 1
  followUp: boolean
  potent: number
  strikes: number
  triggered: boolean
  /** The Special triggers with the attack being made. */
  usesSpecial: boolean
  survived: boolean
  /** The skill which did it. */
  survivedBy: string | null
  /** Its Special triggered during an attack of the foe, since its last attack. */
  defended: boolean
  /** Its Special triggered on its own attack, since the last attack of the foe, and since its own last attack. */
  afterSpecial: { foe: boolean; own: boolean }
  uses: Map<Rule, number>
  /** Damage reduced from the foe's attacks since the last attack of the unit. */
  reducedDamage: { first: number; all: number }
  /** By its Special, from the attacks which triggered it since the last attack of the unit. */
  reducedBySpecial: number
  /** The first strike of the same attacks, before any reduction. */
  fullDamage: { first: number | null; all: number | null }
}

/** The end of the keys which the next phase clears, not the next turn. */
export const PER_PHASE = ' phase'
/** In the keys which count for all the units of the team. */
export const PER_TEAM = ' team'

/** What an effect "once per turn" leaves in `usedThisTurn`. */
export function onceKey({ skillId, when, perPhase, perTeam }: Rule): string {
  // "when this effect triggers, other similar effects granted to unit are considered triggered"
  const key = when === 'would_die' && !perTeam ? when : `${skillId} ${when}`
  return key + (perTeam ? PER_TEAM : '') + (perPhase ? PER_PHASE : '')
}

export function isUsedUp(
  rule: Rule,
  { usedThisTurn }: Pick<UnitState, 'usedThisTurn'>,
): boolean {
  if (!rule.oncePerTurn) return false
  const key = onceKey(rule)
  return (
    usedThisTurn.filter((k) => k === key).length >= (rule.timesPerTurn ?? 1)
  )
}

export interface CombatResult {
  /** The effects "once per turn" which triggered, by unit. */
  used: Map<string, Set<string>>
  forecast: CombatForecast
  view: CombatView
}

const zero = (): CombatStats => ({ atk: 0, spd: 0, def: 0, res: 0 })

export function resolveCombat(
  world: World,
  attacker: UnitState,
  defender: UnitState,
  attackerSpaces: number,
  area: AreaUse | null = null,
  savior: SaviorUse | null = null,
): CombatResult {
  return new Combat(
    world,
    attacker,
    defender,
    attackerSpaces,
    area,
    savior,
  ).run()
}

/** The Special before combat, once it has triggered. */
export interface AreaUse {
  /** To the target of the attack: the ally which Savior protects, if any. */
  damage: number
  splash: CombatForecast['splash']
}

/**
 * The damage of the Special before combat to a foe; null when it does not trigger.
 * `splash`: it triggers with another target, and hits this one too.
 */
export function resolveAreaOfEffect(
  world: World,
  attacker: UnitState,
  defender: UnitState,
  attackerSpaces: number,
  splash = false,
): number | null {
  return new Combat(
    world,
    attacker,
    defender,
    attackerSpaces,
    null,
    null,
  ).runArea(splash)
}

class Combat {
  private silenced = new Set<UnitState>()
  /** Those whose allies are silenced. */
  private feud = new Set<Fighter>()
  /** Who makes the attack under way, and who made the one before it. */
  private striking: Fighter | null = null
  private lastStriker: Fighter | null = null
  private strikeKind: StrikeKind | null = null
  private a: Fighter
  private d: Fighter
  private view: CombatView
  private sequence: Strike[] = []
  /** The damage being computed is the one of a Special before combat. */
  private beforeCombat = false
  /** Read the current HP rather than the HP at the start of combat. */
  private liveHp = false
  private extraIgnored: IgnoredEffect[] = []
  private used: CombatResult['used'] = new Map()

  constructor(
    private world: World,
    attacker: UnitState,
    defender: UnitState,
    attackerSpaces: number,
    private area: AreaUse | null,
    private savior: SaviorUse | null,
  ) {
    this.a = this.fighter(attacker, defender)
    this.d = this.fighter(defender, attacker)
    const get = (id: string) => (id === this.a.unit.id ? this.a : this.d)
    this.view = {
      attackerId: attacker.id,
      attackerSpaces,
      hp: (id) =>
        id === attacker.id || id === defender.id
          ? this.liveHp
            ? get(id).hp
            : get(id).startHp
          : (world.units.find((u) => u.id === id)?.hp ?? 0),
      startHp: (id) =>
        id === attacker.id || id === defender.id
          ? get(id).startHp
          : (world.units.find((u) => u.id === id)?.hp ?? 0),
      currentHp: (id) => get(id).hp,
      cooldown: (id) => get(id).cooldown,
      startCooldown: (id) => get(id).unit.cooldown,
      stats: (id) => get(id).stats,
      phantom: (id, stat) => get(id).phantom[stat],
      counted: (id, what) => {
        const f = get(id)
        // an ally whose bonuses a skill reads: neutralizations only concern the fighters
        if (f.unit.id !== id)
          return world.counted(
            world.units.find((u) => u.id === id)!,
            what,
          )
        const stats = world.counted(f.unit, what)
        for (const stat of f.neutralized[what]) stats[stat] = 0
        return stats
      },
      neutralized: (id, what, stat) => get(id).neutralized[what].has(stat),
      triangle: (id) => get(id).triangle,
      canFollowUp: (id) => get(id).followUp,
      usesSpecial: (id) => get(id).usesSpecial,
      survived: (id) => get(id).survived,
      survivedBy: (id) => get(id).survivedBy,
      attacksTwice: (id) => this.strikesPerAttack(get(id)) > 1,
      spdMargin: (id) => this.spdMargin(get(id)),
      readyAtStart: (id) => get(id).readyAtStart,
      triggered: (id) => get(id).triggered,
      struck: (id) => get(id).strikes > 0,
      strikes: (id) => get(id).strikes,
      healRate: (id) => this.healRate(get(id)),
      canAttack: (id) => id === attacker.id || this.canCounter(),
      inAreaSpecial: () => this.beforeCombat,
      savior: savior && defender.id,
      areaHits: (id) =>
        area && id === attacker.id ? 1 + area.splash.length : 0,
      damageReduced: (id) => get(id).reducedBySpecial,
      inFollowUp: () => this.strikeKind === 'follow_up',
      feud: (id) => this.feud.has(get(id)),
      consecutive: (id) =>
        this.striking !== null &&
        this.striking !== get(id) &&
        this.striking === this.lastStriker,
    }
  }

  private fighter(unit: UnitState, foe: UnitState): Fighter {
    const { world } = this
    const maxCooldown = world.maxCooldown(unit)
    const rules = world.combatRules(unit, foe)
    return {
      unit,
      hero: world.hero(unit),
      rules,
      index: byMoment(rules),
      special: unit.skills.special
        ? world.db.skill(unit.skills.special).special
        : 'none',
      hp: unit.hp,
      startHp: unit.hp,
      cooldown: unit.cooldown,
      maxCooldown,
      readyAtStart: unit.cooldown === 0,
      stats: null,
      visible: world.visibleStats(unit),
      phantom: zero(),
      neutralized: { bonuses: new Set(), penalties: new Set() },
      triangle: 0,
      followUp: false,
      potent: 0,
      strikes: 0,
      triggered: false,
      usesSpecial: false,
      survived: false,
      survivedBy: null,
      defended: false,
      afterSpecial: { foe: false, own: false },
      uses: new Map(),
      reducedDamage: { first: 0, all: 0 },
      reducedBySpecial: 0,
      fullDamage: { first: null, all: null },
    }
  }

  private foeOf(f: Fighter): Fighter {
    return f === this.a ? this.d : this.a
  }

  private side(f: Fighter, side: Side): Fighter {
    return side === 'unit' ? f : this.foeOf(f)
  }

  /** The effects of a type which apply now for a fighter. */
  private effects<T extends Effect['type']>(
    f: Fighter,
    type: T,
    when: Rule['when'] = 'combat',
    /** "HP ≤ 75%": now, or at the start of the combat. */
    liveHp = when !== 'combat',
  ): { rule: Rule; effect: EffectOf<T> }[] {
    const foe = this.foeOf(f)
    this.liveHp = liveHp
    const found = (f.index.get(`${when} ${type}`) ?? []).flatMap((rule) =>
      !isUsedUp(rule, f.unit) &&
      this.world.applies(rule, f.unit, foe.unit, this.view) === true
        ? [{ rule, effect: rule.effect as EffectOf<T> }]
        : [],
    )
    this.liveHp = false
    return found
  }

  private has(f: Fighter, type: Effect['type'], when?: Rule['when']): boolean {
    return this.effects(f, type, when).length > 0
  }

  private hundredths(value: Value, f: Fighter): number {
    return this.world.hundredths(value, f.unit, this.foeOf(f).unit, this.view)
  }

  /** What an effect deals or reduces is rounded before it is added to the others. */
  private whole(value: Value, f: Fighter): number {
    return Math.trunc(this.hundredths(value, f) / 100)
  }

  /** An effect such as "foe cannot counterattack", which either fighter may give to `f`. */
  private suffers(
    f: Fighter,
    type: 'prevent_counter' | 'prevent_special' | 'prevent_heal',
  ): boolean {
    return (
      this.effects(f, type).some(({ effect }) => effect.who === 'unit') ||
      this.effects(this.foeOf(f), type).some(
        ({ effect }) => effect.who === 'foe',
      )
    )
  }

  private healRate(f: Fighter): number {
    if (!this.suffers(f, 'prevent_heal')) return 100
    return Math.max(
      0,
      ...this.effects(f, 'resist_wounds').map(({ effect }) => effect.percent),
    )
  }

  runArea(splash: boolean): number | null {
    this.computeTriangle()
    this.silenceOtherFoes()
    if (splash) return this.areaDamage()
    const { a } = this
    this.moveCooldowns(a, 'area')
    if (
      a.special !== 'aoe' ||
      a.cooldown !== 0 ||
      this.suffers(a, 'prevent_special') ||
      this.effects(a, 'prevent_area_special').some(
        ({ effect }) => effect.who === 'unit',
      ) ||
      this.effects(this.d, 'prevent_area_special').some(
        ({ effect }) => effect.who === 'foe',
      )
    )
      return null
    return this.areaDamage()
  }

  run(): CombatResult {
    const { a, d } = this
    this.computeTriangle()
    this.silenceOtherFoes()
    const before = { a: a.hp, d: d.hp }
    // the forecast of the game shows the cooldown after this change, also for Cadenza
    this.moveCooldowns(a, 'area')
    const cooldowns = { a: a.cooldown, d: d.cooldown }

    const aoe = this.area && this.afterArea(this.area)
    for (const f of [a, d]) f.startHp = f.hp
    this.computePhantoms()
    this.computeStats()
    for (const f of [a, d]) f.followUp = this.outspeeds(f)
    for (const f of [a, d]) {
      // only the highest value applies
      for (const { effect } of this.effects(f, 'potent_follow'))
        f.potent = Math.max(f.potent, this.whole(effect.percent, f))
      if (f.potent > 0 && this.has(f, 'full_potent_follow'))
        f.potent = Math.max(f.potent, 100)
    }

    const canCounter = this.canCounter()
    const counts = {
      a: this.strikesPerAttack(a),
      d: canCounter ? this.strikesPerAttack(d) : 0,
    }
    const order = this.order(canCounter)
    const single = {
      a: this.forecastDamage(a, d),
      d: canCounter ? this.forecastDamage(d, a) : null,
    }
    for (const f of [a, d]) {
      const foe = this.foeOf(f)
      const hurts = this.effects(f, 'hurt_before_combat').filter(
        ({ effect }) => !(effect.ifAttacks && f === d && !canCounter),
      )
      for (const hit of [f, foe]) {
        const amounts = (alone: boolean) =>
          hurts
            .filter(({ effect }) => this.side(f, effect.who) === hit)
            .filter(({ effect }) => (effect.alone ?? false) === alone)
            .map(({ effect }) => this.whole(effect.value, f))
        const damage = Math.max(
          amounts(false).reduce((sum, value) => sum + value, 0),
          ...amounts(true),
        )
        hit.hp = Math.max(1, hit.hp - damage)
      }
    }
    for (const f of [a, d]) {
      const { hp: maxHp } = f.unit.stats
      const hurt = f.startHp - f.hp
      const amounts = this.effects(f, 'heal_before_combat').map(({ effect }) =>
        Math.min(
          this.whole(effect.value, f),
          percentOf(maxHp, effect.maxPercent ?? 100) + hurt,
        ),
      )
      if (amounts.length === 0) continue
      const heal = percentOf(Math.max(...amounts), this.healRate(f))
      f.hp = Math.min(maxHp, f.hp + heal)
    }

    for (const f of [a, d])
      for (const { rule } of this.effects(f, 'damage_cap'))
        if (rule.evenUnused) this.use(f, rule)
    this.fight(order)
    this.liveHp = true

    const side = (
      f: Fighter,
      key: 'a' | 'd',
      aoeDamage: number | null,
    ): CombatSide => ({
      id: f.unit.id,
      hpBefore: before[key],
      hpAfter: f.hp,
      aoeDamage,
      damage: single[key],
      strikes:
        order.filter((o) => o.by === f && !o.potent).length * counts[key],
      potent: order.find((o) => o.by === f && o.potent)?.potent ?? null,
      visibleStats: f.visible,
      combatStats: f.stats!,
      triangle: f.triangle,
      effective: this.isEffective(f),
      cooldownBefore: cooldowns[key],
      cooldownAfter: f.cooldown,
    })
    const ignored = this.world.living.flatMap((unit) => {
      const fights = unit === a.unit || unit === d.unit
      return this.world
        .sources(unit)
        .flatMap((source) => source.ignored)
        .filter((item) => fights || item.area)
        .map(({ area: _area, ...item }) => ({ unit: unit.id, ...item }))
    })
    for (const f of [a, d])
      for (const vein of this.world.combatVeins(f.unit, this.foeOf(f).unit))
        for (const { area: _area, ...item } of vein.ignored)
          ignored.push({ unit: f.unit.id, ...item })
    return {
      forecast: {
        attacker: side(a, 'a', aoe),
        defender: side(d, 'd', null),
        savior: this.savior && {
          protects: this.savior.ally.id,
          hpBefore: this.savior.hpBefore,
          hpAfter: this.savior.ally.hp,
        },
        splash: this.area?.splash ?? [],
        sequence: this.sequence,
        ignored: [...ignored, ...this.extraIgnored],
      },
      view: this.view,
      used: this.used,
    }
  }

  private use(f: Fighter, rule: Rule) {
    if (!rule.oncePerTurn) return
    const keys = this.used.get(f.unit.id) ?? new Set()
    this.used.set(f.unit.id, keys.add(onceKey(rule)))
  }

  // --- before the strikes ---

  /** "Disables skills of all foes excluding foe in combat", and Feud. */
  private silenceOtherFoes() {
    const fighters = [this.a, this.d]
    // Time's Grip
    for (const u of this.world.living)
      if (
        fighters.every((f) => f.unit !== u) &&
        this.world.hasEffect(u, 'silence_self')
      )
        this.silenced.add(u)
    for (const f of fighters) {
      if (this.has(f, 'silence_allies')) {
        this.feud.add(f)
        for (const u of this.world.allies(f.unit)) this.silenced.add(u)
      }
      for (const { effect } of this.effects(f, 'silence_other_foes')) {
        this.feud.add(this.foeOf(f))
        for (const u of this.world.foes(f.unit))
          if (
            u !== this.foeOf(f).unit &&
            (!effect.color || isOfClass(this.world.hero(u), effect.color))
          )
            this.silenced.add(u)
      }
    }
    if (this.silenced.size === 0) return
    for (const f of fighters) {
      f.rules = this.world.combatRules(
        f.unit,
        this.foeOf(f).unit,
        this.silenced,
      )
      f.index = byMoment(f.rules)
    }
  }

  private computeTriangle() {
    const { a, d } = this
    const capital = (name: string) => name[0]!.toUpperCase() + name.slice(1)
    const beats: Record<string, string> = {
      Red: 'Green',
      Green: 'Blue',
      Blue: 'Red',
    }
    // a Style may change it, but not for the skills which read the color
    const color = (f: Fighter) => {
      const counted = this.effects(f, 'counts_as_color')[0]?.effect.color
      return counted ? capital(counted) : f.hero.color
    }
    // Emblem Leif: one color against another
    const against = (f: Fighter, foe: Fighter) => {
      const found = this.effects(f, 'triangle_color').find(
        ({ effect }) =>
          capital(effect.of) === f.hero.color &&
          capital(effect.against) === color(foe),
      )
      if (!found) return color(f)
      this.use(f, found.rule)
      return capital(found.effect.color)
    }
    const colors = new Map([
      [a, against(a, d)],
      [d, against(d, a)],
    ])
    const wins = (f: Fighter, foe: Fighter) =>
      beats[colors.get(f)!] === colors.get(foe)
    const given = (f: Fighter, foe: Fighter) =>
      this.effects(f, 'triangle_advantage').some(({ effect }) =>
        effect.moves
          ? this.world.isOfMove(foe.unit, effect.moves)
          : effect.color === foe.hero.color.toLowerCase(),
      )
    const stages = (f: Fighter, foe: Fighter) =>
      this.effects(f, 'triangle_stage').filter(({ effect }) =>
        this.world.isOfMove(foe.unit, effect.moves),
      ).length
    // the advantage which a skill gives adds to the one of the colors
    const won = (f: Fighter, foe: Fighter) =>
      Number(wins(f, foe) || given(f, foe)) + stages(f, foe)
    const result = clamp(won(a, d) - won(d, a), -1, 1)
    a.triangle = result as -1 | 0 | 1
    d.triangle = (0 - result) as -1 | 0 | 1
  }

  private areaDamage(): number {
    this.beforeCombat = true
    // "X = 5 when Special triggers": the Special is triggering now
    this.a.usesSpecial = true
    const damage = this.reducedArea()
    this.a.usesSpecial = false
    this.beforeCombat = false
    return damage
  }

  private reducedArea(): number {
    const { a, d } = this
    const rule = a.rules.find((r) => r.effect.type === 'special_aoe')!
    const { percent } = rule.effect as EffectOf<'special_aoe'>
    const base = Math.max(0, a.visible.atk - this.mitigation(a, d, d.visible))
    let fixed = 0
    for (const { effect } of this.effects(a, 'damage')) {
      if (effect.first || effect.firstFollowUp || effect.potentFollow) continue
      if (effect.specialOnly || effect.areaOnly || effect.value.aoe)
        fixed += this.whole(effect.value, a)
    }
    // "boosts Special damage by X", from another skill
    for (const { rule, effect } of this.effects(a, 'damage', 'on_special'))
      if (rule.skillId !== a.unit.skills.special && !effect.notArea)
        fixed += Math.max(0, this.whole(effect.value, a))
    const reductions = this.effects(d, 'reduce')
      .map(({ effect }) => effect)
      .filter((effect) => effect.aoe)
    const flat = reductions.reduce(
      (sum, { flat }) => sum + (flat ? this.whole(flat, d) : 0),
      0,
    )
    const percents = [
      ...this.dodges(d).map(({ percent }) => percent),
      ...reductions.flatMap(({ percent: p }) => (p ? [this.whole(p, d)] : [])),
    ]
    return Math.max(
      0,
      reduceByPercents(percentOf(base, percent) + fixed, percents) - flat,
    )
  }

  /** The Special before combat hit the defender, or its ally. */
  private afterArea({ damage }: AreaUse): number {
    const { a, d } = this
    if (!this.savior) {
      d.hp = Math.max(1, d.hp - damage)
    }
    a.triggered = true
    a.cooldown = a.maxCooldown
    this.noteArea(a.unit.skills.special!)
    return damage
  }

  /** A Special released since the areas were written. */
  private noteArea(skillId: string) {
    const { a } = this
    const { areaShape, name } = this.world.db.skill(skillId)
    if (!isKnownArea(areaShape) && this.world.foes(a.unit).length > 1) {
      this.extraIgnored.push({
        unit: a.unit.id,
        skillId,
        skill: name,
        text: 'damage to the other foes in the area of the Special',
        kind: 'combat',
      })
    }
  }

  private computePhantoms() {
    for (const f of [this.a, this.d]) {
      for (const { effect } of this.effects(f, 'phantom_stat')) {
        const target = this.side(f, effect.who).phantom
        target[effect.stat] = Math.max(target[effect.stat], effect.value)
      }
    }
  }

  /**
   * Neutralizations first: a neutralized bonus does not count for the skills reading bonuses. Then the
   * in-combat changes, whose conditions and amounts read the stats from before the combat.
   */
  private computeStats() {
    const { world, view } = this
    const fighters = [this.a, this.d]
    const neutralizations = fighters.flatMap((f) =>
      this.effects(f, 'neutralize_stats').map(({ effect }) => ({
        effect,
        on: this.side(f, effect.who),
      })),
    )
    for (const { effect, on } of neutralizations)
      effect.stats.forEach((stat) => on.neutralized[effect.what].add(stat))

    const changes = new Map(fighters.map((f) => [f, zero()]))
    const late: { rule: Rule; own: Fighter }[] = []
    for (const owner of world.living) {
      if (this.silenced.has(owner)) continue
      const own = fighters.find((f) => f.unit.id === owner.id)
      const foe = own && this.foeOf(own).unit
      for (const rule of own ? own.rules : world.rules(owner)) {
        const { effect } = rule
        if (rule.when !== 'combat' || effect.type !== 'combat_stats') continue
        // already among the rules of the fighters concerned
        if (!own && rule.group) continue
        if (own && rule.if.some(isLate)) {
          late.push({ rule, own })
          continue
        }
        // the skills of the other units only count through their areas
        const area =
          effect.target.who === 'allies' || effect.target.who === 'foes'
        if (!own && !area) continue
        const targets = world.targets(effect.target, owner, foe)
        const hit = fighters.filter((f) =>
          targets.some((u) => u.id === f.unit.id),
        )
        if (hit.length === 0) continue
        const applies = world.applies(rule, owner, foe, own && view)
        if (applies === undefined && !own) {
          this.extraIgnored.push({
            unit: owner.id,
            skillId: rule.skillId,
            skill: world.db.skill(rule.skillId).name,
            text: `condition for units in combat: ${JSON.stringify(rule.if)}`,
            kind: 'combat',
          })
        }
        if (!applies) continue
        for (const stat of effect.stats) {
          const value =
            effect.sign *
            world.value(effect.value, owner, foe, own && view, stat)
          for (const f of hit) changes.get(f)![stat] += value
        }
      }
    }

    this.settleStats(changes)
    // the attacker first
    for (const f of fighters)
      for (const { rule, own } of late) {
        const { effect } = rule
        const foe = this.foeOf(f).unit
        if (own !== f || effect.type !== 'combat_stats') continue
        if (!world.applies(rule, f.unit, foe, view)) continue
        const targets = world.targets(effect.target, f.unit, foe)
        for (const hit of fighters)
          if (targets.some((u) => u.id === hit.unit.id))
            for (const stat of effect.stats)
              changes.get(hit)![stat] +=
                effect.sign * world.value(effect.value, f.unit, foe, view, stat)
        this.settleStats(changes)
      }
  }

  private settleStats(changes: Map<Fighter, CombatStats>) {
    const { world, view } = this
    for (const f of [this.a, this.d]) {
      const bonuses = view.counted(f.unit.id, 'bonuses')
      const penalties = view.counted(f.unit.id, 'penalties')
      const support = this.either('disable_support')
        ? zero()
        : world.supportStats(f.unit)
      const stats = zero()
      for (const stat of COMBAT_STATS) {
        stats[stat] = Math.max(
          0,
          f.unit.stats[stat] +
            world.transformation(f.unit, stat) +
            bonuses[stat] -
            penalties[stat] +
            changes.get(f)![stat] +
            support[stat],
        )
      }
      f.stats = stats
    }
  }

  /** An effect about both units, whoever has it. */
  private either(type: Effect['type']): boolean {
    return this.has(this.a, type) || this.has(this.d, type)
  }

  private neutralizes(f: Fighter, ...what: string[]): boolean {
    return this.effects(f, 'neutralize').some(({ effect }) =>
      what.includes(effect.what),
    )
  }

  private outspeeds(f: Fighter): boolean {
    const foe = this.foeOf(f)
    let guaranteed = 0
    let prevented = 0
    for (const giver of [f, foe]) {
      for (const { effect } of this.effects(giver, 'follow_up')) {
        if (this.side(giver, effect.who) !== f) continue
        if (effect.value > 0) guaranteed++
        else prevented++
      }
    }
    if (
      this.neutralizes(
        foe,
        'follow_up_blockers',
        'foe_follow_up_guarantee',
        'follow_up_guarantees',
      ) ||
      this.neutralizes(f, 'follow_up_guarantees')
    )
      guaranteed = 0
    if (
      this.neutralizes(
        f,
        'follow_up_blockers',
        'unit_follow_up_prevention',
        'follow_up_preventions',
      ) ||
      this.neutralizes(foe, 'follow_up_preventions')
    )
      prevented = 0
    if (guaranteed !== prevented) return guaranteed > prevented
    return this.spdMargin(f) >= 0
  }

  private spdMargin(f: Fighter): number {
    const foe = this.foeOf(f)
    let threshold = 5
    for (const giver of [f, foe]) {
      for (const { effect } of this.effects(giver, 'follow_up_threshold')) {
        if (this.side(giver, effect.who) === f)
          threshold += this.whole(effect.value, giver)
      }
    }
    return f.stats!.spd - foe.stats!.spd - threshold
  }

  private canCounter(): boolean {
    const { a, d } = this
    const range = this.world.range(d.unit)
    if (range === 0) return false
    if (
      range !== distance(a.unit.position, d.unit.position) &&
      !(a.unit.cadenzaActive && range === this.world.range(a.unit)) &&
      !this.has(d, 'counter_any_range') &&
      !this.effects(a, 'style_counter').some(({ effect }) => {
        const armored =
          effect.armored === 'unit' ? this.world.range(a.unit) : effect.armored
        return (
          this.world.isOfMove(d.unit, 'armored') &&
          (armored === 'any' || armored === range)
        )
      })
    )
      return false
    return (
      !this.suffers(d, 'prevent_counter') ||
      this.neutralizes(d, 'unit_counter_prevention', 'counter_preventions') ||
      this.neutralizes(a, 'counter_preventions')
    )
  }

  private strikesPerAttack(f: Fighter): number {
    const foe = this.foeOf(f)
    return this.effects(f, 'attacks_twice').some(
      (e) => e.effect.who === 'unit',
    ) || this.effects(foe, 'attacks_twice').some((e) => e.effect.who === 'foe')
      ? 2
      : 1
  }

  private order(canCounter: boolean): Attack[] {
    const { a, d } = this
    const disabled = (f: Fighter, own: boolean) =>
      this.effects(f, 'disable_priority_change').some(
        (e) => e.effect.own === own,
      )
    const fixed = disabled(a, false) || disabled(d, false)
    // "disables unit's skills that change attack priority": those of the foe still work
    const changes = (by: Fighter, type: Effect['type']) =>
      this.has(by, type) && !disabled(by, true)
    const vantage =
      !fixed &&
      canCounter &&
      (changes(d, 'vantage') || changes(a, 'foe_vantage'))
    const early = (f: Fighter) => {
      const foe = this.foeOf(f)
      return (
        !fixed &&
        (changes(f, 'desperation') || changes(foe, 'foe_desperation')) &&
        !this.neutralizes(foe, 'foe_desperation')
      )
    }
    const attack = [{ by: a, kind: 'first' as StrikeKind }]
    const counter = canCounter ? [{ by: d, kind: 'first' as StrikeKind }] : []
    const again = (by: Fighter): Attack[] => [
      ...(by.followUp ? [{ by, kind: 'follow_up' as const }] : []),
      ...(by.potent > 0
        ? [{ by, kind: 'follow_up' as const, potent: by.potent }]
        : []),
    ]
    const attackAgain = again(a)
    const counterAgain = canCounter ? again(d) : []

    const first = early(a) ? [...attack, ...attackAgain] : attack
    const second = early(d) ? [...counter, ...counterAgain] : counter
    const attackLast = early(a) ? [] : attackAgain
    const counterLast = early(d) ? [] : counterAgain
    return vantage
      ? [...second, ...first, ...counterLast, ...attackLast]
      : [...first, ...second, ...attackLast, ...counterLast]
  }

  // --- strikes ---

  private fight(order: Attack[]) {
    const started = new Set<string>()
    for (const { by, kind, potent } of order) {
      // "attacks twice" does not double Potent Follow
      const strikes = potent ? 1 : this.strikesPerAttack(by)
      for (let i = 0; i < strikes; i++) {
        if (this.a.hp === 0 || this.d.hp === 0) return
        const key = `${by.unit.id} ${kind}`
        if (!started.has(key)) {
          started.add(key)
          this.moveCooldowns(by, kind)
        }
        if (i === 1 && kind === 'first') this.moveCooldowns(by, 'second')
        this.moveCooldowns(by, 'each')
        if (kind === 'follow_up') this.moveCooldowns(by, 'each_follow_up')
        this.strike(by, this.foeOf(by), kind, potent)
      }
    }
  }

  /** "Special cooldown count-1 to unit before unit's first attack". */
  private moveCooldowns(by: Fighter, kind: Moment) {
    for (const giver of [this.a, this.d]) {
      const foe = this.foeOf(giver)
      for (const { effect } of this.effects(giver, 'cooldown')) {
        if (!effect.before || effect.before.strike !== kind) continue
        if (this.side(giver, effect.before.who) !== by) continue
        const targets = this.world.targets(effect.target, giver.unit, foe.unit)
        for (const f of [giver, foe]) {
          if (f.cooldown === null || !targets.includes(f.unit)) continue
          const change = this.whole(effect.value, giver)
          f.cooldown = clamp(f.cooldown + change, 0, f.maxCooldown)
        }
      }
    }
  }

  private strike(by: Fighter, to: Fighter, kind: StrikeKind, potent?: number) {
    this.striking = by
    this.strikeKind = kind
    const special =
      by.special === 'offensive' &&
      by.cooldown === 0 &&
      !this.suffers(by, 'prevent_special')
    by.usesSpecial = special
    const alone =
      special &&
      this.effects(by, 'prevent_special_on_hit', 'on_special').some(
        ({ effect }) => ['all', kind].includes(effect.strikes),
      )
    const shield =
      !alone &&
      to.special === 'defensive' &&
      to.cooldown === 0 &&
      !this.suffers(to, 'prevent_special') &&
      this.shieldPercent(to) > 0
    to.usesSpecial = shield
    // Potent Follow is the first one when there is no other
    const firstFollowUp =
      kind === 'follow_up' && (potent === undefined || !by.followUp)
    const { raw, reduced } = this.damage(
      by,
      to,
      kind,
      special,
      shield,
      firstFollowUp,
      potent !== undefined,
    )
    by.usesSpecial = to.usesSpecial = false
    // percentages of the final damage, multiplied together
    const scales = [by, to].flatMap((giver) =>
      this.effects(giver, 'scale_damage')
        .filter(({ effect }) => this.side(giver, effect.who) === by)
        .map(({ effect }) => effect.percent),
    )
    if (potent) scales.push(potent)
    // rounded down once: 23 at 60% and 80% is 11, not 10 (in game)
    const scaled = (value: number) =>
      Math.trunc(
        scales.reduce((product, percent) => product * percent, value) /
          100 ** scales.length,
      )
    const damage = scaled(reduced)

    let left = to.hp - damage
    const before = scaled(raw)
    let kept = before - damage
    let shown = damage
    if (left <= 0) {
      left = this.survives(to, alone) ? 1 : 0
      if (left === 1) {
        kept = Math.max(0, before - 1)
        // the game shows the HP lost, but the whole damage when the unit is defeated
        shown = to.hp - 1
      }
    }
    by.reducedDamage = { first: 0, all: 0 }
    by.reducedBySpecial = 0
    if (shield) to.reducedBySpecial += kept
    by.fullDamage = { first: null, all: null }
    to.reducedDamage.all += kept
    to.fullDamage.all ??= before
    if (kind === 'first') {
      to.reducedDamage.first += kept
      to.fullDamage.first ??= before
    }
    const dealt = to.hp - left
    to.hp = left

    let healed = 0
    const rate = this.healRate(by)
    if (rate > 0) {
      let heal = 0
      const sources: Rule['when'][] = special
        ? ['on_hit', 'on_special']
        : ['on_hit']
      for (const when of sources) {
        for (const { effect } of this.effects(by, 'heal', when)) {
          const targets = this.world.targets(effect.target, by.unit, to.unit)
          if (targets.includes(by.unit)) heal += this.whole(effect.value, by)
        }
      }
      for (const when of sources)
        for (const { effect } of this.effects(by, 'special_drain', when))
          heal += percentOf(dealt, effect.percent)
      const hp = Math.min(by.unit.stats.hp, by.hp + percentOf(heal, rate))
      healed = hp - by.hp
      by.hp = hp
    }

    // Miracle resets its own cooldown in `survives`
    const reset =
      to.special === 'none' && to.survived && to.cooldown === to.maxCooldown
    this.charge(by, special, true)
    if (!reset) this.charge(to, shield, false)
    const first = [special && by, shield && to].filter((f) => f && !f.triggered)
    by.triggered ||= special
    to.triggered ||= shield
    by.defended = false
    to.afterSpecial.foe = false
    by.afterSpecial.own = special
    by.afterSpecial.foe ||= special
    to.defended ||= shield
    by.strikes++
    for (const f of first) if (f) this.chargeAfterSpecial(f)
    this.striking = null
    this.strikeKind = null
    this.lastStriker = by
    this.sequence.push({
      by: by.unit.id,
      damage: shown,
      special,
      shield,
      potent: potent !== undefined,
      hpLeft: to.hp,
      healed,
    })
  }

  private chargeAfterSpecial(f: Fighter) {
    for (const { rule, effect } of this.effects(f, 'cooldown_after_special')) {
      this.use(f, rule)
      f.cooldown = clamp(
        f.cooldown! + this.whole(effect.value, f),
        0,
        f.maxCooldown,
      )
    }
  }

  /** `withoutSpecial`: the foe prevents it. */
  private survives(f: Fighter, withoutSpecial: boolean): boolean {
    if (f.hp <= 1 || f.survived) return false
    // the Special is only used when no other skill saves the unit
    const rules = this.effects(f, 'survive', 'would_die')
      .map(({ rule, effect }) => ({
        rule,
        special:
          rule.skillId === f.unit.skills.special && effect.asSpecial !== false,
      }))
      .sort((x, y) => Number(x.special) - Number(y.special))
    const onlySpecial =
      this.neutralizes(this.foeOf(f), 'foe_non_special_miracle') ||
      this.neutralizes(f, 'unit_non_special_miracle')
    for (const { rule, special } of rules) {
      if (onlySpecial && !special) continue
      if (special) {
        if (
          withoutSpecial ||
          f.cooldown !== 0 ||
          this.suffers(f, 'prevent_special')
        )
          continue
        f.cooldown = f.maxCooldown
        f.triggered = true
        f.defended = true
      }
      f.survived = true
      f.survivedBy = rule.skillId
      // "when any other such effect triggers, this effect will trigger too"
      for (const other of rules)
        if (other.rule === rule || !other.special) this.use(f, other.rule)
      this.noDamage()
      return true
    }
    return false
  }

  private charge(f: Fighter, triggered: boolean, attacking: boolean) {
    if (f.cooldown === null) return
    if (triggered) {
      f.cooldown = f.maxCooldown
      return
    }
    const foe = this.foeOf(f)
    let up = 0
    let down = 0
    for (const giver of [f, foe]) {
      for (const { effect } of this.effects(giver, 'charge')) {
        if (this.side(giver, effect.who) !== f) continue
        if (effect.during === 'own_attack' && !attacking) continue
        if (effect.during === 'foe_attack' && attacking) continue
        // only the highest value applies
        up = Math.max(up, effect.value)
        down = Math.max(down, -effect.value)
      }
    }
    if (
      this.neutralizes(
        f,
        'special_charge_effects',
        'unit_special_charge_penalty',
      )
    )
      down = 0
    if (
      this.neutralizes(
        foe,
        'special_charge_effects',
        'foe_special_charge_bonus',
      )
    )
      up = 0
    f.cooldown = Math.max(0, f.cooldown - Math.max(0, 1 + up - down))
  }

  // --- damage ---

  private targetedStat(f: Fighter): 'def' | 'res' {
    return ['Tome', 'Staff', 'Breath'].includes(f.hero.weapon) ? 'res' : 'def'
  }

  private isEffective(f: Fighter): boolean {
    const foe = this.foeOf(f)
    const shielded = new Set(
      this.effects(foe, 'neutralize_effective').flatMap(
        (e) => e.effect.against,
      ),
    )
    if (
      this.effects(foe, 'weakness').some(({ effect }) =>
        effect.weapons.some((name) => isOfClass(f.hero, name)),
      )
    )
      return true
    const counted = new Set(
      this.effects(foe, 'counts_as_class').flatMap((e) => e.effect.classes),
    )
    return this.effects(f, 'effective').some(({ effect }) =>
      effect.against.some(
        (c) => !shielded.has(c) && (counted.has(c) || isOfClass(foe.hero, c)),
      ),
    )
  }

  private dodges(f: Fighter): { percent: number; ofSpecial: boolean }[] {
    const foe = this.foeOf(f)
    return this.effects(f, 'dodge').map(({ rule, effect }) => {
      const read = (x: Fighter) =>
        (x.stats ?? x.visible)[effect.stat] + x.phantom[effect.stat]
      const multiplier = Math.max(0, this.whole(effect.multiplier, f))
      return {
        percent: clamp((read(f) - read(foe)) * multiplier, 0, multiplier * 10),
        ofSpecial: rule.skillId === f.unit.skills.special,
      }
    })
  }

  private shieldPercent(f: Fighter): number {
    // "skill effect's Range is treated as 1" with a Style; the same with Cadenza
    const { unit } = this.a
    const gap =
      this.world.activeStyle(unit) || unit.cadenzaActive
        ? this.world.range(unit)
        : distance(unit.position, this.d.unit.position)
    const rule = f.rules.find((r) => r.effect.type === 'special_shield')
    if (!rule) return 0
    const effect = rule.effect as EffectOf<'special_shield'>
    const applies =
      rule.if.length === 0
        ? gap === 1 || effect.anyRange
        : this.world.applies(rule, f.unit, this.foeOf(f).unit, this.view)
    return applies ? this.whole(effect.percent, f) : 0
  }

  /** Def or Res, whichever the attack is compared to. */
  private mitigation(
    by: Fighter,
    to: Fighter,
    stats: CombatStats,
    special = false,
  ): number {
    let stat = this.has(by, 'target_res')
      ? stats.res
      : stats[this.targetedStat(by)]
    const lower =
      this.effects(by, 'lower_def_res').some(
        // the area-of-effect Special comes before the stats of the combat
        ({ effect }) => to.stats || !effect.notArea,
      ) ||
      (special && this.has(by, 'lower_def_res', 'on_special'))
    if (lower && !this.has(to, 'disable_lower_def_res'))
      stat = Math.min(stats.def, stats.res)
    // "during combat": not for the area-of-effect Special
    if (to.stats && this.either('disable_defensive_terrain')) return stat
    return stat + percentOf(stat, this.world.terrainDefense(to.unit))
  }

  /** Atk after effectiveness and weapon triangle, minus Def or Res. May be negative. */
  private rawBase(by: Fighter, to: Fighter, special = false): number {
    let { atk } = by.stats!
    if (special)
      for (const { effect } of this.effects(by, 'attack_with', 'on_special'))
        atk = percentOf(by.stats![effect.stat], effect.percent)
    if (this.isEffective(by)) atk += percentOf(atk, 50)
    if (by.triangle !== 0)
      atk += percentOf(atk, 20 + this.triangleBoost()) * by.triangle
    return atk - this.mitigation(by, to, to.stats!, special)
  }

  /** What Triangle Adept adds to the 20% of the weapon triangle, for both units, and Cancel Affinity. */
  private triangleBoost(): number {
    const both = [this.a, this.d]
    if (both.some((f) => this.neutralizes(f, 'triangle_adept'))) return 0
    const boosts = both.map((f) => {
      const own = this.effects(f, 'triangle_adept').map((e) => e.effect.percent)
      const cancels = both.flatMap((giver) =>
        this.effects(giver, 'cancel_affinity').filter(
          ({ effect }) => this.side(giver, effect.who) === f,
        ),
      )
      if (cancels.length === 0) return Math.max(0, ...own)
      return cancels.some(({ effect }) => effect.reverse)
        ? -Math.max(0, ...own)
        : 0
    })
    // Triangle Adept and gem weapons do not add up
    const most = Math.max(...boosts)
    return most > 0 ? most : Math.min(...boosts)
  }

  private staff(by: Fighter, damage: number): number {
    return by.hero.weapon === 'Staff' &&
      (!this.has(by, 'staff_full_damage') ||
        this.has(this.foeOf(by), 'disable_staff_full_damage'))
      ? percentOf(damage, 50)
      : damage
  }

  /** Exposure. */
  private vulnerability(f: Fighter): number {
    return this.effects(f, 'vulnerable').reduce(
      (sum, { effect }) => sum + this.whole(effect.value, f),
      0,
    )
  }

  /** From then on, until the end of the combat. */
  private noDamage(): boolean {
    const found = [this.a, this.d].flatMap((f) =>
      this.effects(f, 'no_damage').map(({ rule }) => ({ f, rule })),
    )
    for (const { f, rule } of found) this.use(f, rule)
    return found.length > 0
  }

  /** The number the game shows: without Special, reductions and effects which change during the combat. */
  private forecastDamage(by: Fighter, to: Fighter): number {
    if (this.noDamage()) return 0
    let fixed = 0
    for (const { rule, effect } of this.effects(by, 'damage')) {
      if (
        !effect.specialOnly &&
        !effect.first &&
        !effect.firstFollowUp &&
        !effect.potentFollow &&
        !effect.areaOnly &&
        !isSituational(rule)
      )
        fixed += this.whole(effect.value, by)
    }
    fixed += this.vulnerability(to)
    const base = Math.max(0, this.rawBase(by, to))
    return Math.max(0, this.staff(by, base + fixed))
  }

  private damage(
    by: Fighter,
    to: Fighter,
    kind: StrikeKind,
    special: boolean,
    shield: boolean,
    firstFollowUp: boolean,
    potent: boolean,
  ): { raw: number; reduced: number } {
    let damage = this.rawBase(by, to, special)
    let fixed = 0
    if (special) {
      const base = Math.max(0, damage)
      const mitigation = this.mitigation(by, to, to.stats!, true)
      let boost = 0
      let lowered = 0
      for (const { effect } of this.effects(
        by,
        'special_defense_percent',
        'on_special',
      ))
        boost += mitigation * effect.percent
      for (const { effect } of this.effects(
        by,
        'special_damage_percent',
        'on_special',
      ))
        boost += base * effect.percent
      for (const { rule, effect } of this.effects(by, 'damage', 'on_special')) {
        const value = this.hundredths(effect.value, by)
        if (rule.skillId === by.unit.skills.special) boost += value
        // Emblem Marth, "reduces Special damage by 8": nothing for a Special which adds none
        else if (value < 0) lowered += value
        else fixed += Math.trunc(value / 100)
      }
      damage += Math.trunc(Math.max(0, boost + lowered) / 100)
    }
    for (const { effect } of this.effects(by, 'damage')) {
      if (effect.first && kind !== 'first') continue
      if (effect.firstFollowUp && !firstFollowUp) continue
      if (effect.areaOnly || (effect.potentFollow && !potent)) continue
      if (!effect.specialOnly) fixed += this.whole(effect.value, by)
    }
    // Wrath: "the HP threshold is checked at the point of Special activation"
    if (special)
      for (const { effect } of this.effects(by, 'damage', 'combat', true))
        if (effect.specialOnly) fixed += this.whole(effect.value, by)
    for (const { effect } of this.effects(by, 'next_attack_damage'))
      if (effect.afterSpecial ? by.afterSpecial.own : by.defended)
        fixed += this.whole(effect.value, by)
    fixed += this.vulnerability(to)
    // the damage reduced adds up over the skills, of a percentage "only highest value applied"
    let highest = 0
    for (const { effect } of this.effects(by, 'reflect'))
      if (effect.percent === undefined)
        fixed += by.reducedDamage[effect.strikes]
      else
        highest = Math.max(
          highest,
          percentOf(by.fullDamage[effect.strikes] ?? 0, effect.percent),
        )
    fixed += highest
    const total = Math.max(0, damage) + fixed
    // "sets damage before damage reduction as foe's HP - 1"
    const least = [
      ...this.effects(by, 'minimum_damage'),
      ...(special ? this.effects(by, 'minimum_damage', 'on_special') : []),
    ]
      .filter(({ effect }) => ['all', kind].includes(effect.strikes))
      .map(({ effect }) => to.hp - effect.leaves)
    const raw = Math.max(this.staff(by, Math.max(0, total)), ...least)
    return { raw, reduced: this.reduced(by, to, raw, kind, special, shield) }
  }

  private reduced(
    by: Fighter,
    to: Fighter,
    damage: number,
    kind: StrikeKind,
    special: boolean,
    shield: boolean,
  ): number {
    let flat = 0
    const percents: number[] = []
    const ignores =
      this.neutralizes(to, 'unit_non_special_damage_reduction') ||
      this.effects(by, 'ignore_reduction').some(
        ({ effect }) => !effect.strikes || effect.strikes === kind,
      ) ||
      (by.defended &&
        this.effects(by, 'next_attack_damage').some(
          ({ effect }) => effect.ignoresReduction,
        )) ||
      (special && this.has(by, 'ignore_reduction', 'on_special'))
    const pierces = [
      ...[
        ...this.effects(by, 'pierce_reduction'),
        ...(special ? this.effects(by, 'pierce_reduction', 'on_special') : []),
      ].map(({ effect }) => clamp(this.whole(effect.percent, by), 0, 100)),
      ...this.effects(to, 'weaken_own_reduction').map((e) => e.effect.percent),
    ]
    const extra = this.effects(to, 'special_reduction_twice')
    const twice = extra.length > 0
    const unlimited = extra.some(({ effect }) => effect.unlimited)
    // the reductions of a Special skill are not concerned by "non-Special" neutralizations
    const add = (percent: number, fromSpecialSkill: boolean) => {
      if (fromSpecialSkill) percents.push(percent)
      else if (!ignores) percents.push(pierces.reduce(piercedPercent, percent))
    }
    for (const { rule, effect } of this.effects(to, 'reduce')) {
      if (effect.strikes === 'none') continue
      if (effect.fromSpecial && !special) continue
      if (effect.afterSpecial && !to.afterSpecial.foe) continue
      if (effect.strikes === 'first' && kind !== 'first') continue
      if (
        effect.strikes === 'first_strike' &&
        (kind !== 'first' || by.strikes > 0)
      )
        continue
      if (effect.strikes === 'follow_up' && kind !== 'follow_up') continue
      if (effect.strikes === 'second_onward' && by.strikes === 0) continue
      if (
        effect.strikes === 'second_of_first' &&
        !(kind === 'first' && by.strikes === 1)
      )
        continue
      if (effect.uses !== undefined) {
        const used = to.uses.get(rule) ?? 0
        const ofSpecial =
          effect.percent !== undefined &&
          rule.skillId === to.unit.skills.special
        const again = twice && ofSpecial && effect.uses === 1
        const limit = again ? 2 : effect.uses
        if (used >= (unlimited && ofSpecial ? Infinity : limit)) continue
        to.uses.set(rule, used + 1)
      }
      this.use(to, rule)
      if (effect.percent !== undefined)
        add(
          this.whole(effect.percent, to),
          effect.asSpecial ?? rule.skillId === to.unit.skills.special,
        )
      if (effect.flat) flat += this.whole(effect.flat, to)
    }
    for (const { percent, ofSpecial } of this.dodges(to))
      add(percent, ofSpecial)
    if (shield) {
      percents.push(this.shieldPercent(to))
      for (const { effect } of this.effects(to, 'special_twice')) {
        percents.push(this.shieldPercent(to))
        flat += effect.value
      }
      for (const { effect } of this.effects(to, 'special_block'))
        flat += effect.value
    }
    if (this.noDamage()) return 0
    const caps = [
      ...this.effects(to, 'damage_cap').filter((e) => !e.effect.by),
      ...this.effects(by, 'damage_cap').filter((e) => e.effect.by),
    ]
      .filter(({ effect }) => ['all', kind].includes(effect.strikes))
      .map(({ rule, effect }) => {
        this.use(effect.by ? by : to, rule)
        return effect.value
      })
    return Math.min(
      ...caps,
      Math.max(0, reduceByPercents(damage, percents) - flat),
    )
  }
}

/**
 * "Reduces the percentage of foe's reductions by X%": what is removed is rounded down, so 45% halved is 23%. Said by the
 * descriptions of Null Follow, seen in game with 25%.
 */
function piercedPercent(percent: number, pierce: number): number {
  return percent - Math.floor((percent * pierce) / 100)
}

/**
 * Multiply all reductions, then round up once. Exact, because 0.7 × 0.7 is not 0.49 in floating point.
 */
function reduceByPercents(damage: number, reductions: number[]): number {
  let numerator = BigInt(damage)
  let denominator = 1n
  for (const percent of reductions) {
    numerator *= BigInt(100 - percent)
    denominator *= 100n
  }
  return Number((numerator + denominator - 1n) / denominator)
}

/** Whether a condition can change during the combat: the forecast number leaves these effects out. */
function isSituational(rule: Rule): boolean {
  const changes = (c: Rule['if'][number]): boolean =>
    c.type === 'all' || c.type === 'any'
      ? c.items.some(changes)
      : c.type.startsWith('special_')
  return rule.if.some(changes)
}

const byMoment = (rules: Rule[]) =>
  Map.groupBy(rules, (r) => `${r.when} ${r.effect.type}`)

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

/** "At start of combat or during combat": read once the other changes of stats are known. */
function isLate(condition: Condition): boolean {
  if (condition.type === 'any' || condition.type === 'all')
    return condition.items.some(isLate)
  return condition.type === 'stat_compare' && !!condition.late
}
