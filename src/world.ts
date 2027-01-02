/** Reading a battle state: distances, stats on the map, targets and conditions. */
import {
  isOfClass,
  type AssistKind,
  type CompiledStyle,
  type CompiledSkill,
  type CompiledVein,
  type Condition,
  type Effect,
  type Op,
  type Rule,
  type Target,
  type TerrainKind,
  type VeinArea,
} from './compile.js'
import { inSpecialArea } from './area.js'
import { chosenPower, partnerBoost } from './boosts.js'
import type { Database, Hero } from './data.js'
import { spacesOf, terrainAt } from './terrain.js'
import { COMBAT_STATS } from './types.js'
import type {
  BattleMap,
  BattleState,
  CombatStat,
  CombatStats,
  Team,
  Position,
  Stat,
  UnitState,
  VeinSpace,
} from './types.js'
import {
  evaluate,
  type Formula,
  type Kind,
  type Side,
  type Value,
} from './values.js'

/** The moments after the combats of a unit, or once it has acted. */
const OWN_ACTION_OVER = new Set<Rule['when']>([
  'after_combat',
  'before_canto',
  'after_canto',
  'after_action',
  'without_combat',
])

/** What the conditions and values read of a combat under way. */
export interface CombatView {
  attackerId: string
  /** Spaces between where the attacker was and where it attacks from. */
  attackerSpaces: number
  hp(id: string): number
  /** At the start of the combat, even once it is over. */
  startHp(id: string): number
  currentHp(id: string): number
  cooldown(id: string): number | null
  startCooldown(id: string): number | null
  /** Null while the in-combat stats are not computed yet. */
  stats(id: string): CombatStats | null
  /** Added to a stat when a skill compares it. */
  phantom(id: string, stat: CombatStat): number
  /** The bonuses or penalties which count, once neutralized ones are removed. */
  counted(id: string, what: 'bonuses' | 'penalties'): CombatStats
  /** Whether a skill neutralizes them. */
  neutralized(
    id: string,
    what: 'bonuses' | 'penalties',
    stat: CombatStat,
  ): boolean
  triangle(id: string): -1 | 0 | 1
  canFollowUp(id: string): boolean
  attacksTwice(id: string): boolean
  /** Spd above what a follow-up needs; negative when it is not enough. */
  spdMargin(id: string): number
  readyAtStart(id: string): boolean
  triggered(id: string): boolean
  /** The Special triggers with the attack being made. */
  usesSpecial(id: string): boolean
  survived(id: string): boolean
  /** The skill which kept the unit at 1 HP. */
  survivedBy(id: string): string | null
  struck(id: string): boolean
  strikes(id: string): number
  /** The percentage of a healing the unit receives. */
  healRate(id: string): number
  /** It attacks first, or counterattacks. */
  canAttack(id: string): boolean
  /** The damage being computed is the one of a Special before combat. */
  inAreaSpecial(): boolean
  /** The unit in the place of its ally. */
  savior: string | null
  /** How many foes its Special hit before combat. */
  areaHits(id: string): number
  /** By its Special, from the attacks of the foe since its last attack. */
  damageReduced(id: string): number
  /** The strike being made belongs to a follow-up attack. */
  inFollowUp(): boolean
  /** The skills of its allies are disabled. */
  feud(id: string): boolean
  /** The foe of the unit is attacking it again without a counterattack in between. */
  consecutive(id: string): boolean
}

export function distance(a: Position, b: Position): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y)
}

function compare(a: number, op: Op, b: number): boolean {
  switch (op) {
    case '≥':
      return a >= b
    case '≤':
      return a <= b
    case '=':
      return a === b
    case '>':
      return a > b
    case '<':
      return a < b
  }
}

/** An Assist under way. */
export interface AssistUse {
  user: string
  target: string
  kinds: AssistKind[]
  restored: number
}

export class World {
  assist: AssistUse | null = null

  constructor(
    readonly db: Database,
    readonly units: UnitState[],
    readonly turn: number,
    private map?: BattleMap,
    readonly veins: VeinSpace[] = [],
    private history: Pick<
      BattleState,
      'usedOnMap' | 'defeats' | 'combats' | 'raid'
    > & {
      phase?: Team
    } = {},
  ) {}

  /** Whether a skill with a limit on the map, or a rest of some turns, cannot trigger for the unit. */
  isSpent({ oncePerMap, restTurns, skillId }: Rule, unit: UnitState): boolean {
    if (oncePerMap) return this.usedOnMap(unit, skillId)
    return !!restTurns && (unit.readyAt?.[skillId] ?? 0) > this.turn
  }

  private usedOnMap({ team }: UnitState, skillId: string): boolean {
    return this.history.usedOnMap?.[team]?.includes(skillId) ?? false
  }

  private defensiveStructures(): number {
    return (this.history.raid?.structures ?? []).filter(
      ({ side, kind = 'structure' }) =>
        side === 'defense' && kind === 'structure',
    ).length
  }

  veinAt(p: Position): VeinSpace | undefined {
    return this.veins.find((v) => distance(v.at, p) === 0)
  }

  /** The vein of a space which acts on a unit: its own team's, or its foes'. */
  veinOn(
    unit: UnitState,
    side: 'allies' | 'foes',
    p: Position = unit.position,
  ): CompiledVein | null {
    const found = this.veinAt(p)
    if (!found || (found.team === unit.team) !== (side === 'allies'))
      return null
    const vein = this.db.vein(found.vein)
    return vein?.side === side ? vein : null
  }

  /** The veins at work in the combat of a unit: under it, and under its foe. */
  combatVeins(unit: UnitState, foe: UnitState): CompiledVein[] {
    return [this.veinOn(unit, 'allies'), this.veinOn(foe, 'foes')].filter(
      (v) => v !== null,
    )
  }

  /** Ice of the foes of the unit: it cannot enter the space. */
  isIced(unit: UnitState, p: Position): boolean {
    return this.veinOn(unit, 'foes', p)?.ice ?? false
  }

  isTerrain(p: Position, kind: TerrainKind): boolean {
    const { cost, defense } = terrainAt(this.map!, p)
    const onFoot = [cost.Infantry, cost.Armored, cost.Cavalry]
    switch (kind) {
      case 'vein':
        return this.veinAt(p) !== undefined
      case 'defensive':
        return defense > 0
      case 'impassable':
        return onFoot.some((c) => c === null)
      case 'difficult':
        if (onFoot.every((c) => c === null)) return false
        return (
          onFoot.some((c) => c !== null && c > 1) ||
          this.living.some((u) =>
            this.rules(u).some(
              (rule) =>
                rule.effect.type === 'difficult_terrain' &&
                inDifficultArea(rule.effect, u.position, p) &&
                this.applies(rule, u) === true,
            ),
          )
        )
    }
  }

  /** The spaces of a Divine Vein, on the map. */
  veinSpaces(area: VeinArea, owner: UnitState, foe?: UnitState): Position[] {
    if (!this.map) return []
    let centers = this.targets({ who: area.of }, owner, foe)
    if (area.lowest) {
      const read = (u: UnitState) => this.visibleStats(u)[area.lowest!]
      const least = Math.min(...centers.map(read))
      centers = centers.filter((u) => read(u) === least)
    }
    const { at, andOf } = area
    const others = andOf && this.targets(andOf, owner, foe)
    return spacesOf(
      this.map,
      (p) =>
        (!others || others.some((u) => distance(u.position, p) === at)) &&
        centers.some(({ position }) =>
          inVein(area, position, owner.position, p),
        ),
    )
  }

  /** Percentage of Def and Res added by the space. */
  terrainDefense(unit: UnitState): number {
    return this.map ? terrainAt(this.map, unit.position).defense : 0
  }

  get living(): UnitState[] {
    return this.units.filter((u) => u.hp > 0)
  }

  hero(unit: UnitState): Hero {
    return this.db.hero(unit.heroId)
  }

  /** The skills of a unit do not change during the life of a World. */
  private rulesById = new Map<string, Rule[]>()
  rules(unit: UnitState): Rule[] {
    let rules = this.rulesById.get(unit.id)
    if (!rules) {
      rules = this.withoutOtherActions(
        this.sources(unit).flatMap((s) => s.rules),
      )
      this.rulesById.set(unit.id, rules)
    }
    return rules
  }

  /**
   * Emblem Edelgard: her other skills do not give her another action after her combats, or once she has acted, nor do
   * what comes with it. Galeforce, the statuses and the skills which only ask for an Assist still work.
   */
  private withoutOtherActions(rules: Rule[]): Rule[] {
    const stop = rules.find(({ effect }) => effect.type === 'no_other_action')
    if (!stop) return rules
    const actions = rules.filter(
      ({ skillId, when, effect, charged, if: conditions }) =>
        OWN_ACTION_OVER.has(when) &&
        effect.type === 'another_action' &&
        effect.target.who === 'unit' &&
        !charged &&
        skillId !== stop.skillId &&
        !this.db.status(skillId) &&
        !conditions.some((c) => c.type === 'assist_used_this_turn'),
    )
    const comesWith = (rule: Rule, action: Rule) =>
      rule.skillId === action.skillId &&
      rule.when === action.when &&
      (rule.effect.type === 're_enable_canto' ||
        (rule.effect.type === 'status' && !rule.effect.positive)) &&
      action.if.every((a) =>
        rule.if.some((b) => JSON.stringify(a) === JSON.stringify(b)),
      )
    return rules.filter(
      (rule) =>
        !actions.some((action) => rule === action || comesWith(rule, action)),
    )
  }

  /** The skills and the statuses of a unit. */
  sources(unit: UnitState): CompiledSkill[] {
    return [
      ...Object.values(unit.skills).map((id) => this.db.skill(id)),
      ...(unit.emblemSkill ? [this.db.skill(unit.emblemSkill)] : []),
      ...(unit.chosenPower
        ? [chosenPower(this.hero(unit).color === 'Colorless')]
        : []),
      ...(unit.duoSkill ? [this.db.skill(unit.duoSkill)] : []),
      ...(unit.captainSkill ? [this.db.skill(unit.captainSkill)] : []),
      ...(this.activeStyle(unit) ? [this.activeStyle(unit)!.skill] : []),
      ...this.activeStatuses(unit),
    ]
  }

  /** Without those which Ploy or Schism disables. */
  private activeStatuses(unit: UnitState): CompiledSkill[] {
    const all = [...unit.positiveStatuses, ...unit.negativeStatuses].flatMap(
      (name) => this.db.status(name) ?? [],
    )
    const disabled = new Set(
      all.flatMap(({ rules }) =>
        rules.flatMap(({ effect: e }) =>
          e.type === 'disable_statuses' ? e.statuses : [],
        ),
      ),
    )
    return all.filter((status) => !disabled.has(status.name))
  }

  /** The one Style a unit has: those of two skills disable each other. */
  style(unit: UnitState): CompiledStyle | null {
    const styles = [...Object.values(unit.skills), unit.emblemSkill ?? []]
      .flat()
      .flatMap((id) => this.db.skill(id).styles)
    const own = styles.filter((s) => s.kind === 'skill')
    if (own.length > 0) return own.length === 1 ? own[0]! : null
    const given = unit.positiveStatuses
      .flatMap((name) => this.db.status(name)?.styles ?? [])
      .filter((s) => !s.unitRange || s.unitRange === this.range(unit))
    return styles[0] ?? given[0] ?? null
  }

  /** The Style of the action under way. */
  activeStyle(unit: UnitState): CompiledStyle | null {
    return unit.styleActive ? this.style(unit) : null
  }

  /** How far the unit attacks from; `range` is what the skills read. */
  attackRange(unit: UnitState): number {
    const style = this.activeStyle(unit)
    const { weapon } = unit.skills
    if (!style?.range || !weapon) return this.range(unit)
    const arcane = /^Arcane /.test(this.db.skill(weapon).name)
    return (arcane && style.arcaneRange) || style.range
  }

  canHit(unit: UnitState, from: Position, at: Position): boolean {
    if (this.range(unit) === 0) return false
    const area = this.activeStyle(unit)?.area
    return area
      ? this.inArea(from, at, area)
      : distance(from, at) === this.attackRange(unit)
  }

  /** The rules of a fighter, with those the skills of other units give it ("For allies within 2 spaces..."). */
  combatRules(
    unit: UnitState,
    foe: UnitState,
    /** Units whose skills are disabled for this combat. */
    silenced: ReadonlySet<UnitState> = new Set(),
  ): Rule[] {
    const givers = this.living.filter((u) => !silenced.has(u))
    const given = givers.flatMap((owner) =>
      this.rules(owner)
        .filter(({ group }) => {
          if (!group) return false
          const member = group.who === 'allies' ? unit : foe
          return this.targets(group, owner).some((u) => u.id === member.id)
        })
        .map((rule) => this.bind(rule, owner, foe)),
    )
    return [
      ...this.rules(unit).filter((rule) => !rule.group),
      ...given,
      ...this.combatVeins(unit, foe).flatMap((vein) => vein.rules),
    ].filter((rule) => !this.isSpent(rule, unit))
  }

  /** The parts of a rule about its owner, read before the rule goes to another unit. */
  bind(rule: Rule, owner: UnitState, foe?: UnitState): Rule {
    const visit = (node: unknown): unknown => {
      if (Array.isArray(node)) return node.map(visit)
      if (typeof node !== 'object' || node === null) return node
      const { type, condition, formula } = node as {
        type?: string
        condition: Condition
        formula: Value['formula']
      }
      if ((node as { who?: string }).who === 'giver')
        return { ...node, id: owner.id }
      if (type === 'by_giver')
        return condition
          ? {
              type: this.check(condition, owner, foe) === true ? 'all' : 'any',
              items: [],
            }
          : /"each"/.test(JSON.stringify(formula))
            ? this.eachStat({ formula }, owner, foe)
            : this.value({ formula }, owner, foe)
      return Object.fromEntries(
        Object.entries(node).map(([key, child]) => [key, visit(child)]),
      )
    }
    return this.isBound(rule) ? rule : (visit(rule) as Rule)
  }

  /** An amount which is not the same for each stat. */
  private eachStat(value: Value, owner: UnitState, foe?: UnitState): Formula {
    const read = (stat: CombatStat) =>
      this.value(value, owner, foe, undefined, stat)
    return {
      type: 'per_stat',
      values: {
        atk: read('atk'),
        spd: read('spd'),
        def: read('def'),
        res: read('res'),
      },
    }
  }

  private bound = new WeakMap<Rule, boolean>()

  /** Whether nothing in the rule is about its owner. */
  private isBound(rule: Rule): boolean {
    let bound = this.bound.get(rule)
    if (bound === undefined) {
      bound = !/"(by_)?giver"/.test(JSON.stringify(rule))
      this.bound.set(rule, bound)
    }
    return bound
  }

  /** Always true without a move type. */
  isOfMove(unit: UnitState, move: string | string[] | undefined): boolean {
    return (
      !move || [move].flat().includes(this.hero(unit).moveType.toLowerCase())
    )
  }

  hpPercentIs(unit: UnitState, op: Op, percent: number): boolean {
    return compare(unit.hp * 100, op, percent * unit.stats.hp)
  }

  /** `Bonus` and `Penalty`: any of them. */
  hasStatus(unit: UnitState, name: string): boolean {
    if (name === 'Bonus')
      return unit.positiveStatuses.length > 0 || some(unit.bonuses)
    if (name === 'Penalty')
      return unit.negativeStatuses.length > 0 || some(unit.penalties)
    return (
      unit.positiveStatuses.includes(name) ||
      unit.negativeStatuses.includes(name)
    )
  }

  /** Among "allies with the Dual Strike effect": Schism takes the unit out of them. */
  private countsWith(unit: UnitState, name: string): boolean {
    return (
      this.hasStatus(unit, name) &&
      !this.rules(unit).some(
        ({ effect: e }) =>
          e.type === 'not_counted' && e.statuses.includes(name),
      )
    )
  }

  /** To Conquer Fate!: Dual Strike within 2 spaces for the whole team. */
  private extended<T extends { status?: string; within?: number }>(
    unit: UnitState,
    area: T,
  ): T {
    const { status, within } = area
    if (!status || within === undefined) return area
    const others = [unit, ...this.allies(unit)]
      .flatMap((u) => this.rules(u))
      .flatMap(({ effect }) =>
        effect.type === 'extended_status' && effect.status === status
          ? [effect.within]
          : [],
      )
    return { ...area, within: Math.max(within, ...others) }
  }

  /** Has an effect which does not depend on anything. */
  hasEffect(unit: UnitState, type: Effect['type']): boolean {
    return this.rules(unit).some(({ effect }) => effect.type === type)
  }

  enteredCombat(unit: UnitState): boolean {
    return unit.combats.own + unit.combats.foe > 0
  }

  /** Outside combat: 0 with Deep Wounds, unless a skill reduces it. */
  healRate(unit: UnitState): number {
    const effects = this.rules(unit)
      .filter((r) => !r.group && r.if.length === 0)
      .map((r) => r.effect)
    if (!effects.some((e) => e.type === 'prevent_heal' && e.who === 'unit'))
      return 100
    return Math.max(
      0,
      ...effects.map((e) => (e.type === 'resist_wounds' ? e.percent : 0)),
    )
  }

  range(unit: UnitState): number {
    return unit.skills.weapon ? this.db.skill(unit.skills.weapon).range : 0
  }

  maxCooldown(unit: UnitState): number {
    if (!unit.skills.special) return 0
    let value = this.db.skill(unit.skills.special).cooldown ?? 0
    for (const { effect } of this.rules(unit)) {
      if (effect.type === 'max_cooldown') value += effect.value
    }
    return Math.max(1, value)
  }

  /** Null Panic keeps the status, without its effect. */
  panicked(unit: UnitState): boolean {
    return (
      unit.negativeStatuses.includes('Panic') &&
      !this.rules(unit).some(
        ({ effect, group }) =>
          !group && effect.type === 'neutralize' && effect.what === 'panic',
      )
    )
  }

  bonus(unit: UnitState, stat: CombatStat): number {
    const value = unit.bonuses[stat]
    return this.panicked(unit) ? -value : value
  }

  /** Bonuses reversed by Panic count as penalties. */
  counted(unit: UnitState, what: 'bonuses' | 'penalties'): CombatStats {
    const panic = this.panicked(unit)
    const value = (stat: CombatStat) => {
      if (what === 'bonuses') return panic ? 0 : unit.bonuses[stat]
      return unit.penalties[stat] + (panic ? unit.bonuses[stat] : 0)
    }
    return {
      atk: value('atk'),
      spd: value('spd'),
      def: value('def'),
      res: value('res'),
    }
  }

  /** The Atk+2 of a transformed beast, which the game shows with its stats. */
  transformation(unit: UnitState, stat: CombatStat): number {
    if (!unit.transformed) return 0
    return this.rules(unit).reduce(
      (sum, { effect, group }) =>
        !group &&
        effect.type === 'transformed_stats' &&
        effect.stats.includes(stat)
          ? sum + effect.value
          : sum,
      0,
    )
  }

  visibleStats(unit: UnitState): CombatStats {
    const value = (stat: CombatStat) =>
      Math.max(
        0,
        unit.stats[stat] +
          this.transformation(unit, stat) +
          this.bonus(unit, stat) -
          unit.penalties[stat],
      )
    return {
      atk: value('atk'),
      spd: value('spd'),
      def: value('def'),
      res: value('res'),
    }
  }

  allies(unit: UnitState): UnitState[] {
    return this.living.filter((u) => u.team === unit.team && u.id !== unit.id)
  }

  foes(unit: UnitState): UnitState[] {
    return this.living.filter((u) => u.team !== unit.team)
  }

  /** "At start of battle": without what the allies and the Great Talents add. */
  private statAtDeployment(unit: UnitState, stat: Stat): number {
    const talent = stat === 'hp' ? 0 : unit.greatTalent[stat]
    return unit.stats[stat] - unit.allyBoosts[stat] - talent
  }

  /** One title `unit` does not have is enough, even when they share another one (seen in game). */
  private hasOtherTitle(ally: UnitState, unit: UnitState): boolean {
    const { titles } = this.hero(unit)
    return this.hero(ally).titles.some((title) => !titles.includes(title))
  }

  transforms(unit: UnitState): boolean {
    // others can have a skill with one more condition to transform
    if (this.hero(unit).weapon !== 'Beast') return false
    const rules = this.rules(unit).filter((rule) => !rule.group)
    const always = rules.some((r) => r.effect.type === 'always_transform')
    return rules.some(
      (rule) =>
        rule.effect.type === 'transform' &&
        (always || this.applies(rule, unit) === true),
    )
  }

  assistKinds({ skills }: UnitState): AssistKind[] {
    return skills.assist ? this.db.skill(skills.assist).assist!.kinds : []
  }

  /** Equipped with Sing or Dance, or with a skill which counts as one. */
  isRefresher(unit: UnitState): boolean {
    return (
      this.assistKinds(unit).includes('refresh') ||
      this.rules(unit).some(({ effect }) => effect.type === 'refresher')
    )
  }

  /** The support partner, while it is on the map. */
  partner(unit: UnitState): UnitState | undefined {
    return this.allies(unit).find((u) => u.id === unit.partner)
  }

  /** What Ally Support gives to a unit in combat. */
  supportStats(unit: UnitState): CombatStats {
    const partner = this.partner(unit)
    return partnerBoost(
      unit.partnerRank ?? 'C',
      partner ? distance(unit.position, partner.position) : Infinity,
      [unit.entwined, partner?.entwined].map((id) =>
        id ? this.db.hero(id).entwinedBoost : undefined,
      ),
    )
  }

  /** The ally or allies a target names: the support partner, those with the highest stat. */
  private chosen(
    pool: UnitState[],
    owner: UnitState,
    {
      partner,
      highest,
      maxHp,
      battle,
      amongWithin,
      onlyOne,
      notRangedCavalry,
    }: Target,
  ): UnitState[] {
    const fits = (u: UnitState) =>
      !notRangedCavalry || !this.isOfMove(u, 'cavalry') || this.range(u) !== 2
    const own = partner && this.partner(owner)
    if (own && fits(own)) return pool.filter((u) => u === own)
    if (partner === 'only') return []
    const near = pool.filter(
      (u) =>
        fits(u) &&
        distance(u.position, owner.position) <= (amongWithin ?? Infinity),
    )
    if (!highest) return near
    const read = (u: UnitState) => {
      const visible = { ...this.visibleStats(u), hp: maxHp ? u.stats.hp : u.hp }
      return highest.reduce((sum, stat) => {
        return sum + (battle ? this.statAtDeployment(u, stat) : visible[stat])
      }, 0)
    }
    const best = Math.max(...near.map(read))
    const found = near.filter((u) => read(u) === best)
    return onlyOne && found.length > 1 ? [] : found
  }

  inArea(
    center: Position,
    other: Position,
    area: Pick<Target, 'within' | 'rows' | 'cardinal' | 'square' | 'band'>,
  ): boolean {
    const dx = Math.abs(center.x - other.x)
    const dy = Math.abs(center.y - other.y)
    if (area.within !== undefined && dx + dy > area.within) return false
    if (area.rows !== undefined) {
      const half = (area.rows - 1) / 2
      if (dx > half && dy > half) return false
    }
    if (area.square !== undefined && Math.max(dx, dy) > (area.square - 1) / 2)
      return false
    const { rows = Infinity, columns = Infinity } = area.band ?? {}
    if (dy > (rows - 1) / 2 || dx > (columns - 1) / 2) return false
    return !area.cardinal || dx === 0 || dy === 0
  }

  /** "With Res < unit's Res", outside combat. */
  private passes(
    u: UnitState,
    owner: UnitState,
    filter: Target['filter'],
  ): boolean {
    if (!filter) return true
    const { stat, op, value, plus = 0, per_space: perSpace = 0 } = filter
    if (filter.than === 'max_hp')
      return compare(u.hp, op, owner.stats.hp + plus)
    const shown = (unit: UnitState) =>
      stat === 'hp'
        ? filter.max_hp
          ? unit.stats.hp
          : unit.hp
        : this.visibleStats(unit)[stat]
    if (value !== undefined) return compare(shown(u), op, value)
    const spaces = distance(u.position, owner.position)
    return compare(shown(u), op, shown(owner) + plus + perSpace * spaces)
  }

  targets(target: Target, owner: UnitState, foe?: UnitState): UnitState[] {
    if (target.who === 'unit') return [owner]
    if (target.who === 'giver')
      return this.living.filter((u) => u.id === target.id)
    if (target.by_range && target.lowest) {
      const { lowest, by_range: _byRange, ...area } = target
      const pool = this.targets(area, owner, foe)
      const read = (u: UnitState) =>
        lowest.reduce(
          (sum, stat) =>
            sum + (stat === 'hp' ? u.hp : this.visibleStats(u)[stat]),
          0,
        )
      return pool.filter((u) =>
        pool.every(
          (other) =>
            this.range(other) !== this.range(u) || read(u) <= read(other),
        ),
      )
    }
    if (target.lowest) {
      const { lowest, splash, first_with: first, ...area } = target
      const all = this.targets(area, owner, foe)
      const some = first ? all.filter((u) => this.hasStatus(u, first)) : []
      const pool = some.length > 0 ? some : all
      const total = (u: UnitState) =>
        lowest.reduce(
          (sum, stat) =>
            sum + (stat === 'hp' ? u.hp : this.visibleStats(u)[stat]),
          0,
        )
      const least = Math.min(...pool.map(total))
      const found = pool.filter((u) => total(u) === least)
      if (splash === undefined) return found
      return this.foes(owner).filter((u) =>
        found.some((f) => distance(f.position, u.position) <= splash),
      )
    }
    if (target.savior_skill) {
      const { savior_skill: _savior, savior_status: orStatus, ...area } = target
      return this.targets(area, owner, foe).filter(
        (u) =>
          (target.include === 'unit' && u.id === owner.id) ||
          this.canSave(u) ||
          (!!orStatus &&
            this.rules(u).some(({ effect }) => effect.type === 'savior')),
      )
    }
    if (target.most_damaged) {
      const { most_damaged: _most, ...area } = target
      const pool = this.targets(area, owner, foe)
      const missing = (u: UnitState) => u.stats.hp - u.hp
      const most = Math.max(1, ...pool.map(missing))
      return pool.filter((u) => missing(u) === most)
    }
    if (target.most_bonus_effects) {
      const { most_bonus_effects: _most, ...area } = target
      const pool = this.targets(area, owner, foe)
      const most = Math.max(1, ...pool.map((u) => u.positiveStatuses.length))
      return pool.filter((u) => u.positiveStatuses.length === most)
    }
    if (target.who === 'foe') return foe ? [foe] : []
    if (target.who === 'both') return foe ? [owner, foe] : [owner]
    if (target.of === 'both' || target.include === 'both') {
      if (!foe) return []
      const { include, of, ...area } = target
      // around either of them
      const centers: UnitState[] = of === 'both' ? [owner, foe] : [owner]
      const found = new Set(
        centers.flatMap((center) =>
          area.who === 'nearest_foes' || area.who === 'nearest_allies'
            ? this.targets(area, center)
            : this.targets(
                { ...area, of: center === foe ? 'foe' : 'unit' },
                owner,
                foe,
              ),
        ),
      )
      for (const u of [owner, foe]) found.delete(u)
      if (include === 'both' || include === 'unit') found.add(owner)
      if (include === 'both' || include === 'foe') found.add(foe)
      return [...found]
    }
    if (target.highest && (target.who === 'foes' || target.closest_to_foes)) {
      const { highest, onlyOne, splash, ...area } = target
      const pool = this.targets(area, owner, foe)
      const best = this.chosen(pool, owner, {
        who: target.who,
        highest,
        ...(onlyOne && { onlyOne }),
      })
      if (splash === undefined) return best
      return this.foes(owner).filter((u) =>
        best.some((b) => distance(b.position, u.position) <= splash),
      )
    }
    if (target.who === 'nearest_foes' || target.who === 'nearest_allies') {
      const center = target.of === 'foe' ? foe : owner
      if (!center) return []
      const gap = (u: UnitState) => distance(u.position, center.position)
      const others =
        target.who === 'nearest_foes' ? this.foes(owner) : this.allies(owner)
      const foes = others.filter(
        (u) => !target.yet_to_act || (!u.acted && u !== foe),
      )
      const pool = target.cardinal
        ? foes.filter((u) =>
            this.inArea(center.position, u.position, { cardinal: true }),
          )
        : foes
      const least = Math.min(...pool.map(gap))
      const nearest = pool.filter(
        (u) =>
          gap(u) === least &&
          least <= (target.within ?? Infinity) &&
          !(target.without && this.hasStatus(u, target.without)) &&
          this.passes(u, owner, target.filter),
      )
      return foes.filter((u) =>
        nearest.some(
          (n) =>
            n === u ||
            (distance(n.position, u.position) <= (target.splash ?? 0) &&
              (!target.splashSavior || this.canSave(u))),
        ),
      )
    }
    if (target.special_area) {
      const { special } = owner.skills
      if (!special || !foe) return []
      const { areaShape } = this.db.skill(special)
      const spaces = [foe.position, owner.position] as const
      return this.foes(owner).filter(
        (u) => inSpecialArea(areaShape, ...spaces, u.position) === true,
      )
    }
    const center = target.of === 'foe' ? foe : owner
    if (!center) return []
    const titles = this.hero(owner).titles
    const everyone = (
      target.who === 'allies' ? this.allies(owner) : this.foes(owner)
    ).filter(
      (u) =>
        (!target.acted || u.acted) &&
        (!target.yet_to_act || !u.acted) &&
        (!target.engaged || u.emblemSkill !== null) &&
        (!target.mythic || this.hero(u).kind === 'mythic') &&
        (!target.partnerOrStatus ||
          u === this.partner(owner) ||
          this.hasStatus(u, target.partnerOrStatus)) &&
        (!target.acted_this_turn || u.actedThisTurn) &&
        !(
          target.notTargetNorRefreshers &&
          (u === foe || this.isRefresher(u))
        ) &&
        (!target.same_title ||
          this.hero(u).titles.some((t) => titles.includes(t)) ||
          (!!target.or_status && this.hasStatus(u, target.or_status))),
    )
    if (
      target.orUnit &&
      !everyone.some((u) => this.inArea(center.position, u.position, target))
    )
      return [owner]
    const pool = (
      target.partner || target.highest
        ? this.chosen(everyone, owner, target)
        : everyone
    ).filter(
      (u) =>
        // once the ally is chosen, it may not be one of them
        (!target.range || this.range(u) === target.range) &&
        this.isUnderMax(u, target.cooldown_from_max) &&
        this.isFewOfMove(u, target.few_of_move) &&
        u.positiveStatuses.length >= (target.bonus_effects ?? 0) &&
        (!target.stat_penalties ||
          COMBAT_STATS.some(
            (stat) => this.counted(u, 'penalties')[stat] > 0,
          )) &&
        (!target.attack_special || this.hasAttackSpecial(u)) &&
        (target.cooldown_up_to === undefined ||
          (u.cooldown !== null && u.cooldown <= target.cooldown_up_to)) &&
        (!target.special_ready || u.cooldown === 0) &&
        (target.total_bonuses === undefined ||
          COMBAT_STATS.reduce(
            (sum, stat) => sum + this.counted(u, 'bonuses')[stat],
            0,
          ) >= target.total_bonuses) &&
        !target.other_than?.some((name) => isOfClass(this.hero(u), name)) &&
        this.passes(u, owner, target.filter) &&
        this.isOfMove(u, target.move) &&
        (!target.hp ||
          compare(u.hp * 100, target.hp.op, target.hp.value * u.stats.hp)) &&
        (!target.weapons ||
          target.weapons.some((name) => isOfClass(this.hero(u), name)) ||
          (!!target.or_effective && this.slays(u, target.or_effective)) ||
          (!!target.or_partner && u === this.partner(owner))) &&
        (!target.refresher || this.canRefresh(u)) &&
        !(target.without_target && u.id === foe?.id) &&
        !(target.without && this.hasStatus(u, target.without)) &&
        !(
          target.alone &&
          this.allies(u).some((v) => distance(v.position, u.position) === 1)
        ) &&
        (!target.classes ||
          target.classes.some((name) => isOfClass(this.hero(u), name))) &&
        (!target.status ||
          [target.status].flat().some((name) => this.countsWith(u, name))),
    )
    if (target.closest_to) {
      const inside = pool.filter((u) =>
        this.inArea(center.position, u.position, target),
      )
      const lowest = Math.min(...inside.map((u) => u.position.y))
      return inside.filter((u) => u.position.y === lowest)
    }
    if (target.closest_to_foes) {
      const foes = this.foes(owner)
      const gap = (u: UnitState) =>
        Math.min(...foes.map((f) => distance(f.position, u.position)))
      const least = Math.min(...pool.map(gap))
      const closest = pool.filter((u) => gap(u) === least)
      return target.include === 'unit' ? [...closest, owner] : closest
    }
    if (target.of === 'another_foe') {
      const all = this.foes(owner)
      return pool.filter((u) =>
        all.some(
          (other) =>
            other !== u && this.inArea(other.position, u.position, target),
        ),
      )
    }
    const anywhere = (u: UnitState) => {
      const { status, hp, support_partner: partner } = target.or ?? {}
      return (
        (!!target.or?.support_pair && this.partner(u) !== undefined) ||
        (!!partner && u === this.partner(owner)) ||
        (!!status && this.hasStatus(u, status)) ||
        (!!hp && this.hpPercentIs(u, hp.op, hp.value))
      )
    }
    const found = pool.filter(
      (u) =>
        !(target.of === 'foe' && u.id === center.id) &&
        (this.inArea(center.position, u.position, target) || anywhere(u)),
    )
    const included = target.include === 'unit' ? owner : target.include && foe
    if (
      included &&
      !found.includes(included) &&
      this.isUnderMax(included, target.cooldown_from_max) &&
      this.isFewOfMove(included, target.few_of_move)
    )
      found.push(included)
    return found
  }

  /** With a skill or a status effective against this class, whatever its conditions. */
  private slays(unit: UnitState, name: string): boolean {
    return this.rules(unit).some(
      ({ effect, group }) =>
        !group && effect.type === 'effective' && effect.against.includes(name),
    )
  }

  /** Sing and Dance cannot be inherited: only the heroes who learn them can equip them. */
  private canRefresh({ heroId }: UnitState): boolean {
    const { assist } = this.db.kit(heroId, 'base')
    return !!assist && !!this.db.skill(assist).assist?.kinds.includes('refresh')
  }

  /** A Special which triggers when it attacks, before the combat or during it. */
  private hasAttackSpecial({ skills }: UnitState): boolean {
    return (
      !!skills.special &&
      ['offensive', 'aoe'].includes(this.db.skill(skills.special).special)
    )
  }

  /** "Number of that ally's movement type on current team": the defeated ones do not count. */
  private isFewOfMove(unit: UnitState, most: number | undefined): boolean {
    if (most === undefined) return true
    const { moveType } = this.hero(unit)
    const same = this.living.filter(
      (u) => u.team === unit.team && this.hero(u).moveType === moveType,
    )
    return same.length <= most
  }

  /** Whether its Special cooldown is exactly this much under its maximum. */
  private isUnderMax(unit: UnitState, minus: number | undefined): boolean {
    return (
      minus === undefined || unit.cooldown === this.maxCooldown(unit) - minus
    )
  }

  /** At the start of a phase, or against a Duo Skill. */
  keepsBonuses(unit: UnitState): boolean {
    return this.living.some((owner) =>
      this.rules(owner).some(
        ({ effect }) =>
          effect.type === 'protect_bonuses' &&
          this.targets(effect.target, owner).includes(unit),
      ),
    )
  }

  /** Equipped with a Savior skill. */
  private canSave({ skills }: UnitState): boolean {
    return Object.values(skills).some((id) =>
      this.db.skill(id).rules.some(({ effect }) => effect.type === 'savior'),
    )
  }

  /** The skills of the foes cannot end its action. */
  keepsAction(unit: UnitState): boolean {
    return this.living.some((owner) =>
      this.rules(owner).some(
        ({ effect }) =>
          effect.type === 'protect_action' &&
          this.targets(effect.target, owner).includes(unit),
      ),
    )
  }

  /** With `Penalty`: to all the negative statuses and to the penalties of the stats. */
  isImmune(unit: UnitState, status: string, positive = false): boolean {
    if (
      this.isRefresher(unit) &&
      this.db
        .status(status)
        ?.rules.some(({ effect }) => effect.type === 'not_on_refreshers')
    )
      return true
    if (/action ends immediately/i.test(status) && this.keepsAction(unit))
      return true
    return this.living.some((owner) =>
      this.rules(owner).some(
        ({ effect }) =>
          effect.type === 'immune' &&
          (effect.statuses.includes(status) ||
            (!positive && effect.statuses.includes('Penalty'))) &&
          this.targets(effect.target, owner).includes(unit),
      ),
    )
  }

  /** `undefined`: the engine cannot tell, for example a condition on a foe outside combat. */
  check(
    condition: Condition,
    owner: UnitState,
    foe?: UnitState,
    combat?: CombatView,
  ): boolean | undefined {
    if (condition.type === 'all' || condition.type === 'any') {
      const stop = condition.type === 'any'
      let result: boolean | undefined = !stop
      for (const item of condition.items) {
        const value = this.check(item, owner, foe, combat)
        if (value === stop) return stop
        if (value === undefined) result = undefined
      }
      return result
    }
    if (condition.type === 'unknown') return undefined

    const pick = (side: Side) => (side === 'unit' ? owner : foe)
    const subject =
      'who' in condition &&
      (condition.who === 'unit' || condition.who === 'foe')
        ? pick(condition.who)
        : owner
    if (!subject) return undefined
    const hp = (u: UnitState, start?: boolean) =>
      (start ? combat?.startHp(u.id) : combat?.hp(u.id)) ?? u.hp

    switch (condition.type) {
      case 'initiates':
        return combat && combat.attackerId === subject.id
      case 'moved_and_initiates':
        if (!combat) return undefined
        return (
          combat.attackerSpaces > 0 &&
          (condition.who === 'either' || combat.attackerId === subject.id)
        )
      case 'hp_percent':
        return compare(
          hp(subject, condition.start) * 100,
          condition.op,
          condition.value * subject.stats.hp,
        )
      case 'hp_full':
        return (
          (hp(subject, condition.start) === subject.stats.hp) === condition.full
        )
      case 'stat_compare': {
        const other = pick(condition.other)
        if (!other) return undefined
        const read = (u: UnitState, stat: Stat) => {
          if (stat === 'hp') return hp(u, condition.visible)
          const inCombat = condition.visible ? null : combat?.stats(u.id)
          const value = (inCombat ?? this.visibleStats(u))[stat]
          return value + (combat?.phantom(u.id, stat) ?? 0)
        }
        return compare(
          read(subject, condition.stat),
          condition.op,
          read(other, condition.otherStat) + condition.plus,
        )
      }
      case 'range':
        return this.range(subject) === condition.range
      case 'distance':
        return (
          foe &&
          compare(
            distance(owner.position, foe.position),
            condition.op,
            condition.spaces,
          )
        )
      case 'cardinal': {
        if (!foe) return undefined
        const { x, y } = owner.position
        const aligned = x === foe.position.x || y === foe.position.y
        return aligned !== condition.negated
      }
      case 'allies_defeated':
        return compare(
          this.units.filter((u) => u.team === owner.team && u.hp <= 0).length,
          condition.op,
          condition.value,
        )
      case 'has_status':
        return this.countsWith(subject, condition.status) !== condition.negated
      case 'standing':
        return subject.hp > 0
      case 'is_support':
        return foe !== undefined && this.partner(owner) === foe
      case 'style_free': {
        const { styleReady } = owner
        const { cooldown = 0 } = this.style(owner) ?? {}
        return this.turn >= styleReady || styleReady === this.turn + cooldown
      }
      case 'near_support': {
        const partner = this.partner(owner)
        return (
          partner !== undefined &&
          distance(owner.position, partner.position) <= condition.within
        )
      }
      case 'support_on_map':
        return (
          (this.partner(owner) !== undefined &&
            (!condition.rank || owner.partnerRank === condition.rank)) !==
          condition.negated
        )
      case 'near_support_pair': {
        const near = this.allies(owner).filter(
          (u) =>
            distance(u.position, owner.position) <=
            (condition.within ?? Infinity),
        )
        return near.some((u) => near.some((other) => other.id === u.partner))
      }
      case 'aoe_special': {
        const { special } = subject.skills
        const aoe = !!special && this.db.skill(special).special === 'aoe'
        return aoe !== condition.negated
      }
      case 'near': {
        const pool =
          condition.side === 'ally' ? this.allies(subject) : this.foes(subject)
        const limit = condition.hp
        const area = this.extended(subject, condition)
        const found = pool.some(
          (u) =>
            this.inArea(subject.position, u.position, area) &&
            (!condition.enteredCombat || this.enteredCombat(u)) &&
            (!condition.status || this.countsWith(u, condition.status)) &&
            (!condition.move || isOfClass(this.hero(u), condition.move)) &&
            (!condition.classes ||
              condition.classes.some((c) => isOfClass(this.hero(u), c))) &&
            (!condition.range || this.range(u) === condition.range) &&
            (!condition.differentTitle || this.hasOtherTitle(u, subject)) &&
            !condition.otherThan?.some((c) => isOfClass(this.hero(u), c)) &&
            (!limit || compare(u.hp * 100, limit.op, limit.value * u.stats.hp)),
        )
        return found !== condition.negated
      }
      case 'adjacent_allies':
        return compare(
          this.adjacentAllies(owner).filter(
            (u) =>
              !condition.otherThan?.some((c) => isOfClass(this.hero(u), c)),
          ).length,
          condition.op,
          condition.value,
        )
      case 'only_beast_dragon_adjacent':
        return this.adjacentAllies(owner).every((u) =>
          ['Beast', 'Breath'].includes(this.hero(u).weapon),
        )
      case 'status_active':
        return this.hasStatus(subject, condition.status)
      case 'has': {
        const { stats = COMBAT_STATS, what } = condition
        const counted =
          combat?.counted(subject.id, what) ?? this.counted(subject, what)
        return stats.some((stat) => counted[stat] > 0) !== !!condition.negated
      }
      case 'support_hp': {
        const partner = this.partner(owner)
        return (
          partner !== undefined &&
          compare(
            hp(partner) * 100,
            condition.op,
            condition.value * partner.stats.hp,
          )
        )
      }
      case 'near_target':
        return this.targets(condition.target, owner).some((u) =>
          this.inArea(owner.position, u.position, condition),
        )
      case 'times_acted':
        return compare(subject.timesActed ?? 0, condition.op, condition.value)
      case 'can_attack':
        return combat && combat.canAttack(subject.id)
      case 'in_area_special':
        return combat?.inAreaSpecial() ?? false
      case 'transformed':
        return subject.transformed
      case 'weapon': {
        const hero = this.hero(subject)
        return (
          condition.weapons.some((w) => isOfClass(hero, w)) !==
          condition.negated
        )
      }
      case 'move':
        return this.hero(subject).moveType.toLowerCase() === condition.move
      case 'color':
        return this.hero(subject).color.toLowerCase() === condition.color
      case 'assist_equipped': {
        const { assist } = subject.skills
        const equipped =
          condition.kind === 'refresh'
            ? this.isRefresher(subject)
            : !!assist && this.db.skills.get(assist)?.is_prf === true
        return equipped !== condition.negated
      }
      case 'acted_this_turn':
        return subject.actedThisTurn
      case 'foe_kind':
        return foe && condition.kinds.some((k) => isOfClass(this.hero(foe), k))
      case 'triangle':
        return combat && combat.triangle(subject.id) === condition.value
      case 'turn':
        if (condition.turn !== undefined)
          return compare(this.turn, condition.op ?? '=', condition.turn)
        if (condition.period) return this.turn % condition.period === 1
        return this.turn % 2 === condition.parity
      case 'special_ready':
        return combat ? combat.readyAtStart(subject.id) : subject.cooldown === 0
      case 'special_ready_or_triggered': {
        if (!combat || !foe) return undefined
        const ready = (u: UnitState) =>
          combat.cooldown(u.id) === 0 || combat.triggered(u.id)
        return condition.who === 'unit_or_foe'
          ? ready(owner) || ready(foe)
          : ready(subject)
      }
      case 'special_triggered':
        return combat?.triggered(subject.id)
      case 'first_special':
        return combat && !combat.triggered(subject.id) !== condition.negated
      case 'special_named': {
        const { special } = subject.skills
        return (
          !!special && condition.names.includes(this.db.skill(special).name)
        )
      }
      case 'penalties_neutralized':
        return (
          combat &&
          condition.stats.some((stat) =>
            combat.neutralized(subject.id, 'penalties', stat),
          ) !== condition.negated
        )
      case 'cooldown_max': {
        const value = combat ? combat.cooldown(subject.id) : subject.cooldown
        return (
          value !== null &&
          value === this.maxCooldown(subject) - (condition.minus ?? 0)
        )
      }
      case 'engaged':
        return subject.emblemSkill !== null
      case 'max_cooldown':
        return compare(this.maxCooldown(subject), condition.op, condition.value)
      case 'can_follow_up':
        return combat && combat.canFollowUp(subject.id) !== condition.negated
      case 'attacks_twice':
        return combat && combat.attacksTwice(subject.id) !== condition.negated
      case 'special_accelerated': {
        const { special } = subject.skills
        return (
          !!special &&
          this.maxCooldown(subject) < (this.db.skill(special).cooldown ?? 0)
        )
      }
      case 'same_range':
        return foe && this.range(owner) === this.range(foe)
      case 'defeated':
        return subject.hp <= 0
      case 'has_special':
        return !!subject.skills.special !== condition.negated
      case 'player_controlled':
        return subject.team === 'player'
      case 'has_effective': {
        const other = subject === owner ? foe : owner
        return (
          other &&
          this.combatRules(subject, other).some(
            (r) =>
              r.effect.type === 'effective' &&
              r.effect.against.includes(condition.against) &&
              this.applies(r, subject, other, combat) === true,
          ) !== condition.negated
        )
      }
      // its own skills say when it transforms
      case 'can_transform':
        return this.transforms(subject)
      case 'special_now':
        return combat && combat.usesSpecial(subject.id)
      case 'survived':
        return combat && combat.survived(subject.id)
      case 'survived_by':
        return combat && combat.survivedBy(owner.id) === condition.skillId
      case 'uses_left': {
        const { key, uses } = condition
        return owner.usedThisTurn.filter((k) => k === key).length < uses
      }
      case 'potent_check':
        return combat && combat.spdMargin(owner.id) + condition.spd >= 0
      case 'stat_sum_compare': {
        const other = pick(condition.other)
        if (!other) return undefined
        const sum = (u: UnitState, stats: CombatStat[]) => {
          const inCombat = condition.visible ? null : combat?.stats(u.id)
          const values = inCombat ?? this.visibleStats(u)
          return stats.reduce((total, stat) => total + values[stat], 0)
        }
        return compare(
          sum(subject, condition.stats),
          condition.op,
          sum(other, condition.otherStats) + condition.plus,
        )
      }
      case 'first_combat': {
        if (!combat) return undefined
        const own = combat.attackerId === subject.id
        const { within = Infinity } = condition
        const before = (subject.foesFought ?? []).filter(
          (fought) => fought.own === own && (fought.spaces ?? 0) <= within,
        )
        const first =
          (!condition.by || (condition.by === condition.who) === own) &&
          before.length < condition.count
        return first !== condition.negated
      }
      case 'target_exists':
        return (
          this.targets(condition.target, owner, foe).length > 0 !==
          condition.negated
        )
      case 'in_follow_up':
        return combat?.inFollowUp()
      case 'special_triggered_this_turn':
        return subject.specialThisTurn ?? false
      case 'savior':
        if (!combat) return undefined
        return (
          (condition.who === 'any'
            ? combat.savior !== null
            : combat.savior === subject.id) !== condition.negated
        )
      case 'cadenza':
        return subject.cadenzaActive !== condition.negated
      case 'entered_combat_on_map':
        return subject.fought
      case 'hit_by_area_special':
        return subject.hitByArea
      case 'special_hits':
        return (
          combat &&
          compare(combat.areaHits(subject.id), condition.op, condition.value)
        )
      case 'special_before_combat':
        return (
          combat &&
          (combat.areaHits(subject.id) > 0 || combat.readyAtStart(subject.id))
        )
      case 'feud_triggers':
        return combat && combat.feud(subject.id)
      case 'consecutive':
        return combat && combat.consecutive(owner.id) !== condition.negated
      case 'same_hp_parity':
        return foe && hp(owner) % 2 === hp(foe) % 2
      case 'first_combat_against': {
        const other = subject === owner ? foe : owner
        if (!combat || !other) return undefined
        const own = combat.attackerId === subject.id
        const fits = (u: UnitState | undefined) =>
          !!u && condition.kinds.some((k) => isOfClass(this.hero(u), k))
        return (
          fits(other) &&
          !subject.foesFought?.some(
            (c) =>
              c.own === own && fits(this.units.find((u) => u.id === c.foe)),
          )
        )
      }
      case 'used_on_map':
        return this.usedOnMap(owner, condition.skillId)
      case 'no_defeat_this_phase':
        return !this.history.defeats?.includes(owner.team)
      case 'by_giver':
        return this.check(condition.condition, owner, foe, combat)
      case 'attacked':
        return combat?.struck(subject.id)
      case 'assist': {
        if (!this.assist) return undefined
        const { user, target, kinds } = this.assist
        const concerned = condition.received && target === owner.id
        if (user !== owner.id && !concerned) return false
        return condition.kinds.some((k) => k === 'any' || kinds.includes(k))
      }
      case 'ally_assist': {
        if (!this.assist || !foe) return undefined
        const { user, kinds } = this.assist
        return (
          user !== owner.id &&
          user === foe.id &&
          this.hasStatus(foe, condition.status) &&
          condition.kinds.some((k) => kinds.includes(k))
        )
      }
      case 'other_savior_equipped':
        return (
          Object.values(owner.skills)
            .flatMap((id) => this.db.skill(id).rules)
            .some(
              ({ effect }) =>
                effect.type === 'savior' && !effect.weapons?.includes('sword'),
            ) !== condition.negated
        )
      case 'assist_used_this_turn':
        return subject.assists.used > 0
      case 'no_assist_this_turn':
        return subject.assists.used + subject.assists.received === 0
      case 'acted':
        return subject.acted !== condition.negated
      case 'own_weapon': {
        const { weapon } = subject.skills
        return !!weapon && this.db.skills.get(weapon)?.is_prf === true
      }
      case 'style_unique': {
        const name = this.style(owner)?.name
        return !this.allies(owner).some((u) => this.style(u)?.name === name)
      }
      case 'duo_used':
        return subject.duoUsed
      case 'canto_used':
        return subject.cantoUsed
      case 'entered_combat':
        return this.enteredCombat(subject) !== condition.negated
      // a unit starts all the combats of its own phase
      case 'entered_combat_this_phase': {
        const { phase } = this.history
        if (!phase) return undefined
        const fought = subject.combats[subject.team === phase ? 'own' : 'foe']
        return fought > 0 !== condition.negated
      }
      case 'no_vein':
        return !this.veins.some(
          (v) => v.team === owner.team && condition.veins.includes(v.vein),
        )
      case 'on_vein': {
        const found = this.veinAt(subject.position)
        const on =
          found !== undefined &&
          (!condition.vein || found.vein === condition.vein) &&
          (!condition.own || found.team === owner.team)
        return on !== condition.negated
      }
      case 'near_terrain': {
        const units =
          condition.who === 'unit_or_foe' ? [owner, foe] : [pick(condition.who)]
        if (!this.map || units.includes(undefined)) return undefined
        return (
          spacesOf(
            this.map,
            (p) =>
              units.some((u) => distance(u!.position, p) <= condition.within) &&
              condition.terrain.some((kind) => this.isTerrain(p, kind)),
          ).length > 0
        )
      }
      case 'raid': {
        const { raid } = this.history
        const { seasons } = condition
        const met =
          !!raid &&
          (subject.team === 'player') === (condition.side === 'attack') &&
          (!seasons || raid.seasons.some((s) => seasons.includes(s)))
        return met !== condition.negated
      }
      case 'near_trap':
        return (this.history.raid?.traps ?? []).some(
          ({ at }) => distance(subject.position, at) <= condition.within,
        )
      case 'near_structure': {
        const { map } = this
        if (!map) return undefined
        // those of the foes are for the unit to destroy, not for them
        const side = subject.team === 'player' ? 'defense' : 'offense'
        const theirs = (this.history.raid?.structures ?? []).filter(
          (s) => s.side === side,
        )
        return (
          spacesOf(
            map,
            (p) =>
              distance(subject.position, p) <= condition.within &&
              terrainAt(map, p).broken !== undefined &&
              !theirs.some((s) => distance(s.at, p) === 0),
          ).length > 0
        )
      }
      case 'value':
        return compare(
          this.value(condition.value, owner, foe, combat),
          condition.op,
          condition.than,
        )
      case 'stat_threshold': {
        const { stat, at } = condition
        const read = () => {
          if (at === 'battle') return this.statAtDeployment(subject, stat)
          if (stat === 'hp') return hp(subject, at === 'visible')
          const inCombat = at === 'combat' ? combat?.stats(subject.id) : null
          return (inCombat ?? this.visibleStats(subject))[stat]
        }
        return compare(read(), condition.op, condition.value)
      }
      case 'can_trigger_special': {
        if (!subject.skills.special) return false
        const special = this.db.skill(subject.skills.special)
        const saves = special.rules.some((r) => r.effect.type === 'survive')
        if (condition.on === 'defense')
          return special.special === 'defensive' || saves
        if (special.special !== 'none')
          return (
            special.special === 'offensive' ||
            (special.special === 'aoe' && !condition.notArea) ||
            (condition.who === 'unit_or_foe' && special.special === 'defensive')
          )
        // Miracle; otherwise a Special which is not understood
        return saves ? false : undefined
      }
    }
  }

  applies(rule: Rule, owner: UnitState, foe?: UnitState, combat?: CombatView) {
    return this.check({ type: 'all', items: rule.if }, owner, foe, combat)
  }

  /** An amount of its own, rounded down. */
  value(
    value: Value,
    owner: UnitState,
    foe?: UnitState,
    combat?: CombatView,
    stat?: CombatStat,
  ): number {
    return Math.trunc(this.hundredths(value, owner, foe, combat, stat) / 100)
  }

  hundredths(
    value: Value,
    owner: UnitState,
    foe?: UnitState,
    combat?: CombatView,
    /** The stat being changed, for the amounts which differ for each stat. */
    changed?: CombatStat,
  ): number {
    const pick = (side: Side) => (side === 'unit' ? owner : foe)
    const counted = (u: UnitState, kind: Kind) =>
      combat?.counted(u.id, kind) ?? this.counted(u, kind)
    const total = (u: UnitState, kind: Kind, stat?: CombatStat) => {
      const stats = counted(u, kind)
      return stat
        ? stats[stat]
        : Object.values(stats).reduce((a, b) => a + b, 0)
    }
    const read = (u: UnitState, stat: Stat, at?: 'start' | 'current') => {
      if (stat === 'hp') {
        if (!combat) return u.hp
        if (at === 'start') return combat.startHp(u.id)
        return at === 'current' ? combat.currentHp(u.id) : combat.hp(u.id)
      }
      const inCombat = at === 'start' ? null : combat?.stats(u.id)
      return (inCombat ?? this.visibleStats(u))[stat]
    }
    const highest = (units: UnitState[], of: (u: UnitState) => number) =>
      Math.max(0, ...units.map(of))
    const spaces = combat?.attackerSpaces ?? 0

    return evaluate(value, {
      stat: (who, stat, at) => {
        const u = pick(who)
        return u ? read(u, stat, at) : 0
      },
      difference: (stat, start) => {
        if (!foe) return 0
        const of = (u: UnitState) =>
          read(u, stat, start ? 'start' : undefined) +
          (combat?.phantom(u.id, stat) ?? 0)
        return of(owner) - of(foe)
      },
      distance: () => (foe ? distance(owner.position, foe.position) : 0),
      count: (target) => this.targets(target, owner, foe).length,
      structures: () => this.defensiveStructures(),
      titles: (target) =>
        new Set(
          this.targets(target, owner, foe).flatMap((u) => this.hero(u).titles),
        ).size,
      totalDamageTaken: (target) =>
        this.targets(target, owner, foe).reduce(
          (sum, u) => sum + u.stats.hp - u.hp,
          0,
        ),
      statusTypes: () =>
        new Set(
          this.living.flatMap((u) => [
            ...u.positiveStatuses,
            ...u.negativeStatuses,
          ]),
        ).size,
      perStat: (values) => (changed ? values[changed] : 0),
      nthLowestHp: (among, nth) =>
        this.targets(among, owner, foe)
          .map((u) => u.hp)
          .sort((a, b) => a - b)[nth - 1] ?? 0,
      moveTypes: (among) =>
        new Set(
          this.targets(among, owner, foe).map((u) => this.hero(u).moveType),
        ).size,
      greatTalent: (who, stat) => pick(who)?.greatTalent[stat] ?? 0,
      greatestTalent: (among, stats) =>
        highest(this.targets(among, owner, foe), (u) =>
          stats.reduce((sum, stat) => sum + u.greatTalent[stat], 0),
        ),
      eachTalent: (who, among) => {
        const units = among
          ? this.targets(among, owner, foe)
          : [pick(who!)].filter((u) => u !== undefined)
        return changed ? highest(units, (u) => u.greatTalent[changed]) : 0
      },
      statuses: (who, positive) => {
        const u = pick(who)
        if (!u) return 0
        return (positive ? u.positiveStatuses : u.negativeStatuses).length
      },
      statusesAmong: (among, positive) =>
        this.targets(among, owner, foe).reduce(
          (sum, u) =>
            sum + (positive ? u.positiveStatuses : u.negativeStatuses).length,
          0,
        ),
      turn: () => this.turn,
      maxHp: (who, battle) => {
        const u = pick(who)
        return u ? u.stats.hp - (battle ? u.allyBoosts.hp : 0) : 0
      },
      total: (who, kind, stat) => {
        const u = pick(who)
        return u ? total(u, kind, stat) : 0
      },
      highestTotal: (among, kind, stats, top = 1) =>
        this.targets(among, owner, foe)
          .map((u) =>
            stats
              ? stats.reduce((sum, stat) => sum + total(u, kind, stat), 0)
              : total(u, kind),
          )
          .sort((a, b) => b - a)
          .slice(0, top)
          .reduce((a, b) => a + b, 0),
      each: (kind, who, among) => {
        const units = among
          ? this.targets(among, owner, foe)
          : [pick(who!)].filter((u) => u !== undefined)
        return changed ? highest(units, (u) => counted(u, kind)[changed]) : 0
      },
      spacesMoved: (who) =>
        who === 'initiator' || combat?.attackerId === pick(who)?.id
          ? spaces
          : 0,
      maxCooldown: (who) => {
        const u = pick(who)
        return u ? this.maxCooldown(u) : 0
      },
      cooldown: (who, start) => {
        const u = pick(who)
        const read = start ? combat?.startCooldown : combat?.cooldown
        return (u && (read?.(u.id) ?? u.cooldown)) ?? 0
      },
      damageTaken: (who, start) => {
        const u = pick(who)
        if (!u) return 0
        const left = start ? combat?.startHp(u.id) : combat?.currentHp(u.id)
        return u.stats.hp - (left ?? u.hp)
      },
      allyAdvantage: (among) => {
        const units = this.targets(among, owner, foe)
        if (!changed || units.length === 0) return 0
        const shown = (u: UnitState) => this.visibleStats(u)[changed]
        return Math.max(...units.map(shown)) - shown(owner)
      },
      allyStat: (among) =>
        changed
          ? Math.max(
              0,
              ...this.targets(among, owner, foe).map(
                (u) => this.visibleStats(u)[changed],
              ),
            )
          : 0,
      foesDefeated: () =>
        (this.history.defeats ?? []).filter((team) => team !== owner.team)
          .length,
      combats: () => this.history.combats ?? 0,
      damageReduced: () => combat?.damageReduced(owner.id) ?? 0,
      strikes: (who) => {
        const u = pick(who)
        return (u && combat?.strikes(u.id)) ?? 0
      },
      dragonflowers: (who) => pick(who)?.dragonflowers ?? 0,
      level: () => owner.level,
      hpRestored: () => this.assist?.restored ?? 0,
      check: (condition) => this.check(condition, owner, foe, combat),
    })
  }

  private adjacentAllies(unit: UnitState): UnitState[] {
    return this.allies(unit).filter(
      // 0: the ally which Savior protects, "considered as adjacent"
      (u) => distance(u.position, unit.position) <= 1,
    )
  }
}

/** Whether a skill of a unit at `center` makes `p` difficult terrain. */
export function inDifficultArea(
  area: { within?: number; diagonal?: boolean },
  center: Position,
  p: Position,
): boolean {
  if (area.diagonal)
    return Math.abs(center.x - p.x) === 1 && Math.abs(center.y - p.y) === 1
  return area.within !== undefined && distance(center, p) <= area.within
}

/** `from`: where the unit is, for the shapes which depend on its direction. */
function inVein(
  area: VeinArea,
  center: Position,
  from: Position,
  p: Position,
): boolean {
  const dx = Math.abs(p.x - center.x)
  const dy = Math.abs(p.y - center.y)
  if (area.within !== undefined) return dx + dy <= area.within
  if (area.at !== undefined) return dx + dy === area.at
  if (area.square !== undefined)
    return Math.max(dx, dy) <= (area.square - 1) / 2
  if (area.cross !== undefined) return Math.min(dx, dy) <= (area.cross - 1) / 2
  if (area.diagonal) return dx === dy && dx <= 1
  if (area.line === undefined) return false
  // a line across the direction of the attack
  const ahead = { x: center.x - from.x, y: center.y - from.y }
  if (ahead.x !== 0 && Math.abs(ahead.x) === Math.abs(ahead.y)) {
    // a diagonal attack: the line is the other diagonal
    const x = (p.x - center.x) * Math.sign(ahead.x)
    const y = (p.y - center.y) * Math.sign(ahead.y)
    const row = (x + y) / 2
    return (
      Number.isInteger(row) &&
      row >= 0 &&
      row < (area.rows ?? 1) &&
      Math.abs(x - row) <= (area.line - 1) / 2
    )
  }
  const vertical = Math.abs(ahead.y) >= Math.abs(ahead.x)
  const depth = vertical
    ? (p.y - center.y) * Math.sign(ahead.y)
    : (p.x - center.x) * Math.sign(ahead.x)
  return (
    (vertical ? dx : dy) <= (area.line - 1) / 2 &&
    depth >= 0 &&
    depth < (area.rows ?? 1)
  )
}

function some(stats: CombatStats): boolean {
  return Object.values(stats).some((value) => value > 0)
}
